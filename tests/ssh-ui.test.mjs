import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import test from 'node:test';
import { savedServer } from '../tools/studio/remote.mjs';
import { sshFixture } from './fixtures/ssh.mjs';
import { studioBrowser, studioPage } from './fixtures/studio.mjs';

async function settings(t, browser) {
  const { api, file, configPath } = await sshFixture(t);
  const saved = () => savedServer(file);
  const lookups = [];
  // 只有别名解析和保存走临时文件。检测、部署等接口一律不接入。
  const page = await studioPage(t, browser, async (action, data) => {
    if (action === 'list') return { json: { posts: [] } };
    if (action === 'siteInfo') return { json: { remote: await saved() } };
    if (action === 'deploymentStatus') return { json: null };
    if (action === 'sshHost') lookups.push(data.alias);
    if (action !== 'sshHost' && action !== 'remoteSave') return;
    try { return { json: await api[action](data) }; }
    catch (error) { return { status: 400, json: { error: error.message } }; }
  });
  const host = page.locator('#host');
  const open = async () => {
    await page.locator('#server-settings').click();
    await host.waitFor();
  };
  const reopen = async () => {
    await page.keyboard.press('Escape');
    await open();
  };
  const save = async () => {
    await page.locator('#save-remote').click();
    await page.locator('.notice').filter({ hasText: '已保存设置' }).waitFor();
    return saved();
  };
  await open();
  return { page, host, save, saved, reopen, configPath, lookups };
}

test('服务器设置直接输入本机 SSH 别名', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;

  await t.test('直接输入别名读取有效配置，保存后回填别名，显式用户名覆盖默认值', async t => {
    const { page, host, save, reopen } = await settings(t, browser);
    const user = page.locator('#username');
    assert.equal(await page.locator('#ssh-alias, #ssh-refresh, #server-options select').count(), 0);
    await host.fill('blog');
    await page.locator('#ssh-info').waitFor();
    assert.equal(await page.locator('#ssh-hostname').innerText(), '192.0.2.33');
    assert.equal(await page.locator('#ssh-user').innerText(), 'blog-user');
    assert.equal(await page.locator('#ssh-port').innerText(), '2211');
    assert.deepEqual(await page.locator('#ssh-keys code').allTextContents(), ['~/.ssh/blog deploy', '~/.ssh/second']);
    const initial = await save();
    assert.equal(initial.host, 'blog');
    assert.equal(initial.sshAlias, 'blog');
    assert.equal(initial.origin, 'http://192.0.2.33');
    await reopen();
    assert.equal(await host.inputValue(), 'blog');
    assert.equal(await user.inputValue(), '');
    assert.equal(await page.locator('#domain').inputValue(), '');
    await user.fill('writer');
    await page.locator('#ssh-user').filter({ hasText: 'writer' }).waitFor();
    const changed = await save();
    assert.equal(changed.host, 'writer@blog');
    assert.equal(changed.sshAlias, 'blog');
    assert.notEqual(changed.sshRevision, initial.sshRevision);
    await reopen();
    await page.locator('#ssh-info').waitFor();
    assert.equal(await user.inputValue(), 'writer');
    assert.equal(await host.inputValue(), 'blog');
    assert.equal(await page.locator('#ssh-user').innerText(), 'writer');
  });

  await t.test('未匹配的普通主机名可另填访问地址，不能沿用上一次别名的 IP', async t => {
    const { page, host, save, saved } = await settings(t, browser);
    await host.fill('blog');
    await page.locator('#ssh-info').waitFor();
    await host.fill('other');
    await page.locator('#ssh-status').filter({ hasText: '未在本机' }).waitFor();
    assert.ok(await page.locator('#ssh-info').isHidden());
    await page.locator('#save-remote').click();
    await page.locator('.notice.error').filter({ hasText: 'IPv4' }).waitFor();
    assert.equal(await saved(), null);
    await page.locator('#domain').fill('blog.mydomain.test');
    const manual = await save();
    assert.equal(manual.host, 'other');
    assert.equal(manual.origin, 'https://blog.mydomain.test');
    assert.equal(manual.sshAlias, undefined);
  });

  await t.test('读取别名期间切换为 IP，不接受迟到的主机信息，也不为 IP 查询别名', async t => {
    const { page, host, save, lookups } = await settings(t, browser);
    const pending = Promise.withResolvers();
    await page.route('**/api/sshHost', async route => {
      await pending.promise;
      await route.fallback();
    });
    const started = page.waitForRequest('**/api/sshHost');
    await host.fill('blog');
    await started;
    assert.ok(await page.locator('#deploy').isDisabled());
    await host.fill('192.0.2.55');
    const response = page.waitForResponse('**/api/sshHost');
    pending.resolve();
    await (await response).finished();
    const direct = await save();
    assert.ok(await page.locator('#ssh-info').isHidden());
    assert.deepEqual(lookups, ['blog']);
    assert.equal(direct.host, '192.0.2.55');
    assert.equal(direct.origin, 'http://192.0.2.55');
    assert.equal(direct.sshAlias, undefined);
  });

  await t.test('已保存的别名被移除后，即使填写了域名也不能降级为普通主机', async t => {
    const { page, host, save, saved, reopen, configPath } = await settings(t, browser);
    await host.fill('blog');
    await page.locator('#domain').fill('blog.mydomain.test');
    const initial = await save();
    await writeFile(configPath, 'Host backup\n');
    await page.locator('#username').fill('writer');
    const missing = page.locator('#ssh-status.error').filter({ hasText: '未找到' });
    await missing.waitFor();
    assert.ok(await page.locator('#save-remote').isDisabled());
    await reopen();
    await missing.waitFor();
    assert.equal(await host.inputValue(), 'blog');
    assert.ok(await page.locator('#save-remote').isDisabled());
    assert.ok(await page.locator('#deploy').isDisabled());
    assert.deepEqual(await saved(), initial);
    await host.fill('192.0.2.55');
    assert.ok(await page.locator('#save-remote').isEnabled());
  });
});
