import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readPost, readPosts, savePost } from '../tools/content.mjs';
import { createPostScanner } from '../tools/studio/documents/scan.mjs';

const base = 'src/content/posts';
const directory = slug => join(base, slug);
const file = slug => join(directory(slug), 'index.md');
const date = '2026-12-30T12:00:00+08:00';
const published = { title: '测试', tags: ['原标签'], body: '正文', status: 'published', publishedAt: date };

async function workspace(t) {
  const cwd = process.cwd();
  const root = await mkdtemp(join(tmpdir(), 'ink-scan-'));
  t.after(async () => {
    process.chdir(cwd);
    await rm(root, { recursive: true, force: true });
  });
  process.chdir(root);
  await mkdir(base, { recursive: true });
}

test('连续检查只读新增和变化的原稿，删除后重建也要重读', async t => {
  await workspace(t);
  const loads = [];
  const scan = createPostScanner({ base, directory, async loadRecord(path, slug, now) {
    loads.push(slug);
    return { post: await readPost(slug, now) };
  } });
  for (const slug of ['one', 'two']) await savePost({ ...published, slug }, true);
  const fixed = new Date('2000-01-01');
  await utimes(file('two'), fixed, fixed);
  const first = await scan();
  assert.deepEqual(loads.splice(0).sort(), ['one', 'two']);
  assert.deepEqual(await scan(), first);
  assert.deepEqual(loads, []);

  // 模拟同步工具替换相同大小、相同修改时间的原稿。
  const source = await readFile(file('two'), 'utf8');
  await writeFile('replacement.md', source.replace('正文', '新文'));
  await utimes('replacement.md', fixed, fixed);
  await rename('replacement.md', file('two'));
  await savePost({ ...published, slug: 'three' }, true);
  const next = await scan();
  assert.equal(next.find(post => post.slug === 'two').body.trimEnd(), '新文');
  assert.deepEqual(loads.splice(0).sort(), ['three', 'two']);
  await rename(directory('one'), directory('.removed'));
  assert.deepEqual((await scan()).map(post => post.slug), ['three', 'two']);
  assert.deepEqual(loads, []);
  await rename(directory('.removed'), directory('one'));
  await scan();
  assert.deepEqual(loads, ['one']);
});

test('缓存命中时重算到期状态，修改返回值不污染稿件，损坏的原稿不能沿用旧缓存', async t => {
  await workspace(t);
  const saved = await savePost({ ...published, slug: 'one' }, true);
  const due = Date.parse(date);
  const [before] = await readPosts(due - 1);
  assert.equal(before.visible, false);
  before.title = '改错了';
  before.tags.push('临时');
  const [after] = await readPosts(due);
  assert.equal(after.visible, true);
  assert.deepEqual(after, { ...saved, visible: true });
  await writeFile(file('one'), '损坏的原稿');
  await assert.rejects(readPosts(due), /YAML/);
  await writeFile(file('one'), '---\ntitle: 改成草稿\n---\n修订');
  const [draft] = await readPosts(due);
  assert.equal(draft.visible, false);
  assert.equal(draft.title, '改成草稿');
  await assert.rejects(savePost(saved, false), /外部编辑器/);
});

test('缓存命中前仍拒绝被替换为符号链接的原稿', { skip: process.platform === 'win32' }, async t => {
  await workspace(t);
  await savePost({ ...published, slug: 'note' }, true);
  await readPosts();
  await rename(file('note'), join(directory('note'), 'copy.md'));
  await symlink('copy.md', file('note'));
  await assert.rejects(readPosts(), /无效的文章路径/);
});

test('读盘期间被替换的文章不会写入缓存', async t => {
  await workspace(t);
  await savePost({ ...published, slug: 'note' }, true);
  let first = true;
  const scan = createPostScanner({ base, directory, async loadRecord(path, slug, now) {
    const post = await readPost(slug, now);
    if (first) await writeFile(path, '---\ntitle: 新标题\n---\n修改');
    first = false;
    return { post };
  } });
  await assert.rejects(scan(), /文章有变化/);
  assert.equal((await scan())[0].title, '新标题');
});
