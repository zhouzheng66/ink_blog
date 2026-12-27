import { readFile, mkdir, copyFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { digest } from '../tools/release/files.mjs';
import { publicOrigins } from './remote-config.mjs';

// 只传输服务端的标准库模块，作者资料、模型配置和草稿均不进入安装包。
const modules = [
  'ops/server', 'ops/remote-config', 'ops/probe', 'tools/release/index', 'tools/release/files',
  'tools/release/store', 'tools/wall/server', 'tools/wall/store', 'tools/studio/static',
  'src/lib/wall', 'src/lib/pixel-cat',
];

export async function runtime(folder, config, user) {
  const origins = publicOrigins(config);
  const template = await readFile('ops/Caddyfile', 'utf8');
  const caddy = '{\n admin off\n}\n' + template
    .replace('blog.example.com', origins.join(', '))
    .replaceAll('/srv/blog', '/blog')
    .replace('route {', `route {
    @wall path /pixel-wall/state /pixel-wall/place /pixel-wall/events /pixel-wall/health
    handle @wall {
      uri strip_prefix /pixel-wall
      reverse_proxy backend:4335 {
        header_up Host 127.0.0.1:4335
      }
    }`);
  const services = {
    backend: {
      image: 'node:24-alpine', restart: 'unless-stopped', user, working_dir: '/blog',
      volumes: ['..:/blog:z'], command: ['node', '.ink-runtime/tools/wall/server.mjs'],
      environment: { INK_WALL_ORIGINS: origins.join(',') },
      healthcheck: {
        test: ['CMD', 'node', '-e', "fetch('http://127.0.0.1:4335/health').then(r=>process.exit(r.ok?0:1))"],
        interval: '5s', timeout: '3s', retries: 6,
      },
    },
    web: {
      image: 'caddy:2-alpine', restart: 'unless-stopped',
      ports: origins[0].startsWith('https:') ? ['80:80', '443:443'] : ['80:80'],
      volumes: ['..:/blog:ro,z', './Caddyfile:/etc/caddy/Caddyfile:ro,z', 'certs:/data'],
      depends_on: { backend: { condition: 'service_healthy' } },
    },
  };
  const name = 'ink-' + digest(config.dir).slice(0, 12);
  for (const module of modules) {
    const file = module + '.mjs';
    await mkdir(dirname(join(folder, file)), { recursive: true });
    await copyFile(file, join(folder, file));
  }
  await writeFile(join(folder, 'Caddyfile'), caddy);
  await writeFile(join(folder, 'origins'), origins.join(','));
  await writeFile(join(folder, 'compose.json'), JSON.stringify({ name, services, volumes: { certs: {} } }, null, 2));
}
