import { publicOrigins, remoteConfig, usableIPv4 } from './remote-config.mjs';

// 只接受无需 Nginx 转义的绝对路径，禁止变量、路径回退和额外指令。
function directory(path) {
  if (typeof path !== 'string' || !/^(?:\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*)+$/.test(path))
    throw Error('Nginx 证书或验证目录无效');
  return path;
}

function proxy(upstream) {
  return `    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Connection "";
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_intercept_errors off;
    proxy_cache off;

    location = /pixel-wall/events {
        proxy_pass http://${upstream};
        proxy_buffering off;
        proxy_read_timeout 1h;
        gzip off;
    }

    location / {
        proxy_pass http://${upstream};
    }`;
}

function server(name, content, listen, ipv6) {
  return `server {
    listen ${listen};${ipv6 ? '\n    listen [::]:' + listen + ';' : ''}
    server_name ${name};
    if ($host != ${name}) { return 421; }

${content}
}`;
}

// 独立的精确匹配虚拟主机。申请证书前只生成 HTTP 配置，签发后继续保留续期验证路径。
export function nginxSite(config, {
  tls = false, certDir = '', upstream = '127.0.0.1:18432',
  challengeRoot = '/var/lib/zhou-blog/acme', ipv6 = false,
} = {}) {
  const { host, dir, origin, sshAlias, ip } = config;
  const validated = remoteConfig({ INK_SSH_HOST: host, INK_REMOTE_DIR: dir, INK_SITE: origin });
  if (validated.origin !== origin || (sshAlias && ip && !usableIPv4(ip)))
    throw Error('Nginx 站点地址无效');
  const match = typeof upstream === 'string' && /^127\.0\.0\.1:([1-9]\d{0,4})$/.exec(upstream);
  if (!match || Number(match[1]) < 1024 || Number(match[1]) > 65535)
    throw Error('Nginx 上游必须是本机非特权端口');

  const blocks = [];
  const routes = proxy(upstream);
  for (const address of publicOrigins(config)) {
    const { hostname, protocol } = new URL(address);
    if (protocol === 'http:') {
      blocks.push(server(hostname, routes, '80', false));
      continue;
    }
    const challenge = `    location ^~ /.well-known/acme-challenge/ {
        root ${directory(challengeRoot)};
        default_type text/plain;
        try_files $uri =404;
    }`;
    const redirect = `    location / {
        return 308 https://${hostname}$request_uri;
    }`;
    blocks.push(server(hostname, challenge + '\n\n' + (tls ? redirect : routes), '80', ipv6));
    if (tls) {
      const cert = directory(certDir);
      const ssl = `    ssl_certificate ${cert}/fullchain.pem;
    ssl_certificate_key ${cert}/privkey.pem;`;
      blocks.push(server(hostname, ssl + '\n\n' + routes, '443 ssl', ipv6));
    }
  }
  return blocks.join('\n\n') + '\n';
}
