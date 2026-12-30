import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readPosts } from '../tools/content.mjs';
import { stageSite } from '../tools/release/stage.mjs';
import { fixtureDate, projectFixture } from './fixtures/project.mjs';

for (const [kind, total, visible] of [['empty', 0, 0], ['single', 1, 1], ['legacy', 87, 87], ['custom', 3, 1]]) {
  test('隔离项目 ' + kind + ' 的公开清单与原稿相符', async t => {
    const fixture = await projectFixture(t, kind);
    const original = process.cwd();
    try {
      process.chdir(fixture.root);
      const posts = await readPosts(fixtureDate);
      assert.equal(posts.length, total);
      assert.equal(posts.filter(post => post.visible).length, visible);
      if (kind !== 'custom') return;
      assert.equal(JSON.parse(await readFile('src/config/profile.json', 'utf8')).name, '旧书房');
      assert.equal(posts.find(post => post.slug === 'draft').title, fixture.privateText);
      const work = join(fixture.root, '.ink/stage');
      for (const name of ['package.json', 'tsconfig.json', 'astro.config.mjs']) await fixture.write(name, '{}');
      await mkdir('node_modules');
      await stageSite(work, posts);
      const names = await readdir(join(work, 'src/content/posts'), { recursive: true });
      assert.deepEqual(names.sort(), ['hello', join('hello', 'index.md')]);
      assert.ok(!names.some(name => name.includes(fixture.privateImage)));
      assert.ok(!(await readFile(join(work, 'src/content/posts/hello/index.md'), 'utf8')).includes(fixture.privateText));
      assert.ok(!(await readdir(work)).includes('.ink'));
    } finally {
      process.chdir(original);
    }
  });
}
