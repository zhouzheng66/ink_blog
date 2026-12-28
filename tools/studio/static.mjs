import { constants } from 'node:fs';
import { lstat, open, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.png': 'image/png',
  '.apng': 'image/apng',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};
export function safePath(root, name) {
  const file = resolve(root, '.' + name);
  if (
    !name.startsWith('/') || name.startsWith('//') || /[:\\\x00-\x1F]/.test(name) ||
    name.split('/').some((p) => p.startsWith('.')) ||
    !file.startsWith(resolve(root) + sep)
  ) {
    throw Error('无效的文件路径');
  }
  return file;
}
export async function send(res, file, status = 200) {
  const mime = types[extname(file).toLowerCase()];
  if (!mime) throw Error('无效的文件类型');
  // Windows 没有 O_NOFOLLOW。目录首页和 404 页也必须是普通文件。
  if (!constants.O_NOFOLLOW && !(await lstat(file)).isFile()) throw Error('无效的静态文件');
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw Error('无效的静态文件');
    res.writeHead(status, { 'Content-Type': mime, 'Content-Length': info.size });
    if (res.req.method === 'HEAD') return res.end();
    await pipeline(handle.createReadStream({ autoClose: false }), res);
  } finally { await handle.close(); }
}

// 每次请求固定到同一版，允许 current 原子切换，版本内和共享资源内不跟随符号链接。
async function siteRoot(path, shared) {
  const root = await realpath(path);
  if (shared) {
    const base = await realpath(dirname(path));
    const location = relative(base, root).split(sep).join('/');
    if (root !== join(base, basename(path)) && !/^releases\/r[0-9a-z]{8,24}\/site$/.test(location))
      throw Error('网站版本路径无效');
  }
  return root;
}

async function siteFile(root, path) {
  const file = safePath(root, path);
  if (await realpath(file) !== file) throw Error('网站内不允许使用符号链接');
  return file;
}
export function staticSite(active, shared = false) {
  return async (req, res, path) => {
    const current = active();
    const root = current && await siteRoot(current, shared).catch(() => null);
    if (!root) {
      res.setHeader('Cache-Control', 'no-store');
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(typeof shared === 'string' ? '暂未发布，稍后再来。' : '还没有可查看的版本，请先在创作台完成检查或发布。');
    }
    try {
      if (shared && path.startsWith('/_astro/')) {
        const assets = typeof shared === 'string' ? shared : '.ink/assets';
        const base = join(await realpath(dirname(assets)), basename(assets));
        return await send(res, await siteFile(base, path.slice(7)));
      }
      const file = await siteFile(root, path === '/' ? '/index.html' : path);
      if ((await stat(file)).isDirectory()) {
        if (!path.endsWith('/')) {
          const query = new URL(req.url, 'http://localhost').search;
          const location = path.split('/').map(encodeURIComponent).join('/') + '/' + query;
          res.writeHead(301, { Location: location });
          return res.end();
        }
        return await send(res, join(file, 'index.html'));
      }
      return await send(res, file);
    } catch {
      if (res.headersSent || res.destroyed) return;
      res.setHeader('Cache-Control', 'no-store');
      try { await send(res, join(root, '404.html'), 404); }
      catch {
        if (res.headersSent || res.destroyed) return;
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('页面不存在。');
      }
    }
  };
}
