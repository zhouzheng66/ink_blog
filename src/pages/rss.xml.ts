import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { posts } from '../lib/content';
import { site } from '../config/site';

export const GET: APIRoute = async ({site: origin}) => rss({
  title:site.name, description:site.bio, site:origin!,
  items:(await posts()).filter(p => p.visible).slice(0,20).map(p => ({
    title:p.title, description:p.summary, pubDate:p.publishedAt, link:'/posts/'+p.slug+'/'
  })),
  customData:'<language>zh-CN</language>'
});
