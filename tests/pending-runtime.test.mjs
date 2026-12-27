import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { digest } from '../tools/release/files.mjs';
import { inspectServer } from '../ops/bootstrap.mjs';
import { stagePending, activatePending } from '../ops/pending-runtime.mjs';

const execute = promisify(execFile);
const origins = ['http://192.0.2.10'];
const staging = '.install-11223344';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'ink-pending-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'blog');
  const old = join(dir, '.ink-runtime');
  const name = 'ink-' + digest(dir).slice(0, 12);
  await mkdir(old, { recursive: true });
  const json = { name, services: { web: { image: 'caddy:2-alpine', ports: ['80:80'] } } };
  await writeFile(join(old, 'compose.json'), JSON.stringify(json, null, 2));
  await writeFile(join(old, 'origins'), origins.join(','));
  await writeFile(join(old, 'Caddyfile'), 'reverse_proxy backend:4335');
  const stub = (file, text) => writeFile(join(root, file), '#!/bin/sh\n' + text, { mode: 0o700 });
  await stub('docker', `case "$1" in
    info|compose) exit 0 ;;
    ps|volume)
      case "$*" in *"label=com.docker.compose.project=${name}") ;; *) exit 1 ;; esac
      if test "$1" = "$BUSY"; then echo occupied; fi ;;
    *) exit 2 ;;
  esac`);
  await stub('rsync', 'exit 1');
  await stub('mktemp', 'mkdir .install-11223344 && echo .install-11223344');
  await stub('mv', 'test "$1" = -T && shift && exec /bin/mv "$@"');
  const run = async (command, busy = '') => {
    const task = execute('/bin/sh', ['-c', command], { env: { PATH: root + ':/usr/bin:/bin', BUSY: busy } });
    task.child.stdin.end();
    return (await task).stdout.trim();
  };
  return { dir, old, run };
}

test('只上传了旧运行脚本的首次安装可以备份后继续，切换前复查 Docker 和目录', async t => {
  const { dir, old, run } = await fixture(t);
  const check = inspectServer(dir, origins);
  assert.match(await run(check), /^pending \d+:\d+$/);
  for (const busy of ['ps', 'volume']) assert.equal(await run(check, busy), 'legacy');
  assert.equal(await run(inspectServer(dir, ['http://192.0.2.11'])), 'legacy');
  assert.equal(await run(stagePending(dir, origins)), staging);
  await writeFile(join(dir, staging, 'gateway'), 'nginx-v1');
  const activate = activatePending(dir, origins, staging);
  await assert.rejects(run(activate, 'ps'), /停止切换/);
  await run(activate);
  assert.equal(await readFile(join(old, 'gateway'), 'utf8'), 'nginx-v1');
  assert.equal(await readFile(join(old + '.caddy-backup', 'Caddyfile'), 'utf8'), 'reverse_proxy backend:4335');
});

test('存在网站数据或其他文件时不触碰旧的 Caddy 目录', async t => {
  const { dir, run } = await fixture(t);
  await mkdir(join(dir, 'releases'));
  assert.equal(await run(inspectServer(dir, origins)), 'legacy');
  await assert.rejects(run(stagePending(dir, origins)));
});
