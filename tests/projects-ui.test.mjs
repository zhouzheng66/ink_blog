import assert from 'node:assert/strict';
import test from 'node:test';
import { projectHandlers } from '../tools/studio/projects.mjs';
import { projectFixture } from './fixtures/project.mjs';
import { studioBrowser, studioPage } from './fixtures/studio.mjs';

const original = { name: '画板', description: '随手画', color: 'blue' };
const added = { name: '手记 <b>1</b>', description: '一件作品的诞生', href: '/posts/notes/' };

async function open(t, browser, projects = []) {
  const { root } = await projectFixture(t);
  const api = projectHandlers(root);
  if (projects.length) await api.projectsSave({ ...await api.projectsInfo(), projects });
  const page = await studioPage(t, browser, async (action, data) => {
    if (action === 'list') return { json: { posts: [] } };
    if (!Object.hasOwn(api, action)) return;
    try { return { json: await api[action](data) }; }
    catch (error) { return { status: 400, json: { error: error.message } }; }
  });
  await page.click('#projects');
  await page.locator('#project-manager').waitFor();
  return {
    api, page, rows: page.locator('#project-list li'),
    saved: async () => (await api.projectsInfo()).projects,
    button: name => page.getByRole('button', { name, exact: true }),
  };
}

test('创作台 · 我的作品', async t => {
  const browser = await studioBrowser(t);
  if (!browser) return;

  await t.test('从空列表添加、改名、隐藏、再次展示，删除须二次确认', async t => {
    const { page, rows, button, saved } = await open(t, browser);
    await page.getByText('还没有作品').waitFor();
    assert.equal(await page.locator('#project-manager a').getAttribute('href'), 'http://127.0.0.1:4321/#projects');
    await button('添加作品').click();
    await page.fill('#project-name', added.name);
    await page.fill('#project-description', '  ');
    await button('保存作品').click();
    assert.ok(await page.locator('#project-description:invalid').count());
    await page.fill('#project-description', added.description);
    await page.fill('#project-href', 'javascript:bad()');
    await button('保存作品').click();
    await page.getByRole('alert').filter({ hasText: '作品链接' }).waitFor();
    assert.deepEqual(await saved(), []);
    await page.fill('#project-href', added.href);
    await page.keyboard.press('Control+s');
    await rows.getByText(added.name, { exact: true }).waitFor();
    assert.equal(await rows.locator('b').count(), 0);
    assert.deepEqual(await saved(), [added]);

    await button('编辑 ' + added.name).click();
    await page.fill('#project-name', '新手记');
    await page.fill('#project-href', '');
    await page.click('#project-visible');
    await button('保存作品').click();
    await rows.getByText('已隐藏').waitFor();
    assert.deepEqual(await saved(), [{ name: '新手记', description: added.description, hidden: true }]);
    await button('完成').click();
    await page.click('#projects');
    await button('编辑 新手记').click();
    assert.equal(await page.isChecked('#project-visible'), false);
    await page.click('#project-visible');
    await button('保存作品').click();
    await rows.getByText('首页和关于页').waitFor();
    await button('编辑 新手记').click();
    await button('删除作品').click();
    await button('继续编辑').click();
    assert.equal((await saved()).length, 1);
    await button('删除作品').click();
    await button('确认删除').click();
    await page.getByText('还没有作品').waitFor();
    assert.deepEqual(await saved(), []);
  });

  await t.test('移动作品立即更新可见顺序，保留手写扩展字段，窄屏编辑长内容不溢出', async t => {
    const long = { name: 'A'.repeat(80), description: 'B'.repeat(300), href: '/' + 'x'.repeat(2047) };
    const hidden = { ...original, name: '未公开', hidden: true };
    const rest = [hidden, long, { ...original, name: '日历' }];
    const { page, button, rows, saved } = await open(t, browser, [added, ...rest, original]);
    await page.setViewportSize({ width: 320, height: 700 });
    const fits = () => page.locator('#dialog').evaluate(el => el.scrollWidth <= el.clientWidth);
    assert.ok(await fits());
    assert.equal(await rows.last().locator('.badge').innerText(), '仅首页');
    assert.equal(await button('下移 画板').isDisabled(), true);
    await button('上移 画板').click();
    await rows.last().getByText('日历').waitFor();
    assert.deepEqual(await saved(), [added, hidden, long, original, rest[2]]);
    assert.equal(await rows.nth(3).locator('.badge').innerText(), '首页和关于页');
    await button('下移 画板').click();
    await rows.last().getByText('画板').waitFor();
    await button('编辑 画板').click();
    await page.fill('#project-description', '图画');
    await button('保存作品').click();
    await rows.last().getByText('图画').waitFor();
    assert.deepEqual((await saved()).at(-1), { ...original, description: '图画' });
    await button('编辑 ' + long.name).click();
    assert.ok(await fits());
    await button('取消').click();
    await button('完成').click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });

  await t.test('过期保存保留表单，Esc 可继续编辑或放弃，均不覆盖另一窗口的修改', async t => {
    const { api, page, button, saved } = await open(t, browser, [original]);
    await button('编辑 画板').click();
    await page.fill('#project-name', '我的修改');
    await api.projectsSave({ ...await api.projectsInfo(), projects: [added] });
    await button('保存作品').click();
    await page.getByText(/已变化/).waitFor();
    await page.keyboard.press('Escape');
    await button('继续编辑').click();
    assert.equal(await page.inputValue('#project-name'), '我的修改');
    await page.keyboard.press('Escape');
    await button('放弃修改').click();
    await button('完成').click();
    assert.deepEqual(await saved(), [added]);
  });
});
