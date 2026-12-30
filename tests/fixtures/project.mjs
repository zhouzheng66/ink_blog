import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { stringify } from 'yaml';

const publishedAt = '2025-01-01T00:00:00+08:00';
export const fixtureDate = Date.parse('2026-01-01T00:00:00+08:00');

async function put(root, path, data) {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
}

export async function fixturePost(root, { slug, body, ...meta }) {
  await put(root, 'src/content/posts/' + slug + '/index.md', '---\n' + stringify(meta) + '---\n\n' + body + '\n');
}

// 完全合成的独立工作区。既不读取开发者文章，也不复制真实密钥或已有安装目录。
export async function projectFixture(t, kind = 'empty') {
  if (!['empty', 'single', 'legacy', 'custom', 'damaged'].includes(kind)) throw Error('未知测试场景');
  const root = await mkdtemp(join(tmpdir(), 'ink-project-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const write = (path, bytes) => put(root, path, bytes);
  const key = randomUUID();
  const privateText = '私有样本-' + key;
  const privateImage = 'private-' + key + '.png';
  const posts = [];
  const profile = {
    name: kind === 'custom' ? '旧书房' : '我的博客',
    author: kind === 'custom' ? '小宇' : '作者',
    bio: '写下日常', now: '', gender: 'male',
  };
  await mkdir(join(root, 'src/content/posts'), { recursive: true });
  await mkdir(join(root, 'public'));
  await write('src/content/pages/about.md', '---\ntitle: 关于我\nprojects: []\n---\n\n' + profile.bio);
  await write('src/config/profile.json', JSON.stringify(profile));
  if (kind === 'empty') await write('INK-NEW-PROJECT.json', '{"version":1}');
  if (kind === 'legacy') {
    for (let i = 1; i <= 87; i++) {
      posts.push({ slug: 'legacy-' + i, title: '旧文章 ' + i, status: 'published', publishedAt, body: '旧项目正文' });
    }
  }
  if (kind === 'single' || kind === 'custom') {
    posts.push({ slug: 'hello', title: '第一篇文章', status: 'published', publishedAt, body: '公开内容' });
  }
  if (kind === 'custom') {
    // 私有图片的名字和像素都随测试变化，支持同时检查文本、文件名和文件摘要。
    const bytes = Buffer.from(key.replaceAll('-', ''), 'hex');
    const png = await sharp(bytes, { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer();
    await write('src/content/posts/draft/images/' + privateImage, png);
    await write('src/content/posts/hello/images/unreferenced.png', png);
    posts.push(
      { slug: 'draft', title: privateText, status: 'draft', body: '![草稿图片](./images/' + privateImage + ')' },
      { slug: 'future', title: '未来文章', status: 'published', publishedAt: '2099-01-01T00:00:00Z', body: privateText },
    );
    await write('public/my-banner.png', await sharp(png).resize(6, 6).png().toBuffer());
    await write('.ink/remote.json', JSON.stringify({ site: privateText }));
    await write('.ink/recovery/unsaved/entry.json', privateText);
    await write('src/config/site.ts', 'export const site = { featured: "hello" };');
  }
  if (kind === 'damaged') {
    await write('broken/manifest.json', JSON.stringify({
      format: 'ink-blog', version: 1,
      files: [{ path: 'src/config/profile.json', size: 100, sha256: '损坏的摘要' }],
    }));
  }
  await Promise.all(posts.map(post => fixturePost(root, post)));
  return { root, posts, profile, privateText, privateImage, write };
}
