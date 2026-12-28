import { lstat, readdir } from 'node:fs/promises';
import { basename, dirname, join, win32 } from 'node:path';
import { ssh } from './transport.mjs';

// 固定使用系统组件，避免从应用目录、上传目录或 PATH 中启动同名程序。
export function systemTool(name, platform = process.platform, root = process.env.SystemRoot) {
  if (platform !== 'win32') return name;
  const system = win32.join(root || 'C:\\Windows', 'System32');
  if (name === 'tar') return win32.join(system, 'tar.exe');
  if (name === 'ssh' || name === 'scp') return win32.join(system, 'OpenSSH', name + '.exe');
  throw Error('不支持的系统工具');
}

const options = [...ssh, '-o', 'PreferredAuthentications=publickey'];

// scp 会跟随目录内的符号链接。只允许传输打包好的普通文件和真实目录。
async function sources(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) await sources(join(folder, entry.name));
    else if (!entry.isFile()) throw Error('上传目录包含链接或特殊文件。');
  }
  return entries.map(entry => './' + entry.name);
}

// 目录上传的是内容。用 cwd 和相对路径，避免盘符冒号被 scp 当作远端主机分隔符。
export async function windowsTransfer(bin, args) {
  if (bin === 'ssh') return {
    bin: 'ssh', args: [...options, args.at(-2), args.at(-1).replaceAll('\r\n', '\n')],
  };
  if (bin !== 'rsync') throw Error('不支持的传输方式');
  const [source, target] = args.slice(-2);
  const directory = source.endsWith('/');
  const info = await lstat(directory ? source.slice(0, -1) : source);
  if (directory ? !info.isDirectory() : !info.isFile()) throw Error('上传源无效，请重新检查。');
  const files = directory ? await sources(source) : ['./' + basename(source)];
  if (!files.length) throw Error('上传目录为空，请重新检查。');
  return {
    bin: 'scp', cwd: directory ? source : dirname(source),
    args: ['-S', systemTool('ssh', 'win32'), ...options, ...(directory ? ['-r'] : []), ...files, target],
  };
}
