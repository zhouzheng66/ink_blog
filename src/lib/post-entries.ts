import { getCollection, type CollectionEntry } from 'astro:content';
import { readFile, writeFile } from 'node:fs/promises';

type Preview = { summary: string; minutes: number; cover?: string; thumb?: string; original?: string };
type Entry = CollectionEntry<'posts'> & { reused?: Preview };

// 构建目录只暂存需要渲染的 Markdown。其他条目只参与排序、导航和列表。
export async function loadEntries(): Promise<Entry[]> {
  const entries = await getCollection('posts');
  if (!process.env.INK_BUILD_CATALOG) return entries;
  const reused: Entry[] = JSON.parse(await readFile('.ink-reused.json', 'utf8'));
  return [...entries, ...reused];
}

type Article = { entry: Entry; summary: string; minutes: number; slug: string };

// 暂存目录的私有文件，不在 dist 里。保留 Astro 计算出的摘要、阅读时长和两种封面。
export async function saveCatalog<T extends Article>(
  posts: T[], thumbnails: Map<string, string | undefined>, cover: (p: T) => Promise<Pick<Preview, 'cover' | 'original'>>,
) {
  if (!process.env.INK_BUILD_CATALOG) return;
  const entries = await Promise.all(posts.map(async post => ({
    id: post.slug, collection: 'posts', data: post.entry.data,
    reused: { summary: post.summary, minutes: post.minutes,
      thumb: thumbnails.get(post.slug), ...await cover(post) },
  })));
  await writeFile('.ink-catalog.json', JSON.stringify(entries));
}
