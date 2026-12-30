import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { send, staticSite } from '../studio/static.mjs';
import { initialPixels } from '../../src/lib/wall.mjs';
import { cat } from '../../src/lib/pixel-cat.mjs';
import { wallStore, WallError } from './store.mjs';

const defaultOrigins = [4321, 4334].map(port => 'http://127.0.0.1:' + port);
const admin = new Map([
  ['/manage/', 'tools/wall/manage.html'], ['/manage.js', 'tools/wall/manage.js'],
  ['/manage.css', 'tools/wall/manage.css'], ['/base.css', 'tools/ui/base.css'],
  ['/local-url.js', 'tools/ui/local-url.js'], ['/theme.js', 'tools/ui/theme.js'],
  ['/wall.mjs', 'src/lib/wall.mjs'], ['/mark.svg', 'public/mark.svg'],
]);

function reply(res, value, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

async function body(req) {
  if (req.headers['content-type'] !== 'application/json') throw new WallError('需要 JSON 格式。');
  const data = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > 2048) throw new WallError('请求过长。', 413);
    data.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(data).toString());
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  throw new WallError('无效请求。');
}

export function serveWall({
  directory = '.ink/pixel-wall', port = 4335, bind = '127.0.0.1', publicOrigins,
  reader = false, readerRoot = '.', localOrigins = defaultOrigins,
} = {}) {
  if (reader && !publicOrigins?.length) throw Error('读者站需要配置公开访问地址');
  const allowed = new Set(publicOrigins || localOrigins);
  const hosts = new Set((publicOrigins || []).map(url => new URL(url).hostname));
  const servePages = staticSite(() => join(readerRoot, 'current'), join(readerRoot, 'assets'));
  const streams = new Set();
  let store;
  function broadcast(kind) {
    for (const out of streams) out.write('data: ' + kind + '\n\n');
  }
  const http = createServer(async (req, res) => {
    const host = '127.0.0.1:' + http.address().port;
    const base = 'http://' + host;
    const origin = req.headers.origin;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    try {
      if (!req.url.startsWith('/') || req.url.startsWith('//')) throw new WallError('无效地址。');
      let { pathname, searchParams } = new URL(req.url, base);
      if (reader && hosts.has(req.headers.host)) {
        if (!pathname.startsWith('/pixel-wall/')) {
          if (!['GET', 'HEAD'].includes(req.method)) throw new WallError('不支持此方法。', 405);
          let path;
          try { path = decodeURIComponent(pathname); }
          catch { throw new WallError('无效地址。'); }
          res.removeHeader('Content-Security-Policy');
          res.setHeader('Cache-Control', path.startsWith('/_astro/') ? 'public, max-age=31536000, immutable' : 'no-cache');
          return await servePages(req, res, path);
        }
        pathname = pathname.slice('/pixel-wall'.length);
      } else if (req.headers.host !== host) throw new WallError('仅限本机。', 403);
      if (req.method === 'GET' && pathname === '/health') return reply(res, { wall: true });
      if (publicOrigins && !['/state', '/place', '/events'].includes(pathname)) {
        throw new WallError('接口不存在。', 404);
      }
      if (req.method === 'GET' && admin.has(pathname)) return await send(res, admin.get(pathname));
      // 管理写操作仅接受本机管理页的同源请求，读者页没有跨域权限。
      if (pathname === '/manage' && req.method === 'POST') {
        if (origin !== base || req.headers['x-ink'] !== 'manage') throw new WallError('仅允许本机管理页操作。', 403);
        store.manage(await body(req));
        broadcast('change');
        return reply(res, { ok: true });
      }
      const sameOriginRead = origin == null && req.method === 'GET' &&
        (publicOrigins || req.headers['sec-fetch-site'] === 'same-origin');
      const localAdmin = !publicOrigins && origin === base;
      if (!allowed.has(origin) && !localAdmin && !sameOriginRead) throw new WallError('请从博客访问。', 403);
      if (allowed.has(origin)) {
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
      }
      if (req.method === 'OPTIONS' && pathname === '/place') {
        res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' });
        return res.end();
      }
      const visitor = req.headers.cookie?.match(/(?:^|;\s*)ink_wall=([a-f0-9-]{36})(?:;|$)/)?.[1];
      if (req.method === 'GET' && pathname === '/state') {
        const id = visitor || randomUUID();
        if (!visitor) res.setHeader('Set-Cookie', 'ink_wall=' + id + '; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict');
        return reply(res, store.state(id, Number(searchParams.get('since'))));
      }
      if (req.method === 'GET' && pathname === '/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
        res.write('retry: 2500\ndata: sync\n\n');
        streams.add(res);
        res.on('close', () => streams.delete(res));
        return;
      }
      if (req.method === 'POST' && pathname === '/place') {
        if (!visitor || !allowed.has(origin)) throw new WallError('请启用本地 Cookie，再重新打开像素墙。', 403);
        const input = await body(req);
        // 新版通过入口检查前可能回滚，不接受会随快照恢复而丢失的落笔。
        if (reader && existsSync(join(readerRoot, 'state/publishing.lock/upgrade')))
          throw new WallError('服务器升级中，请稍后再落笔。', 503);
        const id = store.place(visitor, input);
        broadcast('dot');
        return reply(res, { id });
      }
      throw new WallError('接口不存在。', 404);
    } catch (e) {
      if (res.headersSent) return res.end();
      if (!(e instanceof WallError)) console.error(e);
      reply(res, { error: e.status ? e.message : '像素墙暂时不可用。' }, e.status || 500);
    }
  });
  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(port, bind, () => {
      try {
        mkdirSync(directory, { recursive: true });
        store = wallStore(join(directory, 'wall.sqlite'), initialPixels(cat));
        const ping = setInterval(() => { for (const res of streams) res.write(': ping\n\n'); }, 18000);
        http.on('close', () => { clearInterval(ping); store.close(); });
        resolve(http);
      } catch (error) { http.close(); reject(error); }
    });
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const publicOrigins = process.env.INK_WALL_ORIGINS?.split(',');
  await serveWall(publicOrigins ? { publicOrigins, bind: '0.0.0.0', reader: process.env.INK_READER === '1' } : {});
  console.log('像素墙已启动');
}
