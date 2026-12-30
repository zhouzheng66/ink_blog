import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { serveWall } from '../tools/wall/server.mjs';

const domain = 'blog.mydomain.test';
const ip = '192.0.2.45';
const publicOrigins = ['https://' + domain, 'http://' + ip];

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'ink-reader-'));
  const service = await serveWall({
    directory: join(root, 'wall'), port: 0, publicOrigins, reader: true, readerRoot: root,
  });
  const port = service.address().port;
  t.after(async () => {
    await new Promise(resolve => service.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  const read = (path, host = domain, method = 'GET', headers = {}, body) => new Promise((resolve, reject) => {
    const req = request({ agent: false, hostname: '127.0.0.1', port, path, method, headers: { host, ...headers } }, res => {
      let body = '';
      res.setEncoding('utf8').on('data', data => { body += data; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.setTimeout(3000, () => req.destroy(Error('读取超时')));
    req.on('error', reject).end(body);
  });
  async function publish(id) {
    const site = join(root, 'releases', id, 'site');
    await mkdir(join(site, 'posts', 'demo'), { recursive: true });
    await writeFile(join(site, 'index.html'), id);
    await writeFile(join(site, 'posts', 'demo', 'index.html'), 'article');
    await writeFile(join(site, '404.html'), 'not here');
    await symlink(join('releases', id, 'site'), join(root, 'next'));
    await rename(join(root, 'next'), join(root, 'current'));
    return site;
  }
  return { root, port, read, publish };
}

test('升级验证期间像素墙允许读取，暂停写入，普通发布锁不阻止落笔', async t => {
  const { root, read } = await fixture(t);
  const marker = join(root, 'state/publishing.lock/upgrade');
  await mkdir(join(root, 'state/publishing.lock'), { recursive: true });
  await writeFile(marker, '');
  const state = await read('/pixel-wall/state');
  const { seed } = JSON.parse(state.body);
  const place = () => read('/pixel-wall/place', domain, 'POST', {
    origin: publicOrigins[0], 'content-type': 'application/json',
    cookie: state.headers['set-cookie'][0].split(';')[0],
  }, JSON.stringify({ index: 0, previous: seed[0], color: (seed[0] + 1) % 8, nick: '' }));
  assert.equal((await place()).status, 503);
  assert.equal(JSON.parse((await read('/pixel-wall/state')).body).version, 0);
  await rm(marker);
  assert.equal((await place()).status, 200);
  assert.equal(JSON.parse((await read('/pixel-wall/state')).body).version, 1);
});

test('读者站未发布时健康检查独立可用，域名与 IP 共用站点，切换版本后旧资源仍可用', async t => {
  const { root, read, publish, port } = await fixture(t);
  assert.equal((await read('/')).status, 503);
  assert.equal((await read('/_astro/missing.js')).headers['cache-control'], 'no-store');
  assert.equal((await read('/health', '127.0.0.1:' + port)).status, 200);
  assert.deepEqual(JSON.parse((await read('/pixel-wall/health')).body), { wall: true });
  await publish('r12345678');
  await mkdir(join(root, 'assets'));
  await writeFile(join(root, 'assets', 'bundle.js'), 'script');
  for (const host of [domain, ip]) {
    const home = await read('/', host);
    assert.equal(home.status, 200);
    assert.equal(home.body, 'r12345678');
    assert.equal(home.headers['cache-control'], 'no-cache');
    assert.equal(home.headers['content-security-policy'], undefined);
    const head = await read('/', host, 'HEAD');
    assert.equal(head.body, '');
    assert.equal(head.headers['content-length'], String(home.body.length));
    assert.equal((await read('/posts/demo', host)).headers.location, '/posts/demo/');
    assert.equal((await read('/posts/demo?from=home', host)).headers.location, '/posts/demo/?from=home');
    assert.equal((await read('/posts/demo/', host)).body, 'article');
    const state = await read('/pixel-wall/state?since=0', host);
    assert.equal(state.status, 200);
    assert.ok(state.headers['set-cookie']);
  }
  await publish('r87654321');
  assert.equal((await read('/')).body, 'r87654321');
  const bundle = await read('/_astro/bundle.js');
  assert.equal(bundle.body, 'script');
  assert.match(bundle.headers['cache-control'], /immutable/);
  const missing = await read('/_astro/missing.js');
  assert.equal(missing.status, 404);
  assert.equal(missing.body, 'not here');
  assert.equal(missing.headers['cache-control'], 'no-store');
});

test('读者端拒绝管理接口、其他主机及非公开文件，不跟随目录内的软链', async t => {
  const { root, read, publish, port } = await fixture(t);
  const site = await publish('r12345678');
  await writeFile(join(root, 'private.txt'), 'private');
  await symlink(join(root, 'private.txt'), join(site, 'linked.txt'));
  await symlink(root, join(site, 'linked'));
  await symlink(root, join(root, 'assets'));
  for (const path of ['/manage/', '/manage.js', '/pixel-wall/manage/', '/pixel-wall/manage.js',
    '/private.txt', '/linked.txt', '/linked/private.txt', '/_astro/private.txt', '/.ink-runtime/ops/server.mjs']) {
    const response = await read(path);
    assert.equal(response.status, 404);
    assert.ok(!response.body.includes('private'));
  }
  assert.equal((await read('/pixel-wall/manage', ip, 'POST', { origin: publicOrigins[1], 'x-ink': 'manage' })).status, 404);
  assert.equal((await read('/manage/', '127.0.0.1:' + port)).status, 404);
  assert.equal((await read('/', 'other.mydomain.test')).status, 403);
  assert.equal((await read('/', domain, 'POST')).status, 405);
  assert.equal((await read('/bad%')).status, 400);
  assert.equal((await read('/%2Fposts')).status, 404);
});

test('站点入口、目录首页和错误页无法通过软链访问发布目录外的文件', async t => {
  const { root, read, publish } = await fixture(t);
  const site = await publish('r12345678');
  const secret = join(root, 'index.html');
  await writeFile(secret, 'private');
  for (const file of ['posts/demo/index.html', '404.html']) {
    await rm(join(site, file));
    await symlink(secret, join(site, file));
  }
  for (const path of ['/posts/demo/', '/missing']) {
    const response = await read(path);
    assert.equal(response.status, 404);
    assert.ok(!response.body.includes('private'));
  }
  await rm(join(root, 'current'));
  await symlink(root, join(root, 'current'));
  const response = await read('/');
  assert.equal(response.status, 503);
  assert.ok(!response.body.includes('private'));
});
