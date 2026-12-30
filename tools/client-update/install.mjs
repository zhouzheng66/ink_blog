import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { authenticate, downloadPackage, newer, pinnedKey } from './feed.mjs';
import { journalPath, readRecord, writeRecord } from './files.mjs';
import { unpack } from './package.mjs';
import { verifyHost } from './native.mjs';
import { recoverProgram, switchProgram } from './transaction.mjs';

// 下载、验签、解包期间保留旧服务。关闭旧进程后再备份和切换，避免 Windows 文件锁及并发写入。
export async function install(root, request, host, { key = pinnedKey, download = downloadPackage, platform } = {}) {
  const { id, envelope } = request;
  const base = await journalPath(root);
  const dir = join(base, id);
  const result = join(base, 'result.json');
  let stopped = false;
  let created = false;
  let percent = -1;
  function report(message, value, failed = false) {
    if (!failed && value === percent) return;
    percent = value;
    host.send({ type: 'progress', id, message, percent, failed });
  }
  try {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw Error('更新任务无效');
    const release = authenticate(envelope, await key(), platform);
    const { version } = await readRecord(join(root, 'package.json'));
    if (!newer(release.version, version)) throw Error('新版本已安装');
    await mkdir(dir, { mode: 0o700 });
    created = true;
    const file = await download(release, join(dir, 'package'),
      n => report('正在下载更新包', Math.floor(n * 0.65)));
    report('正在检查程序文件', 70);
    await unpack(file, join(dir, 'incoming'), release);
    await verifyHost(join(dir, 'incoming'), release.platform);
    await rm(file);
    report('正在备份用户数据并重启创作台', 80);
    await host.stop();
    stopped = true;
    const commit = await switchProgram(root, id, release);
    await host.start(true);
    await commit();
    host.send({ type: 'activated', last: await readRecord(result) });
  } catch (error) {
    console.error('软件更新失败', error);
    if (!stopped) {
      // 仅清理本次新建且尚未开始切换的目录，绝不删除备份或中断记录。
      if (created) await rm(dir, { recursive: true, force: true }).catch(console.error);
      report('下载或验证更新包失败，当前版本未改变。请重新检查更新。', 0, true);
      return;
    }
    await host.stop();
    const rolledBack = await recoverProgram(root);
    if (!rolledBack) {
      const { version } = await readRecord(join(root, 'package.json'));
      await writeRecord(result, { id, state: 'failed', version });
    }
    await host.start(false);
  }
}
