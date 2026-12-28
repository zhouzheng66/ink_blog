import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { previewImages, waitForPage } from '../tools/studio/preview-images.mjs';

test('预览等待索引重启和新路由注册，页面报错时直接提示', async () => {
  let calls = 0;
  await waitForPage('notes', async url => {
    assert.equal(url, 'http://127.0.0.1:4321/posts/notes/');
    calls++;
    if (calls === 1) throw new TypeError('fetch failed');
    if (calls === 2) return new Response('', { status: 404 });
    return new Response(calls === 3 ? '<img __astro_image_="...">' : '<img src="/_image">');
  });
  assert.equal(calls, 4);
  await assert.rejects(waitForPage('notes', async () => new Response('', { status: 500 })), /文件已经保存/);
});

test('冷启动后可预览新增配图，移走另一篇带图文章后仍可读取首页', async (t) => {
  process.env.ASTRO_TELEMETRY_DISABLED = '1';
  process.env.ASTRO_DISABLE_UPDATE_CHECK = 'true';
  const { dev } = await import('astro');
  await mkdir('.ink', { recursive: true });
  const root = await mkdtemp(resolve('.ink/preview-test-'));
  let app;
  t.after(async () => {
    await app?.stop();
    await rm(root, { recursive: true, force: true });
  });

  const posts = join(root, 'src/content/posts');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>';
  for (const slug of ['keep', 'remove']) {
    const dir = join(posts, slug);
    await mkdir(join(dir, 'images'), { recursive: true });
    await writeFile(join(dir, 'images/photo.svg'), svg);
    await writeFile(join(dir, 'index.md'), '![配图](./images/photo.svg)\n');
  }
  await writeFile(join(root, 'src/content.config.ts'), `
    import { defineCollection } from 'astro:content';
    import { glob } from 'astro/loaders';
    export const collections = {
      posts: defineCollection({ loader: glob({ base: './src/content/posts', pattern: '*/index.md' }) }),
    };
  `);
  await mkdir(join(root, 'src/pages'));
  await writeFile(join(root, 'src/pages/index.astro'), `---
import { getCollection, render } from 'astro:content';
const posts = await getCollection('posts');
const { Content } = await render(posts.find(post => post.id === 'keep'));
---
<h1>{posts.map(post => post.id).sort().join(',')}</h1><Content />`);

  const events = new EventEmitter();
  app = await dev({
    root, configFile: false, logLevel: 'silent', devToolbar: { enabled: false },
    server: { host: '127.0.0.1', port: 0 },
    integrations: [previewImages, {
      name: 'test:preview',
      hooks: { 'astro:server:start': ({ address }) => events.emit('ready', address) },
    }],
  });
  async function home({ port }) {
    const response = await fetch('http://127.0.0.1:' + port + '/');
    assert.equal(response.status, 200);
    return response.text();
  }
  let html = await home(app.address);
  assert.match(html, /<h1>keep,remove<\/h1>/);
  assert.match(html, /alt="配图"/);
  await writeFile(join(posts, 'keep/images/new.svg'), svg);
  await writeFile(join(posts, 'keep/index.md'), '新正文 ![新配图](./images/new.svg)\n');
  for (let i = 0; i < 50 && !html.includes('alt="新配图"'); i++) {
    await delay(150);
    html = await home(app.address);
  }
  assert.match(html, /新正文.*<img [^>]*alt="新配图"/);
  assert.match(html, /<img [^>]*src="[^"]+"/);
  const ready = once(events, 'ready', { signal: AbortSignal.timeout(10000) });
  // Windows 会锁定 Vite 正在监听的目录，改为移走其中的文件再清理空目录。
  await mkdir(join(root, 'moved/images'), { recursive: true });
  for (const file of ['index.md', 'images/photo.svg']) {
    await rename(join(posts, 'remove', file), join(root, 'moved', file));
  }
  await rm(join(posts, 'remove'), { recursive: true, maxRetries: 3 });
  const [address] = await ready;
  assert.match(await home(address), /<h1>keep<\/h1>/);
});
