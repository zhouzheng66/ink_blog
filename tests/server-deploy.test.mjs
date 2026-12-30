import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { remoteConfig, publicOrigins } from '../ops/remote-config.mjs';
import { deploy } from '../ops/deploy.mjs';
import { backendPort } from '../ops/runtime.mjs';
import { serveWall } from '../tools/wall/server.mjs';
import { fakeNginx } from './fixtures/nginx.mjs';

const config = { host: 'writer@192.0.2.5', dir: '/srv/blog', origin: 'https://blog.mydomain.test' };

test('允许 IP 和域名双入口，拒绝地址注入和本机服务', () => {
  const parse = (site, host = config.host) => remoteConfig({
    INK_SITE: site, INK_SSH_HOST: host, INK_REMOTE_DIR: config.dir,
  });
  assert.deepEqual(parse('blog.mydomain.test'), config);
  assert.deepEqual(publicOrigins(config), [config.origin, 'http://192.0.2.5']);
  assert.equal(parse('').origin, 'http://192.0.2.5');
  assert.equal(parse('http://192.0.2.8', 'alias').origin, 'http://192.0.2.8');
  for (const bad of ['127.0.0.1', '169.254.1.1', 'a.b/path', 'a.b.test\n}', 'http://blog.mydomain.test', '0.0.0.0'])
    assert.throws(() => parse(bad));
  assert.throws(() => parse(config.origin, 'user@-V'));
});

test('部署只传运行脚本和网站配置，服务已运行时跳过启动，停止时复用既有安装', async () => {
  let status = 'fresh 1000:1000';
  const calls = [];
  async function execute(bin, args) {
    const command = args.at(-1);
    calls.push(command);
    if (bin === 'rsync') {
      const folder = args.at(-2);
      const read = file => readFile(join(folder, file), 'utf8');
      const { services } = JSON.parse(await read('compose.json'));
      assert.equal(services.backend.user, '1000:1000');
      assert.deepEqual(Object.keys(services), ['backend']);
      assert.deepEqual(services.backend.ports, ['127.0.0.1:' + backendPort(config.dir) + ':4335']);
      assert.equal(services.backend.environment.INK_READER, '1');
      assert.equal(services.backend.environment.INK_WALL_ORIGINS, publicOrigins(config).join(','));
      assert.equal(await read('gateway'), 'nginx-v1');
      await assert.rejects(read('Caddyfile'), { code: 'ENOENT' });
      await read('ops/server.mjs');
      await assert.rejects(read('src/config/profile.json'));
      return;
    }
    assert.ok(args.includes('StrictHostKeyChecking=yes'));
    if (command.startsWith('set -e')) return { stdout: status };
    return { stdout: command.includes('mktemp') ? '.install-1234ABCD' : '' };
  }
  const run = start => deploy(config, start, fakeNginx(execute), async () => true, { acceptTerms: true });
  assert.equal((await run(false)).state, 'fresh');
  assert.equal(calls.length, 1);
  assert.equal((await run(true)).state, 'ready');
  assert.match(calls.at(-1), /up -d --no-recreate/);
  status = 'stopped';
  calls.length = 0;
  await run(true);
  assert.equal(calls.length, 2);
  for (status of ['docker', 'rsync']) {
    calls.length = 0;
    assert.equal((await run(false)).state, status);
    assert.equal(calls.length, 1);
    await assert.rejects(run(true), /安装后依赖仍不可用/);
    assert.match(calls[2], /ink_admin sh -c/);
    assert.equal(calls.length, 4);
  }
  for (status of ['ready', 'occupied', 'mismatch', 'upgrading']) {
    calls.length = 0;
    assert.equal((await run(true)).state, status);
    assert.equal(calls.length, 1);
  }
});

test('线上像素墙接受域名和 IP，同源读取允许省略 Origin，禁用所有管理操作', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ink-wall-'));
  const origins = publicOrigins(config);
  const server = await serveWall({ directory, port: 0, publicOrigins: origins });
  t.after(async () => {
    server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await fetch(base + '/state')).status, 200);
  for (const origin of origins) {
    const state = await fetch(base + '/state', { headers: { origin } });
    assert.equal(state.status, 200);
    const cookie = state.headers.get('set-cookie').split(';')[0];
    const index = 10 + origins.indexOf(origin);
    const { seed } = await state.json();
    const response = await fetch(base + '/place', {
      method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ index, color: (seed[index] + 1) % 8, nick: '', previous: seed[index] }),
    });
    assert.equal(response.status, 200);
  }
  assert.equal((await fetch(base + '/manage/')).status, 404);
  assert.equal((await fetch(base + '/manage', { method: 'POST', headers: { origin: base, 'x-ink': 'manage' } })).status, 404);
  assert.equal((await fetch(base + '/state', { headers: { origin: 'https://evil.test' } })).status, 403);
});
