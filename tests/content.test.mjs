import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readPosts, savePost, readPost, fields } from '../tools/content.mjs';
import { visibleAt } from '../src/lib/schema.mjs';

test('缺省草稿、未来稿、错误时间和未知状态不会被意外公开', () => {
  assert.equal(fields({ title: '示例' }).status, 'draft');
  assert.throws(() => fields({ title: '示例', status: 'public' }));
  assert.throws(() => fields({ title: '示例', status: 'published' }));
  const post = fields({
    title: '示例',
    status: 'published',
    publishedAt: '2026-01-01T08:00:00+08:00',
    tags: [' 读书', '读书', ''],
  });
  assert.deepEqual(post.tags, ['读书']);
  assert.equal(visibleAt(post, Date.parse('2025-12-31T23:59:59Z')), false);
  assert.equal(visibleAt(post, Date.parse('2026-01-01T00:00:00Z')), true);
});

test('新建、保存、外部版本冲突保护、禁止越界和重名覆盖', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'ink-author-'));
  const original = process.cwd();
  t.after(async () => {
    process.chdir(original);
    await rm(root, { recursive: true, force: true });
  });
  process.chdir(root);
  await mkdir('src/content/posts', { recursive: true });
  const post = await savePost({ slug: 'note', title: '测试', body: '第一段' }, true);
  assert.equal(post.visible, false);
  await assert.rejects(savePost(post, true), /已使用/);
  await assert.rejects(readPost('../index'), /网址短名/);
  const revised = await savePost({ ...post, status: 'published', title: '第二版' }, false);
  assert.equal(revised.slug, post.slug);
  assert.equal((await readPosts())[0].visible, true);
  await assert.rejects(savePost({ ...post, body: '陈旧内容' }, false), /外部编辑器/);
  assert.equal((await readPost(post.slug)).title, '第二版');
  await writeFile('src/content/posts/note/index.md', '---\ntitle: 外部修订\n---\n\n第三段');
  await assert.rejects(savePost(revised, false), /外部编辑器/);
  assert.equal((await readPost('note')).title, '外部修订');
});
