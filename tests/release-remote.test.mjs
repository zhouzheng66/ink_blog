import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { encode, remoteConfig } from '../ops/remote-config.mjs';
import { createRemote, remoteSettings } from '../ops/adapter.mjs';
import { snapshotFiles, writeJson } from '../tools/release/files.mjs';
import { newId } from '../tools/release/store.mjs';

test('创作台配置无效时禁用远程入口，创建适配器时不拨号', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ink-config-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'remote.json');
  assert.equal(await remoteSettings(file), null);
  await writeFile(file, '{');
  assert.equal(await remoteSettings(file), null);
  await writeJson(file, { site: 'https://blog.example.com', host: 'demo', dir: '/srv/blog' });
  assert.equal(await remoteSettings(file), null);
  await writeJson(file, { site: 'https://ink.myblog.dev', host: 'demo', dir: '/srv/blog' });
  const calls = [];
  const remote = createRemote(await remoteSettings(file), async (name, args) => {
    calls.push([name, args]);
    return { stdout: '{"current":null,"versions":[]}' };
  });
  assert.match(remote.root, /remote\/ink\.myblog\.dev$/);
  assert.equal(calls.length, 0);
  assert.deepEqual(await remote.status(), { current: null, versions: [] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'ssh');
  assert.ok(calls[0][1].includes('StrictHostKeyChecking=yes'));
});

test('远程入口拒绝错误域名、主机选项和含 shell 参数的目标目录', () => {
  const config = { INK_SITE: 'https://ink.myblog.dev', INK_SSH_HOST: 'my-server', INK_REMOTE_DIR: '/srv/blog' };
  assert.equal(remoteConfig(config).origin, config.INK_SITE);
  for (const site of ['http://127.0.0.1:4333', 'https://blog.example.com', 'https://example.invalid', 'https://ink.myblog.dev/drafts/']) {
    assert.throws(() => remoteConfig({ ...config, INK_SITE: site }));
  }
  assert.throws(() => remoteConfig({ ...config, INK_SSH_HOST: '-V' }));
  assert.throws(() => remoteConfig({ ...config, INK_REMOTE_DIR: '/srv/blog; echo hello' }));
  assert.throws(() => remoteConfig({ ...config, INK_REMOTE_DIR: '/srv/../root' }));
});

test('服务器子进程可在提交端退出后完成域名校验，内容不符则恢复上一版', { timeout: 25000 }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'ink-remote-'));
  const server = createServer(async (request, response) => {
    const pages = { '/': 'index.html', '/rss.xml': 'rss.xml', '/sitemap-index.xml': 'sitemap-index.xml' };
    const file = pages[request.url];
    try {
      const content = await readFile(join(root, 'current', file), 'utf8');
      response.end(content === 'mismatch' ? 'stale' : content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await rm(root, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const serverScript = fileURLToPath(new URL('../ops/server.mjs', import.meta.url));
  const execute = promisify(execFile);
  async function invoke(command, options = {}) {
    const { stdout } = await execute(process.execPath, [serverScript, encode({ origin, command, ...options })], { cwd: root });
    return JSON.parse(stdout);
  }
  async function prepare(text) {
    const id = newId();
    const base = (await invoke('baseline'))?.id ?? null;
    await invoke('prepare', { id });
    const folder = join(root, 'candidates', id);
    const site = join(folder, 'site');
    await mkdir(site);
    await writeFile(join(site, 'index.html'), text);
    await writeFile(join(site, 'rss.xml'), '<rss/>');
    await writeFile(join(site, 'sitemap-index.xml'), '<sitemapindex/>');
    const files = await snapshotFiles(site);
    await writeJson(join(folder, 'manifest.json'), {
      id, base, files, origin, articles: [], templateHash: text, warnings: [], skipped: 0,
    });
    return { id, base };
  }
  async function run(action, request) {
    const { key } = await invoke('start', { action, request });
    for (let i = 0; i < 50; i++) {
      await wait(120);
      const job = await invoke('result', { job: key });
      if (job.state !== 'running') return job;
    }
    throw new Error('服务器任务未及时完成');
  }
  const initial = await prepare('first');
  assert.equal((await run('publish', initial)).state, 'success');
  const stale = await run('publish', await prepare('mismatch'));
  assert.equal(stale.state, 'failed');
  assert.match(stale.error, /对外响应与本次构建不一致/);
  assert.equal((await invoke('status')).current, initial.id);
  const updated = await prepare('next');
  assert.equal((await run('publish', updated)).current, updated.id);
  const plan = await invoke('plan', { id: initial.id });
  assert.equal((await run('restore', plan)).current, initial.id);
});
