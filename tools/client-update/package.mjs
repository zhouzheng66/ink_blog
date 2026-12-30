import { createReadStream } from 'node:fs';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createGunzip } from 'node:zlib';

// 固定可替换的程序目录。项目内容、配置、public、工作区、引导器都不在此表中。
export const slots = [
  'package.json', 'package-lock.json', 'tsconfig.json', 'astro.config.mjs',
  'src/assets', 'src/components', 'src/content.config.ts', 'src/layouts', 'src/lib', 'src/pages',
  'src/scripts', 'src/styles', 'tools/ai', 'tools/build.mjs', 'tools/content.mjs', 'tools/release',
  'tools/start.mjs', 'tools/studio', 'tools/ui', 'tools/wall', 'ops', 'node_modules', 'engine',
];
export const executable = platform => platform === 'win32-x64' ? 'node.exe' : 'node';

export function validatePath(path) {
  if (typeof path !== 'string' || path.length > 1024 ||
      !slots.some(slot => path === slot || path.startsWith(slot + '/')) ||
      path.split('/').some(part => !part || /[. ]$|[\\:*?"<>|\x00-\x1f]/.test(part) ||
        /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)))
    throw Error('更新包包含不允许的路径');
}

export async function validateTree(dir, release) {
  for (const slot of slots) {
    const stat = await lstat(join(dir, slot));
    if (/\.(json|mjs|ts)$/.test(slot) ? !stat.isFile() : !stat.isDirectory()) throw Error('更新目录类型异常');
  }
  for (const path of ['tools/ui/index.html', 'tools/ui/app.js', 'node_modules/astro/astro.js',
    'engine/' + executable(release.platform)]) {
    if (!(await lstat(join(dir, path))).isFile()) throw Error('更新包缺少程序文件');
  }
  const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  if (pkg.name !== 'zhou-journal' || pkg.version !== release.version) throw Error('软件包版本与清单不符');
}

// 格式为 gzip 压缩的普通文件序列。每条记录为一行 JSON 文件头和指定长度的字节。
// 不接受链接、设备文件、重复文件、上级路径或无限解压。只在新建空目录内展开。
export async function unpack(file, dir, release) {
  await mkdir(dir, { mode: 0o700 });
  const source = createReadStream(file);
  const input = source.pipe(createGunzip({ chunkSize: 256 * 1024 }));
  source.on('error', error => input.destroy(error));
  let header = '', record, offset, count = 0, total = 0;
  const folders = new Set();
  try {
    for await (let chunk of input) {
      total += chunk.length;
      if (total > 1536 * 1024 * 1024) throw Error('解压后的更新包过大');
      while (chunk.length) {
        if (!record) {
          const end = chunk.indexOf(10);
          header += chunk.subarray(0, end < 0 ? chunk.length : end).toString('latin1');
          if (header.length > 8192) throw Error('更新文件头过长');
          if (end < 0) break;
          const [path, size, run] = JSON.parse(Buffer.from(header, 'latin1').toString());
          validatePath(path);
          if (++count > 100000 || !Number.isSafeInteger(size) || size < 0 || size > 300 * 1024 * 1024)
            throw Error('更新文件数量或大小异常');
          record = { path: join(dir, path), bytes: Buffer.alloc(size), mode: run === true ? 0o755 : 0o644 };
          header = '';
          offset = 0;
          chunk = chunk.subarray(end + 1);
        }
        const consumed = chunk.copy(record.bytes, offset);
        offset += consumed;
        chunk = chunk.subarray(consumed);
        if (offset === record.bytes.length) {
          const folder = dirname(record.path);
          if (!folders.has(folder)) {
            await mkdir(folder, { recursive: true });
            folders.add(folder);
          }
          await writeFile(record.path, record.bytes, { flag: 'wx', mode: record.mode });
          record = null;
        }
      }
    }
  } finally { source.destroy(); }
  if (record || header) throw Error('更新文件不完整');
  await validateTree(dir, release);
}
