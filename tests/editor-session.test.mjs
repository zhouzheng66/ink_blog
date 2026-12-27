import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// 模拟迟到的读取和图片转换结果，不启动服务或接触本机稿件。
async function studio(t, browser) {
  const page = await browser.newPage();
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path !== '/' && !/^\/[a-z-]+\.(css|js)$/.test(path)) return route.fulfill({ status: 404 });
    const file = new URL('../tools/ui/' + (path.slice(1) || 'index.html'), import.meta.url);
    return route.fulfill({ path: fileURLToPath(file) });
  });
  await page.addInitScript(() => {
    const posts = ['first', 'second'].map(slug => ({
      title: slug, slug, tags: ['记录'], summary: '摘要', body: slug, status: 'draft',
    }));
    window.saved = [];
    window.fetch = async (url, options) => {
      const data = JSON.parse(options.body);
      if (url === '/api/list') return Response.json({ posts });
      if (url === '/api/read') {
        const post = posts.find(row => row.slug === data.slug);
        if (window.delayRead) await new Promise(resolve => { window.finishRead = resolve; });
        return Response.json(post);
      }
      if (url === '/api/upload') {
        const ok = await new Promise(resolve => { window.finishUpload = resolve; });
        return ok ? Response.json({ src: './images/' + data.slug + '.webp' })
          : Response.json({ error: '图片转换失败' }, { status: 400 });
      }
      if (url === '/api/save') {
        window.saved.push(data);
        return Response.json(data);
      }
      return Response.json({});
    };
  });
  await page.goto('http://studio.test/');
  return page;
}

async function pasteImage(page) {
  await page.locator('#body').evaluate(body => {
    const data = new DataTransfer();
    data.items.add(new File(['mock'], 'example.png', { type: 'image/png' }));
    body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await page.waitForFunction(() => !!window.finishUpload);
}

test('编辑会话与异步操作', async t => {
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    t.skip('未安装 Playwright Chromium');
  });
  if (!browser) return;
  t.after(() => browser.close());

  await t.test('迟到的文章读取不能覆盖已经输入的新稿', async t => {
    const page = await studio(t, browser);
    await page.evaluate(() => { window.delayRead = true; });
    await page.locator('.title[data-edit=first]').click();
    await page.waitForFunction(() => !!window.finishRead);
    await page.locator('#new').click();
    await page.locator('#body').fill('新稿内容');
    await page.evaluate(() => window.finishRead());
    assert.equal(await page.locator('#body').inputValue(), '新稿内容');
    assert.equal(await page.locator('.editor-note').textContent(), '尚未保存');
  });

  await t.test('换稿或重新打开原稿后，忽略上一次编辑的图片', async t => {
    for (const slug of ['second', 'first']) {
      const page = await studio(t, browser);
      await page.locator('.title[data-edit=first]').click();
      await pasteImage(page);
      await page.locator('#back').click();
      await page.locator('.title[data-edit=' + slug + ']').click();
      await page.locator('#body').waitFor();
      await page.evaluate(() => window.finishUpload(true));
      assert.equal(await page.locator('#body').inputValue(), slug);
      assert.equal(await page.locator('.editor-note').textContent(), '已保存到本地');
    }
  });

  await t.test('粘贴后马上保存会等待图片链接插入', async t => {
    const page = await studio(t, browser);
    await page.locator('.title[data-edit=first]').click();
    await pasteImage(page);
    await page.locator('#save').click();
    assert.equal(await page.locator('#save').isDisabled(), true);
    assert.deepEqual(await page.evaluate(() => window.saved), []);
    await page.evaluate(() => window.finishUpload(true));
    await page.locator('#shelf').waitFor();
    const saved = await page.evaluate(() => window.saved);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].slug, 'first');
    assert.match(saved[0].body, /!\[图片说明\]\(\.\/images\/first\.webp\)/);
  });

  await t.test('图片转换失败时保留未保存正文并恢复编辑', async t => {
    const page = await studio(t, browser);
    await page.locator('.title[data-edit=first]').click();
    await page.locator('#body').fill('保留这些修改');
    await pasteImage(page);
    await page.locator('#save').click();
    await page.evaluate(() => window.finishUpload(false));
    await page.getByText('图片转换失败').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#save').isEnabled(), true);
    assert.equal(await page.locator('#body').inputValue(), '保留这些修改');
    assert.equal(await page.locator('.editor-note').textContent(), '尚未保存');
    assert.deepEqual(await page.evaluate(() => window.saved), []);
  });
});
