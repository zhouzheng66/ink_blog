import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { readPost, readPosts, savePost, withArticleWrite } from '../tools/content.mjs';
import { replaceArticle } from '../tools/studio/documents/write.mjs';

const draft = { slug: 'note', title: '并发测试', body: '初稿' };
const posts = 'src/content/posts';
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'ink-write-'));
  const original = process.cwd();
  t.after(async () => {
    process.chdir(original);
    await rm(root, { recursive: true, force: true });
  });
  process.chdir(root);
  await mkdir(posts, { recursive: true });
}

test('同时新建和重复保存只允许一次写入，旧请求不得覆盖已保存版本', async t => {
  await setup(t);
  const create = await Promise.allSettled([savePost(draft, true), savePost({ ...draft, body: '迟到' }, true)]);
  assert.equal(create[0].value.body.trimEnd(), draft.body);
  assert.match(create[1].reason.message, /短名已使用/);
  const edit = await Promise.allSettled(['新版', '另一个窗口', '新版'].map(body =>
    savePost({ ...create[0].value, body }, false)));
  assert.equal(edit[0].status, 'fulfilled');
  for (const item of edit.slice(1)) assert.match(item.reason.message, /外部编辑器/);
  assert.equal((await readPost('note')).body.trimEnd(), '新版');
  assert.deepEqual(await readdir(posts), ['note']);
  assert.deepEqual(await readdir('.'), ['src']);
});

test('不同稿件无需互相等待，同一稿件的前序操作失败后继续检查修订号', async t => {
  await setup(t);
  const saved = await savePost(draft, true);
  const wait = Promise.withResolvers();
  const first = withArticleWrite('note', async () => {
    await wait.promise;
    await writeFile(join(posts, 'note/index.md'), '---\ntitle: 新内容\n---\n外部修订');
    throw Error('模拟异常');
  });
  const stale = savePost({ ...saved, body: '待保存' }, false);
  const other = await savePost({ ...draft, slug: 'other' }, true);
  assert.equal(other.slug, 'other');
  wait.resolve();
  await Promise.all([assert.rejects(first, /模拟异常/), assert.rejects(stale, /外部编辑器/)]);
  const current = await readPost('note');
  assert.equal(current.title, '新内容');
  assert.equal((await savePost({ ...current, title: '修订后' }, false)).title, '修订后');
});

test('替换前校验失败保留原文，不遗留临时文件，新稿不占用已存在的空目录', async t => {
  await setup(t);
  const dir = join(posts, 'note');
  await mkdir(dir);
  await assert.rejects(savePost(draft, true), /短名已使用/);
  assert.deepEqual(await readdir(dir), []);
  const file = join(dir, 'index.md');
  await writeFile(file, '---\ntitle: 测试\n---\n原文');
  await assert.rejects(replaceArticle(file, '新版本', async () => { throw Error('模拟中断'); }), /模拟中断/);
  assert.match(await readFile(file, 'utf8'), /原文/);
  assert.deepEqual(await readdir(dir), ['index.md']);
  await mkdir(join(posts, '.new-interrupted'));
  assert.equal((await readPosts()).length, 1);
});
