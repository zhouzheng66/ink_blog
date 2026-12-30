import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { info } from './files.mjs';

const run = promisify(execFile);

// 在停用旧服务之前，以无界面的方式实际运行新窗口的启动检查。
export async function verifyHost(dir, platform) {
  if (!await info(join(dir, 'engine/native'))) return;
  const windows = platform === 'win32-x64';
  const native = join(dir, 'engine/native', windows ? 'InkBlog.exe' : 'Ink.app');
  const binary = windows ? native : join(native, 'Contents/MacOS/Ink');
  const options = { timeout: 15000, windowsHide: true };
  if (!windows) await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', native], options);
  const { stdout } = await run(binary, ['--verify-host'], options);
  if (stdout.trim() !== 'INK_HOST_READY') throw Error('客户端启动检查失败');
}
