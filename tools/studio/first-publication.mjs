import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'cheerio';

// 首发确认读取实际候选页面，避免向作者展示检查完成后又被改过的本机资料。
export async function firstPublication(site) {
  const home = load(await readFile(join(site, 'index.html'), 'utf8'));
  const page = load(await readFile(join(site, 'about', 'index.html'), 'utf8'));
  const name = home('title').first().text().trim();
  const author = home('.mast .brand span').first().text().trim();
  const about = page('.reader-prose').first().text().trim().replace(/\s+/g, ' ');
  const bio = home('meta[name="description"]').attr('content');
  const placeholder = !name || name === '我的博客' || !author || author === '新作者' || bio === '欢迎来到我的博客。'
    || name === 'Zhou 的博客' || author === 'Zhou';
  return { name, author, about: about.length > 110 ? about.slice(0, 110) + '…' : about, placeholder };
}
