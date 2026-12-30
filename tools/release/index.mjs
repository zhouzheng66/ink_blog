import { cp, mkdir, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { readJson, snapshotFiles, verifyFiles, writeJson } from './files.mjs';
import { createStore, newId, validateId } from './store.mjs';

// 构建器只在本地按需加载。服务器发布和回滚无需安装 Astro。
async function buildSite(...args) {
  return (await import('./build-site.mjs')).buildSite(...args);
}

function samePosts(before, after) {
  if (before.length !== after.length) return false;
  return before.every((post, index) => {
    const next = after[index];
    return post.revision ? post.slug === next.slug && post.revision === next.revision && post.visible === next.visible
      : JSON.stringify(post) === JSON.stringify(next);
  });
}

const label = ({ slug, title }) => ({ slug, title });
function diff(previous, next) {
  const before = new Map(previous?.articles.map((item) => [item.slug, item]));
  const after = new Map(next.articles.map((item) => [item.slug, item]));
  const added = next.articles.filter((item) => !before.has(item.slug)).map(label);
  const removed = (previous?.articles ?? []).filter((item) => !after.has(item.slug)).map(label);
  const updated = next.articles.filter((item) => before.has(item.slug) && before.get(item.slug).hash !== item.hash).map(label);
  const siteChanged = previous?.templateHash !== next.templateHash ||
    (!added.length && !updated.length && !removed.length && previous?.pagesHash !== next.pagesHash);
  return { added, updated, removed, siteChanged };
}

function plan(previous, next) {
  const { id, skipped, warnings, files } = next;
  return { id, base: previous?.id ?? null, changes: diff(previous, next), skipped, warnings,
    nextCount: next.articles.length, files: Object.keys(files).length };
}

async function cleanupCandidates(root) {
  const dir = join(root, 'candidates');
  const expires = Date.now() - 48 * 3600 * 1000;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^r[0-9a-z]{8,24}$/.test(entry.name)) continue;
    const path = join(dir, entry.name);
    if ((await stat(path)).mtimeMs < expires) await rm(path, { recursive: true, force: true });
  }
}

export function createPublisher({
  root,
  origin,
  readPosts = async () => (await import('../content.mjs')).readPosts(),
  build = buildSite,
  verifyLive,
  prepareCandidate,
  readBaseline,
  confirmationHost = new URL(origin).hostname,
}) {
  const store = createStore(root);

  async function active() {
    const id = await store.activeId();
    return id ? store.metadata(id) : null;
  }

  async function check() {
    // 只有作者电脑需要 HTML 和 XML 解析依赖。服务器只接收已校验的清单和静态站点。
    const { validateSite } = await import('./validate.mjs');
    const id = newId();
    const previous = await (readBaseline || active)();
    const folder = store.candidate(id);
    const site = join(folder, 'site');
    await mkdir(folder, { recursive: true });
    try {
      const posts = await readPosts();
      const built = await build(site, id, origin, { root, posts });
      if (!samePosts(posts, await readPosts())) {
        throw new Error('检查期间文章有变化，请重新检查后再发布');
      }
      const files = await snapshotFiles(site);
      const details = await validateSite({ root: site, origin, id, files, posts, pageCache: built?.pages });
      const skipped = posts.filter((item) => !item.visible).length;
      const data = { id, base: previous?.id ?? null, origin, ...details, skipped, files };
      await writeJson(join(folder, 'manifest.json'), data);
      if (built?.commit) {
        try { await built.commit(files); }
        catch { details.warnings.push('本机未能保存构建缓存，下次检查可能需要重建。'); }
      }
      await cleanupCandidates(root).catch(() => {});
      // 核对结果必须使用同一批输入。草稿标题只返回给本机创作台，不进入上传目录。
      const localPosts = posts.map(({ slug, title, status, visible }) => ({ slug, title, status, visible }));
      return { ...plan(previous, data), localPosts, build: built?.stats };
    } catch (error) {
      await rm(folder, { recursive: true, force: true });
      throw error;
    }
  }

  async function planRestore(id) {
    const [previous, next] = await Promise.all([active(), store.metadata(id)]);
    return plan(previous, next);
  }

  async function verifyCurrent(target, last) {
    if (await store.activeId() !== target.id) throw new Error('当前站点版本号校验失败');
    await verifyFiles(await realpath(store.current), target.files);
    if (verifyLive) await verifyLive(target, last);
  }

  async function install({ id, base, confirmCount, confirmHost }, restoring) {
    validateId(id);
    return store.withLock(async () => {
      const previous = await active();
      const stale = '当前版本已经变化，请重新检查后再操作';
      if ((previous?.id ?? null) !== base) throw new Error(stale);
      const incoming = store.candidate(id);
      const next = restoring ? await store.metadata(id) : await readJson(join(incoming, 'manifest.json'));
      if (!restoring && next.base !== base) throw new Error(stale);
      if (next.id !== id || next.origin !== origin) throw new Error('版本号或目标站点不一致');
      const changes = diff(previous, next);
      const count = changes.removed.length;
      if (count && confirmCount !== count) throw new Error(`请确认下线篇数为 ${count}`);
      if (count && !next.articles.length && confirmHost !== confirmationHost) throw new Error('清空所有文章前需输入 ' + confirmationHost);
      if (!restoring && !changes.siteChanged && !changes.added.length && !changes.updated.length && !count) {
        return store.status();
      }
      if (id === previous?.id) return store.status();

      const dest = store.release(id);
      if (!restoring) {
        await mkdir(dirname(dirname(dest)), { recursive: true });
        await mkdir(dirname(dest));
      }
      let switched = false;
      try {
        if (!restoring) {
          const source = join(incoming, 'site');
          await prepareCandidate?.({ source, next, previous });
          await verifyFiles(source, next.files);
          // 远端已在独立目录补齐整站，直接移动可省去第二次复制。本机的候选仍供预览和缓存使用。
          if (prepareCandidate) await rename(source, dest);
          else await cp(source, dest, { recursive: true, force: false, errorOnExist: true });
        }
        await verifyFiles(dest, next.files);
        await store.shareAssets(next);
        await store.activate(id);
        switched = true;
        await verifyCurrent(next, previous);
        if (!restoring) await store.save({ ...next, createdAt: new Date().toISOString(), changes });
      } catch (error) {
        if (switched) {
          try {
            await store.activate(previous?.id);
            if (previous) await verifyCurrent(previous, next);
          } catch (restoreError) {
            throw new Error(`站点状态待核实。发布遇到 ${error.message}，恢复遇到 ${restoreError.message}`);
          }
        }
        if (!restoring) await rm(dirname(dest), { recursive: true, force: true });
        const outcome = previous ? `当前保留 ${previous.id}` : '尚未发布任何版本';
        throw new Error(`${error.message}。\n${outcome}`);
      }
      // 清理历史文件失败不应将成功的切换误报为失败。
      await store.prune(previous?.id).catch((error) => console.warn('历史版本清理失败', error.message));
      if (!restoring) await cleanupCandidates(root).catch((error) => console.warn('旧候选清理失败', error.message));
      return store.status();
    });
  }

  return {
    check, planRestore, status: store.status,
    publish: (request) => install(request, false),
    restore: (request) => install(request, true),
  };
}
