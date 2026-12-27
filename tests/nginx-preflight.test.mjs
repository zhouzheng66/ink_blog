import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile, mkdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execute = promisify(execFile);
const script = (await readFile(new URL('../ops/nginx-preflight.sh', import.meta.url), 'utf8'))
  .replace('proc=/proc', 'proc="$FIXTURE/proc"').replace('root=\n', 'root="$FIXTURE"\n');
const header = '  sl local_address rem_address st tx_queue rx_queue\n';
const socket = (port, inode) => ' 0: 00000000:' + port + ' 00000000:0000 0A 0:0 0:0 0 0 0 ' + inode + '\n';
const title = 'nginx: master process /usr/sbin/nginx -g daemon on; master_process on;';

async function fixture(t, installed = true) {
  const root = await mkdtemp(join(tmpdir(), 'ink-check-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = file => join(root, file);
  const write = (file, content) => writeFile(path(file), content, { mode: 0o700 });
  const folder = name => mkdir(path(name), { recursive: true });
  for (const name of ['bin', 'proc/1', 'proc/net']) await folder(name);
  for (const cmd of ['awk', 'tr', 'readlink']) await symlink('/usr/bin/' + cmd, path('bin/' + cmd));
  await write('proc/1/comm', 'init\n');
  await write('proc/net/tcp', header);
  if (installed) await write('bin/nginx', `#!/bin/sh
[ "$1" = -T ] || exit 1
echo "secret warning" >&2
echo '# configuration file /etc/nginx/nginx.conf:'
echo 'http {}'
`);
  async function process(pid, cmdline = title, binary = 'bin/nginx') {
    const prefix = 'proc/' + pid;
    await folder(prefix + '/fd');
    await write(prefix + '/comm', 'nginx\n');
    await write(prefix + '/cmdline', cmdline + '\0');
    await symlink(path(binary), path(prefix + '/exe'));
  }
  function listen(pid, inode) {
    return symlink('socket:[' + inode + ']', path('proc/' + pid + '/fd/' + inode));
  }
  return {
    write, folder, process, listen,
    run: (mode = 'https') => execute('/bin/sh', ['-c', script, 'nginx-preflight.sh', mode],
      { env: { FIXTURE: root, PATH: path('bin') } }),
  };
}

test('空主机不依赖 ss，新安装前拒绝旧配置和其他服务占用', async t => {
  const f = await fixture(t, false);
  assert.equal((await f.run()).stdout, 'no no no no\n');
  await f.write('proc/net/tcp', header + socket('01BB', 17));
  assert.equal((await f.run('http')).stdout, 'no no no no\n');
  await assert.rejects(f.run(), /占用/);
  await f.folder('etc/nginx');
  await assert.rejects(f.run('http'), /旧 Nginx 配置/);
});

test('仅接收原生主进程持有的 IPv4、IPv6 监听，原站配置仅在成功时输出', async t => {
  const f = await fixture(t);
  await f.write('bin/certbot', '#!/bin/sh\nexit 1');
  await f.write('bin/curl', '#!/bin/sh\nexit 1');
  await f.process(11);
  await f.process(12, 'nginx: worker process');
  await f.write('proc/net/tcp', header + socket('0050', 101) + socket('1F90', 103));
  await f.write('proc/net/tcp6', header + socket('01BB', 102));
  await f.write('proc/net/if_inet6', '00000000000000000000000000000001 01 80 10 80 lo\n');
  await f.listen(11, 101);
  await assert.rejects(f.run(), /其他监听/);
  await f.listen(11, 102);
  const result = await f.run();
  assert.equal(result.stdout, 'yes yes yes yes\n# configuration file /etc/nginx/nginx.conf:\nhttp {}\n');
  assert.equal(result.stderr, '');
  await f.process(13);
  await assert.rejects(f.run(), /多个 Nginx/);
});

test('运行程序不同或使用非默认配置时拒绝写入', async t => {
  const f = await fixture(t);
  await f.process(5);
  for (const flag of ['-c /custom/nginx.conf', '-p/tmp/test', '-qc/etc/nginx.conf']) {
    await f.write('proc/5/cmdline', title + ' ' + flag);
    await assert.rejects(f.run(), /自定义配置/);
  }
  await f.write('proc/5/cmdline', title);
  await f.write('bin/other', 'other');
  await f.process(6, title, 'bin/other');
  await f.write('proc/5/comm', 'other\n');
  await assert.rejects(f.run(), /不一致/);
});

test('配置测试失败不泄露输出，无法读监听信息时停止', async t => {
  const f = await fixture(t);
  await f.write('bin/nginx', '#!/bin/sh\necho private-out\necho private-err >&2\nexit 1');
  await assert.rejects(f.run(), err => {
    assert.equal(err.stdout, '');
    assert.match(err.stderr, /检查失败/);
    assert.doesNotMatch(err.stderr, /private/);
    return true;
  });
  await f.write('proc/net/tcp', 'invalid');
  await assert.rejects(f.run(), /无法核对服务器监听端口/);
});
