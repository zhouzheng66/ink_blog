import { constants, copyFile, lstat, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readJson, snapshotFiles } from '../tools/release/files.mjs';
import { unchanged } from './reuse.mjs';
import { copyArgs } from './transport.mjs';

export async function readCandidate(folder) {
  if (!(await lstat(folder)).isDirectory()) throw Error('候选目录无效');
  const entries = await readdir(folder, { withFileTypes: true });
  if (entries.length !== 2 || !entries.some(item => item.name === 'manifest.json' && item.isFile()) ||
      !entries.some(item => item.name === 'site' && item.isDirectory())) throw Error('候选目录内容异常，请重新检查');
  const data = await readJson(join(folder, 'manifest.json'));
  if (!isDeepStrictEqual(await snapshotFiles(join(folder, 'site')), data.files))
    throw Error('候选文件已变化，请重新检查');
  return data;
}

// 远端只提供比较依据。所有待上传的路径均来自本地已核验的候选，不使用远端返回的文件名。
async function stageChanges(folder, stage, files, previous) {
  await copyFile(join(folder, 'manifest.json'), join(stage, 'manifest.json'));
  await mkdir(join(stage, 'site'));
  for (const [name, meta] of Object.entries(files)) {
    if (unchanged(previous, name, meta)) continue;
    const target = join(stage, 'site', name);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(folder, 'site', name), target, constants.COPYFILE_FICLONE);
  }
}

export async function uploadCandidate(execute, { host, dir, folder, data, prepared }) {
  const { id, base, files } = data;
  const destination = host + ':' + dir + '/candidates/' + id + '/';
  const send = (source, flags = []) => execute('rsync',
    [...copyArgs, ...flags, source + '/', destination], { timeout: 300_000 });
  if (prepared?.id !== id) throw Error('服务器返回的候选版本不一致，请重新检查');
  if (!base || prepared.incremental !== 1) {
    // 旧服务端只认完整候选。rsync 在接收端按校验值复用上一版，Windows 的 SCP 仍上传完整目录。
    const flags = base ? ['--checksum', '--copy-dest=' + dir + '/releases/' + base] : [];
    await send(folder, flags);
    return false;
  }
  if (prepared.base !== base || !prepared.files || typeof prepared.files !== 'object' || Array.isArray(prepared.files))
    throw Error('服务器返回的基线版本无效，请重新检查');
  const stage = await mkdtemp(join(dirname(folder), '.upload-'));
  try {
    await stageChanges(folder, stage, files, prepared.files);
    await send(stage);
    return true;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
