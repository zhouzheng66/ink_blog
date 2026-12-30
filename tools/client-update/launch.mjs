// 本程序由原生启动器直接托管。运行时、更新器和用户目录均不参与程序目录切换。
import { createInterface } from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { startChild } from './child.mjs';
import { info, journalPath } from './files.mjs';
import { install } from './install.mjs';
import { recoverProgram } from './transaction.mjs';

const root = process.cwd();
const base = await journalPath(root);
const lockPath = join(base, 'lock.sqlite');
if ((await info(lockPath))?.isSymbolicLink()) throw Error('更新锁文件异常');
const lock = new DatabaseSync(lockPath);
// 进程异常退出时系统释放独占锁，下一次启动即可恢复未完成的事务。
try { lock.exec('BEGIN EXCLUSIVE'); }
catch { throw Error('此项目已在运行，请先关闭另一个创作台。'); }

let active, updating = false, quitting = false;
const host = {
  async start(trial) {
    if (quitting) throw Error('正在退出');
    const child = await startChild(root, trial, receive);
    if (quitting) { await child.stop(); throw Error('正在退出'); }
    active = child;
    if (!trial) child.send({ type: 'activated' });
    child.closed.then(() => {
      if (active === child && !quitting && !updating) process.exit(1);
    });
  },
  async stop() {
    const child = active;
    active = undefined;
    await child?.stop();
  },
  send: message => active?.send(message),
};

async function receive(message) {
  if (message.type !== 'install' || !active || updating || quitting) return;
  updating = true;
  try { await install(root, message, host); }
  catch (error) {
    console.error('程序恢复未完成。请重新启动，备份已保留。', error);
    process.exit(1);
  } finally { updating = false; }
}

async function exit() {
  if (quitting) return;
  quitting = true;
  await host.stop();
  // 更新中意外退出时保留事务和旧版文件，下次启动进入恢复流程。
  process.exit(0);
}

const input = createInterface({ input: process.stdin });
input.on('line', line => { if (line === 'stop') exit(); });
input.on('close', exit);
process.on('SIGTERM', exit);
process.on('SIGINT', exit);
await recoverProgram(root);
await host.start(false);
console.log('INK_LAUNCHER_READY');
