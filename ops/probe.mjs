import { setTimeout as wait } from 'node:timers/promises';
import { digest } from '../tools/release/files.mjs';

export async function verifyDomain(target, previous, request = fetch) {
  const files = ['index.html', 'rss.xml', 'sitemap-index.xml'];
  if (target.files['search-index.txt']) files.push('search-index.txt');
  const before = new Map(previous?.articles.map((post) => [post.slug, post.hash]));
  const removed = new Set(before.keys());
  for (const post of target.articles) {
    removed.delete(post.slug);
    const path = 'posts/' + post.slug + '/index.html';
    // 相邻标题和顺序改变也会生成新的文章页。
    if (before.get(post.slug) !== post.hash || previous?.files?.[path]?.sha256 !== target.files[path].sha256)
      files.push(path);
  }
  for (const ext of [/\.css$/, /\.(?:webp|jpg|png|avif|svg)$/]) {
    const file = Object.keys(target.files).find((path) => path.startsWith('_astro/') && ext.test(path));
    if (file) files.push(file);
  }
  const paths = [
    ...files.map((file) => ({ url: '/' + file.replace(/index\.html$/, ''), sha256: target.files[file].sha256 })),
    ...[...removed].map((slug) => ({ url: '/posts/' + slug + '/' })),
  ];
  for (let attempt = 0; attempt < 3; attempt++) {
    const expires = AbortSignal.timeout(20_000);
    try {
      for (let i = 0; i < paths.length; i += 5) {
        await Promise.all(paths.slice(i, i + 5).map(async ({ url, sha256 }) => {
          const result = await request(target.origin + url, {
            redirect: 'error', headers: { 'cache-control': 'no-cache' }, signal: expires,
          });
          if (result.status !== (sha256 ? 200 : 404)) {
            await result.body?.cancel();
            throw new Error(`${url} 返回 HTTP ${result.status}`);
          }
          if (sha256 && digest(Buffer.from(await result.arrayBuffer())) !== sha256) {
            throw new Error(`${url} 对外响应与本次构建不一致`);
          }
          if (!sha256) await result.body?.cancel();
        }));
      }
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await wait(1000 * (attempt + 1));
    }
  }
}
