import type { APIRoute } from 'astro';
export const GET: APIRoute = ({site}) => new Response(
  'User-agent: *\n' + (site?.protocol === 'https:' ? 'Allow: /\nSitemap: ' + site.href + 'sitemap-index.xml' : 'Disallow: /') + '\n'
);
