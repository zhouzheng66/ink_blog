import assert from 'node:assert/strict';
import { cp, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { packageFixture } from '../fixtures/installed.mjs';
import { projectFixture } from '../fixtures/project.mjs';

// 真实生产构建和发布校验，只替换连接方式，不连接服务器或提交版本。
async function check({ run }) {
  const result = await run('--input-type=module', '-e', `
    import { createPublisher } from './tools/release/index.mjs';
    import { studioPublishing } from './tools/studio/publishing.mjs';
    const root = '.ink/isolated', origin = 'https://sample.test';
    const service = { root, origin, ...createPublisher({ root, origin }) };
    const studio = studioPublishing({ connect: async () => service });
    console.log(JSON.stringify(await studio.handlers.check({ target: origin })));
  `);
  return JSON.parse(result.stdout);
}

test('首发候选 · 空站可构建，混合稿件时只上传到期公开文章和资源', async t => {
  const pkg = await packageFixture(t);
  const empty = await check(pkg);
  assert.equal(empty.nextCount, 0);
  assert.deepEqual(empty.identity, { name: '我的博客', author: '新作者', about: '欢迎来到我的博客。', placeholder: true });
  const fixture = await projectFixture(t, 'custom');
  const posts = 'src/content/posts';
  await cp(join(fixture.root, posts), join(pkg.root, posts), { recursive: true });
  await writeFile(join(pkg.root, 'src/config/profile.json'), JSON.stringify(fixture.profile));
  const plan = await check(pkg);
  assert.equal(plan.identity.placeholder, false);
  assert.equal(plan.identity.about, fixture.profile.bio);
  assert.equal(plan.nextCount, 1);
  assert.equal(plan.skipped, 2);
  assert.deepEqual(plan.changes.added.map(post => post.slug), ['hello']);
  assert.deepEqual(Object.fromEntries(plan.states.map(post => [post.slug, post.state])),
    { hello: '待上线', draft: '未上线', future: '未上线' });
  const candidate = join(pkg.root, '.ink/isolated/candidates', plan.id);
  const privateBytes = await readFile(join(pkg.root, posts, 'draft/images', fixture.privateImage));
  const reject = [fixture.privateText, fixture.privateImage, 'unreferenced.png', '/posts/draft/', '/posts/future/',
    '小满的纸上日记', '/posts/demo-', '散步时捡到的颜色', '给未来的自己留一张便签', '画下我的第一张工作桌'];
  const files = await readdir(candidate, { recursive: true, withFileTypes: true });
  for (const file of files) {
    if (!file.isFile()) continue;
    const path = join(file.parentPath, file.name);
    const bytes = await readFile(path);
    for (const text of reject) {
      assert.ok(!path.includes(text) && !bytes.includes(text), '发布目录泄漏 ' + text + ' · ' + file.name);
    }
    assert.ok(!bytes.includes(privateBytes), '发布目录泄漏私有图片');
  }
});
