import assert from 'node:assert/strict';
import test from 'node:test';
import { studioBrowser, studioPage } from './fixtures/studio.mjs';

const article = {
  title: '一篇旧文', body: '正文', slug: 'first', category: '设计', tags: ['记录'], summary: '摘要',
  status: 'published', visible: true, publishedAt: '2020-01-01T00:00:00Z',
};

async function editor(t, browser, existing = false) {
  const saves = [];
  const page = await studioPage(t, browser, (action, data) => {
    if (action === 'list') return { json: { posts: [article, { ...article, slug: 'second', category: '技术' }] } };
    if (action === 'read') return { json: article };
    if (action === 'create' || action === 'save') {
      saves.push(data);
      return { json: data };
    }
    if (action === 'aiSettings') return { json: {} };
  });
  await page.locator(existing ? '.title[data-edit=first]' : '#new').click();
  await page.locator('#editor').waitFor();
  return { page, saves, toggle: page.locator('#focus'), panel: page.locator('#article-settings') };
}

test('文章设置', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;

  await t.test('新稿默认草稿，点选公开后保存，分类支持筛选和键盘选择', async t => {
    const { page, saves } = await editor(t, browser);
    assert.equal(await page.locator('#editor select, #editor datalist').count(), 0);
    assert.ok(await page.getByRole('radio', { name: '草稿' }).isChecked());
    assert.equal(await page.locator('#save').innerText(), '保存草稿');
    await page.getByRole('radio', { name: '公开' }).click();
    assert.equal(await page.locator('#save').innerText(), '保存文章');
    await page.locator('#title').fill('新文章');
    await page.locator('#slug').fill('my-post');
    await page.locator('#body').fill('正文');
    const category = page.locator('#category');
    await category.fill('技');
    assert.deepEqual(await page.getByRole('option').allTextContents(), ['技术']);
    await category.press('ArrowDown');
    await category.press('Enter');
    assert.equal(await category.inputValue(), '技术');
    assert.equal(await category.getAttribute('aria-expanded'), 'false');
    await page.locator('#tags').fill('记录');
    await page.locator('#summary').fill('摘要');
    await page.locator('#date').fill('2099-01-01T10:00');
    assert.ok(await page.locator('#schedule-note').isVisible());
    await page.locator('#save').click();
    await page.locator('#shelf').waitFor();
    assert.equal(saves[0].status, 'published');
    assert.equal(saves[0].category, '技术');
    assert.match(saves[0].publishedAt, /^2099/);
  });

  await t.test('收起时正文变宽，展开保留设置，公开稿转草稿时提示下线', async t => {
    const { page, toggle, panel, saves } = await editor(t, browser, true);
    assert.ok(await page.getByRole('radio', { name: '公开' }).isChecked());
    const sheet = page.locator('.sheet');
    const before = await sheet.boundingBox();
    const arrow = await toggle.boundingBox();
    assert.ok(Math.abs(arrow.y + arrow.height / 2 - before.y - before.height / 2) < 1);
    await page.getByRole('radio', { name: '公开' }).press('ArrowLeft');
    assert.match(await page.locator('#status-description').innerText(), /下线/);
    await page.locator('#category').click();
    await page.getByRole('option', { name: '技术' }).click();
    await toggle.click();
    await panel.waitFor({ state: 'hidden' });
    assert.ok((await sheet.boundingBox()).width > before.width);
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.ok(await panel.evaluate(el => el.inert));
    await toggle.click();
    await panel.waitFor();
    assert.equal(await page.locator('#category').inputValue(), '技术');
    assert.ok(await page.getByRole('radio', { name: '草稿' }).isChecked());
    await page.locator('#category').fill('新分类');
    await toggle.click();
    await page.locator('#save').click();
    await page.locator('#shelf').waitFor();
    assert.equal(saves[0].status, 'draft');
    assert.equal(saves[0].category, '新分类');
    await page.locator('#new').click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.ok(await page.getByRole('radio', { name: '草稿' }).isChecked());
  });

  await t.test('窄屏收起后校验失败会立即展开并定位错误字段', async t => {
    const { page, toggle, panel, saves } = await editor(t, browser);
    await page.setViewportSize({ width: 375, height: 740 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('#title').fill('测试短名');
    await page.locator('#slug').fill('有空格 invalid');
    await toggle.click();
    await panel.waitFor({ state: 'hidden' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('#save').click();
    await panel.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'slug');
    assert.deepEqual(saves, []);
  });
});
