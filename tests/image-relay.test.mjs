import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { copyFile, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deploy } from '../ops/deploy.mjs';
import { classifyFailure } from '../ops/recovery.mjs';
import { fakeNginx } from './fixtures/nginx.mjs';
import { registry } from './fixtures/image-registry.mjs';

const shell = promisify(execFile);
// 以临时本地目录模拟 SSH 端。实际执行部署的 shell、tar 和 sha256sum，不连接真实服务器。
async function fixture(t, mode) {
  const dir = await mkdtemp(join(tmpdir(), 'ink-relay-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const config = { dir, host: 'blog', origin: 'http://192.0.2.2' };
  const { request, id, manifest } = registry('amd64');
  const stages = [], logs = [], uploads = [];
  const docker = `exec </dev/null
docker() {
  case "$1 $2" in
    "info --format") echo linux/x86_64 ;;
    "info ") return 0 ;;
    "image inspect")
      if [ "$3" = '--format' ]; then echo "$LOADED"
      else test "$MODE" = cached; fi ;;
    "pull node:24-alpine")
      if test "$MODE" = online; then return 0; fi
      if test "$MODE" = space; then echo 'no space left on device' >&2
      else echo 'failed to resolve reference "docker.io/library/node:24-alpine": dial tcp:443: i/o timeout' >&2; fi
      return 1 ;;
    "image load")
      test "$3" = --input && tar -xOf "$4" manifest.json > "$ROOT/loaded" ;;
    "compose -f")
      case "$*" in *"--pull never"*) echo started > "$ROOT/started" ;; *) return 1 ;; esac ;;
    *) echo 'unexpected command' >&2; return 1 ;;
  esac
}
`;
  async function execute(bin, args) {
    const destination = args.at(-1);
    if (bin === 'rsync') {
      assert.match(args[args.indexOf('-e') + 1], /^ssh .*StrictHostKeyChecking=yes/);
      assert.ok(destination.startsWith(config.host + ':' + dir + '/.image-'));
      const path = destination.slice(config.host.length + 1);
      uploads.push(args.at(-2));
      if (mode === 'badFile') await writeFile(path, 'bad');
      else await copyFile(args.at(-2), path);
      return;
    }
    assert.equal(bin, 'ssh');
    if (destination.startsWith('set -e')) return { stdout: 'stopped' };
    if (mode === 'ssh') throw Error('SSH connection timed out');
    const loaded = mode === 'wrong' ? 'linux/arm64 ' + id : 'linux/amd64 ' + (mode === 'classic' ? id : manifest);
    return shell('/bin/sh', ['-c', docker + destination], {
      cwd: dir, env: { ...process.env, ROOT: dir, LOADED: loaded, MODE: mode }, timeout: 5000,
    });
  }
  const run = () => deploy(config, true, fakeNginx(execute), async () => true, {
    images: { bundle: dir, request },
    step(name, work) { stages.push(name); return work(); },
    log(line) { logs.push(line); },
  });
  async function clean() {
    assert.ok(!(await readdir(dir)).some(name => name.startsWith('.image-')));
    for (const file of uploads) await assert.rejects(stat(file), { code: 'ENOENT' });
  }
  return { dir, run, clean, stages, logs, uploads };
}

test('远端拉取超时后自动按服务器架构下载，经 SSH 上传并导入，继续启动和验证', async t => {
  for (const mode of ['classic', 'containerd']) {
    const f = await fixture(t, mode);
    assert.equal((await f.run()).state, 'ready');
    assert.deepEqual(f.stages, ['inspect', 'nginxCheck', 'compose', 'imagePlatform', 'imageFetch',
      'imageUpload', 'imageLoad', 'resume', 'nginxApply', 'web']);
    assert.equal(f.uploads.length, 1);
    assert.match(f.uploads[0], /node-24-alpine-linux-amd64\.tar$/);
    assert.match(f.logs.join(' '), /100%/);
    assert.match(await readFile(join(f.dir, 'loaded'), 'utf8'), /node:24-alpine/);
    assert.ok(await stat(join(f.dir, 'started')));
    await f.clean();
  }
});

test('已有镜像、远端可下载、SSH 超时或磁盘空间不足均不会触发本机下载', async t => {
  for (const mode of ['cached', 'online', 'ssh', 'space']) {
    const f = await fixture(t, mode);
    if (mode === 'ssh' || mode === 'space') await assert.rejects(f.run(), /timed out|no space left/);
    else assert.equal((await f.run()).state, 'ready');
    assert.ok(!f.stages.includes('imagePlatform'));
    assert.equal(f.uploads.length, 0);
  }
});

test('传输损坏或导入平台不符时停止，不启动后端，不变更 Nginx，清理临时文件', async t => {
  for (const mode of ['badFile', 'wrong']) {
    const f = await fixture(t, mode);
    await assert.rejects(f.run(), mode === 'wrong' ? /标识不符/ : /校验失败/);
    assert.equal(f.stages.at(-1), 'imageLoad');
    await assert.rejects(stat(join(f.dir, 'started')), { code: 'ENOENT' });
    if (mode === 'badFile') await assert.rejects(stat(join(f.dir, 'loaded')), { code: 'ENOENT' });
    await f.clean();
  }
  assert.deepEqual(classifyFailure('imageLoad', Error('上传镜像校验失败')).actions, []);
  assert.deepEqual(classifyFailure('imageUpload', Error('rsync error')).actions, ['retry']);
});
