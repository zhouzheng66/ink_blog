import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

async function editor(t, browser, inlineEnabled) {
  const page = await browser.newPage();
  t.after(() => page.close());
  page.setDefaultTimeout(4000);
  await page.clock.install();
  // 不启动创作台，不读取本机稿件、配置或访问模型。
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path !== '/' && !/^\/[a-z-]+\.(css|js)$/.test(path)) return route.fulfill({ status: 404 });
    const file = new URL('../tools/ui/' + (path.slice(1) || 'index.html'), import.meta.url);
    return route.fulfill({ path: fileURLToPath(file) });
  });
  await page.addInitScript(enabled => {
    window.calls = [];
    window.fetch = async (url, options) => {
      if (url === '/api/list') return Response.json({ posts: [] });
      if (url === '/api/aiSettings' || url === '/api/aiConfigure') {
        if (url.endsWith('Configure')) enabled = JSON.parse(options.body).inlineEnabled;
        return Response.json({ inlineEnabled: enabled, base: 'http://localhost/v1', text: 'writer', image: 'image' });
      }
      if (url !== '/api/aiGenerate') throw Error('未模拟接口 ' + url);
      // 故意让已取消的请求也能返回，验证编辑器会丢弃迟到的建议。
      window.calls.push(JSON.parse(options.body));
      return new Promise(resolve => {
        window.answer = text => resolve(Response.json({ text }));
        window.fail = () => resolve(Response.json({ error: '模型暂不可用' }, { status: 503 }));
      });
    };
  }, inlineEnabled);
  await page.goto('http://studio.test/');
  await page.locator('#new').click();
  const body = page.locator('#body');
  const ghost = page.locator('#writing-ghost');
  const requests = () => page.evaluate(() => window.calls);
  const answer = text => page.evaluate(value => window.answer(value), text);
  return { page, body, ghost, requests, answer };
}

test('编辑器行内写作', async t => {
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    t.skip('未安装 Playwright Chromium');
  });
  if (!browser) return;
  t.after(() => browser.close());

  await t.test('设置保存后立即启用补全，移动光标会丢弃正在生成的建议', async t => {
    const { page, body, ghost, answer, requests } = await editor(t, browser, false);
    await page.locator('#ai-settings').click();
    await page.locator('#inline-enabled').check();
    await page.locator('#configure').click();
    await page.locator('#dialog .notice').filter({ hasText: '设置已保存' }).waitFor();
    await page.keyboard.press('Escape');
    const original = '在我推开那扇门之前，走廊里静悄悄的。';
    await body.fill(original);
    await page.clock.fastForward(1300);
    assert.deepEqual(await requests(), []);
    await page.clock.fastForward(1400);
    assert.equal((await requests())[0].action, 'inline');
    await page.keyboard.press('ArrowLeft');
    await answer('雨声。');
    assert.equal(await ghost.isVisible(), false);
    assert.equal(await body.inputValue(), original);
  });

  await t.test('短暂停顿、少量输入和冷却期内都不发请求，手动写作不受限', async t => {
    const { page, body, ghost, answer, requests } = await editor(t, browser, true);
    await body.fill('天气很好，');
    await page.clock.fastForward(10000);
    assert.deepEqual(await requests(), []);
    for (const chunk of ['沿着河边的小路往前走', '两边的树影落在水面上', '像是一幅缓慢展开的画']) {
      await page.keyboard.insertText(chunk);
      await page.clock.fastForward(1100);
    }
    assert.deepEqual(await requests(), []);
    await page.clock.fastForward(3100);
    assert.equal((await requests()).length, 1);
    await answer('，风吹过时泛起细小的波纹。');
    await ghost.waitFor();
    await page.keyboard.press('Escape');
    await page.clock.fastForward(25000);
    await page.keyboard.insertText('我们决定趁着天还没黑再多走一段，');
    await page.clock.fastForward(5000);
    assert.equal((await requests()).length, 1);
    await body.press('Meta+j');
    await page.locator('#writing-prompt').press('Enter');
    assert.deepEqual((await requests()).map(call => call.action), ['inline', 'compose']);
    await page.keyboard.press('Escape');
    await page.clock.fastForward(31000);
    await page.keyboard.insertText('去看看桥头那家小店。');
    await page.clock.fastForward(2700);
    assert.equal((await requests()).length, 3);
  });

  await t.test('不为代码块、粘贴和重复的上下文计费', async t => {
    const { page, body, answer, requests } = await editor(t, browser, true);
    await body.fill('```js\nconst message = "一段不需要续写的文字";');
    await page.clock.fastForward(5000);
    assert.equal((await requests()).length, 0);
    const original = '山脚有条小溪，溪水清澈见底。';
    await body.evaluate((el, text) => {
      el.value = text;
      el.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }));
    }, original);
    await page.clock.fastForward(5000);
    assert.equal((await requests()).length, 0);
    const more = '沿着溪水一直走，就能看见那座小桥。';
    await page.keyboard.insertText(more);
    await page.clock.fastForward(2700);
    assert.equal((await requests()).length, 1);
    await answer('');
    await page.clock.fastForward(21000);
    await body.fill(original);
    await page.keyboard.insertText(more);
    await page.clock.fastForward(5000);
    assert.equal((await requests()).length, 1);
  });

  await t.test('句中插入只在采纳后标为未保存，撤销一次恢复原稿', async t => {
    const { page, body, ghost, requests, answer } = await editor(t, browser, false);
    const note = page.locator('#editor .editor-note');
    const original = '出发前，检查好背包。';
    await body.evaluate((el, value) => {
      el.value = value;
      el.setSelectionRange(4, 4);
    }, original);
    await body.press('Meta+j');
    const prompt = page.locator('#writing-prompt');
    await prompt.fill('补充一个准备步骤');
    assert.equal(await note.textContent(), '新建文章');
    await prompt.press('Enter');
    const [call] = await requests();
    assert.equal(call.before, '出发前，');
    assert.equal(call.after, '检查好背包。');
    await answer('先看天气，');
    await ghost.filter({ hasText: '先看天气，' }).waitFor();
    assert.equal(await note.textContent(), '新建文章');
    assert.equal(await body.inputValue(), original);
    await page.keyboard.press('Tab');
    assert.equal(await body.inputValue(), '出发前，先看天气，检查好背包。');
    assert.equal(await note.textContent(), '尚未保存');
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal(await body.inputValue(), original);
  });

  await t.test('失败后保留指令，重试期间按 Esc 会丢弃迟到的结果', async t => {
    const { page, body, ghost, requests, answer } = await editor(t, browser, false);
    await body.press('Control+j');
    const prompt = page.locator('#writing-prompt');
    await prompt.fill('描述清晨的海岸');
    await prompt.press('Enter');
    await page.evaluate(() => window.fail());
    await page.getByText('模型暂不可用').waitFor();
    assert.equal(await prompt.inputValue(), '描述清晨的海岸');
    await page.keyboard.press('Enter');
    assert.equal((await requests()).length, 2);
    await page.keyboard.press('Escape');
    await answer('迟到的段落');
    assert.equal(await prompt.isVisible(), false);
    assert.equal(await ghost.isVisible(), false);
    assert.equal(await body.inputValue(), '');
  });

  await t.test('关闭自动补全时仍可按快捷键改写，Tab 只替换选区', async t => {
    const { page, body, ghost, requests, answer } = await editor(t, browser, false);
    const original = '窗外下着雨，屋里很安静。';
    await body.fill(original);
    await page.clock.fastForward(2500);
    assert.deepEqual(await requests(), []);
    await body.evaluate(el => el.setSelectionRange(2, 5));
    await page.keyboard.press('Control+j');
    const prompt = page.locator('#writing-prompt');
    await prompt.fill('突出雨声');
    await prompt.press('Enter');
    const [call] = await requests();
    assert.equal(call.action, 'compose');
    assert.equal(call.prompt, '突出雨声');
    assert.equal(call.selection, '下着雨');
    await answer('雨点敲着玻璃');
    await ghost.filter({ hasText: '雨点敲着玻璃' }).waitFor();
    assert.equal(await body.inputValue(), original);
    await page.keyboard.press('Tab');
    assert.equal(await body.inputValue(), '窗外雨点敲着玻璃，屋里很安静。');
    await page.keyboard.press('Escape');
    assert.equal(await body.inputValue(), original);
    assert.deepEqual(await body.evaluate(el => [el.selectionStart, el.selectionEnd]), [2, 5]);
  });

  await t.test('中文组词期间不补全，停顿后预览，Esc 先收起建议再展开文章设置', async t => {
    const { page, body, ghost, requests, answer } = await editor(t, browser, true);
    await page.locator('#focus').click();
    await body.dispatchEvent('compositionstart');
    await page.keyboard.insertText('这个周末我打算到郊外走一走，');
    await page.clock.fastForward(5000);
    assert.deepEqual(await requests(), []);
    await body.dispatchEvent('compositionend');
    await page.clock.fastForward(2700);
    assert.deepEqual((await requests()).map(call => call.action), ['inline']);
    await answer('山里走走。');
    await ghost.filter({ hasText: '山里走走。' }).waitFor();
    assert.equal(await body.inputValue(), '这个周末我打算到郊外走一走，');
    await page.keyboard.press('Escape');
    assert.equal(await ghost.isVisible(), false);
    assert.equal(await page.locator('#focus').getAttribute('aria-expanded'), 'false');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#focus').getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Tab');
    assert.equal(await body.evaluate(el => el === document.activeElement), false);
    assert.equal(await body.inputValue(), '这个周末我打算到郊外走一走，');
  });

  await t.test('继续输入后忽略旧请求，Tab 只采纳新建议', async t => {
    const { page, body, ghost, answer, requests } = await editor(t, browser, true);
    const first = '出发前先检查一下要带的东西，';
    const more = '这次我们要沿着小路爬到山顶，';
    await body.fill(first);
    await page.clock.fastForward(2700);
    await page.keyboard.insertText(more);
    await answer('过期的文字');
    await page.clock.fastForward(21000);
    assert.equal(await ghost.isVisible(), false);
    assert.equal((await requests()).length, 1);
    await page.keyboard.insertText('别忘了最重要的一件事：');
    await page.clock.fastForward(2700);
    await answer('带上水壶。');
    await ghost.filter({ hasText: '带上水壶。' }).waitFor();
    await page.keyboard.press('Tab');
    const accepted = first + more + '别忘了最重要的一件事：带上水壶。';
    assert.equal(await body.inputValue(), accepted);
    await page.clock.fastForward(5500);
    await page.keyboard.press('Escape');
    assert.equal(await body.inputValue(), accepted);
  });
});
