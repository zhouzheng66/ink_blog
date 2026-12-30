import { mkdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { directory, info, journalPath, move, readRecord, writeRecord } from './files.mjs';
import { slots, validateTree } from './package.mjs';
import { snapshot } from './backup.mjs';
import { newer } from './feed.mjs';

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const pending = base => join(base, 'pending.json');
const outcome = base => join(base, 'result.json');

async function checkParents(dir) {
  for (const path of ['src', 'tools']) await directory(join(dir, path));
}

// 先记录切换意图，随后才移动程序。中断后根据旧文件、待安装文件实际位置恢复，
// 无需相信一条可能尚未来得及落盘的“上一步已完成”记录。
export async function switchProgram(root, id, release) {
  const base = await journalPath(root);
  if (!uuid.test(id) || await info(pending(base))) throw Error('有待恢复的更新，请重新启动。');
  const dir = await directory(join(base, id));
  const incoming = await directory(join(dir, 'incoming'));
  const previous = join(dir, 'previous');
  await checkParents(root);
  await checkParents(incoming);
  await validateTree(incoming, release);
  const { version } = await readRecord(join(root, 'package.json'));
  if (!newer(release.version, version)) throw Error('更新版本已过期');
  const present = [];
  for (const path of slots) {
    const old = await info(join(root, path));
    if (!old && path === 'engine') continue;
    if (!old || old.isSymbolicLink()) throw Error('程序目录异常，未切换版本。');
    present.push(path);
  }
  await snapshot(root, join(dir, 'backup'));
  await mkdir(previous);
  for (const folder of ['src', 'tools']) await mkdir(join(previous, folder));
  const record = { id, version, next: release.version, present };
  await writeRecord(pending(base), record);
  for (const path of slots) {
    const live = join(root, path);
    if (present.includes(path)) await move(live, join(previous, path));
    await move(join(incoming, path), live);
  }
  await validateTree(root, release);
  return async () => {
    await writeRecord(outcome(base), { id, state: 'updated', version: release.version, previous: version });
    await unlink(pending(base));
  };
}

export async function recoverProgram(root) {
  const base = await journalPath(root);
  const record = await readRecord(pending(base));
  if (!record) return false;
  const { id, version, next, present } = record;
  if (!uuid.test(id) || !newer(next, version) || !Array.isArray(present) ||
      slots.some(path => path !== 'engine' && !present.includes(path))) throw Error('更新记录异常，已保留备份。');
  const dir = await directory(join(base, id));
  const previous = await directory(join(dir, 'previous'));
  const incoming = await directory(join(dir, 'incoming'));
  for (const path of [root, previous, incoming]) await checkParents(path);
  for (const path of [...slots].reverse()) {
    const old = join(previous, path), live = join(root, path), staged = join(incoming, path);
    if (await info(old)) {
      if (await info(live)) {
        if (await info(staged)) throw Error('检测到外部文件冲突，已保留两个版本。');
        await move(live, staged);
      }
      await move(old, live);
    } else if (!present.includes(path) && !await info(staged) && await info(live)) {
      await move(live, staged);
    } else if (present.includes(path) && !await info(live)) throw Error('旧版程序文件缺失，已保留备份。');
  }
  if ((await readRecord(join(root, 'package.json')))?.version !== version) throw Error('无法确认已恢复的程序版本');
  await writeRecord(outcome(base), { id, state: 'rolled-back', version, failed: next });
  await unlink(pending(base));
  return true;
}
