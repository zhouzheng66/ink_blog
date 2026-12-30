import { getImage } from 'astro:assets';
import { fromMarkdown } from 'mdast-util-from-markdown';
import type { Nodes } from 'mdast';
import type { posts } from './content';

type Post = Awaited<ReturnType<typeof posts>>[number];
const images = import.meta.glob<{ default: ImageMetadata }>(
  '/src/content/posts/*/**/*.{jpg,jpeg,png,webp,avif,JPG,JPEG,PNG,WEBP,AVIF}',
);

// 只选正文中实际插入的同目录图片。远程图片、代码示例和未引用附件不作封面。
async function sourceImage(post: Post) {
  const tree = fromMarkdown(post.entry.body || '');
  const references = new Map(tree.children
    .filter((node) => node.type === 'definition')
    .map((node) => [node.identifier, node.url]));

  function find(node: Nodes): string | undefined {
    const url = node.type === 'image' ? node.url
      : node.type === 'imageReference' ? references.get(node.identifier) : undefined;
    if (url && !/^(?:[a-z]+:|\/)/i.test(url)) {
      try {
        const relative = decodeURIComponent(url.split(/[?#]/)[0]).replace(/^\.\//, '');
        const path = '/src/content/posts/' + post.slug + '/' + relative;
        if (Object.hasOwn(images, path)) return path;
      } catch { /* 网址格式错误由发布检查报告。 */ }
    }
    if ('children' in node) {
      for (const child of node.children) {
        const result = find(child);
        if (result) return result;
      }
    }
  }

  const path = find(tree);
  if (!path) return;
  return (await images[path]()).default;
}

const sources = new WeakMap<Post, Promise<ImageMetadata | undefined>>();
function source(post: Post) {
  if (!sources.has(post)) sources.set(post, sourceImage(post));
  return sources.get(post)!;
}

export async function articleImage(post: Post, maxWidth = 880) {
  if (post.entry.reused) return maxWidth === 256 ? post.entry.reused.thumb : post.entry.reused.cover;
  const src = await source(post);
  if (!src) return;
  const width = Math.min(src.width, maxWidth);
  return (await getImage({ src, width, height: Math.round(width / 2), fit: 'cover', format: 'webp' })).src;
}

// 除缩略图和封面外，Astro 还会输出带指纹的原图。复用时一并保留。
export async function catalogCover(post: Post) {
  const original = post.entry.reused ? post.entry.reused.original : (await source(post))?.src;
  return { original, cover: await articleImage(post) };
}

const sampleArt: Record<string, string> = {
  'bookshelf': 'books.svg', 'pencil-notes': 'pencil.svg', 'river-sounds': 'ocean.webp', 'midnight': 'time.svg',
};
const scenes = [
  { art: 'write', tags: ['开发', '技术', '写作', '阅读'] },
  { art: 'walk', tags: ['户外', '旅行', '日常', '生活'] },
  { art: 'design', tags: ['设计', '产品'] },
];

// 优先按主题分配，最后填补无匹配的文章。同一行不会重复使用默认插画。
export async function homeCovers(latest: Post[]) {
  const covers = await Promise.all(latest.map(post => articleImage(post)));
  // 样稿使用配套插画，插入实际照片后自动优先使用照片。
  latest.forEach(({ slug }, i) => {
    if (!covers[i] && Object.hasOwn(sampleArt, slug)) covers[i] = '/paper/' + sampleArt[slug];
  });
  for (let start = 0; start < latest.length; start += 3) {
    const remaining = [...scenes];
    const row = latest.slice(start, start + 3);
    row.forEach((post, i) => {
      if (covers[start+i]) return;
      const match = remaining.findIndex(scene => post.tags.some(tag => scene.tags.includes(tag)));
      if (match !== -1) covers[start+i] = '/paper/' + remaining.splice(match, 1)[0].art + '.webp';
    });
    row.forEach((_, i) => {
      covers[start+i] ??= '/paper/' + remaining.shift()!.art + '.webp';
    });
  }
  return covers;
}
