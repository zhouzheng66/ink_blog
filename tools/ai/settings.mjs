import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';

const file = process.platform === 'win32'
  ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'InkBlog', 'ai.json')
  : join(homedir(), 'Library/Application Support/ZhouBlog/ai.json');
const defaults = {
  base: 'https://api.openai.com/v1', text: 'gpt-4.1-mini', image: 'gpt-image-1.5', key: '',
  inlineEnabled: false,
};

export async function writeJSON(path, value) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temp = path + '.' + randomUUID();
  try {
    await writeFile(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

function validate(data) {
  const url = URL.parse(data.base);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url?.hostname);
  if (!url || url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (loopback && url.protocol === 'http:')))
    throw Error('请输入 HTTPS 接口地址，本机模型也可使用 http://127.0.0.1:端口/v1');
  const { text, image, key } = data;
  if (![text, image].every(v => typeof v === 'string' && v.trim() && v.length <= 160))
    throw Error('请填写文本和图片模型名称');
  if (typeof key !== 'string' || !/^[!-~]{0,4096}$/.test(key)) throw Error('请检查密钥格式');
  return {
    base: url.href.replace(/\/+$/, ''), text: text.trim(), image: image.trim(), key,
    inlineEnabled: data.inlineEnabled === true,
  };
}

export async function settings(path = file) {
  try { return validate(JSON.parse(await readFile(path, 'utf8'))); }
  catch (e) {
    if (e.code === 'ENOENT') return defaults;
    throw Error('无法读取本机 AI 配置，请检查 ai.json 文件的格式和读取权限。');
  }
}

export function masked({ base, text, image, key, inlineEnabled }) {
  return { base, text, image, hasKey: Boolean(key), inlineEnabled: inlineEnabled === true };
}

export async function configure(data, path = file) {
  const old = await settings(path);
  const next = validate({ ...data, key: data.key?.trim() || '' });
  if (!next.key && old.base === next.base && !data.clear) next.key = old.key;
  if (data.inlineEnabled === undefined && old.base === next.base) next.inlineEnabled = old.inlineEnabled;
  await writeJSON(path, next);
  return masked(next);
}
