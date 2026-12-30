import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const original = { author: 'Zhou', bio: '简介', name: '站名', now: '近况', gender: 'male' };
const edited = { author: '小梅', bio: '记录设计与生活。', now: '学习摄影', gender: 'female' };
const conflict = '个人资料已在其他窗口修改，请重新打开后再试';

async function studio(t, browser) {
  const page = await browser.newPage();
  t.after(() => page.close());
  page.setDefaultTimeout(4000);
  const saves = [];
  const profile = { ...original };

  // 只读取创作台静态界面，资料和并发修改都在本次测试的内存中模拟。
  await page.route('**/*', route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() === 'POST') {
      if (pathname === '/api/list') return route.fulfill({ json: { posts: [] } });
      if (pathname === '/api/aiSettings') return route.fulfill({ json: {} });
      if (pathname === '/api/profileInfo') return route.fulfill({ json: { profile } });
      if (pathname === '/api/profileSave') {
        const data = request.postDataJSON();
        saves.push(data);
        if (data.original?.bio !== profile.bio)
          return route.fulfill({ status: 409, json: { error: conflict } });
        Object.assign(profile, data.fields);
        return route.fulfill({ json: profile });
      }
    }
    if (/^\/paper\/(zhou|mei)\.webp$/.test(pathname))
      return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
    if (pathname !== '/' && !/^\/[a-z-]+\.(css|js)$/.test(pathname))
      return route.fulfill({ status: 404 });
    const file = new URL('../tools/ui/' + (pathname.slice(1) || 'index.html'), import.meta.url);
    return route.fulfill({ path: fileURLToPath(file) });
  });
  await page.goto('http://studio.test/');
  const author = page.locator('#profile-author');
  const bio = page.locator('#profile-bio');
  const now = page.locator('#profile-now');
  const female = page.locator('input[name="gender"][value="female"]');
  const avatar = page.locator('img#profile-avatar');
  const open = async () => {
    await page.locator('#profile-settings').click();
    await author.waitFor();
  };
  const edit = async () => {
    await author.fill(edited.author);
    await bio.fill(edited.bio);
    await now.fill(edited.now);
    await page.locator('label').filter({ has: female }).click();
  };
  await open();
  return { page, open, edit, author, bio, now, female, avatar, saves, profile };
}

test('创作台个人资料', async t => {
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    t.skip('未安装 Playwright Chromium');
  });
  if (!browser) return;
  t.after(() => browser.close());

  await t.test('昵称、个人介绍和头像实时预览，取消不写入', async t => {
    const { page, open, edit, author, bio, now, avatar, saves } = await studio(t, browser);
    const preview = page.locator('#profile-preview');
    assert.equal(await avatar.getAttribute('src'), '/paper/zhou.webp');
    await edit();
    assert.ok((await preview.innerText()).includes(edited.author));
    assert.ok((await preview.innerText()).includes(edited.bio));
    assert.equal(await page.locator('#now-length').innerText(), '4 / 180');
    assert.equal(await avatar.getAttribute('src'), '/paper/mei.webp');
    await page.keyboard.press('Escape');
    await open();
    assert.equal(await author.inputValue(), original.author);
    assert.equal(await bio.inputValue(), original.bio);
    assert.equal(await now.inputValue(), original.now);
    assert.equal(await avatar.getAttribute('src'), '/paper/zhou.webp');
    assert.deepEqual(saves, []);
  });

  await t.test('只提交个人字段与原资料，保存后重开显示新值', async t => {
    const { page, open, edit, author, bio, now, female, avatar, saves } = await studio(t, browser);
    await edit();
    await page.locator('#profile-save').click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(saves, [{ fields: edited, original }]);
    await open();
    assert.equal(await author.inputValue(), edited.author);
    assert.equal(await bio.inputValue(), edited.bio);
    assert.equal(await now.inputValue(), edited.now);
    assert.equal(await female.isChecked(), true);
    assert.equal(await avatar.getAttribute('src'), '/paper/mei.webp');
  });

  await t.test('窄屏可清空近况，保存后重开仍为空', async t => {
    const { page, open, now, saves } = await studio(t, browser);
    await page.setViewportSize({ width: 375, height: 740 });
    assert.ok(await page.locator('#dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
    await now.fill('');
    await page.locator('#profile-save').click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    assert.equal(saves[0].fields.now, '');
    await open();
    assert.equal(await now.inputValue(), '');
  });

  await t.test('资料过期时显示冲突，保留输入且不覆盖另一窗口的修改', async t => {
    const { page, edit, author, bio, now, female, profile, saves } = await studio(t, browser);
    await edit();
    profile.bio = '另一窗口的新介绍';
    await page.locator('#profile-save').click();
    await page.getByText(conflict).waitFor();
    assert.equal(await author.isVisible(), true);
    assert.equal(await author.inputValue(), edited.author);
    assert.equal(await bio.inputValue(), edited.bio);
    assert.equal(await now.inputValue(), edited.now);
    assert.equal(await female.isChecked(), true);
    assert.equal(await page.locator('#profile-save').isEnabled(), true);
    assert.equal(profile.bio, '另一窗口的新介绍');
    assert.deepEqual(saves, [{ fields: edited, original }]);
  });
});
