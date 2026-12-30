import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { load } from 'cheerio';
import { stageSite } from '../release/stage.mjs';

// 只从固定样文生成独立读者页。既不读取作者文章，也不启动第二套服务。
const examples = [
  ['walk', '散步时捡到的颜色', '生活', '雨后的路面映着天光，灰蓝里浮着一点点橘色。', '我用手机记下三种颜色。回到书桌前，把它们涂在纸上，再写下今天路过的地方。'],
  ['notes', '给未来的自己留一张便签', '写作', '有时一篇文章只需要一个好问题。', '关掉编辑器之前，我在段落末尾留下一句问题。第二天打开时，写作就从回答它开始。'],
  ['sketch', '画下我的第一张工作桌', '设计', '一支铅笔、一杯咖啡，还有一张去年的明信片。', '先画最熟悉的物件，再一点一点填满画面。最后留下的那块空白，刚好可以放下一本新书。'],
];

const cssPaths = text => text.replace(/url\((["']?)\/(?!\/)/g, 'url($1/demo/');

async function makeReadOnly(output) {
  for (const name of await readdir(output, { recursive: true })) {
    const file = join(output, name);
    if (/\.m?js$/.test(name)) await rm(file);
    if (name.endsWith('.css')) await writeFile(file, cssPaths(await readFile(file, 'utf8')));
    if (!name.endsWith('.html')) continue;
    const $ = load(await readFile(file, 'utf8'));
    $('script, dialog, .tools, .sidekick, .archive-tags, a[href="/rss.xml"], [rel="modulepreload"]').remove();
    $('button').attr('disabled', '').attr('tabindex', '-1');
    $('style').each((_, el) => $(el).text(cssPaths($(el).text())));
    for (const attr of ['href', 'src', 'poster']) {
      $('[' + attr + '^="/"]').each((_, el) => $(el).attr(attr, '/demo' + $(el).attr(attr)));
    }
    $('[srcset]').each((_, el) => $(el).attr('srcset', $(el).attr('srcset').replace(/(^|,\s*)\//g, '$1/demo/')));
    await writeFile(file, $.html());
  }
}

export async function buildDemo() {
  const work = await mkdtemp(resolve('demo-build-'));
  const put = (path, text) => writeFile(join(work, 'src', path), text);
  try {
    await stageSite(work, [], { includeAlbum: false });
    await put('config/profile.json', JSON.stringify({
      author: '小满', name: '小满的纸上日记', bio: '在城市里散步，画画，写下生活里的小发现。', gender: 'female', now: '画一本春天的散步地图。',
    }));
    await put('content/pages/about.md', [
      '---', 'title: 关于我', 'projects:', '  - name: 城市散步地图',
      '    description: 用画笔记下走过的街道和沿途的颜色。', '    href: /posts/demo-walk/',
      '---', '', '你好，我是小满。这是我收集文字和画的小角落。', '',
    ].join('\n'));
    for (const [i, [slug, title, tag, summary, body]] of examples.entries()) {
      const dir = 'content/posts/demo-' + slug;
      await mkdir(join(work, 'src', dir));
      await put(dir + '/index.md', [
        '---', 'title: ' + title, 'status: published', 'publishedAt: "2025-05-0' + (5-i) + 'T10:00:00+08:00"',
        'tags: [' + tag + ']', 'summary: ' + summary, '---', '', body, '',
      ].join('\n'));
    }
    await promisify(execFile)(process.execPath, [resolve('node_modules/astro/astro.js'), 'build'], {
      cwd: work, windowsHide: true,
      env: { ...process.env, NODE_ENV: 'production', ASTRO_TELEMETRY_DISABLED: '1', INK_SITE: 'https://demo.invalid' },
    });
    const output = join(work, 'dist');
    await makeReadOnly(output);
    await rename(output, 'tools/studio/demo-site');
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
