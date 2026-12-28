import { local } from '../../src/lib/local-ports.mjs';
import { studioPublishing } from './publishing.mjs';
import { aiHandlers } from '../ai/actions.mjs';
import { articleUsage } from '../ai/usage.mjs';
import { siteHandlers } from '../ai/site.mjs';
import { createServer } from 'node:http';
import { waitForPage } from './preview-images.mjs';
import { mkdir, lstat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { remoteSettings } from '../../ops/adapter.mjs';
import sharp from 'sharp';
import { readPosts, readPost, savePost } from '../content.mjs';
import { safePath, send, staticSite } from './static.mjs';

const publishing = studioPublishing();
// 用设备号和目录编号识别当前工作区，避免启动器误连另一个解压目录。
const workspace = await lstat('.', { bigint: true });
const project = workspace.dev + ':' + workspace.ino;
let pending = false;
// 与博客共用头像和手写字体。创作台只开放这几项预览素材。
const profileAssets = new Map([
  ['/paper/zhou.webp', 'public/paper/zhou.webp'],
  ['/paper/mei.webp', 'public/paper/mei.webp'],
  ['/fonts/desk.woff2', 'src/assets/fonts/desk.woff2'],
  ['/fonts/caveat.woff2', 'node_modules/@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2'],
]);

async function upload({ slug, bytes }) {
  await readPost(slug);
  const dir = join('src/content/posts', slug, 'images');
  await mkdir(dir, { recursive: true });
  if (!(await lstat(dir)).isDirectory()) throw Error('请先检查图片目录');
  const name = 'photo-' + randomUUID().slice(0, 10) + '.webp';
  const buffer = Buffer.from(bytes, 'base64');
  const output = await sharp(buffer, { limitInputPixels: 50000000 })
    .rotate()
    .resize({ width: 2400, withoutEnlargement: true })
    .webp({ quality: 90 })
    .toBuffer();
  await writeFile(join(dir, name), output, { flag: 'wx' });
  return { src: './images/' + name };
}

// 新文章落盘后，文件监听器还需要一点时间才能注册新路由。
async function waitForPreview({ slug }) {
  await readPost(slug);
  await waitForPage(slug);
  return { ok: true };
}

const handlers = {
  ...aiHandlers,
  ...siteHandlers(),
  ...publishing.handlers,
  preview: waitForPreview,
  async list() {
    return {
      remote: (await remoteSettings())?.origin,
      posts: (await readPosts()).map(({ body, ...p }) => p),
    };
  },
  read: (data) => readPost(data.slug),
  create: (data) => savePost(data, true),
  save: (data) => savePost(data, false),
  upload,
};

function json(res, data, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}
async function studio(req, res, path) {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; object-src 'none'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
  );
  if (req.method === 'GET') {
    if (path === '/api/health') return json(res, { ok: true, project, pid: process.pid });
    if (path === '/mark.svg') return send(res, 'public/mark.svg');
    if (profileAssets.has(path)) return send(res, profileAssets.get(path));
    if (/^\/[a-z-]+\.(css|js)$/.test(path)) return send(res, safePath('tools/ui', path));
    if (path === '/') return send(res, 'tools/ui/index.html');
    return json(res, { error: '页面不存在' }, 404);
  }
  if (
    req.headers.origin !== local.studio.origin ||
    req.headers['x-ink'] !== 'studio' ||
    req.headers['content-type'] !== 'application/json'
  )
    return json(res, { error: '仅允许本机创作台访问' }, 403);
  const key = path.slice(5);
  if (!path.startsWith('/api/') || !Object.hasOwn(handlers, key))
    return json(res, { error: '接口不存在' }, 404);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16 * 1024 * 1024) throw Error('内容过大，请选用小于 10 MB 的图片');
    chunks.push(chunk);
  }
  let payload;
  try { payload = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw Error('请求格式不正确'); }
  const articleId = req.headers['x-ink-article'];
  // 光标变化时浏览器会中止生成，及时停止向模型读取过期的建议。
  if (key === 'aiGenerate') {
    const controller = new AbortController();
    res.once('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    const result = await handlers.aiGenerate(payload, controller.signal, articleId);
    if (!res.destroyed) json(res, result);
    return;
  }
  const writing = !['list', 'read', 'history', 'preview', 'aiSettings', 'aiUsage', 'profileInfo', 'siteInfo', 'deploymentStatus', 'sshHosts', 'sshHost'].includes(key);
  if (writing && pending) throw Error('另一个操作还在进行中，请稍后重试。');
  if (writing) pending = true;
  try {
    const result = await handlers[key](payload);
    if (key === 'create' || key === 'save') await articleUsage.saved(articleId, result);
    json(res, result);
  } finally {
    if (writing) pending = false;
  }
}

function serve(port, handler) {
  const host = '127.0.0.1:' + port;
  const http = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    if (
      req.headers.host !== host ||
      (req.method !== 'GET' && !(port === local.studio.port && req.method === 'POST'))
    ) {
      res.writeHead(403);
      return res.end();
    }
    try {
      await handler(req, res, decodeURIComponent(new URL(req.url, 'http://' + host).pathname));
    } catch (e) {
      if (res.destroyed) return;
      if (!res.headersSent) json(res, { error: e.message }, 400);
      else res.end();
    }
  });
  return new Promise((ok, fail) => http.once('error', fail).listen(port, '127.0.0.1', () => ok(http)));
}

export async function studioServers() {
  return await Promise.all([
    serve(local.studio.port, studio),
    serve(local.preview.port, staticSite(publishing.preview)),
  ]);
}
