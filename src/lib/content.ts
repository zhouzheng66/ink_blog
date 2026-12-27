import { getCollection } from 'astro:content';
import { visibleAt } from './schema.mjs';
import { site } from '../config/site';

export function formatDate(date: Date) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: site.timeZone }).format(date).replaceAll('-', '.');
}

function plain(markdown: string) {
  return markdown
    .replace(/^```[^]*?^```/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*~`_]/g, '');
}

export async function posts() {
  const time = Number(import.meta.env.INK_BUILD_TIME || Date.now());
  return (await getCollection('posts'))
    .map((entry) => {
      const data = entry.data;
      const text = plain(entry.body ?? '');
      const summary = text
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .find((p) => p && !/^[#>|-]/.test(p));
      const chinese = text.match(/\p{Script=Han}/gu)?.length ?? 0;
      const words = text.match(/[A-Za-z0-9]+/g)?.length ?? 0;
      return {
        ...data,
        entry,
        slug: entry.id,
        summary:
          data.summary ||
          Array.from(summary || '')
            .slice(0, 100)
            .join(''),
        publishedAt: new Date(data.publishedAt || 0),
        updatedAt: data.updatedAt ? new Date(data.updatedAt) : undefined,
        visible: visibleAt(data, time),
        minutes: Math.max(1, Math.ceil(chinese / 400 + words / 200)),
      };
    })
    .filter((p) => p.visible || import.meta.env.DEV)
    .sort(
      (a, b) =>
        Number(b.visible) - Number(a.visible) ||
        +b.publishedAt - +a.publishedAt ||
        a.slug.localeCompare(b.slug),
    );
}
