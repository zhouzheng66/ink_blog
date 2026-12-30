import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { localEndpoints } from '../../src/lib/local-ports.mjs';

const local = localEndpoints(true);

// 用工作树里的程序模拟解包，显式排除作者资料、文章、工作区和模型配置。
export async function packageFixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ink-install-')));
  const home = join(root, 'home');
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: home,
    ASTRO_TELEMETRY_DISABLED: '1', INK_MAC_STANDALONE: '1',
  };
  delete env.INK_SITE;
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(home);
  const exclude = ['src/content', 'src/config/profile.json', 'tools/studio/demo-site'].map(name => resolve(name));
  for (const name of ['src', 'public', 'ops', 'tools', 'package.json', 'astro.config.mjs', 'tsconfig.json']) {
    await cp(name, join(root, name), { recursive: true, filter: file => !exclude.includes(resolve(file)) });
  }
  await symlink(resolve('node_modules'), join(root, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const run = (...args) => promisify(execFile)(process.execPath, args, { cwd: root, env, timeout: 90000 });
  await run('tools/packaging/seed.mjs');
  return { root, env, run };
}

// 仅在单独运行集成测试时使用独立版端口。端口被占用则启动失败，不向现有服务写入。
export async function launchStudio({ root, env }) {
  const child = spawn(process.execPath, ['tools/start.mjs', '--launcher'], { cwd: root, env });
  const closed = once(child, 'close');
  let log = '';
  async function stop() {
    if (child.exitCode === null) child.stdin.end('stop\n');
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    try { await closed; } finally { clearTimeout(timer); }
  }
  try {
    await new Promise((done, fail) => {
      const timer = setTimeout(() => fail(Error('启动超时')), 45000);
      child.stderr.on('data', data => { log += data; });
      child.stdout.on('data', data => {
        log += data;
        if (log.includes('INK_LAUNCHER_READY')) {
          clearTimeout(timer);
          done();
        }
      });
      closed.then(() => {
        clearTimeout(timer);
        fail(Error('创作台启动失败'));
      }, fail);
    });
    const studio = local.studio.origin;
    const response = await fetch(studio + '/api/health');
    assert.equal((await response.json()).pid, child.pid);
    return { studio, blog: local.blog.origin, stop };
  } catch (e) {
    await stop();
    throw Error(e.message + '\n' + log, { cause: e });
  }
}
