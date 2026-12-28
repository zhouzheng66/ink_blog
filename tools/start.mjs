import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { previewImages } from './studio/preview-images.mjs';
import { studioServers } from './studio/server.mjs';
import { startWall } from './wall/start.mjs';
process.env.ASTRO_TELEMETRY_DISABLED = '1';
const home = 'http://127.0.0.1:4321/';
const launcher = process.argv.includes('--launcher');
let stopping = false, astro;
const services = [];
async function stop() {
  if (stopping) return;
  stopping = true;
  for (const server of services) {
    server.close();
    server.closeAllConnections();
  }
  await astro?.stop();
  process.exit();
}
if (launcher) {
  // 只接受父启动器的管道控制，不向 HTTP 客户端提供退出接口。
  const control = createInterface({ input: process.stdin });
  control.on('line', line => { if (line === 'stop') stop(); });
  control.on('close', stop);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
try {
  await mkdir('.ink', { recursive: true });
  services.push(...await studioServers());
  const wall = launcher
    ? await (await import('./wall/server.mjs')).serveWall()
    : await startWall().catch(error => console.error('像素墙启动失败', error.message));
  if (wall) services.push(wall);
  const { dev } = await import('astro');
  astro = await dev({ integrations: [previewImages] });
  if (astro.address.port !== 4321) throw Error('4321 端口正被其他应用占用，请先关闭占用该端口的应用。');
  console.log('本地博客', home, '创作台 http://127.0.0.1:4322/');
  if (launcher) console.log('INK_LAUNCHER_READY');
  if (process.argv.includes('--open')) {
    if (process.platform === 'darwin') execFile('open', [home]);
    if (process.platform === 'win32') execFile('rundll32.exe', ['url.dll,FileProtocolHandler', home]);
  }
} catch (e) {
  console.error(e);
  process.exit(1);
}
