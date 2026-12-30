import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { appendFile, cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { runtime } from '../../ops/runtime.mjs';
import { cat } from '../../src/lib/pixel-cat.mjs';
import { initialPixels } from '../../src/lib/wall.mjs';
import { digest } from '../../tools/release/files.mjs';
import { wallStore } from '../../tools/wall/store.mjs';

const execute = promisify(execFile);
const container = '1'.repeat(64);
const image = 'sha256:' + '2'.repeat(64);
const compose = 'compose -f .ink-runtime/compose.json';

// 在临时站点执行升级脚本。用标记区分新版与旧版进程，模拟启动时修改数据库后才失败。
const docker = `case "$*" in
  info) exit 0 ;;
  "${compose} config --services") echo backend ;;
  "${compose} config --images") echo node:24-alpine ;;
  "${compose} exec -T backend node .ink-runtime/ops/server.mjs "*)
    if test -f .ink-runtime/version && test "$FAIL" = publish; then exit 1; fi
    exec "$NODE" .ink-runtime/ops/server.mjs "$9" ;;
  "${compose} ps -q --status running backend") test ! -f "$ROOT/stopped" && echo ${container} ;;
  "image inspect --format "*" node:24-alpine") echo ${image} ;;
  "inspect --format "*" ${container}") echo "${image} node:24-alpine healthy $PROJECT $DIR $RUN_AS" ;;
  "${compose} stop backend") touch "$ROOT/stopped" ;;
  "${compose} up -d --force-recreate --pull never --wait --wait-timeout 90 backend")
    rm -f "$ROOT/stopped"
    if test -f .ink-runtime/version && test -n "$FAIL"; then
      echo 'failed migration' > .ink/pixel-wall/wall.sqlite
      if test "$FAIL" = start; then exit 1; fi
    fi
    if test "$FAIL" = rollback; then touch "$ROOT/stopped"; exit 1; fi ;;
  *) echo "unexpected docker invocation: $*" >&2; exit 2 ;;
esac`;
const curl = `test ! -f "$ROOT/stopped" || exit 7
case "$*" in
  *"/pixel-wall/health")
    if test -f "$DIR/.ink-runtime/version" && test "$FAIL" = health; then
      echo '{"wall":false}'
    else
      echo '{"wall":true}'
    fi ;;
  *"/")
    if test -f "$DIR/.ink-runtime/version" && test "$FAIL" = home; then
      echo 'stale'
    else
      cat "$DIR/current/index.html"
    fi ;;
  *) exit 2 ;;
esac`;

export async function upgradeSite(t, fail = '') {
  const root = await mkdtemp(join(await realpath('/tmp'), 'ink-upgrade-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'blog');
  const config = { dir, host: 'writer@192.0.2.15', origin: 'https://blog.ink.test' };
  const read = file => readFile(join(dir, file), 'utf8');
  const old = join(dir, '.ink-runtime');
  const user = process.getuid() + ':' + process.getgid();
  await runtime(old, config, user);
  for (const file of ['version', 'runtime.sha256']) await rm(join(old, file), { force: true });
  await appendFile(join(old, 'tools/wall/server.mjs'), '\n// legacy\n');
  await writeFile(join(old, '.env'), 'TZ=Asia/Shanghai\n');
  await mkdir(join(dir, 'releases/r123456789/site'), { recursive: true });
  await symlink('releases/r123456789/site', join(dir, 'current'));
  await mkdir(join(dir, 'state'));
  await writeFile(join(dir, 'state/r123456789.json'), '{"id":"r123456789","articles":[{"slug":"demo"}]}');
  await writeFile(join(dir, 'current/index.html'), '已发布的文章');
  await mkdir(join(dir, '.ink/pixel-wall'), { recursive: true });
  const seed = initialPixels(cat);
  const database = join(dir, '.ink/pixel-wall/wall.sqlite');
  const wall = wallStore(database, seed);
  wall.place('guest', { index: 0, color: (seed[0] + 1) % 8, previous: seed[0], nick: '小王' });
  wall.manage({ version: 1, pause: true });
  wall.close();

  const stub = (file, body) => writeFile(join(root, file),
    `#!/bin/sh\nset -eu\necho "${file} $*" >> "$ROOT/calls"\n${body}\n`, { mode: 0o700 });
  await stub('docker', docker);
  await stub('curl', curl);
  await stub('sudo', 'exit 1');
  if (fail === 'backup') await stub('cp', `case "$*" in
    *".ink/pixel-wall"*) exit 1 ;;
    *) exec /bin/cp "$@" ;;
  esac`);
  if (process.platform === 'darwin' && !existsSync('/sbin/sha256sum'))
    await stub('sha256sum', 'exec /usr/bin/shasum -a 256 "$@"');
  const env = {
    PATH: root + ':/bin:/usr/bin:/sbin', ROOT: root, DIR: dir, RUN_AS: user, NODE: process.execPath,
    PROJECT: 'ink-' + digest(dir).slice(0, 12), FAIL: fail,
  };
  async function executor(bin, args, { onOutput } = {}) {
    if (bin === 'rsync') {
      const target = args.at(-1);
      assert.ok(target.startsWith(config.host + ':' + dir + '/'));
      const destination = resolve(target.slice(config.host.length + 1));
      assert.equal(dirname(destination), dir);
      await cp(args.at(-2), destination, { recursive: true });
      if (fail === 'lock') await mkdir(join(dir, 'state/publishing.lock'));
      if (fail === 'corrupt') await appendFile(join(destination, 'tools/wall/server.mjs'), 'corrupt');
      if (fail === 'drift') await appendFile(join(old, 'compose.json'), '\n');
      return { stdout: '' };
    }
    assert.equal(bin, 'ssh');
    assert.equal(args.at(-2), config.host);
    const task = execute('/bin/sh', ['-c', args.at(-1)], { cwd: root, env, timeout: 15000 });
    task.child.stdin.end();
    if (onOutput) for (const stream of ['stdout', 'stderr'])
      task.child[stream].setEncoding('utf8').on('data', chunk => onOutput(chunk, stream));
    return task.catch(error => { throw Error(error.stderr || error.stdout || 'SSH 执行失败'); });
  }
  return { config, executor, read, database, calls: () => readFile(join(root, 'calls'), 'utf8') };
}
