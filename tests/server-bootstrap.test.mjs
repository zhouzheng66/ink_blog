import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { remoteHandlers, savedServer } from '../tools/studio/remote.mjs';
import { answerPrompt } from '../ops/auth.mjs';
import { installDependencies } from '../ops/bootstrap.mjs';
import { deploy } from '../ops/deploy.mjs';
import { privilege } from '../ops/transport.mjs';
import { fakeNginx } from './fixtures/nginx.mjs';

const execute = promisify(execFile);
const config = { host: 'user@192.0.2.55', dir: '/srv/blog', origin: 'http://192.0.2.55' };

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ink-bootstrap-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('登录密码不落盘、不返回给浏览器、仅在相同目标复用，可切回密钥', async t => {
  const file = join(await workspace(t), 'remote.json');
  const api = remoteHandlers(file);
  const password = " test ' $  ";
  const saved = await api.remoteSave({ host: config.host, password });
  assert.deepEqual(saved, { ...config, hasPassword: true });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { host: config.host, dir: config.dir, site: config.origin });
  assert.deepEqual(await savedServer(file), saved);
  assert.equal((await api.remoteSave({ host: config.host, reuse: true })).hasPassword, true);
  await api.remoteForget();
  assert.equal((await savedServer(file)).hasPassword, false);
  await api.remoteSave({ host: config.host, password });
  assert.equal((await api.remoteSave({ host: 'root@192.0.2.56', reuse: true })).hasPassword, false);
  await assert.rejects(api.remoteDeploy(saved), /已改变/);
  await assert.rejects(api.remoteSave({ host: config.host, password: 'a\nb' }), /换行/);
});

test('首次主机指纹须精确匹配，私钥口令提示不使用登录密码', () => {
  const fingerprint = 'SHA256:' + 'a'.repeat(43);
  const prompt = 'ED25519 key fingerprint is: ' + fingerprint + '\nAre you sure you want to continue connecting?';
  assert.deepEqual(answerPrompt(prompt, 'test', ''), { answer: 'no', fingerprint });
  assert.equal(answerPrompt(prompt, 'test', fingerprint + 'x').answer, 'no');
  assert.equal(answerPrompt(prompt, 'test', fingerprint).answer, 'yes');
  assert.equal(answerPrompt("Enter passphrase for key '/tmp/id': ", 'test').answer, '');
  assert.equal(answerPrompt("user@server's password: ", 'test').answer, 'test');
});

test('自动补装后重新检查，复用已部署的运行目录并启动', async () => {
  const calls = [];
  const execute = async (bin, args) => {
    const command = args.at(-1);
    calls.push(command);
    if (calls.length === 1) return { stdout: 'rsync' };
    if (calls.length === 3) return { stdout: 'stopped' };
    return { stdout: '' };
  };
  assert.equal((await deploy(config, true, fakeNginx(execute), async () => true)).state, 'ready');
  assert.equal(calls.length, 4);
  assert.match(calls[1], /ink_admin sh -c/);
  assert.match(calls[3], /up -d --no-recreate/);
});

test('管理员脚本用模拟的软件包管理器安装缺失项，重复运行不重复安装', async t => {
  const dir = await workspace(t);
  const stub = async (name, body) => writeFile(join(dir, name), '#!/bin/sh\n' + body, { mode: 0o700 });
  await stub('id', 'echo 0');
  await stub('sh', 'exec /bin/sh "$@"');
  await stub('apt-cache', "echo 'Candidate: 2.35'");
  await stub('apt-get', `echo "$@" >> "$LOG"
    case "$*" in
      *rsync*) /bin/cp "$PATH/ok" "$PATH/rsync";;
      *docker.io*) /bin/cp "$PATH/engine" "$PATH/docker";;
    esac`);
  await stub('engine', 'test "$1" = compose || test -f "$PATH/active"');
  await stub('ok', 'exit 0');
  await stub('systemctl', 'echo "$@" >> "$LOG"; : > "$PATH/active"');
  const env = { PATH: dir, LOG: join(dir, 'log') };
  await stub('grep', 'exec /usr/bin/grep "$@"');
  await installDependencies(async command => {
    const safe = command.replace('. /etc/os-release', 'ID=ubuntu');
    for (let i = 0; i < 2; i++) {
      const task = execute('/bin/sh', ['-c', safe], { env });
      task.child.stdin.end();
      await task;
    }
  });
  const log = await readFile(env.LOG, 'utf8');
  for (const item of ['rsync','docker.io','docker-compose-v2','enable --now docker']) {
    assert.equal(log.split(item).length, 2);
  }
});

test('sudo 仅从标准输入读取带特殊字符的密码，密钥模式不等待密码输入', async t => {
  const dir = await workspace(t);
  await writeFile(join(dir,'id'), '#!/bin/sh\necho 1000', { mode: 0o700 });
  await writeFile(join(dir,'sudo'), `#!/bin/sh
    if test "$1" = -n; then echo nopass; exit; fi
    IFS= read -r pass
    printf '%s' "$pass"`, { mode: 0o700 });
  for (const password of ['', "  a'b $() *  "]) {
    const task = execute('/bin/sh', ['-c', privilege + 'ink_admin true'], { env: { PATH: dir } });
    task.child.stdin.end(password + '\n');
    assert.equal((await task).stdout.trimEnd(), password.trimEnd() || 'nopass');
  }
});
