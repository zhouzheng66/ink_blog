import { fork } from 'node:child_process';
import { join, dirname, delimiter } from 'node:path';
import { info } from './files.mjs';
import { executable } from './package.mjs';
import { target } from './feed.mjs';

export async function startChild(root, trial, receive) {
  const active = join(root, 'engine', executable(target));
  const exe = await info(join(root, 'engine')) ? active : process.execPath;
  const child = fork(join(root, 'tools/start.mjs'), ['--launcher'], {
    cwd: root, execPath: exe, windowsHide: true, execArgv: [],
    stdio: ['pipe', 'inherit', 'inherit', 'ipc'],
    env: {
      ...process.env, INK_DESKTOP_SUPERVISED: '1', INK_UPDATE_TRIAL: trial ? '1' : '0',
      PATH: dirname(exe) + delimiter + process.env.PATH,
    },
  });
  const closed = new Promise(resolve => child.once('close', resolve));
  child.stdin.on('error', () => {});
  child.on('message', receive);
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('本机服务启动超时')), 75000);
    child.once('error', reject);
    child.on('message', message => {
      if (message.type === 'ready') { clearTimeout(timer); resolve(); }
    });
    closed.then(() => { clearTimeout(timer); reject(Error('本机服务意外退出')); });
  });
  async function stop() {
    if (child.connected) child.stdin.end('stop\n');
    const timeout = setTimeout(() => child.kill('SIGKILL'), 6500);
    try { await closed; } finally { clearTimeout(timeout); }
  }
  function send(data) {
    if (child.connected) child.send(data, () => {});
  }
  try {
    await ready;
    if (trial) await health(child.pid);
    return { closed, stop, send };
  } catch (error) {
    await stop();
    throw error;
  }
}

async function health(pid) {
  const offset = process.env.INK_MAC_STANDALONE === '1' ? 10000 : 0;
  async function read(port, path, marker) {
    const response = await fetch('http://127.0.0.1:' + (port + offset) + path,
      { redirect: 'error', signal: AbortSignal.timeout(20000) });
    const text = await response.text();
    if (!response.ok || !text.includes(marker)) throw Error('新版服务未通过启动检查');
    return text;
  }
  const health = JSON.parse(await read(4322, '/api/health', '"ok"'));
  if (!health.ok || !health.trial || health.pid !== pid || health.launcherPid !== process.pid)
    throw Error('无法确认本机服务身份');
  await Promise.all([
    read(4322, '/', 'id="editor"'), read(4322, '/app.js', 'refresh'),
    read(4321, '/', 'ink-version'), read(4335, '/health', '"wall":true'),
  ]);
}
