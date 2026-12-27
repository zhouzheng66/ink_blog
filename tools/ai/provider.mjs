import sharp from 'sharp';

async function post({ base, key, recordUsage }, endpoint, body, limit, signal) {
  if (!key && new URL(base).hostname === 'api.openai.com') throw Error('请先在「AI 设置」保存 API 密钥');
  signal?.throwIfAborted();
  let result;
  try {
    result = await send(base, key, endpoint, body, limit, signal);
    return result;
  } finally {
    // 已发出的请求即使取消或返回格式不符合任务要求也计一次。模型未报告的用量留空。
    await recordUsage?.(result?.usage);
  }
}

async function send(base, key, endpoint, body, limit, signal) {
  const headers = { 'content-type': 'application/json' };
  if (key) headers.authorization = 'Bearer ' + key;
  let response;
  try {
    response = await fetch(base + '/' + endpoint, {
      method: 'POST', headers, redirect: 'error', body: JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(endpoint.startsWith('images') ? 240000 : 90000),
    });
  } catch {
    if (signal?.aborted && signal.reason?.name === 'AbortError') throw signal.reason;
    throw Error('连接失败或超时，请核对接口地址、网络与本机模型服务');
  }
  if (!response.ok) {
    await response.body?.cancel();
    const hint = { 401: '请核对密钥', 403: '请检查模型访问权限', 429: '请检查额度或稍后重试' };
    throw Error('模型服务返回 ' + response.status + '，' + (hint[response.status] || '请检查接口、模型名称与参数支持'));
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > limit) throw Error('模型返回数据过大');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw Error('接口未返回有效 JSON，请检查兼容接口地址'); }
}

export async function chat(config, system, input, signal, { trim = true, maxTokens } = {}) {
  const body = {
    model: config.text,
    messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(input) }],
  };
  if (maxTokens) {
    const key = new URL(config.base).hostname === 'api.openai.com' ? 'max_completion_tokens' : 'max_tokens';
    body[key] = maxTokens;
  }
  const data = await post(config, 'chat/completions', body, 2_000_000, signal);
  const text = data.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || (trim && !text.trim())) throw Error('模型没有返回可用文本');
  return trim ? text.trim() : text;
}

export async function cover(config, input) {
  const result = await post(config, 'images/generations', {
    model: config.image, size: '1536x1024', n: 1,
    prompt: '为以下文章绘制原创横版博客封面，主体集中在中央，适合裁切为 2:1，无文字、无水印。' + JSON.stringify(input),
  }, 24_000_000);
  const encoded = result.data?.[0]?.b64_json;
  if (typeof encoded !== 'string') throw Error('图片接口需要返回 data[0].b64_json 格式的图片');
  const image = sharp(Buffer.from(encoded, 'base64'), { limitInputPixels: 32000000 });
  const meta = await image.metadata();
  if (!['png', 'jpeg', 'webp'].includes(meta.format)) throw Error('图片格式应为 PNG、JPEG 或 WebP');
  const output = await image.rotate().resize(1440, 720).webp({ quality: 90 }).toBuffer();
  return { bytes: output.toString('base64') };
}
