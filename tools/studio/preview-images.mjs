import { local } from '../../src/lib/local-ports.mjs';
import { slugRule } from '../../src/lib/schema.mjs';
import { existsSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const postFile = /^src\/content\/posts\/(?!\.)[^/]+\/(.+)$/;
const imageFile = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;
let rebuild;
let restarting;

function restart(server, logger) {
  if (!restarting) {
    restarting = server.restart()
      .catch(error => logger.error('重建预览图片索引失败：' + error.message))
      .finally(() => { restarting = undefined; });
  }
}

// 刚保存时路由可能尚未注册，重建图片索引时预览端口也会短暂关闭。
export async function waitForPage(slug, request = fetch) {
  if (typeof slug !== 'string' || !slugRule.test(slug)) throw Error('无效的文章网址');
  const signal = AbortSignal.timeout(18000);
  const retryAt = Date.now() + 2000;
  let retried = false;
  const url = local.blog.origin + '/posts/' + slug + '/';
  while (!signal.aborted) {
    await delay(160);
    const response = await request(url, { signal }).catch(() => null);
    if (!response) continue;
    if (response.ok) {
      // 内容索引可能比图片索引先刷新，不能把未生成 src 的占位标签当作成功。
      const html = await response.text().catch(() => null);
      if (html !== null && !/<img\s[^>]*\b__astro_image_=/i.test(html)) return;
    } else {
      await response.body?.cancel();
      if (response.status !== 404 && response.status < 500) break;
    }
    // 文件监听偶尔会漏掉一次目录移动。只对确实存在的本机稿件尝试一次完整重建。
    if (!rebuild || !existsSync('src/content/posts/' + slug + '/index.md')) {
      if (response.status >= 500) break;
    } else if (!retried && Date.now() >= retryAt) {
      retried = true;
      rebuild();
    }
  }
  throw Error('文件已经保存，预览暂时无法加载。请核对图片与正文，稍后再试。');
}

// Astro 5 热更新会移除文章，但仍保留旧的图片导入。合并同一次移动产生的
// 删除事件，等内容索引写入后，只重启预览服务，让 Astro 按现有文章重建导入。
export const previewImages = {
  name: 'ink:preview-images',
  hooks: {
    'astro:server:setup'({ server, logger }) {
      const refresh = () => restart(server, logger);
      rebuild = refresh;
      let timer;
      const removed = new Set();
      server.watcher.on('all', (event, file) => {
        const path = relative(server.config.root, file).split(sep).join('/');
        // 首次启动时 Astro 5 可能在图片索引落盘前加载虚拟模块。它没有对应的
        // 文件依赖，索引更新时需通知 Vite 在下一次渲染时重新加载。
        if (path === '.astro/content-assets.mjs' && (event === 'change' || event === 'add')) {
          const graph = server.environments.ssr.moduleGraph;
          const cached = graph.getModuleById('\0astro:asset-imports');
          if (cached) graph.invalidateModule(cached);
        }
        if (event !== 'unlink') return;
        const name = postFile.exec(path)?.[1];
        if (!name || (name !== 'index.md' && !imageFile.test(name))) return;
        removed.add(file);
        clearTimeout(timer);
        timer = setTimeout(() => {
          // 原子保存会短暂移走旧文件。仅当文件确实被删除时才重启，避免打断首稿的图片请求。
          const missing = [...removed].some(path => !existsSync(path));
          removed.clear();
          if (!missing) return;
          refresh();
        }, 700); // Astro 5 将内容索引的写入延迟了 500 ms。
      });
      server.httpServer?.once('close', () => {
        clearTimeout(timer);
        if (rebuild === refresh) rebuild = undefined;
      });
    },
  },
};
