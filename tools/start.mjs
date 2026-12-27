import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { previewImages } from './studio/preview-images.mjs';
import { studioServers } from './studio/server.mjs';
import { startWall } from './wall/start.mjs';
process.env.ASTRO_TELEMETRY_DISABLED = '1';
const home = 'http://127.0.0.1:4321/';
try {
  await mkdir('.ink', { recursive: true });
  const services = await studioServers();
  const wall = await startWall().catch(error => console.error('像素墙启动失败', error.message));
  if (wall) services.push(wall);
  const { dev } = await import('astro');
  const astro = await dev({ integrations: [previewImages] });
  if (astro.address.port !== 4321) throw Error('4321 端口正被其他应用占用，请先关闭占用该端口的应用。');
  console.log('本地博客', home, '创作台 http://127.0.0.1:4322/');
  if (process.argv.includes('--open') && process.platform === 'darwin') execFile('open', [home]);
  async function stop() {
    services.forEach((server) => server.close());
    await astro.stop();
    process.exit();
  }
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
} catch (e) {
  console.error(e);
  process.exit(1);
}
