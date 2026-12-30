import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { albumHandlers, albumImage } from '../tools/studio/album.mjs';
import { projectFixture } from './fixtures/project.mjs';
import { studioBrowser, studioPage } from './fixtures/studio.mjs';

// 浏览器走真实相册读写服务，所有照片只存在测试工作区。
async function albumStudio(t, browser) {
  const { root, profile } = await projectFixture(t);
  const api = albumHandlers(root);
  const page = await studioPage(t, browser, async (name, body) => {
    if (name === 'list') return { json: { posts: [] } };
    if (name === 'profileInfo') return { json: { profile } };
    if (!Object.hasOwn(api, name)) return { json: {} };
    try { return { json: await api[name](body) }; }
    catch (e) { return { status: 400, json: { error: e.message } }; }
  });
  await page.route('**/album/*.webp', async route => {
    const path = await albumImage(route.request().url().split('/').at(-1), root);
    return route.fulfill(path ? { path } : { status: 404 });
  });
  const files = page.locator('#album-files');
  const rows = page.locator('#dialog[open] #album-photos li');
  const ready = () => page.locator('#album-manager[aria-busy=false]').waitFor();
  return { api, page, files, rows, ready };
}

async function sample(name) {
  const buffer = await sharp({ create: { width: 40, height: 30, channels: 3, background: name } }).png().toBuffer();
  return { name: name + '.png', mimeType: 'image/png', buffer };
}

test('创作台相册管理', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;

  await t.test('从主页打开空相册，多选添加、保存说明、换封面、排序和删除', async t => {
    const { api, page, files, rows, ready } = await albumStudio(t, browser);
    await page.goto('http://studio.test/#album');
    await page.locator('#album-empty').waitFor();
    assert.equal(new URL(page.url()).hash, '');
    await files.setInputFiles([await sample('blue'), await sample('gold')]);
    await rows.nth(1).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('#album-photos img')].every(img => img.naturalWidth));
    const [first, second] = (await api.albumInfo()).photos;
    assert.equal((await api.albumInfo()).cover, first.id);
    const caption = '“假日” <早晨> & "海"';
    await rows.nth(1).locator('input').fill(caption);
    await page.locator('#album-save').click();
    await ready();
    assert.equal((await api.albumInfo()).photos[1].caption, caption);
    await rows.nth(1).locator('[data-action=cover]').click();
    await ready();
    assert.equal((await api.albumInfo()).cover, second.id);
    await rows.nth(1).locator('[data-action=prev]').click();
    await ready();
    assert.equal((await api.albumInfo()).photos[0].id, second.id);
    await page.keyboard.press('Escape');
    await page.locator('#album-settings').click();
    assert.equal(await rows.first().locator('input').inputValue(), caption);
    await rows.first().locator('[data-action=delete]').click();
    await page.locator('#album-confirm [value=cancel]').click();
    assert.equal((await api.albumInfo()).photos.length, 2);
    for (const cover of [first.id, null]) {
      await rows.first().locator('[data-action=delete]').click();
      await page.locator('#album-confirm [value=ok]').click();
      await page.waitForFunction(count => document.querySelectorAll('#album-photos li').length === count, cover ? 1 : 0);
      await ready();
      assert.equal((await api.albumInfo()).cover, cover);
    }
    assert.ok(await page.locator('#album-empty').isVisible());
  });

  await t.test('部分上传失败保留成功项，说明冲突不覆盖，窄屏关闭前确认', async t => {
    const { api, page, files, rows, ready } = await albumStudio(t, browser);
    await page.setViewportSize({ width: 320, height: 675 });
    await page.locator('#album-settings').click();
    await files.setInputFiles([await sample('pink'), { name: '损坏.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('bad') }]);
    await page.locator('#album-status.danger').waitFor();
    assert.match(await page.locator('#album-status').textContent(), /已添加 1 张.+损坏.jpg/);
    assert.equal(await rows.count(), 1);
    for (const selector of ['#shelf .heading', '#dialog', '#album-photos', '#album-photos li']) {
      assert.ok(await page.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth), selector);
    }
    const original = await api.albumInfo();
    await api.albumSave({ ...original, photos: [{ ...original.photos[0], caption: '来自另一窗口' }] });
    await rows.locator('input').fill('未保存的说明');
    await page.keyboard.press('Control+s');
    await ready();
    assert.match(await page.locator('#album-status').textContent(), /相册已变化/);
    assert.equal((await api.albumInfo()).photos[0].caption, '来自另一窗口');
    await page.keyboard.press('Escape');
    await page.locator('#album-confirm').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await rows.locator('input').inputValue(), '未保存的说明');
    await page.locator('#dialog > header [data-close]').click();
    await page.locator('#album-confirm [value=ok]').click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    await page.locator('#album-settings').click();
    assert.equal(await rows.locator('input').inputValue(), '来自另一窗口');
  });
});
