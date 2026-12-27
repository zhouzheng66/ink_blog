import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { previewImages, waitForPage } from '../tools/studio/preview-images.mjs';

test('预览等待索引重启和新路由注册，页面报错时直接提示', async () => {
  let calls = 0;
  await waitForPage('notes', async url => {
    assert.equal(url, 'http://127.0.0.1:4321/posts/notes/');
    calls++;
    if (calls === 1) throw new TypeError('fetch failed');
    return new Response('', { status: calls === 2 ? 404 : 200 });
  });
  assert.equal(calls, 3);
  await assert.rejects(waitForPage('notes', async () => new Response('', { status: 500 })), /文件已经保存/);
});

test('预览时移走带图文章，首页仍可读取其余文章', async (t) => {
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
  for (const slug of ['keep', 'remove']) {
    const dir = join(posts, slug);
    await mkdir(join(dir, 'images'), { recursive: true });
    await writeFile(join(dir, 'images/photo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>');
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
import { getCollection } from 'astro:content';
const posts = await getCollection('posts');
---
<h1>{posts.map(post => post.id).sort().join(',')}</h1>`);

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
  assert.match(await home(app.address), /<h1>keep,remove<\/h1>/);
  const ready = once(events, 'ready', { signal: AbortSignal.timeout(10000) });
  await rename(join(posts, 'remove'), join(root, 'moved'));
  const [address] = await ready;
  assert.match(await home(address), /<h1>keep<\/h1>/);
});
