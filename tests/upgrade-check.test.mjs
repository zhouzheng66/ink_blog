import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, readFile, readdir, rename, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkUpgrade, upgrade } from '../ops/upgrade.mjs';
import { upgradePlan } from '../ops/upgrade/plan.mjs';
import { runtimeProgram } from '../ops/runtime.mjs';
import { upgradeSite } from './fixtures/upgrade.mjs';

test('按数字比较版本，区分相同版本的不同程序，拒绝异常服务器输出', () => {
  const program = { version: '1.10.2', build: 'a'.repeat(64) };
  const plan = (version, hash = program.build) =>
    upgradePlan(program, 'ready ' + version + ' ' + hash + ' ' + 'c'.repeat(64));
  assert.equal(plan('1.9.12').state, 'available');
  assert.equal(plan('1.10.2').state, 'current');
  assert.match(plan('1.10.2', 'b'.repeat(64)).message, /同版本/);
  for (const version of ['1.10.3', '1.11.0', '2.0.0']) {
    assert.equal(plan(version).state, 'blocked');
    assert.match(plan(version).message, /阻止降级/);
  }
  assert.throws(() => plan('1.0.0\nnext'));
  assert.throws(() => plan('legacy'));
  assert.throws(() => plan('1.0.0', '-'));
});

test('目标、入口、目录或版本不安全时，只读检查终止，不上传及停止服务', async t => {
  const { config, executor, calls } = await upgradeSite(t);
  const runtime = join(config.dir, '.ink-runtime');
  const check = (target = config) => checkUpgrade(target, executor);
  await assert.rejects(check({ ...config, dir: '/srv/blog;echo' }), /目录/);
  assert.match((await check({ ...config, origin: 'https://other.ink.test' })).message, /地址/);
  await writeFile(join(runtime, 'gateway'), 'caddy');
  assert.match((await check()).message, /Caddy/);
  await writeFile(join(runtime, 'gateway'), 'nginx-v1');
  await runtimeProgram(runtime);
  await writeFile(join(runtime, 'version'), '100.0.0');
  assert.match((await check()).message, /阻止降级/);
  await writeFile(join(runtime, 'ops/server.mjs'), 'changed');
  assert.match((await check()).message, /完整性/);
  await runtimeProgram(runtime);
  await symlink(join(config.dir, 'state'), join(runtime, 'link'));
  assert.match((await check()).message, /链接/);
  assert.doesNotMatch(await calls(), /stop backend|up -d/);
});

test('在检查后更改设置即使不改变地址也会阻止传输，上传包不带配置或用户数据', async t => {
  const { config, executor } = await upgradeSite(t);
  const { base } = await checkUpgrade(config, executor);
  const env = join(config.dir, '.ink-runtime/.env');
  await writeFile(env, 'TZ=UTC');
  let uploads = 0;
  const wrapped = async (bin, args, options) => {
    if (bin === 'rsync') {
      uploads++;
      const files = await readdir(args.at(-2), { recursive: true });
      assert.ok(files.includes('runtime.sha256'));
      assert.ok(files.includes('version'));
      assert.ok(files.every(path => !/compose|gateway|origins|\.env|\.ink|posts|sqlite/.test(path)));
      throw Error('上传中断');
    }
    return executor(bin, args, options);
  };
  await assert.rejects(upgrade(config, base, wrapped), /已变化/);
  assert.equal(uploads, 0);
  const fresh = await checkUpgrade(config, executor);
  await assert.rejects(upgrade(config, fresh.base, wrapped), /上传中断/);
  assert.equal(uploads, 1);
  assert.equal((await readdir(config.dir)).some(name => name.startsWith('.upgrade-')), false);
});

test('尚未发布首页也可升级，SSH 未收到响应时取回服务器记录且仅切换一次', async t => {
  const { config, executor, calls } = await upgradeSite(t);
  await rename(join(config.dir, 'current'), join(config.dir, 'unpublished'));
  const { base } = await checkUpgrade(config, executor);
  const steps = [];
  let dropped = false;
  const interrupted = async (bin, args, options) => {
    const value = await executor(bin, args, options);
    if (!dropped && bin === 'ssh' && value.stdout.includes('success health')) {
      dropped = true;
      throw Error('连接意外关闭');
    }
    return value;
  };
  const result = await upgrade(config, base, interrupted, label => steps.push(label));
  assert.equal(dropped, true);
  assert.equal(result.state, 'upgraded');
  assert.equal((await calls()).match(/up -d/g).length, 1);
  assert.match(steps.join(' '), /备份像素墙.*重建后端.*验证网站.*连接中断/);
  const record = join(config.dir, result.backup, 'result');
  assert.equal((await readFile(record, 'utf8')).trim(), 'success health');
  await mkdir(join(config.dir, 'state/publishing.lock'));
  assert.match((await checkUpgrade(config, executor)).message, /发布/);
});
