import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { checkRelease, newer, pinnedKey, target } from './feed.mjs';
import { readRecord } from './files.mjs';

// 创作台只接收用户确认的随机凭证，下载地址、版本和签名始终来自本机检查结果。
export function updateService({ managed = false, check = checkRelease, key = pinnedKey, submit, version, last, trial = false }) {
  let offer, checking, job;
  const status = () => ({ managed, version, last, job, trial });
  async function inspect() {
    if (!managed) throw Error('当前是源码启动，请使用带更新器的桌面发行版。');
    if (job?.running || trial) throw Error('正在更新，请稍后重试。');
    const { envelope, release } = await check(await key(), target);
    if (!newer(release.version, version)) {
      offer = undefined;
      return { state: 'current', version };
    }
    offer = { token: randomUUID(), envelope, version: release.version, until: Date.now() + 1800000 };
    return { state: 'available', version: release.version, notes: release.notes, size: release.size, token: offer.token };
  }
  return {
    status,
    busy: () => !!job?.running || trial,
    receive(message) {
      if (message.type === 'activated') { trial = false; last = message.last ?? last; }
      if (message.type === 'progress' && message.id === job?.id) {
        job = { ...job, message: message.message, percent: message.percent, running: !message.failed };
      }
    },
    handlers: {
      clientStatus: status,
      clientCheck() {
        checking ??= inspect().finally(() => { checking = null; });
        return checking;
      },
      clientInstall({ token, confirm }) {
        if (!managed || trial || checking || job?.running || !offer || token !== offer.token ||
            confirm !== offer.version || offer.until <= Date.now()) throw Error('请重新检查软件更新并确认版本。');
        const id = randomUUID();
        const { envelope, version } = offer;
        offer = undefined;
        job = { running: true, id, version, message: '准备下载更新包', percent: 0 };
        try { submit({ type: 'install', id, envelope }); }
        catch (error) { job = undefined; throw error; }
        return job;
      },
    },
  };
}

export async function localUpdates() {
  const managed = process.env.INK_DESKTOP_SUPERVISED === '1' && !!process.send;
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const updates = updateService({
    // 即使是回滚到旧进程，也要等启动器完成交接后才能接受下一次安装。
    version, managed, trial: managed,
    last: managed ? await readRecord('.ink/client-updates/result.json') : undefined,
    submit: message => process.send(message),
  });
  if (managed) process.on('message', updates.receive);
  return updates;
}
