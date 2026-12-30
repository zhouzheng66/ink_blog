import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createPublisher } from '../tools/release/index.mjs';

const origin = 'http://127.0.0.1:4333';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'ink-release-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const input = {
    posts: [
      { title: '笔记', slug: 'notes', visible: true, body: '一段文字' },
      { title: '一篇草稿', slug: 'private', visible: false, body: '草稿正文' },
    ],
    image: 'one',
    avatar: 'zhou',
    link: '#title',
  };

  async function build(site, id) {
    async function write(relative, text) {
      const file = join(site, relative);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text);
    }
    const posts = input.posts.filter((p) => p.visible).map((p) => '/posts/' + p.slug + '/');
    const pages = ['/', '/archive/', '/about/', ...posts];
    for (const path of pages) {
      const canonical = `<link rel="canonical" href="${origin}${path}">`;
      const post = posts.includes(path) ? `<h1 id="title">笔记</h1><a href="${input.link}">返回</a><img src="/_astro/${input.image}.png">` : '';
      const avatar = `<dialog><img src="/paper/${input.avatar}.webp"></dialog>`;
      const works = path === '/' ? `<section id="projects">${input.project || ''}</section>` : '';
      await write(path.slice(1) + 'index.html', `<meta name="ink-version" content="${id}">${canonical}<main>${post}${works}</main>${avatar}`);
    }
    await write('paper/zhou.webp', 'zhou');
    await write('paper/mei.webp', 'mei');
    if (posts.length) await write(`_astro/${input.image}.png`, input.image);
    await write('404.html', '<h1>找不到这页</h1>');
    await write('robots.txt', 'User-agent: *');
    await write('rss.xml', `<rss><channel>${posts.map((p) => '<item><link>' + origin + p + '</link></item>').join('')}</channel></rss>`);
    await write('sitemap-index.xml', `<sitemapindex><sitemap><loc>${origin}/sitemap-0.xml</loc></sitemap></sitemapindex>`);
    await write('sitemap-0.xml', `<urlset>${pages.map((p) => '<url><loc>' + origin + p + '</loc></url>').join('')}</urlset>`);
    await input.amend?.(site, write);
  }
  const publisher = createPublisher({ root, build, origin,
    readPosts: async () => structuredClone(input.posts),
    verifyLive: async (next) => {
      if (input.fail === next.id) throw new Error('模拟验证失败');
    },
  });
  return { root, input, ...publisher };
}

test('只更换文章图片会识别为更新，发布后旧图仍可用，回滚不会改动原稿', async (t) => {
  const api = await fixture(t);
  const initial = await api.check();
  assert.equal(initial.skipped, 1);
  assert.deepEqual(initial.changes.added, [{ slug: 'notes', title: '笔记' }]);
  await api.publish(initial);
  const noop = await api.check();
  assert.equal(noop.changes.siteChanged, false);
  assert.equal((await api.publish(noop)).current, initial.id);
  api.input.image = 'two';
  const second = await api.check();
  assert.deepEqual(second.changes.updated, initial.changes.added);
  await api.publish(second);
  assert.equal(await readFile(join(api.root, 'assets/one.png'), 'utf8'), 'one');
  assert.equal((await api.restore(await api.planRestore(initial.id))).current, initial.id);
  assert.match(await readFile(join(api.root, 'current/posts/notes/index.html'), 'utf8'), /one.png/);
  assert.equal(api.input.image, 'two');
});

test('更新文章时也能识别仅在首页展示的作品变动', async t => {
  const api = await fixture(t);
  await api.publish(await api.check());
  api.input.posts[0].body = '新正文';
  assert.equal((await api.check()).changes.siteChanged, false);
  api.input.project = '新作品';
  const { changes } = await api.check();
  assert.equal(changes.siteChanged, true);
  assert.equal(changes.updated.length, 1);
});

test('切换公共头像只记为站点变更，缺失的头像仍会阻止发布', async (t) => {
  const api = await fixture(t);
  await api.publish(await api.check());
  api.input.avatar = 'mei';
  const { changes } = await api.check();
  assert.equal(changes.siteChanged, true);
  assert.deepEqual(changes.updated, []);
  api.input.avatar = 'missing';
  await assert.rejects(api.check(), /找不到站内链接或资源 .*missing\.webp/);
});

test('拒绝陈旧发布、意外下线和通过回滚清空站点', async (t) => {
  const api = await fixture(t);
  const old = await api.check();
  const baseline = await api.check();
  await api.publish(baseline);
  await assert.rejects(api.publish(old), /版本已经变化/);
  await assert.rejects(api.publish({ ...old, base: baseline.id }), /版本已经变化/);
  api.input.posts[0].visible = false;
  const empty = await api.check();
  await assert.rejects(api.publish(empty), /下线篇数/);
  await assert.rejects(api.publish({ ...empty, confirmCount: 1 }), /127.0.0.1/);
  assert.equal((await api.status()).current, baseline.id);
  await api.publish({ ...empty, confirmCount: 1, confirmHost: '127.0.0.1' });
  await assert.rejects(readFile(join(api.root, 'current/posts/notes/index.html')), { code: 'ENOENT' });
  await api.restore(await api.planRestore(baseline.id));
  await assert.rejects(api.restore(await api.planRestore(empty.id)), /下线篇数/);
});

test('发布验证失败恢复上个版本。初次失败没有当前版本', async (t) => {
  const api = await fixture(t);
  const first = await api.check();
  api.input.fail = first.id;
  await assert.rejects(api.publish(first), /尚未发布/);
  assert.deepEqual(await api.status(), { current: null, versions: [] });
  api.input.fail = null;
  await api.publish(first);
  api.input.image = 'two';
  const next = await api.check();
  api.input.fail = next.id;
  await assert.rejects(api.publish(next), /模拟验证失败/);
  const state = await api.status();
  assert.equal(state.current, first.id);
  assert.equal(state.versions.length, 1);
});

test('非法版本、草稿页面、坏链接、缺失锚点、无效 XML、符号链接和候选篡改均受阻', async (t) => {
  const api = await fixture(t);
  await assert.rejects(api.planRestore('../outside'), /版本号无效/);
  api.input.link = '#missing';
  await assert.rejects(api.check(), /找不到章节/);
  api.input.link = '/posts/private/';
  await assert.rejects(api.check(), /找不到站内链接/);
  api.input.link = '#title';
  api.input.amend = (_, write) => write('posts/private/index.html', '草稿正文');
  await assert.rejects(api.check(), /非公开页面/);
  api.input.amend = (_, write) => write('rss.xml', '<rss>');
  await assert.rejects(api.check(), /XML 无效/);
  api.input.amend = (dir) => symlink('index.html', join(dir, 'bad.html'));
  await assert.rejects(api.check(), /符号链接/);
  api.input.amend = null;
  const plan = await api.check();
  await writeFile(join(api.root, 'candidates', plan.id, 'site/index.html'), '篡改');
  await assert.rejects(api.publish(plan), /文件校验失败/);
  assert.equal((await api.status()).current, null);
});

test('并发发布只有一个能生效，版本轮替保留最近五版', async (t) => {
  const api = await fixture(t);
  const a = await api.check();
  const b = await api.check();
  const concurrent = await Promise.allSettled([api.publish(a), api.publish(b)]);
  assert.equal(concurrent.filter((r) => r.status === 'fulfilled').length, 1);
  for (let i = 0; i < 6; i++) {
    api.input.image = 'img' + i;
    await api.publish(await api.check());
  }
  const { current, versions } = await api.status();
  assert.equal(versions.length, 5);
  assert.equal(versions[0].id, current);
});
