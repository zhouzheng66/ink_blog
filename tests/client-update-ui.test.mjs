import assert from 'node:assert/strict';
import test from 'node:test';
import { studioBrowser, studioPage } from './fixtures/studio.mjs';

test('软件更新 · 自动检查、稍后提醒、确认安装、重启和回滚提示', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;
  let client = { managed: true, version: '1.0.0' };
  const calls = [];
  const page = await studioPage(t, browser, (name, payload) => {
    calls.push({ name, payload });
    if (name === 'list') return { json: { posts: [], client } };
    if (name === 'clientCheck') return { json: {
      state: 'available', version: '1.1.0', notes: '支持照片\n<script>bad()</script>', size: 10485760, token: 'once',
    } };
    if (name === 'clientInstall') return { json: { id: '123', message: '正在下载更新包', percent: 33 } };
    if (name === 'clientStatus') {
      client = { ...client, last: { id: '123', state: 'rolled-back', version: '1.0.0' } };
      return { json: client };
    }
  });
  await page.waitForSelector('#client-update[data-available]');
  assert.equal(calls.filter(c => c.name === 'clientCheck').length, 1);
  for (const width of [320, 390, 720, 1100]) {
    await page.setViewportSize({ width, height: 700 });
    assert.ok(await page.locator('.top .width').evaluate(el => el.scrollWidth <= el.clientWidth), '顶栏越界 ' + width);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  await page.click('#client-update');
  assert.equal(await page.locator('#client-info script').count(), 0);
  assert.match(await page.textContent('#client-info'), /10.0 MB/);
  assert.equal(await page.locator('#dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await page.getByRole('button', { name: '稍后提醒' }).click();
  assert.ok(!calls.some(c => c.name === 'clientInstall'));
  await page.click('#client-update');
  await page.click('#client-install');
  await page.getByText('正在下载更新包').waitFor();
  assert.ok(await page.locator('.client-progress p').evaluate(el => el.offsetHeight > 10));
  await page.keyboard.press('Escape');
  assert.ok(await page.isVisible('#dialog'));
  assert.deepEqual(calls.find(c => c.name === 'clientInstall').payload, { token: 'once', confirm: '1.1.0' });
  await page.waitForSelector('#client-update[data-available]');
  await page.click('#client-update');
  assert.match(await page.textContent('#client-info'), /已自动恢复到 v1.0.0/);
});

test('源码模式不自动联网，不向普通开发目录写入更新包', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;
  const requests = [];
  const page = await studioPage(t, browser, name => {
    requests.push(name);
    if (name === 'list') return { json: { posts: [], client: { managed: false, version: '1.0.0' } } };
  });
  await page.click('#client-update');
  assert.match(await page.textContent('#client-info'), /源码启动/);
  assert.ok(!requests.some(name => name.startsWith('client')));
});

test('更新时重新打开创作台可看到原任务进度，完成后自动恢复文章列表', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;
  let running = true;
  const job = { id: 'resume', running: true, message: '正在检查程序文件', percent: 70 };
  const client = { managed: true, version: '1.0.0' };
  const page = await studioPage(t, browser, name => {
    if (name === 'list') return { json: running ? { client: { ...client, job } } : { client, posts: [] } };
    if (name === 'clientStatus') {
      running = false;
      return { json: { ...client, last: { id: 'resume', state: 'updated', version: '1.0.1' } } };
    }
    if (name === 'clientCheck') return { json: { state: 'current' } };
  });
  await page.getByText('正在检查程序文件').waitFor();
  await page.waitForSelector('#shelf[data-ready="true"]');
  assert.equal(await page.isVisible('#dialog'), false);
});
