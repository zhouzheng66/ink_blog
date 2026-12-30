import { randomBytes } from 'node:crypto';
import { copyFile, lstat, mkdir, readFile, readlink, readdir, rename, rm, symlink, utimes } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { digest, readJson, writeJson } from './files.mjs';

export function newId() {
  return 'r' + Date.now().toString(36) + randomBytes(4).toString('hex');
}

export function validateId(id) {
  if (typeof id !== 'string' || !/^r[0-9a-z]{8,24}$/.test(id)) throw new Error('版本号无效');
  return id;
}

export function createStore(root) {
  root = resolve(root);
  const current = join(root, 'current');
  const state = join(root, 'state');
  const candidate = (id) => join(root, 'candidates', validateId(id));
  const release = (id) => join(root, 'releases', validateId(id), 'site');
  const manifest = (id) => join(state, validateId(id) + '.json');

  async function activeId() {
    let link;
    try {
      link = await readlink(current);
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    const id = basename(dirname(link));
    if (resolve(root, link) !== release(id)) throw new Error('当前版本链接异常，已停止发布');
    return id;
  }

  async function activate(id) {
    if (!id) return rm(current, { force: true });
    const tmp = join(root, 'next-' + newId());
    try {
      await symlink(join('releases', validateId(id), 'site'), tmp);
      await rename(tmp, current);
    } finally {
      await rm(tmp, { force: true });
    }
  }

  async function withLock(fn) {
    const lock = join(state, 'publishing.lock');
    await mkdir(state, { recursive: true });
    try {
      await mkdir(lock);
    } catch (error) {
      if (error.code === 'EEXIST') throw new Error('另一次发布正在运行，请稍后刷新版本信息');
      throw error;
    }
    try {
      return await fn();
    } finally {
      await rm(lock, { recursive: true, force: true });
    }
  }

  async function metadata(id) {
    const data = await readJson(manifest(id));
    if (data.id !== id) throw new Error('版本记录与版本号不一致');
    return data;
  }

  async function list() {
    const entries = await readdir(state).catch((err) => {
      if (err.code !== 'ENOENT') throw err;
      return [];
    });
    const ids = entries.filter((name) => /^r[0-9a-z]{8,24}\.json$/.test(name)).map((name) => name.slice(0, -5));
    const manifests = await Promise.all(ids.map(metadata));
    return manifests.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async function status() {
    const current = await activeId();
    const versions = (await list()).map(({ id, createdAt, articles, changes }) =>
      ({ id, createdAt, posts: articles.length, changes }));
    return { current, versions };
  }

  // 缓存指纹资源。回到旧版本时，拒绝将相同文件名悄悄映射为不同字节。
  const assets = join(root, 'assets');
  async function shareAssets({ id, files }) {
    for (const [file, meta] of Object.entries(files)) {
      if (!file.startsWith('_astro/')) continue;
      const dest = join(assets, file.slice(7));
      await mkdir(dirname(dest), { recursive: true });
      const existing = await readFile(dest).catch((err) => {
        if (err.code !== 'ENOENT') throw err;
      });
      if (existing && digest(existing) !== meta.sha256) throw new Error(`静态资源指纹冲突 ${file}`);
      if (existing) {
        await utimes(dest, new Date(), new Date());
      } else {
        const tmp = dest + '.' + newId();
        try {
          await copyFile(join(release(id), file), tmp);
          await rename(tmp, dest);
        } finally {
          await rm(tmp, { force: true });
        }
      }
    }
  }

  async function prune(previous) {
    const keep = new Set([previous, await activeId()].filter(Boolean));
    const used = new Set();
    for (const item of await list()) {
      if (keep.has(item.id) || keep.size < 5) {
        keep.add(item.id);
        for (const path of Object.keys(item.files)) used.add(path);
      } else {
        await rm(manifest(item.id), { force: true });
        await rm(dirname(release(item.id)), { recursive: true, force: true });
      }
    }
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const entries = await readdir(assets, { recursive: true, withFileTypes: true }).catch((err) => {
      if (err.code !== 'ENOENT') throw err;
      return [];
    });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const path = join(entry.parentPath, entry.name);
      const key = '_astro/' + path.slice(assets.length + 1).split(sep).join('/');
      if (!used.has(key) && (await lstat(path)).mtimeMs < weekAgo) await rm(path);
    }
  }

  return { current, candidate, release, activeId, activate, withLock, metadata, status, prune, shareAssets,
    save: (data) => writeJson(manifest(data.id), data) };
}
