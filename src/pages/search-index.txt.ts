import type { APIRoute } from 'astro';
import { formatDate, posts } from '../lib/content';
import type { SearchPost } from '../scripts/search-index';

// 旧版服务器的公开文件白名单包含 txt，不允许任意 JSON 文件。仅导出公开检索字段。
export const GET: APIRoute = async () => {
  const index: SearchPost[] = (await posts())
    .filter(post => post.visible)
    .map(({ title, slug, summary, tags, category, publishedAt }) => ({
      title, slug, summary, tags, category, date: formatDate(publishedAt),
    }));
  return Response.json(index);
};
