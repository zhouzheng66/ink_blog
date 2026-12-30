import { readFileSync } from 'node:fs';
import { local } from './src/lib/local-ports.mjs';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { rehypeReader } from './src/components/reader/markdown.mjs';

const site = process.env.INK_SITE || local.blog.origin;
const customPages = process.env.INK_BUILD_CATALOG
  ? JSON.parse(readFileSync('.ink-reused.json', 'utf8')).map(({ id }) => new URL('/posts/' + id + '/', site).href)
  : [];

export default defineConfig({
  site,
  output: 'static',
  cacheDir: './.astro/cache/',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  integrations: [sitemap({ customPages, filter: (path) => !path.endsWith('/404/') })],
  server: { host: '127.0.0.1', port: local.blog.port },
  vite: {
    // 构建暂存区共用依赖，Vite 的写入缓存必须按目录隔离。
    cacheDir: './.astro/vite',
    server: {
      strictPort: true,
      watch: { ignored: ['**/.ink/**', '**/tools/**', '**/docs/**'] },
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.ink/**', '**/tools/**'] },
    },
  },
  markdown: {
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' } },
    rehypePlugins: [rehypeReader],
  },
});
