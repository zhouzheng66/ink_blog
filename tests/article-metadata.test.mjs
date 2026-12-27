import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { generate } from '../tools/ai/actions.mjs';

test('仅发送必要素材，规范英文短名和推荐结果，拒绝无效输出', async t => {
  const inputs = [];
  let content = '2026 Review';
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    inputs.push(JSON.parse(JSON.parse(raw).messages[1].content));
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const config = { base: 'http://127.0.0.1:' + server.address().port, text: 'writer' };
  const data = { action: 'slug', title: '我的 2026 年终总结', body: '正文', prompt: '附加信息' };
  assert.deepEqual(await generate(data, config), { text: '2026-review' });
  assert.deepEqual(inputs, [{ title: data.title }]);
  for (content of ['../blog/post', '中文标题', '123-456', 'one-two-three-four-five-six'])
    await assert.rejects(generate(data, config), /有效的英文短名/);
  const input = { ...data, action: 'metadata', body: '素材'.repeat(1500) + '未发送部分' };
  content = JSON.stringify({ tags: ['#写作', '年终', '写作'], summary: '一篇年终回顾。' });
  assert.deepEqual(await generate(input, config), { tags: ['写作', '年终'], summary: '一篇年终回顾。' });
  assert.deepEqual(inputs.at(-1), { title: data.title, body: '素材'.repeat(1500) });
  content = '{"tags":["不合格，标签"],"summary":"摘要"}';
  await assert.rejects(generate(input, config), /有效的标签/);
});

async function studio(t) {
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    t.skip('未安装 Playwright Chromium');
  });
  if (!browser) return;
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  await page.clock.install();
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path !== '/' && !/^\/[a-z-]+\.(css|js)$/.test(path)) return route.fulfill({ status: 404 });
    const file = new URL('../tools/ui/' + (path.slice(1) || 'index.html'), import.meta.url);
    return route.fulfill({ path: fileURLToPath(file) });
  });
  await page.addInitScript(() => {
    window.jobs = [];
    window.fetch = async (url, options) => {
      if (url === '/api/list') return Response.json({ posts: [] });
      if (url === '/api/aiSettings') return Response.json({});
      if (url === '/api/aiUsage') return Response.json({ articles: window.usage || [] });
      const data = JSON.parse(options.body);
      const articleId = options.headers['X-Ink-Article'];
      if (url === '/api/create') {
        window.savedId = articleId;
        return Response.json(window.saved = data);
      }
      if (url !== '/api/aiGenerate') throw Error(url);
      return new Promise(resolve => {
        window.jobs.push({ data, articleId, answer: value => resolve(Response.json(typeof value === 'string' ? { text: value } : value)) });
      });
    };
  });
  await page.goto('http://studio.test/');
  await page.locator('#new').click();
  return page;
}

test('新稿短名的自动生成、手动保护、恢复和首次保存', async t => {
  const page = await studio(t);
  if (!page) return;
  await page.locator('#slug-help').click();
  assert.match(await page.locator('#dialog').textContent(), /go-concurrency/);
  await page.keyboard.press('Escape');
  const title = page.locator('#title');
  const slug = page.locator('#slug');
  const calls = () => page.evaluate(() => window.jobs.map(job => job.data));
  const pause = () => page.clock.fastForward(1600);
  await title.fill('Go 语言');
  await title.fill('Go 语言并发入门');
  await pause();
  assert.deepEqual(await calls(), [{ action: 'slug', title: 'Go 语言并发入门' }]);
  await page.evaluate(() => window.jobs[0].answer('go-concurrency'));
  await page.waitForFunction(() => document.querySelector('#slug').value === 'go-concurrency');
  assert.equal(await slug.inputValue(), 'go-concurrency');
  assert.equal(await page.locator('#url').textContent(), '/posts/go-concurrency/');

  await title.fill('新的标题');
  await pause();
  await slug.fill('my-custom-address');
  await page.evaluate(() => window.jobs[1].answer('late-result'));
  await title.fill('再改标题');
  await pause();
  assert.equal((await calls()).length, 2);
  assert.equal(await slug.inputValue(), 'my-custom-address');

  await slug.fill('');
  await pause();
  await page.evaluate(() => window.jobs[2].answer('new-address'));
  await page.waitForFunction(() => document.querySelector('#slug').value === 'new-address');
  assert.equal(await slug.inputValue(), 'new-address');
  await title.fill('保存时模型还没响应');
  await title.press('Control+s');
  await pause();
  await page.waitForFunction(() => document.querySelector('#slug').readOnly);
  const saved = await slug.inputValue();
  assert.match(saved, /^post-[a-z0-9]+$/);
  const draftId = await page.evaluate(() => window.savedId);
  assert.match(draftId, /^draft:/);
  assert.ok(await page.evaluate(id => window.jobs.every(job => job.articleId === id), draftId));
  assert.equal(await page.locator('#editor').getAttribute('data-article-id'), 'post:' + saved);
  await page.evaluate(() => window.jobs[3].answer('too-late'));
  await title.fill('保存后再改');
  await pause();
  assert.equal((await calls()).length, 4);
  assert.equal(await slug.inputValue(), saved);
});

test('标签与摘要合并请求，停笔触发一次，Tab 采纳并保留手动值，空白默认应用', async t => {
  const page = await studio(t);
  if (!page) return;
  const tags = page.locator('#tags'), summary = page.locator('#summary');
  const body = page.locator('#body');
  const calls = () => page.evaluate(() => window.jobs.length);
  await page.locator('#slug').fill('custom-address');
  await page.locator('#title').fill('周末登山记');
  await body.fill('山路蜿蜒。');
  await page.clock.fastForward(7000);
  assert.equal(await calls(), 0);
  await body.fill('山路蜿蜒。'.repeat(20));
  await page.clock.fastForward(4000);
  await page.keyboard.insertText('雨停了。');
  await page.clock.fastForward(4000);
  assert.equal(await calls(), 0);
  await page.clock.fastForward(2500);
  assert.equal(await calls(), 1);
  await page.evaluate(() => window.jobs[0].answer({ tags: ['旅行', '登山'], summary: '周末走进山里。' }));
  await page.locator('#tags[data-suggested]').waitFor();
  assert.equal(await tags.inputValue(), '');
  assert.equal(await tags.getAttribute('placeholder'), '旅行，登山');
  await tags.press('Tab');
  assert.equal(await tags.inputValue(), '旅行，登山');
  await tags.fill('个人记录');
  await body.fill('穿过一片竹林，前面出现了一家茶馆。'.repeat(25));
  await page.clock.fastForward(60000);
  assert.equal(await calls(), 1);
  await summary.focus();
  assert.equal(await calls(), 2);
  await page.evaluate(() => window.jobs[1].answer({ tags: ['茶馆'], summary: '竹林尽头遇到茶馆。' }));
  await page.locator('#summary[data-suggested]').waitFor();
  assert.equal(await summary.inputValue(), '');
  await summary.press('Control+s');
  await page.locator('#slug[readonly]').waitFor();
  const saved = await page.evaluate(() => window.saved);
  assert.equal(await calls(), 2);
  assert.deepEqual(saved.tags, ['个人记录']);
  assert.equal(saved.summary, '竹林尽头遇到茶馆。');
  assert.equal(await summary.inputValue(), saved.summary);
});

test('短文保存时按需推荐，忽略和手动填写均优先于 AI', async t => {
  const page = await studio(t);
  if (!page) return;
  await page.locator('#slug').fill('simple-story');
  await page.locator('#title').fill('窗外');
  await page.locator('#body').fill('一只猫走过。');
  await page.locator('#summary').focus();
  await page.locator('#summary').fill('自己写的摘要');
  await page.evaluate(() => window.jobs[0].answer({ tags: ['猫'], summary: '推荐摘要' }));
  await page.locator('#tags[data-suggested]').waitFor();
  await page.locator('#tags').press('Escape');
  await page.locator('#save').click();
  await page.locator('#new').waitFor();
  const saved = await page.evaluate(() => window.saved);
  assert.deepEqual(saved.tags, []);
  assert.equal(saved.summary, '自己写的摘要');
  assert.equal(await page.evaluate(() => window.jobs.length), 1);
});

test('短文直接保存时使用默认推荐，换稿后忽略上一稿迟到的结果', async t => {
  const page = await studio(t);
  if (!page) return;
  await page.locator('#slug').fill('first-post');
  await page.locator('#title').fill('旧稿');
  await page.locator('#body').fill('旧稿内容');
  await page.locator('#tags').focus();
  await page.locator('#back').click();
  await page.locator('#discard').click();
  await page.locator('#new').click();
  await page.locator('#slug').fill('second-post');
  await page.locator('#title').fill('新稿');
  await page.locator('#body').fill('新稿内容');
  await page.evaluate(() => window.jobs[0].answer({ tags: ['旧稿'], summary: '过时的摘要' }));
  assert.equal(await page.locator('[data-suggested]').count(), 0);
  await page.locator('#save').click();
  await page.evaluate(() => window.jobs[1].answer({ tags: ['新稿'], summary: '新的摘要' }));
  await page.locator('#new').waitFor();
  const saved = await page.evaluate(() => window.saved);
  assert.deepEqual(saved.tags, ['新稿']);
  assert.equal(saved.summary, '新的摘要');
  assert.equal(saved.slug, 'second-post');
});

test('AI 设置里按文章查用量，区分自动与手动，不丢失正在填写的模型设置', async t => {
  const page = await studio(t);
  if (!page) return;
  await page.evaluate(() => {
    const empty = { calls: 0, tokens: 0, unknown: 0 };
    window.usage = [
      { id: 'post:one', title: '标题 <b>测试</b>', automatic: { calls: 3, tokens: 80, unknown: 1 },
        manual: { calls: 2, tokens: 201, unknown: 0 }, cover: empty },
      { id: 'post:two', title: '另一篇', automatic: empty, manual: empty, cover: { calls: 1, tokens: 0, unknown: 1 } },
    ];
  });
  await page.locator('#ai-settings').click();
  await page.locator('#text-model').fill('正在填写的模型');
  await page.locator('#ai-usage-tab').click();
  await page.locator('.usage-total').waitFor();
  assert.deepEqual(await page.locator('.usage-totals strong').allTextContents(), ['6 次', '281', '2 次']);
  await page.locator('#ai-usage input').fill('one');
  const row = page.locator('.usage-table tbody tr');
  assert.equal(await row.count(), 1);
  assert.equal(await row.locator('b').count(), 0);
  assert.match(await row.locator('[data-label="自动推荐"]').textContent(), /80.*3 次.*1 次未知/);
  assert.match(await row.locator('[data-label="手动写作"]').textContent(), /201.*2 次/);
  await page.locator('#ai-model-tab').click();
  assert.equal(await page.locator('#text-model').inputValue(), '正在填写的模型');
  assert.equal(await page.evaluate(() => window.jobs.length), 0);
});
