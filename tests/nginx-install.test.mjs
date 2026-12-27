import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execute = promisify(execFile);
const script = (await readFile(new URL('../ops/nginx-install.sh', import.meta.url), 'utf8'))
  .replace('. /etc/os-release', 'ID="$OS"');
const safePlan = '0 upgraded, 2 newly installed, 0 to remove and 12 not upgraded.';

// 仅运行临时目录里的假包管理器，禁止触碰系统服务、配置和证书。
async function fixture(t, available = ['curl']) {
  const dir = await mkdtemp(join(tmpdir(), 'ink-nginx-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const log = join(dir, 'calls');
  await writeFile(log, '');
  const stub = (name, body) => writeFile(join(dir, name), '#!/bin/sh\n' + body, { mode: 0o700 });
  for (const bin of ['systemctl', 'service', 'installed', ...available])
    await stub(bin, 'echo "unexpected $0" >> "$LOG"; exit 1');
  await stub('grep', 'exec /usr/bin/grep "$@"');
  await stub('rpm', 'echo "libc,openssl,"');
  const install = `for arg in "$@"; do
    case "$arg" in
      nginx|certbot|curl) /bin/cp "$PATH/installed" "$PATH/$arg" ;;
    esac
  done`;
  await stub('apt-get', `echo "apt $*" >> "$LOG"
    case "$1" in
      update) exit 0 ;;
      -s) echo "$PLAN"; exit 0 ;;
      -y) test "$NEEDRESTART_MODE" = l || exit 1 ;;
      *) exit 1 ;;
    esac
    ${install}`);
  await stub('dnf', `echo "dnf $*" >> "$LOG"
    ${install}`);
  return {
    run: (protocol, certificate, OS = 'ubuntu', PLAN = safePlan) =>
      execute('/bin/sh', ['-c', script, 'nginx-install.sh', protocol, certificate],
        { env: { PATH: dir, LOG: log, OS, PLAN } }),
    calls: () => readFile(log, 'utf8'),
  };
}

test('现有 Nginx 与证书可直接复用，不调用包管理器或操作服务', async t => {
  const f = await fixture(t, ['nginx', 'curl']);
  await f.run('http', 'reuse', 'custom');
  await f.run('http', 'need-cert');
  await f.run('https', 'reuse');
  assert.equal(await f.calls(), '');
});

test('Debian 只安装缺失的 Certbot，重复检测时不会重装', async t => {
  const f = await fixture(t, ['nginx', 'curl']);
  await f.run('https', 'need-cert', 'debian');
  const first = await f.calls();
  assert.match(first, /apt -y .*--no-remove --no-upgrade --no-install-recommends certbot\n/);
  assert.doesNotMatch(first, /nginx|unexpected/);
  await f.run('https', 'need-cert', 'debian');
  assert.equal(await f.calls(), first);
});

test('Ubuntu 缺少两项工具时一次性安装，预检发现升级或移除则停止', async t => {
  const f = await fixture(t);
  for (const plan of ['10 upgraded, 1 newly installed, 0 to remove and 3 not upgraded.',
    '0 upgraded, 1 newly installed, 10 to remove and 3 not upgraded.',
    safePlan + '\n2 not fully installed or removed.', 'unknown']) {
    await assert.rejects(f.run('https', 'need-cert', 'ubuntu', plan), /软件包/);
  }
  assert.doesNotMatch(await f.calls(), /apt -y/);
  await f.run('https', 'need-cert');
  assert.match(await f.calls(), /apt -y .* nginx certbot\n$/);
});

test('dnf 排除所有已安装包，不因仅使用 IP 而安装 Certbot', async t => {
  const f = await fixture(t);
  await f.run('http', 'reuse', 'centos');
  const first = await f.calls();
  assert.match(first, /--setopt=obsoletes=False --exclude=libc,openssl install nginx\n/);
  assert.doesNotMatch(first, /certbot/);
  await f.run('https', 'need-cert', 'rhel');
  assert.match(await f.calls(), / install certbot\n$/);
  await f.run('https', 'need-cert', 'fedora');
  assert.equal((await f.calls()).split('dnf ').length, 3);
});

test('未知参数和不支持的发行版均不触发安装', async t => {
  const f = await fixture(t);
  await assert.rejects(f.run('other', 'reuse'), /访问协议无效/);
  await assert.rejects(f.run('http', 'other'), /证书模式无效/);
  await assert.rejects(f.run('https', 'need-cert', 'custom'), /不支持/);
  assert.equal(await f.calls(), '');
});

test('仅缺少 curl 时只补装访问检查工具', async t => {
  const f = await fixture(t, ['nginx', 'certbot']);
  await f.run('https', 'need-cert');
  const calls = await f.calls();
  assert.match(calls, /apt -y .* curl\n$/);
  assert.doesNotMatch(calls, /nginx|certbot|unexpected/);
});
