import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { digest } from '../tools/release/files.mjs';
import { publicOrigins } from './remote-config.mjs';
import { backendImage } from './images/catalog.mjs';

// 只传输服务端的标准库模块，作者资料、模型配置和草稿均不进入安装包。
const modules = [
  'ops/server', 'ops/remote-config', 'ops/probe', 'tools/release/index', 'tools/release/files',
  'tools/release/store', 'tools/wall/server', 'tools/wall/store', 'tools/studio/static',
  'src/lib/wall', 'src/lib/pixel-cat',
];

// 同一部署目录固定使用一个回环端口。端口冲突时 Docker 会拒绝启动，不接管已有监听。
export const backendPort = dir => 18000 + parseInt(digest(dir).slice(0, 4), 16) % 12000;

export async function runtime(folder, config, user) {
  const origins = publicOrigins(config);
  const services = {
    backend: {
      image: backendImage, restart: 'unless-stopped', user, working_dir: '/blog',
      volumes: ['..:/blog:z'], command: ['node', '.ink-runtime/tools/wall/server.mjs'],
      ports: ['127.0.0.1:' + backendPort(config.dir) + ':4335'],
      environment: { INK_WALL_ORIGINS: origins.join(','), INK_READER: '1' },
      healthcheck: {
        test: ['CMD', 'node', '-e', "fetch('http://127.0.0.1:4335/health').then(r=>process.exit(r.ok?0:1))"],
        interval: '5s', timeout: '3s', retries: 6,
      },
    },
  };
  const name = 'ink-' + digest(config.dir).slice(0, 12);
  for (const module of modules) {
    const file = module + '.mjs';
    await mkdir(dirname(join(folder, file)), { recursive: true });
    await copyFile(file, join(folder, file));
  }
  await writeFile(join(folder, 'gateway'), 'nginx-v1');
  await writeFile(join(folder, 'origins'), origins.join(','));
  await writeFile(join(folder, 'compose.json'), JSON.stringify({ name, services }, null, 2));
}
