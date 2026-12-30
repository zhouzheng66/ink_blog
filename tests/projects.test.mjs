import assert from 'node:assert/strict';
import { readFile, readdir, rename, symlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { projectHandlers } from '../tools/studio/projects.mjs';
import { projectFixture } from './fixtures/project.mjs';

const path = 'src/content/pages/about.md';
const first = { name: '画板', description: '一起画画' };
const second = { name: '2026-01-01', description: '新年第一天\n---\n旅行手记', href: '/posts/trip/' };

async function setup(t, source) {
  const { root, write } = await projectFixture(t);
  if (source) await write(path, source);
  const file = join(root, path);
  return { ...projectHandlers(root), file, read: () => readFile(file, 'utf8'), write: data => write(path, data) };
}

test('作品排序和编辑保留扩展字段、关于页资料及原文，支持隐藏、取消隐藏和清空', async t => {
  const title = '\uFEFF---\r\ntitle: "关于我" # 标题\r\ncustom: 42\r\n';
  const body = '---  \r\n\r\n你好！  \r\n\r\n---\r\n保留尾部空格  ';
  const source = title + 'projects:\r\n  - name: 画板\r\n    description: 一起画画\r\n    color: blue\r\n' + body;
  const { projectsInfo, projectsSave, read } = await setup(t, source);
  const current = await projectsInfo();
  assert.deepEqual(current.projects, [{ ...first, color: 'blue' }]);
  assert.equal(await read(), source);
  const edited = { ...current.projects[0], name: '新画板', href: 'https://example.com/?a=1&b=2', hidden: true };
  const saved = await projectsSave({ ...current, projects: [second, edited] });
  assert.deepEqual(saved.projects, [second, edited]);
  assert.deepEqual(await projectsInfo(), saved);
  const content = await read();
  assert.ok(content.startsWith(title) && content.endsWith(body));
  assert.doesNotMatch(content, /(?<!\r)\n/);
  assert.match(content, /name: "2026-01-01"/);
  const shown = await projectsSave({ ...saved, projects: [{ ...edited, name: ' 画板 ', href: ' ', hidden: false }] });
  assert.deepEqual(shown.projects, current.projects);
  assert.doesNotMatch(await read(), /href:|hidden:/);
  await projectsSave({ ...shown, projects: [] });
  assert.equal(await read(), title + 'projects: []\r\n' + body);
});

test('手写作品的注释在改名、增加链接和调整顺序时随原项保留', async t => {
  const { projectsInfo, projectsSave, read } = await setup(t,
    '---\ntitle: 关于我\nprojects:\n  - name: 画板 # 备注\n    description: 一起画画\n---\n');
  const project = { ...first, name: '2026-01-01', href: '/archive/' };
  const edited = await projectsSave({ ...await projectsInfo(), projects: [project] });
  assert.deepEqual(edited.projects, [project]);
  const added = await projectsSave({ ...edited, projects: [project, first] });
  await projectsSave({ ...added, projects: [first, project] });
  assert.match(await read(), /name: "画板"[^]*name: "2026-01-01" # 备注/);
});

test('兼容未填写作品字段的旧关于页，允许长度上限和站内锚点', async t => {
  const { projectsInfo, projectsSave } = await setup(t, '---\ntitle: 关于我\n---');
  const current = await projectsInfo();
  assert.deepEqual(current.projects, []);
  const projects = [
    { name: '画'.repeat(80), description: '图'.repeat(300), href: '/' + 'a'.repeat(2047) },
    { ...first, href: 'http://example.org/' }, { ...second, href: '/#projects' },
  ];
  await projectsSave({ ...current, projects });
  assert.deepEqual((await projectsInfo()).projects, projects);
});

test('拒绝格式错误、空白、超长或包含危险链接的作品，保留原文件', async t => {
  const { projectsInfo, projectsSave, read } = await setup(t);
  const current = await projectsInfo();
  const source = await read();
  const links = [
    'javascript:alert(1)', 'data:text/html,x', '//example.org/', '/\\example.org/', '/\t/example.org',
    'ftp://example.org', 'example.org', 'https://', 'https:///example.org', 'https://a b', '/a\u0000b',
    '/' + 'a'.repeat(2048), 123,
  ];
  for (const invalid of [
    { name: ' ' }, { name: '图'.repeat(81) }, { name: 1 }, { description: '\n' },
    { description: '文'.repeat(301) }, { description: null }, { hidden: 'false' },
    ...links.map(href => ({ href })),
  ]) {
    await assert.rejects(projectsSave({ ...current, projects: [first, { ...second, ...invalid }] }), /第 2 项作品/);
  }
  await assert.rejects(projectsSave({ ...current, projects: {} }), /作品列表/);
  assert.equal(await read(), source);
});

test('并发保存和外部编辑都会让旧修订号失效，拒绝覆盖关于页', async t => {
  const { projectsInfo, projectsSave, read, write, file } = await setup(t);
  const current = await projectsInfo();
  await assert.rejects(projectsSave({ projects: [first] }), /重新打开/);
  const [a, b] = await Promise.allSettled([first, second].map(project =>
    projectsSave({ ...current, projects: [project] })));
  assert.equal(a.status, 'fulfilled');
  assert.match(b.reason.message, /重新打开/);
  const externallyEdited = await read() + '\n正文已在编辑器修改。';
  await write(externallyEdited);
  await assert.rejects(projectsSave({ ...a.value, projects: [] }), /重新打开/);
  assert.equal(await read(), externallyEdited);
  assert.deepEqual(await readdir(dirname(file)), ['about.md']);
});

test('损坏的关于页不被默认为空列表', async t => {
  const { projectsInfo, write, file } = await setup(t);
  for (const raw of ['正文', '---\ntitle: [\n---', '---\ntitle: 我\nprojects: null\n---', Buffer.from([0xff])]) {
    await write(raw);
    await assert.rejects(projectsInfo(), /关于页|作品列表/);
  }
  await rename(file, file + '.bak');
  await assert.rejects(projectsInfo(), /找不到关于页/);
});

test('拒绝读取或替换软链接指向的关于页', { skip: process.platform === 'win32' }, async t => {
  const { projectsInfo, projectsSave, file } = await setup(t);
  const current = await projectsInfo();
  await rename(file, file + '.bak');
  await symlink(file + '.bak', file);
  await assert.rejects(projectsInfo(), /普通文件/);
  await assert.rejects(projectsSave({ ...current, projects: [first] }), /普通文件/);
});
