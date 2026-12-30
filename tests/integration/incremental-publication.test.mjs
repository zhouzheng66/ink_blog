import test from 'node:test';
import { packageFixture } from '../fixtures/installed.mjs';

// 在同一份隔离安装中运行真实构建与发布引擎，不启动网络服务。
test('增量发布 · 改正文、改标题、下线和恢复旧版，整站始终完整', async t => {
  const { run } = await packageFixture(t);
  await run('--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { readFile, realpath, rm } from 'node:fs/promises';
    import { join, resolve } from 'node:path';
    import { savePost } from './tools/content.mjs';
    import { createPublisher } from './tools/release/index.mjs';
    import { snapshotFiles } from './tools/release/files.mjs';

    const root = resolve('.ink/test');
    const publisher = createPublisher({ root, origin: 'https://sample.test' });
    const current = join(root, 'current');
    const snapshot = async () => snapshotFiles(await realpath(current));
    const page = n => readFile(join(current, 'posts/entry-' + n + '/index.html'), 'utf8');
    const check = async (rendered, reused) => {
      const plan = await publisher.check();
      assert.equal(plan.build.rendered, rendered, '重建文章数');
      assert.equal(plan.build.reused, reused, '复用文章数');
      assert.equal(plan.nextCount, rendered + reused);
      return plan;
    };

    let middle;
    for (let n = 1; n <= 5; n++) {
      const post = await savePost({
        slug: 'entry-' + n, title: '文章第' + n + '篇', body: '最初的正文' + n,
        status: 'published', publishedAt: '2025-01-0' + n + 'T00:00:00Z',
      }, true);
      if (n === 3) middle = post;
    }
    const first = await check(5, 0);
    assert.equal((await publisher.publish(first)).current, first.id);
    const original = await snapshot();

    const unchanged = await check(0, 5);
    assert.equal((await publisher.publish(unchanged)).current, first.id);
    middle = await savePost({ ...middle, body: '单篇修订后的新正文' }, false);
    const edited = await check(1, 4);
    assert.deepEqual(edited.changes.updated.map(p => p.slug), ['entry-3']);
    await publisher.publish(edited);
    assert.match(await page(3), /单篇修订后的新正文/);
    assert.match(await readFile(join(current, 'rss.xml'), 'utf8'), /单篇修订后的新正文/);
    const revised = await snapshot();
    for (const n of [1, 2, 4, 5]) {
      const key = 'posts/entry-' + n + '/index.html';
      assert.deepEqual(revised[key], original[key], key + ' 应保持字节不变');
    }

    await savePost({ ...middle, title: '中间一篇的新标题' }, false);
    const renamed = await check(3, 2);
    await publisher.publish(renamed);
    for (const n of [2, 3, 4]) assert.match(await page(n), /中间一篇的新标题/);
    const index = JSON.parse(await readFile(join(current, 'search-index.txt'), 'utf8'));
    assert.equal(index.find(p => p.slug === 'entry-3').title, '中间一篇的新标题');

    await rm('src/content/posts/entry-3', { recursive: true });
    const removed = await check(2, 2);
    assert.deepEqual(removed.changes.removed.map(p => p.slug), ['entry-3']);
    await assert.rejects(publisher.publish(removed), /下线篇数/);
    assert.equal((await publisher.status()).current, renamed.id);
    await publisher.publish({ ...removed, confirmCount: 1 });
    await assert.rejects(page(3), { code: 'ENOENT' });
    assert.ok((await page(2)).includes('/posts/entry-4/'));
    assert.ok((await page(4)).includes('/posts/entry-2/'));
    for (const path of ['search-index.txt', 'rss.xml', 'sitemap-0.xml']) {
      assert.doesNotMatch(await readFile(join(current, path), 'utf8'), /entry-3/);
    }

    const restore = await publisher.planRestore(first.id);
    assert.deepEqual(restore.changes.added.map(p => p.slug), ['entry-3']);
    assert.equal((await publisher.restore(restore)).current, first.id);
    assert.deepEqual(await snapshot(), original, '恢复后的每个文件都应与首发完全一致');
    await assert.rejects(readFile('src/content/posts/entry-3/index.md'), { code: 'ENOENT' });
  `);
});
