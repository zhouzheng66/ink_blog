import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nginxSite } from '../ops/nginx-site.mjs';

const ip = '192.0.2.45';
const hostname = 'blog.mydomain.test';
const config = { host: 'blog-host', dir: '/srv/blog', origin: 'https://' + hostname };
const certDir = '/etc/letsencrypt/live/ink-blog.mydomain.test-0001';

test('首次申请证书只开启 HTTP，精确匹配博客域名并保留 HTTP-01 路径', () => {
  const text = nginxSite(config);
  assert.match(text, /listen 80;\s+server_name blog\.mydomain\.test;/);
  assert.ok(text.includes('location ^~ /.well-known/acme-challenge/ {'));
  assert.ok(text.includes('root /var/lib/zhou-blog/acme;'));
  assert.ok(text.includes('try_files $uri =404;'));
  assert.ok(text.includes('proxy_pass http://127.0.0.1:18432;'));
  assert.doesNotMatch(text, /default_server|ssl_certificate|listen 443|return 308|server_name _/);
});

test('签发后域名重定向保留原始路径与参数，IP 独立提供 HTTP，续期可用', () => {
  const text = nginxSite({ ...config, host: 'writer@' + ip }, { tls: true, certDir });
  const [http, https, direct] = text.trim().split(/\n\n(?=server \{)/);
  assert.ok(http.includes('return 308 https://' + hostname + '$request_uri;'));
  assert.ok(http.includes('/.well-known/acme-challenge/'));
  assert.doesNotMatch(http, /proxy_pass|ssl_certificate|https:\/\/\$host/);
  assert.ok(https.includes('listen 443 ssl;'));
  assert.ok(https.includes('ssl_certificate ' + certDir + '/fullchain.pem;'));
  assert.ok(https.includes('ssl_certificate_key ' + certDir + '/privkey.pem;'));
  assert.ok(direct.includes('server_name ' + ip + ';'));
  assert.doesNotMatch(direct, /ssl|return 308|acme-challenge/);
  for (const block of [https, direct]) {
    assert.ok(block.includes('proxy_set_header Host $host;'));
    assert.ok(block.includes('proxy_set_header X-Forwarded-Proto $scheme;'));
    assert.match(block, /location = \/pixel-wall\/events \{[^}]*proxy_buffering off;[^}]*proxy_read_timeout 1h;/);
    assert.match(block, /location \/ \{\s+proxy_pass http:\/\/127\.0\.0\.1:18432;/);
    assert.ok(block.includes('proxy_intercept_errors off;'));
  }
  assert.doesNotMatch(text, /default_server|upstream |http \{|\bmap |server_name _/);
});

test('SSH 别名沿用解析 IP，可自定义本机端口、验证根目录和域名 IPv6 监听', () => {
  const text = nginxSite({ ...config, sshAlias: config.host, ip }, {
    upstream: '127.0.0.1:23145', challengeRoot: '/var/www/certbot', ipv6: true, tls: true, certDir,
  });
  assert.ok(text.includes('listen [::]:80;'));
  assert.ok(text.includes('listen [::]:443 ssl;'));
  assert.ok(text.includes('root /var/www/certbot;'));
  assert.ok(text.includes('server_name ' + ip + ';'));
  assert.ok(text.includes('proxy_pass http://127.0.0.1:23145;'));
  assert.ok(!text.includes(config.host));
});

test('只有 IPv4 时无需证书，也不生成其他入口', () => {
  const text = nginxSite({ ...config, origin: 'http://' + ip });
  assert.equal(text.match(/server_name /g).length, 1);
  assert.ok(text.includes('server_name ' + ip + ';'));
  assert.doesNotMatch(text, /ssl|return 308|acme-challenge|default_server/);
});

test('拒绝上游、路径和域名注入，不接受外部代理端口', () => {
  for (const upstream of ['example.org:8080', '127.0.0.1:80', '127.0.0.1:65536', '127.0.0.1:4321; include x', '127.0.0.1:8080\n']) {
    assert.throws(() => nginxSite(config, { upstream }));
  }
  for (const path of ['', '../bad', '/etc/../bad', '/a/$host', '/a; include x', '/var/www\n}']) {
    assert.throws(() => nginxSite(config, { tls: true, certDir: path }));
    assert.throws(() => nginxSite(config, { challengeRoot: path }));
  }
  for (const origin of ['https://blog.mydomain.test; include x', 'http://127.0.0.1', 'https://blog.mydomain.test/other']) {
    assert.throws(() => nginxSite({ ...config, origin }));
  }
  assert.throws(() => nginxSite({ ...config, sshAlias: config.host, ip: '192.0.2.45; include x' }));
});
