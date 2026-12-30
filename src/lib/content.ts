import { loadEntries } from './post-entries';
import { visibleAt } from './schema.mjs';
import { site } from '../config/site';

const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: site.timeZone });
export function formatDate(date: Date) {
  return formatter.format(date).replaceAll('-', '.');
}

function plain(markdown: string) {
  return markdown
    .replace(/^```[^]*?^```/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*~`_]/g, '');
}

function readingInfo(markdown: string, summary?: string) {
  const text = plain(markdown);
  if (!summary) {
    const first = text.split(/\n\s*\n/).map(p => p.trim()).find(p => p && !/^[#>|-]/.test(p));
    summary = Array.from(first || '').slice(0, 100).join('');
  }
  const chinese = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = text.match(/[A-Za-z0-9]+/g)?.length ?? 0;
  return { summary, minutes: Math.max(1, Math.ceil(chinese / 400 + words / 200)) };
}

// 生产构建中的各个路由共用一次排序和摘要计算。开发预览随改动及发布时间实时更新。
let building: ReturnType<typeof collectPosts> | undefined;
export function posts() {
  if (import.meta.env.DEV) return collectPosts();
  return building ??= collectPosts();
}

async function collectPosts() {
  const time = Number(import.meta.env.INK_BUILD_TIME || Date.now());
  return (await loadEntries())
    .map((entry) => {
      const data = entry.data;
      const { summary, minutes } = entry.reused ?? readingInfo(entry.body ?? '', data.summary);
      return {
        ...data,
        entry,
        slug: entry.id,
        summary,
        minutes,
        publishedAt: new Date(data.publishedAt || 0),
        updatedAt: data.updatedAt ? new Date(data.updatedAt) : undefined,
        visible: visibleAt(data, time),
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
