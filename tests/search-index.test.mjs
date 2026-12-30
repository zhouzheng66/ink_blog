import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { stageSite } from '../tools/release/stage.mjs';

const origin = 'https://reader.test';

async function build(t) {
  const work = await mkdtemp(join(tmpdir(), 'ink-search-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  await stageSite(work, []);
  for (const [slug, title, date] of [
    ['morning', '清晨', '2025-02-01'], ['evening', '傍晚', '2025-01-01'],
    ['future', '未来文章', '2999-01-01'], ['private', '私人草稿', '2025-03-01'],
  ]) {
    const folder = join(work, 'src/content/posts', slug);
    await mkdir(folder);
    await writeFile(join(folder, 'index.md'), [
      '---', 'title: ' + title, 'status: ' + (slug === 'private' ? 'draft' : 'published'),
      'publishedAt: "' + date + 'T12:00:00Z"', 'tags: [阅读]', 'category: 生活', '---', '',
      title + '的摘要', '', '无需加入索引的正文。',
    ].join('\n'));
  }
  await promisify(execFile)(process.execPath, [resolve('node_modules/astro/astro.js'), 'build'], {
    cwd: work,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', INK_SITE: origin, INK_VERSION: 'r123456789', NODE_ENV: 'production' },
  });
  return join(work, 'dist');
}

test('独立索引仅包含公开字段，普通文章不嵌入索引或版本号', async t => {
  const root = await build(t);
  const read = file => readFile(join(root, file), 'utf8');
  const index = JSON.parse(await read('search-index.txt'));
  assert.deepEqual(index.map(post => post.slug), ['morning', 'evening']);
  assert.deepEqual(index[0], {
    slug: 'morning', title: '清晨', summary: '清晨的摘要', tags: ['阅读'], category: '生活', date: '2025.02.01',
  });
  assert.match(await read('index.html'), /name="ink-version" content="r123456789"/);
  for (const file of ['posts/morning/index.html', 'archive/index.html', 'about/index.html', '404.html']) {
    assert.doesNotMatch(await read(file), /ink-version|data-articles=/);
  }
  assert.doesNotMatch(await read('posts/morning/index.html'), /傍晚的摘要/);

  await t.test('索引按需请求，失败后可以重试，搜索、收藏和随机阅读共用结果', async t => {
    const browser = await chromium.launch().catch(error => {
      if (!error.message.includes("Executable doesn't exist")) throw error;
      t.skip('未安装 Playwright Chromium');
    });
    if (!browser) return;
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    let requests = 0;
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/search-index.txt' && ++requests === 1) return route.fulfill({ status: 503 });
      const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      return route.fulfill({ path: join(root, file) });
    });
    await page.goto(origin);
    await page.locator('[data-save-post="morning"]').click();
    assert.equal(requests, 0);
    await page.keyboard.press('Control+k');
    await page.getByText(/暂时无法读取文章列表/).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-search-open]').click();
    await page.locator('#site-search input').fill('阅读 生活 傍晚');
    await page.getByText('找到 1 篇文章').waitFor();
    assert.equal(await page.locator('[data-matches] a').getAttribute('href'), '/posts/evening/');
    await page.keyboard.press('Escape');
    await page.locator('[data-saved-open]').click();
    await page.locator('#saved-posts li a[href="/posts/morning/"]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-shuffle]').click();
    await page.waitForURL(/\/posts\/(morning|evening)\/$/);
    assert.equal(requests, 2);
  });
});
