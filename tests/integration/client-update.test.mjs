import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { cp, mkdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { packageFixture } from '../fixtures/installed.mjs';
import { clientHost } from '../fixtures/client-host.mjs';
import { buildUpdate } from '../../tools/packaging/update-package.mjs';
import { signRelease } from '../../tools/packaging/sign-update.mjs';
import { filename, platforms, target } from '../../tools/client-update/feed.mjs';

// 使用与发行版相同的全部程序和真实 Node 可执行文件。只在临时目录替换公钥、端口及下载源。
test('客户端升级 · 完整签名包、服务故障回滚、再次升级与重启后读稿', {
  skip: !platforms.includes(target), timeout: 360000,
}, async t => {
  const { root, env } = await packageFixture(t);
  const mac = process.platform === 'darwin';
  const file = path => join(root, path);
  const source = name => readFile(file(name), 'utf8');
  const replace = async (name, from, to) => writeFile(file(name), (await source(name)).replace(from, to));
  const dist = file('updates');
  const runtime = file(mac ? 'runtime/bin/node' : 'runtime/node.exe');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  await writeFile(file('tools/client-update/release.pub'), publicKey.export({ type: 'spki', format: 'pem' }));
  await rm(file('node_modules'));
  await cp(resolve('node_modules'), file('node_modules'), {
    recursive: true, filter: path => !['.bin', '.astro', '.vite'].includes(basename(path)),
  });
  await cp(resolve('package-lock.json'), file('package-lock.json'));
  await mkdir(file('runtime/bin'), { recursive: true });
  await cp(process.execPath, runtime);
  await writeFile(file('runtime/node-LICENSE.txt'), '测试');
  await replace('src/lib/local-ports.mjs', '10000', '30000');
  await replace('tools/client-update/child.mjs', '10000', '30000');
  const start = await source('tools/start.mjs');
  const pkg = await source('package.json');
  const current = JSON.parse(pkg);
  const next = Number(current.version.split('.')[0]) + 1 + '.0.0';
  await writeFile(file('package.json'), JSON.stringify({ ...current, version: next }));
  await writeFile(file('tools/start.mjs'),
    'import { existsSync } from "node:fs"; if (existsSync(".ink/fail")) process.exit(1);\n' + start);
  const native = await clientHost(file('native-test'));
  const { release } = await buildUpdate(root, dist, target, native);
  await writeFile(join(dist, filename(target)), JSON.stringify(signRelease(release, privateKey)));
  await writeFile(file('package.json'), pkg);
  await writeFile(file('tools/start.mjs'), start);
  await mkdir(file('.ink'));
  await writeFile(file('.ink/fail'), '模拟新版启动失败');
  await writeFile(file('network.mjs'), `
    import { createReadStream } from 'node:fs';
    import { Readable } from 'node:stream';
    import { basename, resolve } from 'node:path';
    const original = globalThis.fetch;
    globalThis.fetch = (url, opts) => {
      if (String(url).startsWith('http://127.0.0.1:34')) return original(url, opts);
      if (!String(url).startsWith('https://github.com/zhouzheng66/ink_blog/releases/download/desktop-updates/'))
        throw Error('测试禁止联网');
      return new Response(Readable.toWeb(createReadStream(resolve('updates', basename(url)))));
    };
  `);
  env.NODE_OPTIONS = '--import=' + pathToFileURL(file('network.mjs')).href;
  const addr = 'http://127.0.0.1:34322';
  let log = '', proc, closed;
  async function launch() {
    log = '';
    proc = spawn(runtime, ['tools/client-update/launch.mjs'], { cwd: root, env });
    closed = once(proc, 'close');
    proc.stdout.on('data', line => { log += line; });
    proc.stderr.on('data', line => { log += line; });
    for (let i = 0; i < 400 && proc.exitCode === null; i++) {
      if (log.includes('INK_LAUNCHER_READY')) {
        assert.equal((await (await fetch(addr + '/api/health')).json()).launcherPid, proc.pid);
        return;
      }
      await delay(200);
    }
    throw Error('启动失败 ' + log);
  }
  async function stop() {
    if (proc && proc.exitCode === null) { proc.stdin.end('stop\n'); await closed; }
  }
  async function api(key, payload = {}) {
    const result = await fetch(addr + '/api/' + key, {
      method: 'POST', headers: { Origin: addr, 'X-Ink': 'studio', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(3000),
    });
    const json = await result.json();
    if (!result.ok) throw Error(json.error);
    return json;
  }
  async function update(state) {
    const { token, version } = await api('clientCheck');
    const { id } = await api('clientInstall', { token, confirm: version });
    for (let i = 0; i < 600 && proc.exitCode === null; i++) {
      await delay(200);
      const status = await api('clientStatus').catch(() => null);
      if (status?.last?.id === id && !status.trial) {
        assert.equal(status.last.state, state, log);
        return;
      }
      if (status?.job?.running === false) break;
    }
    throw Error('更新未完成 ' + log);
  }
  try {
    await launch();
    const post = await api('create', { title: '更新前的稿件', slug: 'hello', body: '真实读写', status: 'draft' });
    await update('rolled-back');
    assert.equal((await api('read', post)).body, post.body);
    await unlink(file('.ink/fail'));
    await update('updated');
    assert.equal((await api('clientStatus')).version, next);
    await stop();
    await launch();
    assert.equal((await api('clientCheck')).state, 'current');
    assert.equal((await api('read', post)).body, post.body);
  } finally { await stop(); }
});
