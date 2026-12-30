import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { publicationState } from '../tools/studio/publication-state.mjs';
import { createPublisher } from '../tools/release/index.mjs';
import { visibleAt } from '../src/lib/schema.mjs';
import { fixtureDate, projectFixture } from './fixtures/project.mjs';

const target = 'https://blog.ink.test';
const posts = [
  { slug: 'one', title: '文章', visible: true, status: 'published' },
  { slug: 'draft', title: '草稿', visible: false, status: 'draft' },
  { slug: 'soon', title: '未来稿', visible: false, status: 'published' },
];

test('未配置、尚未检查、过期和未知结果均不能推断为已上线或未上线', () => {
  const checked = { changes: { added: [], updated: [], removed: [posts[1]] } };
  for (const [options, label] of [
    [{}, '未配置服务器'], [{ target }, '尚未核对'],
    [{ target, plan: checked, stale: true }, '请重新检查'],
    [{ target, plan: checked, stale: true, uncertain: true }, '结果待核实'],
  ]) {
    const rows = publicationState({ posts, ...options });
    assert.deepEqual(rows.map(row => row.local), ['纳入下次发布', '草稿', '未到期']);
    assert.ok(rows.every(row => row.state === label));
  }
});

test('待下线保留草稿、未到期和本地已移除三种来源，仍在线的原文只显示一次', () => {
  const missing = { slug: 'removed', title: '回收的旧文' };
  const plan = { changes: { added: [], updated: [], removed: [posts[1], posts[2], missing] } };
  const rows = publicationState({ posts, plan, target });
  assert.deepEqual(rows.map(row => [row.local, row.state]), [
    ['纳入下次发布', '已上线'], ['草稿', '待下线'], ['未到期', '待下线'], ['本机已移除', '待下线'],
  ]);
  assert.equal(rows.at(-1).title, missing.title);
});

// 以最小静态产物走实际的候选校验、图文摘要和版本差异计算，不连接线上站点。
test('从未发布到换图、下线与空站，同一次检查的草稿数据仅返回本机', async t => {
  const site = await projectFixture(t, 'custom');
  const root = join(site.root, '.ink/publisher');
  let baseline = null;
  let image = '初版图片';
  const readPosts = () => site.posts.map(post => ({ ...post, visible: visibleAt(post, fixtureDate) }));
  const publisher = createPublisher({
    root, origin: target, readPosts, readBaseline: () => baseline,
    async build(dir, id) {
      const write = (path, value) => site.write(join(relative(site.root, dir), path), value);
      const links = readPosts().filter(post => post.visible).map(post => '/posts/' + post.slug + '/');
      const pages = ['/', '/about/', '/archive/', ...links];
      for (const page of pages) {
        const picture = links.includes(page) ? '<main><img src="/_astro/photo.png"></main>' : '';
        await write(page.slice(1) + 'index.html',
          `<meta name="ink-version" content="${id}"><link rel="canonical" href="${target}${page}">${picture}`);
      }
      if (links.length) await write('_astro/photo.png', image);
      await write('404.html', '404');
      await write('robots.txt', 'User-agent: *');
      await write('rss.xml', '<rss><channel>' +
        links.map(url => `<item><link>${target}${url}</link></item>`).join('') + '</channel></rss>');
      await write('sitemap-index.xml', `<sitemapindex><sitemap><loc>${target}/sitemap.xml</loc></sitemap></sitemapindex>`);
      await write('sitemap.xml', '<urlset>' +
        pages.map(url => `<url><loc>${target}${url}</loc></url>`).join('') + '</urlset>');
    },
  });
  const check = async () => {
    const plan = await publisher.check();
    const raw = await readFile(join(root, 'candidates', plan.id, 'manifest.json'), 'utf8');
    assert.ok(!raw.includes('localPosts') && !raw.includes(site.privateText) && !raw.includes(site.privateImage));
    const rows = publicationState({ target, plan, posts: plan.localPosts });
    return { states: rows.map(row => row.state), candidate: JSON.parse(raw) };
  };

  const first = await check();
  assert.deepEqual(first.states, ['待上线', '未上线', '未上线']);
  baseline = first.candidate;
  assert.deepEqual((await check()).states, ['已上线', '未上线', '未上线']);
  image = '改了图片，原稿不变';
  assert.deepEqual((await check()).states, ['待更新', '未上线', '未上线']);
  site.posts.shift();
  const empty = await check();
  assert.deepEqual(empty.states, ['未上线', '未上线', '待下线']);
  baseline = empty.candidate;
  site.posts.length = 0;
  assert.deepEqual((await check()).states, []);
});
