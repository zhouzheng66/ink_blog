import { local } from './src/lib/local-ports.mjs';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { rehypeReader } from './src/components/reader/markdown.mjs';

export default defineConfig({
  site: process.env.INK_SITE || local.blog.origin,
  output: 'static',
  cacheDir: './.astro/cache/',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  integrations: [sitemap({ filter: (path) => !path.endsWith('/404/') })],
  server: { host: '127.0.0.1', port: local.blog.port },
  vite: {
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
