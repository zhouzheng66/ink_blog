import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import sharp from 'sharp';
import { configure, settings, writeJSON } from '../tools/ai/settings.mjs';
import { generate } from '../tools/ai/actions.mjs';
import { siteHandlers } from '../tools/ai/site.mjs';

async function workspace(t) {
  const path = await mkdtemp(join(tmpdir(), 'ink-ai-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

test('密钥不回显、不跨地址复用，拒绝远端明文服务', async t => {
  const file = join(await workspace(t), 'ai.json');
  const input = { base: 'https://provider.test/v1/', text: 'text', image: 'image', key: 'dummy' };
  const safe = await configure(input, file);
  assert.equal(safe.hasKey, true);
  assert.equal(safe.key, undefined);
  const info = await stat(file);
  assert.ok(info.isFile());
  if (process.platform !== 'win32') assert.equal(info.mode & 0o777, 0o600);
  await configure(safe, file);
  assert.equal((await settings(file)).key, 'dummy');
  await assert.rejects(configure({ ...safe, base: 'http://provider.test/v1' }, file));
  await configure({ ...safe, base: 'http://127.0.0.1:9000/v1' }, file);
  assert.equal((await settings(file)).key, '');
});

test('行内补全须明确开启，旧配置和字符串开关均不启用', async t => {
  const file = join(await workspace(t), 'ai.json');
  const old = { base: 'https://provider.test/v1', text: 'text', image: 'image', key: 'dummy' };
  assert.equal((await settings(file)).inlineEnabled, false);
  await writeJSON(file, old);
  assert.equal((await settings(file)).inlineEnabled, false);
  assert.equal((await configure({ ...old, inlineEnabled: 'true' }, file)).inlineEnabled, false);
  const safe = await configure({ ...old, inlineEnabled: true }, file);
  assert.equal(safe.inlineEnabled, true);
  assert.equal(safe.key, undefined);
  assert.equal((await settings(file)).inlineEnabled, true);
  assert.equal((await configure({ ...safe, inlineEnabled: false }, file)).inlineEnabled, false);
  assert.equal((await settings(file)).key, 'dummy');
});

test('光标写作限制素材范围，区分补全、插入与选区替换，保留必要空格', async t => {
  const calls = [];
  let content;
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const { messages: [system, input], max_tokens } = JSON.parse(raw);
    calls.push({ system: system.content, input: JSON.parse(input.content), maxTokens: max_tokens });
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const config = { base: 'http://127.0.0.1:' + server.address().port + '/v1', text: 'writer' };
  const context = {
    title: '一篇博客', before: '不发给模型' + 'a'.repeat(3000), after: 'b'.repeat(1000) + '不发给模型',
    selection: '选区文字', prompt: '口语一点', body: '私有正文',
  };
  const inline = { ...context, action: 'inline' };
  await assert.rejects(generate(inline, config), /开启行内补全/);
  assert.equal(calls.length, 0);
  const enabled = { ...config, inlineEnabled: true };
  content = 'a'.repeat(480) + ' hello world\n多余的一行';
  assert.equal((await generate(inline, enabled)).text, ' hello world');
  assert.deepEqual(calls[0].input, { title: context.title, before: 'a'.repeat(480), after: 'b'.repeat(80) });
  assert.equal(calls[0].maxTokens, 96);
  content = '🌱'.repeat(90);
  assert.equal((await generate(inline, enabled)).text, '🌱'.repeat(48));
  content = '  ';
  assert.equal((await generate(inline, enabled)).text, '');

  const compose = { ...context, action: 'compose' };
  content = '修改后的选区';
  assert.equal((await generate(compose, config)).text, content);
  assert.equal(calls.at(-1).maxTokens, undefined);
  assert.deepEqual(calls.at(-1).input, {
    title: context.title, before: 'a'.repeat(3000), after: 'b'.repeat(1000),
    selection: context.selection, prompt: context.prompt,
  });
  assert.match(calls.at(-1).system, /选区替换/);
  const insert = { action: 'compose', before: '标题\n前文', after: '后文\n结语', prompt: '补一段' };
  content = '前文\r\n新段落\r\n后文';
  assert.equal((await generate(insert, config)).text, '\n新段落\n');
  assert.match(calls.at(-1).system, /自然续写/);
  content = '前文后文';
  await assert.rejects(generate(insert, config), /没有返回可用文本/);
  await assert.rejects(generate({ ...insert, before: {} }, config), /写作素材应为文本/);
});

test('取消正在生成的建议会中断模型请求', { timeout: 5000 }, async t => {
  const controller = new AbortController();
  const server = createServer(() => controller.abort());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const config = { base: 'http://127.0.0.1:' + server.address().port + '/v1', text: 'writer', inlineEnabled: true };
  await assert.rejects(generate({ action: 'inline', before: '测试' }, config, controller.signal), { name: 'AbortError' });
});

test('本地兼容接口验证写作、封面裁剪、建站与失败响应', async t => {
  const calls = [];
  const png = await sharp({ create: { width: 60, height: 40, channels: 3, background: 'yellow' } }).png().toBuffer();
  const site = { name: '测试站', bio: '测试简介', now: '测试近况', steps: '检查预览' };
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    const body = JSON.parse(raw);
    calls.push({ path: req.url, body, auth: req.headers.authorization });
    if (body.model === 'bad') { res.writeHead(401); return res.end('dummy'); }
    if (body.model === 'image') return res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
    const content = body.messages[0].content.includes('建站助手') ? JSON.stringify(site) : '模拟文本';
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const config = { base: 'http://127.0.0.1:' + server.address().port + '/v1', text: 'writer', image: 'image', key: 'dummy' };
  for (const action of ['outline','draft','continue','polish','summary']) {
    assert.equal((await generate({ action, body: '素材' }, config)).text, '模拟文本');
  }
  assert.equal(calls[0].path, '/v1/chat/completions');
  assert.equal(calls[0].auth, 'Bearer dummy');
  const result = await generate({ action: 'cover', body: '私有正文' }, config);
  assert.equal(calls.at(-1).path, '/v1/images/generations');
  assert.ok(!calls.at(-1).body.prompt.includes('私有正文'));
  const meta = await sharp(Buffer.from(result.bytes, 'base64')).metadata();
  assert.deepEqual([meta.width, meta.height, meta.format], [1440, 720, 'webp']);
  assert.deepEqual(await generate({ action: 'site', host: 'private-ssh' }, config), site);
  assert.ok(!JSON.stringify(calls.at(-1)).includes('private-ssh'));
  await assert.rejects(generate({ action: 'test' }, { ...config, text: 'bad' }), /401/);
});

test('隔离保存站点资料、拒绝过时修改，校验远程目标', async t => {
  const root = await workspace(t);
  const file = join(root, 'profile.json');
  const api = siteHandlers(file, join(root, 'remote.json'));
  const original = { name: '博客', author: 'Z', now: '写博客', bio: '作者' };
  await writeJSON(file, original);
  const fields = { ...original, name: '新博客', extra: '忽略' };
  await api.siteSave({ fields, original });
  await assert.rejects(api.siteSave({ fields, original }));
  const remote = { site: 'https://blog.mydomain.test', host: 'my-blog', dir: '/srv/blog' };
  await assert.rejects(api.remoteSave({ ...remote, dir: '/srv/../bad' }));
  await api.remoteSave(remote);
  const info = await api.siteInfo();
  assert.equal(info.remote.origin, remote.site);
  assert.equal(info.profile.name, fields.name);
  assert.equal(info.profile.extra, undefined);
});
