import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { digest } from '../tools/release/files.mjs';
import { publicOrigins } from './remote-config.mjs';
import { backendImage } from './images/catalog.mjs';

// 只传输服务端的标准库模块，作者资料、模型配置和草稿均不进入安装包。
const modules = [
  'ops/server', 'ops/reuse', 'ops/remote-config', 'ops/probe', 'tools/release/index', 'tools/release/files',
  'tools/release/store', 'tools/wall/server', 'tools/wall/store', 'tools/studio/static',
  'src/lib/wall', 'src/lib/pixel-cat',
];

// 版本只覆盖程序。部署配置由服务器保留，升级包不携带本机配置或数据库。
export async function runtimeProgram(folder) {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  if (!/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(version)) throw Error('本地发行版本无效。');
  const checksums = [];
  for (const module of modules) {
    const file = module + '.mjs';
    const bytes = await readFile(new URL('../' + file, import.meta.url));
    checksums.push(digest(bytes) + '  ' + file + '\n');
    if (folder) {
      await mkdir(dirname(join(folder, file)), { recursive: true });
      await writeFile(join(folder, file), bytes);
    }
  }
  const manifest = checksums.join('');
  if (folder) {
    await writeFile(join(folder, 'version'), version);
    await writeFile(join(folder, 'runtime.sha256'), manifest);
  }
  return { version, build: digest(manifest) };
}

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
  await runtimeProgram(folder);
  await writeFile(join(folder, 'gateway'), 'nginx-v1');
  await writeFile(join(folder, 'origins'), origins.join(','));
  await writeFile(join(folder, 'compose.json'), JSON.stringify({ name, services }, null, 2));
}
