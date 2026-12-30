import { execFile } from 'node:child_process';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { verifyHost } from '../../tools/client-update/native.mjs';
import { target } from '../../tools/client-update/feed.mjs';

const run = promisify(execFile);

// 在隔离目录编译真实原生入口，测试只执行 --verify-host，不打开窗口或连接其他创作台。
export async function clientHost(work) {
  const native = join(work, 'engine/native');
  await mkdir(native, { recursive: true });
  if (process.platform === 'win32') {
    await run('pwsh.exe', ['-NoProfile', '-File', resolve('tools/windows/compile.ps1'), '-Root', native]);
    await verifyHost(work, target);
    return join(native, 'InkBlog.exe');
  }
  const app = join(native, 'Ink.app');
  const info = join(app, 'Contents/Info.plist');
  const mac = join(app, 'Contents/MacOS');
  const files = (await readdir('tools/mac')).filter(name => name.endsWith('.swift')).map(name => resolve('tools/mac', name));
  await mkdir(mac, { recursive: true });
  await copyFile('tools/mac/Info.plist', info);
  for (const name of ['InkBundled', 'InkUpdateHost']) await run('plutil', ['-insert', name, '-bool', 'true', info]);
  await run('swiftc', ['-swift-version', '6', '-target', 'arm64-apple-macos13.5', ...files, '-o', join(mac, 'Ink')]);
  await run('codesign', ['--force', '--sign', '-', app]);
  await verifyHost(work, target);
  return app;
}
