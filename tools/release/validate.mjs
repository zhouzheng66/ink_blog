import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'cheerio';
import { XMLValidator } from 'fast-xml-parser';
import { digest } from './files.mjs';

const pageFile = (pathname) => pathname.replace(/^\//, '') + (pathname.endsWith('/') ? 'index.html' : '');
const postPath = (post) => `/posts/${post.slug}/`;

function sourceLocation(post, file, line, link) {
  if (post?.body) {
    const sourceLine = post.body.split('\n').findIndex((text) => text.includes(link));
    if (sourceLine >= 0) return `posts/${post.slug}/index.md 正文第 ${sourceLine + 1} 行`;
  }
  return line ? `${file} 第 ${line} 行` : file;
}

function checkXml(text, file) {
  const valid = XMLValidator.validate(text);
  if (valid !== true) throw new Error(`${file} 第 ${valid.err.line} 行 XML 无效，${valid.err.msg}`);
  return load(text, { xml: true });
}

function checkFeeds(xml, pages, posts, origin) {
  const rss = xml.get('rss.xml');
  const rssLinks = rss('channel > item > link').toArray().map((el) => rss(el).text().trim());
  if (!rss('rss > channel').length || rssLinks.length !== Math.min(20, posts.length)
      || new Set(rssLinks).size !== rssLinks.length
      || rssLinks.some((link) => !posts.some((post) => origin + postPath(post) === link))) {
    throw new Error('rss.xml 的文章地址与公开清单不一致');
  }
  const index = xml.get('sitemap-index.xml');
  const parts = index('sitemapindex > sitemap > loc').toArray().map((el) => index(el).text().trim());
  const locations = [];
  for (const part of parts) {
    const url = new URL(part);
    const sitemap = xml.get(url.pathname.slice(1));
    if (url.origin !== origin || !sitemap) throw new Error(`站点地图索引无效 ${part}`);
    sitemap('urlset > url > loc').each((_, el) => locations.push(sitemap(el).text().trim()));
  }
  const urls = new Set(locations);
  if (urls.size !== locations.length || urls.size !== pages.size) throw new Error('站点地图重复、缺页或包含非公开网址');
  for (const path of pages.keys()) {
    if (!urls.has(origin + path)) throw new Error(`站点地图缺少 ${origin}${path}`);
  }
}

// 正式预览与发布只读取本地构建文件，不跟随文章里的外部链接。
export async function validateSite({ root, files, id, origin, posts, pageCache }) {
  const pages = new Map([['/', null], ['/archive/', null], ['/about/', null]]);
  const published = posts.filter((post) => post.visible);
  for (const post of published) {
    const path = postPath(post);
    if (pages.has(path)) throw new Error(`文章地址重复 ${path}`);
    pages.set(path, post);
  }
  const expected = new Set([...pages.keys()].map(pageFile));
  const required = [...expected, '404.html', 'rss.xml', 'sitemap-index.xml', 'robots.txt'];
  for (const file of required) {
    if (!Object.hasOwn(files, file)) throw new Error(`正式站点缺少 ${file}`);
  }
  const xml = new Map();
  const anchors = new Map();
  const references = [];
  const articles = [];
  const errors = new Set();
  const warnings = new Set();
  const template = [];
  const pagesHash = [];
  for (const file of Object.keys(files)) {
    if (file.endsWith('.xml')) xml.set(file, checkXml(await readFile(join(root, file), 'utf8'), file));
    if (!file.endsWith('.html')) {
      if (file === 'search-index.txt') {
        pagesHash.push([file, files[file].sha256]);
        continue;
      }
      const isAsset = file.startsWith('_astro/');
      if ((!isAsset && !file.endsWith('.xml')) || /\.(?:css|m?js)$/.test(file)) template.push([file, files[file].sha256]);
      continue;
    }
    if (!expected.has(file) && file !== '404.html') throw new Error(`产物包含非公开页面 ${file}`);
    const path = '/' + file.replace(/index\.html$/, '');
    const post = pages.get(path);
    // 页面未变时仍将它的链接和锚点纳入本轮全站检查，避免漏掉已删除的目标。
    const cached = post && pageCache?.get(post.slug);
    if (cached && cached.sha256 === files[file].sha256) {
      anchors.set(file, new Set(cached.anchors));
      references.push(...cached.refs.map(ref => ({ ...ref, file, path, post })));
      articles.push(cached.article);
      pagesHash.push([path, cached.pageHash]);
      continue;
    }
    const start = references.length;
    const $ = load(await readFile(join(root, file), 'utf8'), { sourceCodeLocationInfo: true });
    if (path === '/' && $('meta[name="ink-version"]').attr('content') !== id) {
      throw new Error('首页版本号不匹配，请重新构建');
    }
    if (file !== '404.html' && $('link[rel="canonical"]').attr('href') !== origin + path) {
      errors.add(`${file} 规范网址应为 ${origin}${path}`);
    }
    const ids = new Set();
    $('[id]').each((_, el) => ids.add($(el).attr('id')));
    anchors.set(file, ids);
    const media = [];
    function remember(node, raw) {
      if (!raw || raw.startsWith('data:')) return;
      references.push({ raw, file, path, post, line: node.sourceCodeLocation?.startLine });
      // 全页资源都要校验，导航和收藏弹窗里的公共图片不计入文章变更。
      if (post && node.name === 'img' && $(node).closest('main').length) {
        media.push([raw, files[raw.slice(1)]?.sha256]);
      }
    }
    $('[href], [src], [srcset], [poster]').each((_, el) => {
      // Astro 把 404.astro 的规范地址写作 /404/，实际响应来自 404.html。
      if (file === '404.html' && $(el).is('link[rel="canonical"]')) return;
      for (const attr of ['href', 'src', 'poster']) remember(el, $(el).attr(attr));
      const srcset = $(el).attr('srcset');
      if (srcset && !srcset.startsWith('data:')) {
        for (const item of srcset.split(',')) remember(el, item.trim().split(/\s+/)[0]);
      }
    });
    if (post) {
      const { slug, title, publishedAt, updatedAt, category, seriesOrder, tags, summary, status, body } = post;
      const hash = digest(JSON.stringify({ title, publishedAt, updatedAt, category, seriesOrder, tags, summary, status, body, media }));
      articles.push({ slug, title, hash });
    }
    $('meta[name="ink-version"]').remove();
    const pageHash = digest($.html());
    pagesHash.push([path, pageHash]);
    if (post && pageCache) {
      const refs = references.slice(start).map(({ raw, line }) => ({ raw, line }));
      const assets = refs.map(({ raw }) => raw)
        .filter(raw => raw.startsWith('/_astro/') && /\.(png|apng|jpe?g|gif|svg|webp|avif)$/i.test(raw))
        .map(raw => decodeURIComponent(raw.slice(1)));
      pageCache.set(post.slug, {
        sha256: files[file].sha256, pageHash, refs, assets, anchors: [...ids], article: articles.at(-1),
      });
    }
    if (path === '/' || path === '/about/') {
      if (path === '/') {
        // 同时改文章和首页的作品、相册时，也要报告站点变更。
        template.push(digest($('#projects').html() ?? ''));
        template.push(digest($('#album').html() ?? ''));
        $('main').remove();
      }
      template.push(digest($.html()));
    }
  }

  for (const { raw, file, path, post, line } of references) {
    const error = (msg) => errors.add(`${sourceLocation(post, file, line, raw)} ${msg} ${raw}`);
    try {
      const url = new URL(raw, origin + path);
      if (['mailto:', 'tel:'].includes(url.protocol)) continue;
      if (!['http:', 'https:'].includes(url.protocol)) {
        error('链接协议无效');
        continue;
      }
      if (url.origin !== origin) {
        if (url.protocol === 'http:') warnings.add(`${file} 使用未加密外链 ${raw}`);
        continue;
      }
      const target = pageFile(decodeURIComponent(url.pathname));
      if (!Object.hasOwn(files, target)) error('找不到站内链接或资源');
      else if (url.hash && anchors.has(target) && !anchors.get(target).has(decodeURIComponent(url.hash.slice(1)))) {
        error('找不到章节');
      }
    } catch {
      error('地址格式无效');
    }
  }
  if (errors.size) throw new Error([...errors].join('\n'));
  checkFeeds(xml, pages, published, origin);
  return { articles, templateHash: digest(JSON.stringify(template)), pagesHash: digest(JSON.stringify(pagesHash)), warnings: [...warnings] };
}
