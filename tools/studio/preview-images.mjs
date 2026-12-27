import { relative, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const postFile = /^src\/content\/posts\/[^/]+\/(.+)$/;
const imageFile = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;

// 刚保存时路由可能尚未注册，重建图片索引时预览端口也会短暂关闭。
export async function waitForPage(slug, request = fetch) {
  const signal = AbortSignal.timeout(10000);
  const url = 'http://127.0.0.1:4321/posts/' + slug + '/';
  while (!signal.aborted) {
    await delay(160);
    const response = await request(url, { signal }).catch(() => null);
    if (!response) continue;
    await response.body?.cancel();
    if (response.ok) return;
    if (response.status !== 404) break;
  }
  throw Error('文件已经保存，预览暂时无法加载。请核对图片与正文，稍后再试。');
}

// Astro 5 热更新会移除文章，但仍保留旧的图片导入。合并同一次移动产生的
// 删除事件，等内容索引写入后，只重启预览服务，让 Astro 按现有文章重建导入。
export const previewImages = {
  name: 'ink:preview-images',
  hooks: {
    'astro:server:setup'({ server, logger }) {
      let timer;
      server.watcher.on('unlink', (file) => {
        const path = relative(server.config.root, file).split(sep).join('/');
        const name = postFile.exec(path)?.[1];
        if (!name || (name !== 'index.md' && !imageFile.test(name))) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          server.restart().catch((error) => logger.error('重建预览图片索引失败：' + error.message));
        }, 700); // Astro 5 将内容索引的写入延迟了 500 ms。
      });
      server.httpServer?.once('close', () => clearTimeout(timer));
    },
  },
};
