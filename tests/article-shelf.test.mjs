import assert from 'node:assert/strict';
import test from 'node:test';
import { studioBrowser, studioPage } from './fixtures/studio.mjs';

const posts = [
  { slug: 'future', title: 'B 发布计划', category: '工程', tags: ['Node.js'], visible: false,
    status: 'published', publishedAt: '2099-01-01T00:00:00Z' },
  { slug: 'notes', title: 'D 读书笔记', category: '随笔', tags: ['Node.js'], visible: true,
    status: 'published', publishedAt: '2024-01-01T00:00:00Z' },
  { slug: 'deploy', title: 'E 部署指南', category: '工程', tags: ['Linux'], visible: true,
    status: 'published', publishedAt: '2023-01-01T00:00:00Z' },
  { slug: 'tools', title: 'A 工具集', category: '工程', tags: ['Node.js'], visible: true,
    status: 'published', publishedAt: '2022-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z' },
  { slug: 'draft', title: 'C 草稿', tags: [], visible: false, status: 'draft' },
];

async function shelf(t, browser, articles = posts) {
  const page = await studioPage(t, browser, (action, data) => {
    if (action === 'list') return { json: { posts: articles } };
    if (action === 'read') return { json: { ...articles.find(p => p.slug === data.slug), body: '正文' } };
  });
  const titles = page.locator('#list .title');
  await titles.first().waitFor();
  return {
    page,
    slugs: () => titles.evaluateAll(rows => rows.map(row => row.dataset.edit)),
    category: name => page.locator('#shelf-categories button').filter({ hasText: name }),
    status: name => page.locator('[data-filter="' + name + '"]'),
    sort: page.locator('#shelf-sort'),
    search: page.locator('#search'),
  };
}

test('我的文章管理', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;

  await t.test('分类、关键词和状态可叠加，清空无结果的筛选可找回全部稿件', async t => {
    const { page, category, search, status, slugs } = await shelf(t, browser);
    await category('工程').click();
    await page.keyboard.press('/');
    assert.ok(await search.evaluate(input => input === document.activeElement));
    await search.fill('nOdE');
    assert.deepEqual(await slugs(), ['future', 'tools']);
    await search.fill('#Node.js');
    assert.deepEqual(await slugs(), ['future', 'tools']);
    assert.match(await category('工程').innerText(), /3/);
    for (const [key, n] of Object.entries({ all: 2, public: 1, draft: 0, scheduled: 1 }))
      assert.equal(await status(key).locator('small').innerText(), String(n));
    await status('scheduled').click();
    assert.deepEqual(await slugs(), ['future']);
    await search.fill('linux');
    assert.deepEqual(await slugs(), []);
    await page.locator('#reset-shelf').click();
    assert.equal(await search.inputValue(), '');
    assert.equal(await category('全部分类').getAttribute('aria-pressed'), 'true');
    assert.equal((await slugs()).length, posts.length);
    await category('未分类').click();
    assert.deepEqual(await slugs(), ['draft']);
  });

  await t.test('发布时间和更新时间分开排序，无日期的草稿排在有日期的文章之后', async t => {
    const { sort, slugs } = await shelf(t, browser);
    assert.deepEqual(await slugs(), ['future', 'notes', 'deploy', 'tools', 'draft']);
    await sort.selectOption('earliest');
    assert.deepEqual(await slugs(), ['tools', 'deploy', 'notes', 'future', 'draft']);
    await sort.selectOption('updated');
    assert.deepEqual(await slugs(), ['future', 'tools', 'notes', 'deploy', 'draft']);
    await sort.selectOption('title');
    assert.deepEqual(await slugs(), ['tools', 'future', 'draft', 'notes', 'deploy']);
  });

  await t.test('切换紧凑列表缩短行高，保留文章顺序和筛选', async t => {
    const { page, slugs, status } = await shelf(t, browser);
    await status('public').click();
    const rows = await slugs();
    const height = () => page.locator('#list').evaluate(list => list.offsetHeight);
    const before = await height();
    const compact = page.locator('#compact');
    await compact.click();
    assert.equal(await compact.getAttribute('aria-pressed'), 'true');
    assert.ok(await height() < before);
    assert.deepEqual(await slugs(), rows);
  });

  await t.test('退出编辑器后刷新文章，同时保留筛选和排序', async t => {
    const articles = structuredClone(posts);
    const { page, category, status, search, sort, slugs } = await shelf(t, browser, articles);
    await category('工程').click();
    await status('public').click();
    await search.fill('Node');
    await sort.selectOption('earliest');
    await page.locator('.title[data-edit="tools"]').click();
    await page.locator('#editor').waitFor();
    articles.find(p => p.slug === 'tools').title = 'A 工具集修订版';
    await page.locator('#back').click();
    await page.locator('#list .title').filter({ hasText: '修订版' }).waitFor();
    assert.deepEqual(await slugs(), ['tools']);
    assert.equal(await category('工程').getAttribute('aria-pressed'), 'true');
    assert.equal(await status('public').getAttribute('aria-pressed'), 'true');
    assert.equal(await search.inputValue(), 'Node');
    assert.equal(await sort.inputValue(), 'earliest');
  });

  await t.test('在长列表中切换行高和返回编辑前的位置', async t => {
    const articles = Array.from({ length: 60 }, (_, index) => ({ ...posts[1], slug: 'note-' + index }));
    const { page } = await shelf(t, browser, articles);
    const title = page.locator('.title[data-edit="note-30"]');
    await title.evaluate(button => button.scrollIntoView({ block: 'center' }));
    const topRow = () => page.evaluate(() => {
      const edge = document.querySelector('.browse').getBoundingClientRect().bottom;
      const row = [...document.querySelectorAll('#list .row')].find(item => item.getBoundingClientRect().top >= edge);
      return row.querySelector('.title').dataset.edit;
    });
    const before = await topRow();
    await page.locator('#compact').click();
    assert.equal(await topRow(), before);
    const position = await page.evaluate(() => scrollY);
    await title.click();
    await page.locator('#back').click();
    await page.locator('#shelf').waitFor();
    assert.equal(await page.evaluate(() => scrollY), position);
    await page.reload();
    assert.equal(await page.locator('#compact').getAttribute('aria-pressed'), 'true');
  });

  await t.test('窄屏可切换分类，长标题和分类名不会把预览和编辑挤出页面', async t => {
    const category = '开发' + 'TypeScript'.repeat(8);
    const article = { ...posts[1], title: 'D'.repeat(180), category, tags: ['X'.repeat(120)] };
    const { page, status, slugs } = await shelf(t, browser, [article, posts[4]]);
    await page.setViewportSize({ width: 320, height: 720 });
    await page.locator('#theme').click();
    assert.ok(await status('scheduled').isHidden());
    const select = page.locator('#shelf-category');
    const option = select.locator('option').filter({ hasText: '开发' });
    await select.selectOption({ label: await option.evaluate(el => el.label) });
    assert.deepEqual(await slugs(), ['notes']);
    const preview = page.locator('#list .row a.action');
    assert.equal(await preview.getAttribute('href'), 'http://127.0.0.1:4321/posts/notes/');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const action of [preview, page.locator('#list .row button[data-edit]:not(.title)')]) {
      const box = await action.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= 320);
    }
  });
});
