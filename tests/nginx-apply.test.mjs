import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { nginxPlan } from '../ops/nginx.mjs';
import { digest } from '../tools/release/files.mjs';

const execute = promisify(execFile);
const encode = text => Buffer.from(text).toString('base64');
const read = path => readFile(path, 'utf8');
const scripts = await Promise.all(['common', 'renewal', 'apply'].map(name =>
  read(new URL('../ops/nginx-' + name + '.sh', import.meta.url))));

// 隔离系统路径与 PATH。只允许在临时目录内操作文件，并适配 macOS 的命令参数。
const isolated = scripts.join('\n').replace('\ncd /\n', '\ncd "$ROOT"\n')
  .replace(/\/(etc|var|run|proc)(?=\/|\s|;)/g, '"$ROOT"/$1');
const script = `set -eu
stat() { case "$2" in %u) echo 0 ;; %a) echo 755 ;; *) exit 1 ;; esac; }
flock() { test "$*" = '-w 15 9'; }
sleep() { :; }
cut() { /usr/bin/cut "$@"; }
cat() { /bin/cat "$@"; }
grep() { /usr/bin/grep "$@"; }
base64() { /usr/bin/base64 ${process.platform === 'darwin' ? '-D' : '-d'}; }
sha256sum() { ${process.platform === 'darwin' ? '/usr/bin/openssl dgst -sha256 -r' : '/usr/bin/sha256sum'}; }
safe() {
  for path in "$@"; do
    case "$path" in "$ROOT"/*) ;; *) exit 99 ;; esac
  done
}
mktemp() { safe "$1"; /usr/bin/mktemp "$1"; }
mkdir() { safe "$@"; /bin/mkdir "$@"; }
rm() { if test "$1" = -f; then shift; fi; shift; safe "$@"; /bin/rm -f "$@"; }
chmod() { safe "$2"; /bin/chmod "$@"; }
ln() { test "$1" = -T; shift; safe "$@"; /bin/ln "$@"; }
mv() { test "$1" = -T; shift; safe "$@"; /bin/mv "$@"; }
${isolated}`;

const other = 'server { listen 80; listen 443 ssl; server_name other.test; }\n';
const dump = `# configuration file /etc/nginx/nginx.conf:
events {} http { include /etc/nginx/conf.d/*.conf; }
# configuration file /etc/nginx/conf.d/other.conf:
${other}`;

async function sandbox(t, protocol = 'https') {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'nginx-apply-')));
  const bin = join(root, 'bin');
  const conf = join(root, 'etc/nginx/conf.d');
  const units = join(root, 'etc/systemd/system');
  const log = join(root, 'calls');
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const dir of [bin, conf, units, join(root, 'var/lib'), join(root, 'var/log'), join(root, 'run')])
    await mkdir(dir, { recursive: true });
  const existing = join(conf, 'other.conf');
  await writeFile(existing, other);
  const host = '192.0.2.10';
  const origin = protocol === 'https' ? 'https://blog.alpha.test' : 'http://' + host;
  const plan = nginxPlan({ dir: '/srv/blog', host, origin }, { dump, ipv6: false });
  const { id, name, http, site, snapshot } = plan;
  const path = join(root, plan.path);
  const unit = join(units, 'zhou-blog-' + id);
  const certs = join(root, 'etc/zhou-blog', id, 'letsencrypt/live', name);
  const stub = (cmd, body) => writeFile(join(bin, cmd),
    `#!/bin/sh\nset -eu\necho "${cmd} $*" >> "$LOG"\n${body}`, { mode: 0o700 });
  await stub('nginx', `if test "$1" = -T; then
    printf %s "$DUMP"
    if test "$FAIL" = drift; then echo '# edited'; fi
  elif test "$1" = -t && test "$FAIL" = invalid; then
    echo 'private detail' >&2
    exit 1
  fi`);
  await stub('systemctl', `case "$1" in
    cat) exit 1 ;;
    is-enabled) test -f "$ROOT/enabled" ;;
    enable) echo "$3" > "$ROOT/enabled" ;;
  esac`);
  await stub('curl', 'echo \'{"wall":true}\'');
  await stub('certbot', `case "$FAIL" in
    certbot) exit 1 ;;
    changed) echo edited > "$SITE"; exit 1 ;;
  esac
  /bin/mkdir -p "$CERTS"
  echo cert > "$CERTS/fullchain.pem"
  echo key > "$CERTS/privkey.pem"`);
  await stub('openssl', 'exit 0');

  async function run(mode = 'create', fail = '') {
    const current = mode === 'reuse' ? dump + '# configuration file ' + plan.path + ':\n' + site : dump;
    const before = mode === 'reuse' ? digest(current.trimEnd()) : snapshot;
    const args = [id, name, protocol, path, digest(site), mode, before, encode(http), encode(site)];
    const env = { PATH: bin, ROOT: root, SITE: path, LOG: log, CERTS: certs, DUMP: current, FAIL: fail };
    try {
      const { stdout } = await execute('/bin/sh', ['-c', script, 'ink-nginx', ...args], { env });
      return stdout.trim();
    } catch (error) {
      throw Error(error.stderr || error.message);
    } finally {
      assert.equal(await read(existing), other);
    }
  }
  return { run, path, site, unit, calls: () => read(log), files: () => readdir(conf) };
}

test('HTTPS 先验证 HTTP、通过 webroot 申请证书、切换站点并启用独立续期任务', async t => {
  const f = await sandbox(t);
  assert.match(await f.run(), /\ncreated$/);
  assert.equal(await read(f.path), f.site);
  const calls = await f.calls();
  assert.match(calls, /curl .*http:\/\/blog\.alpha\.test.*\ncertbot certonly --webroot /);
  assert.match(calls, /curl .*https:\/\/blog\.alpha\.test/);
  assert.match(calls, /systemctl enable --now zhou-blog-[a-f0-9]+\.timer/);
  assert.match(await read(f.unit + '.service'), /certbot renew .*--cert-name blog\.alpha\.test .*nginx -t && .*nginx -s reload/);
  assert.match(await read(f.unit + '.timer'), /OnCalendar=/);
  assert.doesNotMatch(calls, /--nginx|restart|stop /);
  assert.match(await f.run('reuse'), /\nunchanged$/);
  const subsequent = (await f.calls()).slice(calls.length);
  assert.match(subsequent, /openssl x509 -checkend/);
  assert.doesNotMatch(subsequent, /certbot|systemctl (reload|enable|daemon-reload)/);
});

test('签发失败时仅撤回新增站点，平滑重载且不启用续期任务', async t => {
  const f = await sandbox(t);
  await assert.rejects(f.run('create', 'certbot'), /签发失败/);
  assert.deepEqual(await f.files(), ['other.conf']);
  const calls = await f.calls();
  assert.match(calls, /certbot .*\nnginx -t\nsystemctl is-active .*\nsystemctl reload nginx\n$/);
  assert.doesNotMatch(calls, /systemctl enable/);
});

test('同名站点、复用内容不符及同名续期任务均拒绝覆盖', async t => {
  const f = await sandbox(t);
  await writeFile(f.path, 'edited');
  await assert.rejects(f.run(), /同名配置已存在/);
  await assert.rejects(f.run('reuse'), /内容不一致/);
  assert.equal(await read(f.path), 'edited');
  await rm(f.path);
  await writeFile(f.unit + '.timer', 'other timer');
  await assert.rejects(f.run(), /同名续期任务/);
  assert.equal(await read(f.unit + '.timer'), 'other timer');
  assert.doesNotMatch(await f.calls(), /certbot|systemctl reload/);
});

test('回滚前发现用户修改过刚写入的配置时保留改动', async t => {
  const f = await sandbox(t);
  await assert.rejects(f.run('create', 'changed'), /停止自动回滚/);
  assert.equal(await read(f.path), 'edited\n');
});

test('仅用 IP 时可以直接启用和复用 HTTP，无需证书或续期任务', async t => {
  const f = await sandbox(t, 'http');
  assert.match(await f.run(), /\ncreated$/);
  assert.match(await f.run('reuse'), /\nunchanged$/);
  assert.equal(await read(f.path), f.site);
  const calls = await f.calls();
  assert.doesNotMatch(calls, /certbot|timer|https:/);
  assert.equal(calls.match(/systemctl reload nginx/g)?.length, 1);
});

test('检查后配置发生变化或新站校验不通过时，无重载且不泄露诊断内容', async t => {
  const f = await sandbox(t);
  await assert.rejects(f.run('create', 'drift'), /检测后发生变化/);
  await assert.rejects(f.run('create', 'invalid'), err => {
    assert.match(err.message, /校验失败/);
    assert.doesNotMatch(err.message, /private detail/);
    return true;
  });
  assert.deepEqual(await f.files(), ['other.conf']);
  assert.doesNotMatch(await f.calls(), /systemctl (reload|enable)|certbot/);
});
