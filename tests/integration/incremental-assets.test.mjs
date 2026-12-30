import test from 'node:test';
import { packageFixture } from '../fixtures/installed.mjs';

// 对照一次不读缓存的独立构建，确保复用文章的原图、封面、缩略图和正文资源都在。
test('增量发布 · 换图、缓存损坏、跨页锚点和站点模板变更', async t => {
  const { run } = await packageFixture(t);
  await run('--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { appendFile, readFile, writeFile } from 'node:fs/promises';
    import { join, resolve } from 'node:path';
    import sharp from 'sharp';
    import { savePost } from './tools/content.mjs';
    import { createPublisher } from './tools/release/index.mjs';
    import { snapshotFiles } from './tools/release/files.mjs';

    const origin = 'https://sample.test';
    const root = resolve('.ink/test');
    const publisher = createPublisher({ root, origin });
    const site = (id, dir = root) => join(dir, 'candidates', id, 'site');
    const picture = (n, color) => sharp({
      create: { width: 420, height: 230, channels: 3, background: color },
    }).png().toFile('src/content/posts/p-' + n + '/images/pic.png');
    const body = '正文摘要\\n\\n![图](./images/pic.png)\\n\\n## heading';
    const posts = [];
    for (let n = 1; n <= 3; n++) {
      posts[n] = await savePost({
        slug: 'p-' + n, title: '文章 ' + n, status: 'published', publishedAt: '2025-01-0' + n + 'T00:00:00Z',
        body: body + (n === 1 ? '\\n\\n[引用](/posts/p-3/#heading)' : ''),
      }, true);
      await picture(n, ['red', 'green', 'blue'][n - 1]);
    }
    const first = await publisher.check();
    await publisher.publish(first);
    await picture(2, 'yellow');
    const next = await publisher.check();
    assert.deepEqual(next.build, { rendered: 1, reused: 2 });
    assert.deepEqual(next.changes.updated.map(p => p.slug), ['p-2']);
    const other = resolve('.ink/clean');
    const cold = await createPublisher({ root: other, origin }).check();
    const a = site(next.id), b = site(cold.id, other);
    const files = await snapshotFiles(a), full = await snapshotFiles(b);
    delete files['index.html'];
    delete full['index.html'];
    assert.deepEqual(files, full);
    const home = async dir => readFile(join(dir, 'index.html'), 'utf8');
    assert.equal((await home(a)).replace(next.id, cold.id), await home(b));

    // 复用的第 1 篇仍指向第 3 篇，不能因为没有重建第 1 篇而漏掉断链。
    const changed = await savePost({ ...posts[3], body: '换掉标题锚点' }, false);
    await assert.rejects(publisher.check(), /找不到章节/);
    await savePost({ ...changed, body }, false);
    await writeFile(join(a, 'posts/p-1/index.html'), '缓存损坏');
    const repaired = await publisher.check();
    assert.equal(repaired.build.rendered, 3);
    assert.match(await readFile(join(site(repaired.id), 'posts/p-1/index.html'), 'utf8'), /正文摘要/);
    await appendFile('src/styles/reader.css', '\\n.reader-page { color: red }\\n');
    const themed = await publisher.check();
    assert.equal(themed.build.rendered, 3);
    assert.equal(themed.changes.siteChanged, true);
    assert.equal((await publisher.status()).current, first.id);
  `);
});
