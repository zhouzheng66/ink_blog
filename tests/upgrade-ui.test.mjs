import assert from 'node:assert/strict';
import test from 'node:test';
import { studioBrowser, studioPage } from './fixtures/studio.mjs';

const remote = { host: 'writer@192.0.2.8', dir: '/srv/blog', origin: 'https://blog.example.com' };
const available = {
  state: 'available', localVersion: 'v1.1.0 · 12345678', serverVersion: 'v1.0.0 · abcdef12',
  message: '服务器运行正常，可以升级。', changes: ['更新像素墙服务', '更新发布脚本'], token: 'reviewed',
};
const running = { id: 'job', status: 'running', kind: 'upgrade', stage: '正在备份', progress: 45, lines: ['开始升级'] };
const success = {
  ...running, status: 'success', stage: '升级完成', progress: 100,
  report: {
    state: 'upgraded', localVersion: available.localVersion, serverVersion: available.localVersion,
    message: '升级完成，健康检查通过。', backup: '.ink-upgrades/abcdefgh',
  },
};

async function settings(t, browser, status = null) {
  const calls = [];
  const api = {
    list: { posts: [], remote: remote.origin }, siteInfo: { remote },
    remoteSave: remote, upgradeCheck: available, upgradeStart: running, deploymentStatus: status,
  };
  const page = await studioPage(t, browser, (name, data) => {
    calls.push({ name, data });
    if (name === 'upgradeStart') api.deploymentStatus = api.upgradeStart;
    if (Object.hasOwn(api, name)) return { json: api[name] };
  });
  const open = () => page.locator('#server-settings').click();
  const check = () => page.getByRole('button', { name: '检查升级', exact: true }).click();
  await open();
  return { page, api, open, check, calls };
}

test('服务器程序升级', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;

  await t.test('部署就绪后可检查版本，确认才提交，关闭后可恢复任务并查看备份', async t => {
    const { page, api, open, check, calls } = await settings(t, browser, {
      id: 'deploy', status: 'success', stage: '部署完成', report: { state: 'ready' },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#ready-upgrade-check').waitFor();
    await check();
    const start = page.getByRole('button', { name: '一键升级' });
    await start.waitFor();
    assert.ok(await start.evaluate(button => {
      const box = button.getBoundingClientRect();
      const bounds = button.closest('dialog').getBoundingClientRect();
      return box.top >= bounds.top && box.bottom <= bounds.bottom && box.height >= 40;
    }), '窄屏检查完成后一键升级按钮应完整可见');
    assert.equal(await page.locator('#upgrade-local').innerText(), available.localVersion);
    assert.equal(await page.locator('#upgrade-server').innerText(), available.serverVersion);
    assert.equal(await page.locator('#upgrade-status').innerText(), available.message);
    assert.match(await page.locator('#upgrade-actions').innerText(), /网站和像素墙将短暂停服.*自动回滚/);
    await page.getByText('查看更新内容').click();
    assert.deepEqual(await page.locator('#upgrade-changes li').allInnerTexts(), available.changes);
    assert.ok(await page.locator('dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
    assert.equal(calls.filter(c => c.name === 'upgradeStart').length, 0);
    await start.click();
    await page.locator('#deploy-target').filter({ hasText: '升级目标' }).waitFor();
    assert.ok(await page.locator('#deploy').isDisabled());
    await page.keyboard.press('Escape');
    await open();
    await page.locator('#deploy-stage').filter({ hasText: running.stage }).waitFor();
    api.deploymentStatus = success;
    await page.locator('#upgrade-backup').filter({ hasText: remote.dir + '/' + success.report.backup }).waitFor();
    assert.equal(await page.locator('#upgrade-server').innerText(), available.localVersion);
    assert.ok(await start.isHidden());
    assert.equal(await page.locator('#deploy-summary').innerText(), '升级详情与日志');
    assert.deepEqual(calls.filter(c => c.name === 'upgradeStart').map(c => c.data),
      [{ ...remote, token: available.token, fingerprint: '' }]);
    assert.equal(calls.filter(c => c.name === 'remoteSave').length, 1);
    assert.ok(!calls.some(c => ['deploymentStart', 'remoteDeploy', 'publish'].includes(c.name)));
  });

  await t.test('更改目标后移除升级按钮，已是最新或不兼容时只能检查', async t => {
    const { page, api, calls, check } = await settings(t, browser);
    await check();
    await page.locator('#upgrade').waitFor();
    await page.locator('#domain').fill('another.example.com');
    assert.ok(await page.locator('#upgrade-info').isHidden());
    await page.locator('#domain').fill(remote.origin);
    for (const state of ['current', 'blocked']) {
      api.upgradeCheck = { state, message: state === 'current' ? '已是最新版本' : '旧站点需先迁移' };
      await check();
      await page.locator('#upgrade-status').filter({ hasText: api.upgradeCheck.message }).waitFor();
      assert.ok(await page.locator('#upgrade').isHidden());
      assert.ok(await page.locator('#upgrade-changes').isHidden());
    }
    assert.ok(!calls.some(c => c.name === 'upgradeStart'));
  });

  await t.test('指纹确认只重新检测，失败时显示实际回滚结果', async t => {
    const { page, api, calls, check } = await settings(t, browser);
    api.upgradeCheck = { state: 'verify', fingerprint: 'SHA256:example' };
    await check();
    await page.locator('#report').filter({ hasText: 'SHA256:example' }).waitFor();
    api.upgradeCheck = available;
    await page.locator('#trust-server').click();
    await page.locator('#upgrade').waitFor();
    assert.deepEqual(calls.filter(c => c.name === 'upgradeCheck').map(c => c.data.fingerprint), ['', 'SHA256:example']);
    assert.ok(!calls.some(c => c.name === 'upgradeStart'));
    api.upgradeStart = { ...running, status: 'failed', stage: '升级失败', error: '健康检查失败，已回滚至原版本。' };
    await page.locator('#upgrade').click();
    await page.locator('#deploy-error').filter({ hasText: api.upgradeStart.error }).waitFor();
    assert.equal(calls.find(c => c.name === 'upgradeStart').data.fingerprint, 'SHA256:example');
    assert.ok(await page.locator('#upgrade').isHidden());
    assert.ok(await page.locator('#upgrade-check').isEnabled());
  });

  await t.test('升级提交回包丢失后只读取任务状态，不重发请求', async t => {
    const { page, api, check } = await settings(t, browser);
    let requests = 0;
    await page.route('**/api/upgradeStart', route => {
      requests++;
      api.deploymentStatus = success;
      return route.abort();
    });
    await check();
    await page.locator('#upgrade').click();
    await page.locator('#upgrade-backup').waitFor();
    assert.equal(requests, 1);
  });

  await t.test('升级请求没有到达时，不能误报上次任务的成功结果', async t => {
    const { page, api, check } = await settings(t, browser);
    await page.route('**/api/upgradeStart', route => {
      api.deploymentStatus = { ...success, startedAt: Date.now() - 60000 };
      return route.abort();
    });
    await check();
    await page.locator('#upgrade').click();
    await page.locator('.notice.error').filter({ hasText: '未找到本次任务记录' }).waitFor();
    assert.ok(await page.locator('#upgrade-backup').isHidden());
  });
});
