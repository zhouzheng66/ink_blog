import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'cheerio';
import { chromium, webkit } from 'playwright';
import { launchStudio, packageFixture } from '../fixtures/installed.mjs';

test('独立版首次建站 · 示例隔离、进度恢复、资料与首稿预览', async t => {
  const pkg = await packageFixture(t);
  const { root } = pkg;
  const posts = join(root, 'src/content/posts');
  const profile = () => readFile(join(root, 'src/config/profile.json'), 'utf8').then(JSON.parse);
  assert.deepEqual(await readdir(posts), []);
  assert.equal((await profile()).author, '新作者');
  await assert.rejects(pkg.run('tools/packaging/seed.mjs'), /EEXIST/);
  const { studio, blog, stop } = await launchStudio(pkg);
  const executablePath = process.env.INK_TEST_WEBKIT;
  const engine = executablePath ? webkit : chromium;
  const browser = await engine.launch({ executablePath }).catch(async error => { await stop(); throw error; });
  try {
    const page = await browser.newPage();
    await page.context().route('**/*', route =>
      new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (/\/api\/(?:aiGenerate|deploy|publish|check)$/.test(req.url())) errors.push(req.url());
    });
    await page.goto(studio);
    await page.click('#setup-demo');
    const demo = page.frameLocator('#demo-site');
    await demo.locator('a[href="/demo/posts/demo-walk/"]').first().click();
    await demo.locator('.reader-prose').waitFor();
    assert.equal(await demo.locator('script').count(), 0);
    await page.getByText('退出示例').click();
    assert.deepEqual(await readdir(posts), []);
    await page.click('#setup-write');
    await page.locator('#title').waitFor();
    await page.click('#back');
    await page.click('#setup-new');
    await page.fill('#profile-author', '小桥');
    assert.equal(await page.inputValue('#profile-name'), '小桥的博客');
    await page.fill('#profile-name', '窗外的树');
    await page.fill('#profile-author', '阿乔');
    const progress = page.waitForResponse(response => response.url().endsWith('/api/setupProgress')
      && response.request().postDataJSON().fields.bio === '分享读书笔记。');
    await page.fill('#profile-bio', '分享读书笔记。');
    await page.getByText('稍后继续').click();
    assert.equal((await progress).ok(), true);
    assert.equal((await profile()).author, '新作者');
    await page.reload();
    await page.getByText('继续设置', { exact: true }).filter({ visible: true }).click();
    assert.equal(await page.inputValue('#profile-author'), '阿乔');
    assert.equal(await page.textContent('#site-title-preview'), '窗外的树');
    await page.click('#profile-save');
    await page.click('#first-write');
    assert.equal((await profile()).now, '');
    await page.fill('#title', '第一篇');
    await page.fill('#slug', 'first-entry');
    await page.fill('#body', '今天从一棵树写起。');
    await page.setInputFiles('#file', join(root, 'public/paper/coffee.webp'));
    await page.waitForFunction(() => document.querySelector('#body').value.includes('./images/photo-'));
    const opened = page.waitForEvent('popup');
    await page.click('#preview');
    const preview = await opened;
    await preview.waitForURL(blog + '/posts/first-entry/', { timeout: 20000 });
    await preview.locator('.reader-prose').getByText('今天从一棵树写起。').waitFor();
    await preview.waitForFunction(() => document.querySelector('.reader-prose img')?.naturalWidth > 0);
    await preview.close();
    await page.click('#back');
    await page.locator('.title[data-edit="first-entry"]').waitFor();
    assert.deepEqual(await readdir(posts), ['first-entry']);
    const home = load(await (await fetch(blog)).text());
    assert.equal(home('title').text(), '窗外的树');
    assert.equal(home('meta[property="og:title"]').attr('content'), '窗外的树');
    const about = load(await (await fetch(blog + '/about/')).text());
    assert.equal(about('.reader-prose').text().trim(), '分享读书笔记。');
    assert.equal(about('.reader-now, .reader-projects').length, 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await stop();
  }
});
