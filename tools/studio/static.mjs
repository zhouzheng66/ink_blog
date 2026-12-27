import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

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
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
};
export function safePath(root, name) {
  const file = resolve(root, '.' + name);
  if (
    name.includes('\\') ||
    name.split('/').some((p) => p.startsWith('.')) ||
    !file.startsWith(resolve(root) + sep)
  ) {
    throw Error('无效的文件路径');
  }
  return file;
}
export async function send(res, file, status = 200) {
  const mime = types[extname(file)];
  if (!mime) throw Error('无效的文件类型');
  const buffer = await readFile(file);
  res.writeHead(status, { 'Content-Type': mime });
  res.end(buffer);
}
export function staticSite(active, shared = false) {
  return async (req, res, path) => {
    const root = active();
    if (!root || !(await stat(root).catch(() => null))) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('还没有可查看的版本，请先在创作台完成检查或发布。');
    }
    try {
      if (shared && path.startsWith('/_astro/')) {
        return await send(res, safePath('.ink/assets', path.slice(7)));
      }
      const file = safePath(root, path === '/' ? '/index.html' : path);
      if ((await stat(file)).isDirectory()) {
        if (!path.endsWith('/')) {
          res.writeHead(301, { Location: encodeURI(path) + '/' });
          return res.end();
        }
        return await send(res, join(file, 'index.html'));
      }
      return await send(res, file);
    } catch {
      return send(res, join(root, '404.html'), 404);
    }
  };
}
