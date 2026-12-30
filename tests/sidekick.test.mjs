import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { chromium } from 'playwright';
import { stageSite } from '../tools/release/stage.mjs';

// 使用生产模板、样式和脚本，临时站只含三篇无图稿件，不依赖作者的文章或旧 dist。
async function articleSite(t) {
  const work = await mkdtemp(join(tmpdir(), 'ink-sidekick-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  await stageSite(work, []);
  for (const n of [1, 2, 3]) {
    const dir = join(work, 'src/content/posts/article-' + n);
    await mkdir(dir);
    await writeFile(join(dir, 'index.md'), [
      '---', 'title: 滚动测试第 ' + n + ' 篇', 'status: published',
      'publishedAt: "2025-01-0' + n + 'T10:00:00Z"', '---', '', '示例段落。\n\n'.repeat(40),
    ].join('\n'));
  }
  await promisify(execFile)(process.execPath, [resolve('node_modules/astro/astro.js'), 'build'], {
    cwd: work,
    env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', INK_SITE: 'https://reader.test', NODE_ENV: 'production' },
  });
  return join(work, 'dist');
}

async function openArticle(t, browser, site, viewport) {
  const page = await browser.newPage({
    viewport, isMobile: true, hasTouch: true,
    reducedMotion: viewport.width === 360 ? 'reduce' : 'no-preference',
  });
  t.after(() => page.close());
  page.setDefaultTimeout(6000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://reader.test') return route.abort();
    const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    return route.fulfill({ path: join(site, file) });
  });
  await page.goto('https://reader.test/posts/article-2/');
  await page.locator('[data-copy-article]').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    // 拦截链接跳转和系统剪贴板写入，保留浏览器真正派发的点击及应用处理逻辑。
    navigator.clipboard.writeText = async value => { window.copied = value; };
    document.addEventListener('click', event => {
      window.tapped = event.isTrusted && event.target.closest('a, button');
      if (window.tapped?.matches('a')) event.preventDefault();
    }, true);
  });
  return page;
}

// 不能用 locator.tap() 自动滚动或重试到另一位置，直接在目标坐标点按。
async function tapControl(page, selector, nearRight = false) {
  const target = page.locator(selector);
  await page.waitForFunction(([selector, nearRight]) => {
    const control = document.querySelector(selector);
    const rect = control.getBoundingClientRect();
    const x = nearRight ? rect.right - 30 : rect.left + rect.width / 2;
    return control.contains(document.elementFromPoint(x, rect.top + rect.height / 2))
      && !document.querySelector('.sidekick').getAnimations().length;
  }, [selector, nearRight]);
  const box = await target.boundingBox();
  await page.evaluate(() => { window.tapped = null; });
  await page.touchscreen.tap(box.x + (nearRight ? box.width - 30 : box.width / 2), box.y + box.height / 2);
  assert.ok(await target.evaluate(el => el === window.tapped), selector + ' 点按被拦截');
}

async function nearBottom(page, selector, gap) {
  await page.locator(selector).evaluate((control, gap) => {
    const rect = control.getBoundingClientRect();
    scrollBy({ top: rect.top + rect.height / 2 - innerHeight + gap, behavior: 'instant' });
  }, gap);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}

test('随行人物避让手机端文末控件', async t => {
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    t.skip('未安装 Playwright Chromium');
  });
  if (!browser) return;
  t.after(() => browser.close());
  const site = await articleSite(t);
  for (const viewport of [{ width: 360, height: 800 }, { width: 390, height: 844 }]) {
    await t.test(viewport.width + ' 像素，滚动、折叠、手动摆放后复位与横屏点按', async t => {
      const page = await openArticle(t, browser, site, viewport);
      const rss = '.reader-end-nav a[href="/rss.xml"]';
      const copy = '[data-copy-article]';
      const dock = page.locator('.sidekick');
      await tapControl(page, '.reader-actions [data-save-post]');
      assert.equal(await page.getAttribute('.reader-actions [data-save-post]', 'aria-pressed'), 'true');
      await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
      await page.locator('.sidekick[data-footer]').waitFor();
      await tapControl(page, rss);
      await page.locator('.sidekick-button').tap();
      await page.locator('.sidekick-toggle').tap();
      await page.locator('.sidekick[data-folded]').waitFor();
      await nearBottom(page, rss, 102);
      await tapControl(page, rss);
      await page.locator('.sidekick-toggle').tap();
      await page.locator('.sidekick-button').press('ArrowLeft');
      assert.notEqual(await dock.getAttribute('data-placed'), null);
      await page.locator('.sidekick-button').press('Home');
      assert.equal(await dock.getAttribute('data-placed'), null);
      await tapControl(page, rss);

      for (const link of ['.reader-adjacent a:first-child', '.reader-older']) {
        await nearBottom(page, link, 54);
        await tapControl(page, link, true);
      }
      await nearBottom(page, copy, 54);
      await tapControl(page, copy);
      assert.equal(await page.evaluate(() => window.copied), page.url());
      await page.setViewportSize({ width: viewport.height, height: viewport.width });
      await nearBottom(page, rss, 128);
      await tapControl(page, rss);
      await page.setViewportSize(viewport);
      await nearBottom(page, rss, 120);
      await tapControl(page, rss);
      await dock.waitFor();
    });
  }
});
