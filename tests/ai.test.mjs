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
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  await configure(safe, file);
  assert.equal((await settings(file)).key, 'dummy');
  await assert.rejects(configure({ ...safe, base: 'http://provider.test/v1' }, file));
  await configure({ ...safe, base: 'http://127.0.0.1:9000/v1' }, file);
  assert.equal((await settings(file)).key, '');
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
