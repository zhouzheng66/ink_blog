import test from 'node:test';
import assert from 'node:assert/strict';
import { studioBrowser, studioPage } from './fixtures/studio.mjs';

test('跳过向导可写稿，有文章后展示继续设置，清单检查不会改变文章', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;
  const posts = [];
  const page = await studioPage(t, browser, action => {
    if (action === 'list') return { json: { workspace: { kind: 'new' }, posts } };
    if (action === 'inspectBackup') return { json: { count: 2, posts: 1 } };
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator('#welcome').waitFor();
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true);
  await page.click('#setup-import');
  const choose = buffer => page.setInputFiles('#backup-file', { name: 'manifest.json', mimeType: 'application/json', buffer: Buffer.from(buffer) });
  await choose('{');
  await page.getByText(/无法读取 JSON/).waitFor();
  await choose('{}');
  await page.getByText(/2 个文件、1 篇文章/).waitFor();
  await page.getByText('返回', { exact: true }).click();
  await page.click('#setup-write');
  assert.equal(await page.locator('#title').isVisible(), true);
  posts.push({ title: '未完成的信', slug: 'letter', status: 'draft', tags: [], visible: false });
  await page.click('#back');
  await page.locator('#continue-setup').waitFor();
  assert.equal(await page.locator('#welcome').isVisible(), false);
  assert.equal(await page.locator('#list tr').count(), 1);
});

test('首发确认同时展示目标、默认资料、关于页和待公开文章，勾选前不可提交', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;
  const target = 'https://ink.test';
  const actions = [];
  const post = { title: '第一篇 <b>原文</b>', slug: 'first' };
  const plan = {
    id: 'r12345678', base: null, files: 50, nextCount: 1, skipped: 0,
    changes: { added: [post], updated: [], removed: [], siteChanged: true },
    states: [{ ...post, local: '纳入下次发布', state: '待上线' }],
    identity: { name: '我的博客', author: '新作者', about: '阅读与生活', placeholder: true },
  };
  const page = await studioPage(t, browser, (action, data) => {
    if (action === 'list') return { json: { posts: [], remote: target } };
    if (action === 'check') return { json: plan };
    if (action === 'publish') {
      actions.push(data);
      return { json: { current: plan.id } };
    }
  });
  await page.click('#publish');
  await page.locator('.first-publication').waitFor();
  assert.match(await page.textContent('#dialog'), /https:\/\/ink.test/);
  assert.match(await page.textContent('.first-publication'), /我的博客.*新作者.*阅读与生活.*默认资料/s);
  assert.equal(await page.getByText(post.title, { exact: false }).first().isVisible(), true);
  assert.equal(await page.locator('#apply').isDisabled(), true);
  await page.click('.article-states summary');
  await page.getByText('待上线', { exact: true }).waitFor();
  assert.equal(actions.length, 0);
  await page.check('#confirm-identity');
  await page.click('#apply');
  await page.getByText('发布成功').waitFor();
  assert.deepEqual(actions, [{ target, id: plan.id, base: null, confirmIdentity: true, confirmCount: 0 }]);
});
