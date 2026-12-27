import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const origin = 'https://blog.example.com';
const remote = { host: 'blog', dir: '/srv/blog', origin };
const ready = { state: 'ready', message: '网站服务已运行', origins: [origin] };
const success = { id: 'job', status: 'success', progress: 100, stage: '部署完成', report: ready, lines: ['完成'] };
const plan = {
  id: 'r1', base: null, files: 12, skipped: 0, nextCount: 1,
  changes: { added: [{ title: '首篇文章', slug: 'hello' }], updated: [], removed: [] },
};

async function studio(t, browser, { configured = true, failCheck = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  const calls = [];
  const api = {
    list: configured ? { posts: [], remote: origin } : { posts: [] },
    siteInfo: { remote: configured ? remote : null, profile: { name: '测试博客', author: 'Zhou', bio: '', now: '' } },
    sshHosts: [],
    remoteSave: remote, remoteDeploy: ready, deploymentStatus: null, deploymentStart: success,
    history: { current: null, versions: [] }, check: plan, publish: { current: plan.id },
  };
  // 全部请求在浏览器内拦截，不启动创作台或连接 SSH。
  await page.route('**/*', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/')) {
      const action = path.slice(5);
      if (['history', 'check', 'publish', 'plan', 'restore'].includes(action)) calls.push([action, request.postDataJSON().target]);
      if (action === 'check' && failCheck) {
        failCheck = false;
        return route.fulfill({ status: 503, json: { error: '暂时无法连接' } });
      }
      if (action === 'remoteSave') {
        api.list.remote = api.remoteSave.origin;
        api.siteInfo.remote = api.remoteSave;
      }
      if (action === 'deploymentStart') api.deploymentStatus = success;
      if (Object.hasOwn(api, action)) return route.fulfill({ json: api[action] });
    }
    if (path !== '/' && !/^\/[a-z-]+\.(css|js)$/.test(path)) return route.fulfill({ status: 404 });
    const file = new URL('../tools/ui/' + (path.slice(1) || 'index.html'), import.meta.url);
    return route.fulfill({ path: fileURLToPath(file) });
  });
  await page.goto('http://studio.test/');
  await page.locator(configured ? '#publish' : '#configure-server').waitFor();
  assert.equal(await page.locator('#reader').isVisible(), false);
  return { page, api, calls };
}

async function assertReady(page) {
  const button = page.locator('#use-server');
  await button.waitFor();
  assert.equal(await button.innerText(), '检查整站');
  // click 会自动滚动，必须在点击前检查按钮是否完整落在弹窗内。
  assert.ok(await button.evaluate(el => {
    const box = el.getBoundingClientRect();
    const dialog = el.closest('dialog').getBoundingClientRect();
    return box.top >= dialog.top && box.bottom <= dialog.bottom &&
      box.left >= dialog.left && box.right <= dialog.right;
  }), '部署后的主操作应在首屏可见');
}

test('创作台仅向已配置的服务器发布', async t => {
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    t.skip('未安装 Playwright Chromium');
  });
  if (!browser) return;
  t.after(() => browser.close());

  await t.test('未配置时仅引导设置，保存后立即显示服务器操作，不主动查询远程版本', async t => {
    const { page, calls } = await studio(t, browser, { configured: false });
    for (const id of ['publish', 'check', 'history']) {
      assert.equal(await page.locator('#' + id).isVisible(), false);
    }
    await page.locator('#ai-site').click();
    await page.locator('#server').waitFor();
    assert.equal(await page.locator('#site-check').isVisible(), false);
    assert.equal(await page.locator('#destination, #switch').count(), 0);
    assert.doesNotMatch(await page.locator('body').innerText(), /本地演示站|发布到本地/);
    await page.keyboard.press('Escape');
    await page.locator('#configure-server').click();
    await page.locator('#host').fill(remote.host);
    await page.locator('#domain').fill(origin);
    await page.locator('#save-remote').click();
    await page.locator('#dialog .notice').filter({ hasText: '已保存' }).waitFor();
    assert.equal(await page.locator('#use-server').isVisible(), false);
    await page.keyboard.press('Escape');
    await page.locator('#publish').waitFor();
    assert.match(await page.locator('#dest').innerText(), /blog\.example\.com/);
    assert.match(await page.locator('#publish').innerText(), /发布到服务器/);
    assert.equal(await page.locator('#configure-server').isVisible(), false);
    assert.equal(await page.locator('#reader').isVisible(), false);
    for (const id of ['check', 'history']) {
      const button = page.locator('#' + id);
      assert.ok(await button.isVisible() && await button.isEnabled());
    }
    assert.deepEqual(calls, []);
  });

  await t.test('部署完成与窄屏重开都能直接检查，确认后才向服务器发布', async t => {
    const { page, api, calls } = await studio(t, browser);
    api.deploymentStart = { ...success, status: 'running', progress: 55, stage: '上传运行文件', report: undefined };
    await page.locator('#server-settings').click();
    await page.locator('#deploy').click();
    await page.locator('#deploy-log').waitFor();
    assert.equal(await page.locator('#use-server').isVisible(), false);
    await assertReady(page);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#server-settings').click();
    await assertReady(page);
    await page.locator('#deploy-summary').click();
    await page.locator('#deploy-log').waitFor();
    assert.deepEqual(calls, []);
    await page.locator('#use-server').click();
    await page.locator('#apply').waitFor();
    assert.match(await page.locator('#dialog').innerText(), /blog\.example\.com/);
    assert.deepEqual(calls, [['check', origin]]);
    assert.equal(await page.locator('#reader').isVisible(), false);
    await page.locator('#apply').click();
    await page.locator('#dialog-title').filter({ hasText: '发布成功' }).waitFor();
    assert.deepEqual(calls, [['check', origin], ['publish', origin]]);
    await page.keyboard.press('Escape');
    await page.locator('#reader').waitFor();
    assert.equal(await page.locator('#reader').getAttribute('href'), origin + '/');
  });

  await t.test('检测就绪后检查失败可重试，取消确认不会发布', async t => {
    const { page, calls } = await studio(t, browser, { failCheck: true });
    await page.locator('#server-settings').click();
    await page.locator('#inspect').click();
    await assertReady(page);
    await page.locator('#use-server').click();
    await page.locator('#retry-check').click();
    await page.locator('#apply').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(calls, [['check', origin], ['check', origin]]);
  });

  await t.test('检查结果无变化时只提供预览，保留线上版本入口', async t => {
    const { page, api, calls } = await studio(t, browser);
    api.check = {
      ...plan, base: 'r0', changes: { added: [], updated: [], removed: [] },
      warnings: ['hello 使用未加密外链 http://example.com/'],
    };
    await page.locator('#check').click();
    await page.getByText('检查通过，内容已是最新').waitFor();
    assert.equal(await page.locator('#apply').count(), 0);
    assert.equal(await page.locator('#dialog a').getAttribute('href'), 'http://127.0.0.1:4334/');
    await page.locator('.publish-warnings summary').click();
    await page.getByText(api.check.warnings[0]).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#reader').waitFor();
    assert.deepEqual(calls, [['check', origin]]);
  });

  await t.test('历史记录与恢复只操作当前服务器，恢复前再次确认', async t => {
    const { page, api, calls } = await studio(t, browser);
    const version = { createdAt: '2026-01-02T00:00:00Z', posts: 1 };
    api.history = { current: 'r2', versions: [{ ...version, id: 'r2' }, { ...version, id: 'r1' }] };
    api.plan = { ...plan, base: 'r2' };
    api.restore = { current: 'r1' };
    await page.locator('#history').click();
    await page.locator('[data-restore="r1"]').click();
    await page.getByText('确认恢复整站').waitFor();
    assert.deepEqual(calls, [['history', origin], ['plan', origin]]);
    await page.locator('#apply').click();
    await page.getByText('已恢复到所选版本').waitFor();
    assert.deepEqual(calls.at(-1), ['restore', origin]);
  });

  await t.test('修改设置后检测尚未就绪，旧的检查入口不再可用', async t => {
    const { page, api, calls } = await studio(t, browser);
    await page.locator('#server-settings').click();
    await page.locator('#deploy').click();
    await assertReady(page);
    await page.locator('#edit-server').click();
    api.remoteSave = { ...remote, origin: 'https://new.example.com' };
    await page.locator('#domain').fill(api.remoteSave.origin);
    assert.equal(await page.locator('#use-server').isVisible(), false);
    api.remoteDeploy = { state: 'fresh', message: '尚未部署' };
    await page.locator('#inspect').click();
    await page.locator('#dialog').filter({ hasText: '尚未部署' }).waitFor();
    assert.equal(await page.locator('#use-server').isVisible(), false);
    assert.match(await page.locator('#dest').innerText(), /new\.example\.com/);
    assert.deepEqual(calls, []);
  });

  await t.test('清空已发布文章同时核对下线篇数和目标域名', async t => {
    const { page, api, calls } = await studio(t, browser);
    api.check = {
      ...plan, base: 'r0', nextCount: 0,
      changes: { added: [], updated: [], removed: plan.changes.added },
    };
    await page.locator('#publish').click();
    const apply = page.locator('#apply');
    await apply.waitFor();
    assert.ok(await apply.isDisabled());
    await page.locator('#number').fill('1');
    await page.locator('#verify-site').fill('other.example.com');
    assert.ok(await apply.isDisabled());
    await page.locator('#number').fill('2');
    await page.locator('#verify-site').fill('blog.example.com');
    assert.ok(await apply.isDisabled());
    await page.locator('#number').fill('1');
    assert.ok(await apply.isEnabled());
    assert.deepEqual(calls, [['check', origin]]);
    const submitted = page.waitForRequest('**/api/publish');
    await apply.click();
    const { target, confirmCount, confirmHost } = (await submitted).postDataJSON();
    assert.deepEqual([target, confirmCount, confirmHost], [origin, 1, 'blog.example.com']);
  });
});
