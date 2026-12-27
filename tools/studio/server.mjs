import { deploymentJobs } from './deployments.mjs';
import { aiHandlers } from '../ai/actions.mjs';
import { siteHandlers } from '../ai/site.mjs';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir, lstat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { connectRemote, remoteSettings } from '../../ops/adapter.mjs';
import sharp from 'sharp';
import { load } from 'cheerio';
import { readPosts, readPost, savePost } from '../content.mjs';
import { createPublisher } from '../release/index.mjs';
import { safePath, send, staticSite } from './static.mjs';

let candidate;
let pending = false;
const reader = 'http://127.0.0.1:4333';

async function verifyLive(target) {
  const fetchPage = async (path) => {
    const response = await fetch(reader + path, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw Error('本地站点验证失败 ' + path);
    return response.text();
  };
  const $ = load(await fetchPage('/'));
  if ($('meta[name="ink-version"]').attr('content') !== target.id) throw Error('站点版本不一致');
  await Promise.all(
    ['/rss.xml', '/sitemap-index.xml', ...target.articles.map((p) => '/posts/' + p.slug + '/')].map(
      fetchPage,
    ),
  );
}
const publisher = createPublisher({ verifyLive, origin: reader });
async function target(data) {
  if (!data.target || data.target === reader) return publisher;
  if (deploymentJobs.active()) throw Error('服务器部署中，请等待部署完成后再操作。');
  const remote = await connectRemote();
  if (remote.origin !== data.target) throw Error('发布目标已改变，请重新检查');
  return remote;
}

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
  for (let n = 0; n < 15; n++) {
    await delay(160);
    const response = await fetch('http://127.0.0.1:4321/posts/' + slug + '/', {
      signal: AbortSignal.timeout(5000),
    });
    await response.body?.cancel();
    if (response.ok) return { ok: true };
    if (response.status !== 404) break;
  }
  throw Error('文件已经保存，预览暂时无法加载。请核对图片与正文，稍后再试。');
}

const handlers = {
  ...aiHandlers,
  ...siteHandlers(),
  preview: waitForPreview,
  async list() {
    return {
      remote: (await remoteSettings())?.origin,
      posts: (await readPosts()).map(({ body, ...p }) => p),
      ...(await publisher.status()),
    };
  },
  read: (data) => readPost(data.slug),
  create: (data) => savePost(data, true),
  save: (data) => savePost(data, false),
  upload,
  async check(data) {
    const service = await target(data);
    const plan = await service.check();
    candidate = join(service.root || '.ink', 'candidates', plan.id, 'site');
    return plan;
  },
  publish: async (data) => (await target(data)).publish(data),
  plan: async (data) => (await target(data)).planRestore(data.id),
  restore: async (data) => (await target(data)).restore(data),
  history: async (data) => (await target(data)).status(),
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
    if (path === '/api/health') return json(res, { ok: true });
    if (path === '/mark.svg') return send(res, 'public/mark.svg');
    if (/^\/[a-z-]+\.(css|js)$/.test(path)) return send(res, safePath('tools/ui', path));
    if (path === '/') return send(res, 'tools/ui/index.html');
    return json(res, { error: '页面不存在' }, 404);
  }
  if (
    req.headers.origin !== 'http://127.0.0.1:4322' ||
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
  const writing = !['list', 'read', 'history', 'preview', 'aiSettings', 'aiGenerate', 'siteInfo', 'deploymentStatus', 'sshHosts', 'sshHost'].includes(key);
  if (writing && pending) throw Error('另一个操作还在进行中，请稍后重试。');
  if (writing) pending = true;
  try {
    json(res, await handlers[key](payload));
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
      (req.method !== 'GET' && !(port === 4322 && req.method === 'POST'))
    ) {
      res.writeHead(403);
      return res.end();
    }
    try {
      await handler(req, res, decodeURIComponent(new URL(req.url, 'http://' + host).pathname));
    } catch (e) {
      if (!res.headersSent) json(res, { error: e.message }, 400);
      else res.end();
    }
  });
  return new Promise((ok, fail) => http.once('error', fail).listen(port, '127.0.0.1', () => ok(http)));
}

export async function studioServers() {
  return await Promise.all([
    serve(4322, studio),
    serve(
      4333,
      staticSite(() => '.ink/current', true),
    ),
    serve(
      4334,
      staticSite(() => candidate),
    ),
  ]);
}
