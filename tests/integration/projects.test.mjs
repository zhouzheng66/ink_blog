import assert from 'node:assert/strict';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { load } from 'cheerio';
import { stringify } from 'yaml';
import { packageFixture } from '../fixtures/installed.mjs';
import { fixturePost } from '../fixtures/project.mjs';

test('我的作品 · 首页和关于页按可见顺序展示，首项可跳转开发手记', async t => {
  const { root, run } = await packageFixture(t);
  await fixturePost(root, {
    slug: 'journal', title: '开发手记', body: '制作过程',
    status: 'published', publishedAt: '2025-01-01T00:00:00Z',
  });
  const config = join(root, 'src/config/site.ts');
  await rename(config, join(root, 'src/config/base.ts'));
  await writeFile(config, `import { site as base } from './base';
export const site = { ...base, featured: 'journal' };`);
  const projects = [
    { name: '隐藏样本', description: '私密简介', href: 'https://private.test/', hidden: true },
    { name: '画板', description: '随手画' },
    { name: '相册', description: '旅行记录', href: 'https://album.test/' },
    { name: '索引', description: '查找文章', href: '/archive/' },
    { name: '日历', description: '纪念日提醒' },
  ];
  await writeFile(join(root, 'src/content/pages/about.md'),
    '---\n' + stringify({ title: '关于我', projects }) + '---\n');
  await run('tools/build.mjs');

  const page = async path => {
    const html = await readFile(join(root, 'dist', path, 'index.html'), 'utf8');
    assert.ok(!/隐藏样本|私密简介|private\.test/.test(html), (path || '首页') + ' 泄露了隐藏作品');
    return load(html);
  };
  const home = await page('');
  assert.equal(home('#projects header a').length, 0, '正式站点不显示创作台入口');
  const cards = home('#projects a.project');
  assert.deepEqual(cards.find('strong').map((_, el) => home(el).text()).get(), ['画板', '相册', '索引', '日历']);
  assert.deepEqual(cards.map((_, el) => home(el).attr('href')).get(),
    ['/posts/journal/', 'https://album.test/', '/archive/', '/about/']);
  assert.equal(home('#projects button[data-pixel-open]').length, 1);
  const about = await page('about');
  assert.deepEqual(about('.reader-projects h3').map((_, el) => about(el).text().trim()).get(), ['画板', '相册', '索引']);
  assert.equal(about('.reader-projects a').first().attr('href'), 'https://album.test/');
});
