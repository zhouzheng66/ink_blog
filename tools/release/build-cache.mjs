import { lstat, mkdir, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { digest, readJson, writeJson } from './files.mjs';
import { validateId } from './store.mjs';
import { imageReferences, inspectImages } from './stage.mjs';

const hash = value => digest(JSON.stringify(value));
const neighbor = post => post && [post.slug, post.title];

// 以实际暂存的模板和公共资源为准。改版、换域名、依赖升级或页脚年份变化时全量构建。
async function templateKey(work, origin) {
  const inputs = [1, origin, process.version, process.platform, new Date().getFullYear()];
  // 相册只影响首页和照片文件。相册变动时仍可复用文章，但不能直接复用整站。
  const photos = [];
  const albumDir = join('src', 'content', 'album');
  async function walk(dir) {
    for (const name of (await readdir(join(work, dir))).sort()) {
      if (!dir && name === 'node_modules') continue;
      const path = join(dir, name);
      const file = join(work, path);
      if ((await lstat(file)).isDirectory()) await walk(path);
      else (dir === albumDir ? photos : inputs).push([path, digest(await readFile(file))]);
    }
  }
  await walk('');
  const lock = await readFile('package-lock.json').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  return { template: hash([inputs, lock && digest(lock)]), album: hash(photos) };
}

async function load(file, template) {
  try {
    const { data, checksum } = await readJson(file);
    if (data.template !== template || checksum !== hash(data)) return;
    validateId(data.id);
    return data;
  } catch { /* 缓存丢失或损坏不影响重新构建。 */ }
}

async function dependencies(posts, cached) {
  const rows = [];
  for (const [i, post] of posts.entries()) {
    const { slug, revision } = post;
    const before = cached.get(slug);
    const refs = before && before.revision === revision ? before.images : imageReferences(post);
    const images = await inspectImages(slug, refs);
    const key = hash([revision, images, neighbor(posts[i-1]), neighbor(posts[i+1])]);
    rows.push({ slug, revision, images, key });
  }
  return rows;
}

// 只读取上一份通过验证的候选，不修改旧文件。失败时丢弃整批复用结果。
async function restoreFiles(source, dest, files, paths) {
  const root = await realpath(source);
  for (const path of paths) {
    if (!files[path] || /[\\:\x00-\x1f]/.test(path) || path.split('/').some(part => !part || part.startsWith('.')))
      throw Error('无效的构建缓存路径');
    const from = join(root, path);
    if (await realpath(from) !== from || !(await lstat(from)).isFile()) throw Error('缓存文件异常');
    const bytes = await readFile(from);
    if (digest(bytes) !== files[path].sha256) throw Error('缓存文件有变化');
    const to = join(dest, path);
    await mkdir(dirname(to), { recursive: true });
    await writeFile(to, bytes, { flag: 'wx' });
  }
}

async function restore(root, cache, rows, dest, id, album) {
  if (!cache) return {};
  const prior = new Map(cache.rows.map(row => [row.slug, row]));
  const hits = rows.filter(row => prior.get(row.slug)?.key === row.key).map(row => prior.get(row.slug));
  const unchanged = cache.album === album && hits.length === rows.length && rows.length === cache.rows.length;
  try {
    const source = join(root, 'candidates', cache.id, 'site');
    const paths = unchanged ? Object.keys(cache.files)
      : new Set(hits.flatMap(row => ['posts/' + row.slug + '/index.html', ...row.validation.assets]));
    await restoreFiles(source, dest, cache.files, paths);
    if (unchanged) {
      const home = join(dest, 'index.html');
      const html = await readFile(home, 'utf8');
      const marker = 'name="ink-version" content="' + cache.id + '"';
      if (!html.includes(marker)) throw Error('缺少版本标记');
      await writeFile(home, html.replace(marker, 'name="ink-version" content="' + id + '"'));
    }
    return { hits, unchanged };
  } catch {
    await rm(dest, { recursive: true, force: true });
    return {};
  }
}

export async function planBuild({ work, root, origin, posts, id }) {
  const { template, album } = await templateKey(work, origin);
  const file = resolve(root, 'build-cache.json');
  const cache = await load(file, template);
  const rows = await dependencies(posts, new Map(cache?.rows.map(row => [row.slug, row])));
  const dest = join(work, '.reused');
  const { hits = [], unchanged = false } = await restore(root, cache, rows, dest, id, album);
  const pages = new Map(hits.map(row => [row.slug, row.validation]));
  const reused = hits.map(row => row.entry);
  const stats = { rendered: posts.length - hits.length, reused: hits.length };

  async function verifyInputs() {
    for (const { slug, images } of rows) {
      if (images.length && hash(await inspectImages(slug, images)) !== hash(images))
        throw Error('检查期间图片有变化，请重新检查后再发布');
    }
  }

  function commit(entries, files) {
    const catalog = new Map(entries.map(entry => [entry.id, entry]));
    const data = { id, template, album, files, rows: rows.map(row => {
      const entry = catalog.get(row.slug);
      const validation = pages.get(row.slug);
      const { thumb, cover, original } = entry.reused;
      const paths = [thumb, cover, original].filter(url => url?.startsWith('/_astro/'))
        .map(url => decodeURIComponent(url.slice(1))).filter(path => Object.hasOwn(files, path));
      const assets = [...new Set([...validation.assets, ...paths])];
      return { ...row, entry, validation: { ...validation, assets } };
    }) };
    return writeJson(file, { data, checksum: hash(data) });
  }

  return { dest, rows, pages, unchanged, reused, stats, verifyInputs, commit };
}
