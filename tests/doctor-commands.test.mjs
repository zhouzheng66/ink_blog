import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { executeAction, validatePlan, availableActions } from '../ops/doctor/actions.mjs';
import { diagnose, sources } from '../ops/doctor/diagnostics.mjs';
import { createDeploymentLog } from '../ops/deployment-log.mjs';

const execute = promisify(execFile);
const target = { dir: '/srv/blog', origin: 'https://blog.myhost.test', host: 'writer@192.0.2.3' };
async function workspace(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ink-doctor-test-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = { ...target, dir: join(root, 'site') };
  await mkdir(join(config.dir, '.ink-runtime'), { recursive: true });
  await writeFile(join(config.dir, '.ink-runtime/gateway'), 'nginx-v1');
  async function run(command, timeout, sensitive) {
    assert.equal(sensitive, true);
    const task = execute('/bin/sh', ['-c', command], { timeout, env: { ROOT: root, PATH: root + ':/bin:/usr/bin' } });
    task.child.stdin.end();
    return (await task).stdout;
  }
  return { config, run, root };
}

test('诊断脚本限定输出、禁用实时转发，系统补包脚本只接受单个已校验的包名', async () => {
  const commands = [];
  const run = async (command, timeout, sensitive) => {
    commands.push(command);
    assert.equal(sensitive, true);
    await execute('/bin/sh', ['-n', '-c', command]);
    return 'example';
  };
  for (const name of Object.keys(sources)) {
    assert.equal(await diagnose(name, target, run, createDeploymentLog(target)), 'example');
    assert.match(commands.at(-1), /head -c 32768/);
    assert.doesNotMatch(commands.at(-1), /nginx -T|access\.log|journalctl -u ssh|docker exec/);
  }
  const allowed = availableActions('nginxInstall', 'unknown');
  for (const pkg of ['--help', 'curl-', '../abc', 'b\na', 'a;id', '-y', 'test:stable', 'name*', 'ab$(id)'])
    assert.equal(validatePlan([{ action: 'installPackage', package: pkg }], allowed), false);
  const item = { action: 'installPackage', package: 'libfoo-dev' };
  assert.ok(validatePlan([item], allowed));
  await executeAction(item, { run, config: target });
  assert.match(commands.at(-1), /--no-remove --no-upgrade .* install libfoo-dev/);
});

test('低风险目录修复只补建本博客目录，拒绝通过软链接写入别处', async t => {
  const ctx = await workspace(t);
  const item = { action: 'ensureDirectory', directory: 'wall' };
  const path = join(ctx.config.dir, '.ink');
  await executeAction(item, ctx);
  assert.ok((await stat(join(path, 'pixel-wall'))).isDirectory());
  await rm(path, { recursive: true });
  await symlink(ctx.root, path);
  await assert.rejects(executeAction(item, ctx));
  await assert.rejects(stat(join(ctx.root, 'pixel-wall')), { code: 'ENOENT' });
});

test('后端日志和重启必须匹配单一项目容器和挂载目录', async t => {
  const ctx = await workspace(t);
  const fullId = 'a'.repeat(64);
  await writeFile(join(ctx.root, 'docker'), `#!/bin/sh
case "$1" in
  info) exit 0 ;;
  ps) case "$*" in *com.docker.compose.project=ink-*.compose.service=backend) cat "$ROOT/ids" ;; *) exit 1 ;; esac ;;
  inspect) if test -e "$ROOT/mismatch"; then echo /other; else echo "$ROOT/site"; fi ;;
  restart) echo "$4" > "$ROOT/restarted" ;;
  logs) echo 'service error' ;;
  *) exit 1 ;;
esac`, { mode: 0o700 });
  const ids = join(ctx.root, 'ids'), other = join(ctx.root, 'mismatch');
  const restart = () => executeAction({ action: 'restartBackend' }, ctx);
  await writeFile(ids, fullId + '\n' + fullId);
  await assert.rejects(restart());
  await writeFile(ids, fullId);
  await writeFile(other, '');
  await assert.rejects(restart());
  await assert.rejects(stat(join(ctx.root, 'restarted')));
  await rm(other);
  const result = await diagnose('backend', ctx.config, ctx.run, createDeploymentLog(ctx.config));
  assert.match(result, /service error/);
  await restart();
  assert.equal((await readFile(join(ctx.root, 'restarted'), 'utf8')).trim(), fullId);
});
