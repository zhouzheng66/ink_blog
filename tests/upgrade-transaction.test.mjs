import assert from 'node:assert/strict';
import { lstat, readFile, readdir, readlink } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { checkUpgrade, upgrade } from '../ops/upgrade.mjs';
import { upgradeSite } from './fixtures/upgrade.mjs';

const server = '.ink-runtime/tools/wall/server.mjs';
const unchanged = ['.ink-runtime/compose.json', '.ink-runtime/gateway', '.ink-runtime/origins', '.ink-runtime/.env',
  'current/index.html', 'state/r123456789.json'];

async function prepare(t, failure) {
  const { config, executor, read, calls, database } = await upgradeSite(t, failure);
  const before = await Promise.all(unchanged.map(read));
  const saved = await readFile(database);
  const check = () => checkUpgrade(config, executor);
  const plan = await check();
  assert.equal(plan.state, 'available', plan.message);
  const apply = () => upgrade(config, plan.base, executor);
  const lock = join(config.dir, 'state/publishing.lock');
  async function verify() {
    assert.deepEqual(await Promise.all(unchanged.map(read)), before);
    assert.equal(await readlink(join(config.dir, 'current')), 'releases/r123456789/site');
    assert.deepEqual(await readFile(database), saved);
    await assert.rejects(lstat(lock), { code: 'ENOENT' });
  }
  return { config, read, calls, check, apply, lock, verify, saved };
}

test('无版本标记的服务升级后保留线上配置、文章和画墙，旧程序与数据库备份可读', async t => {
  const { config, read, calls, check, apply, verify, saved } = await prepare(t);
  const previous = await read(server);
  const report = await apply();
  assert.equal(report.state, 'upgraded');
  assert.match(await calls(), /stop backend[\s\S]+up -d --force-recreate[\s\S]+curl .*\/pixel-wall\/health/);
  assert.equal(await read(server), await readFile('tools/wall/server.mjs', 'utf8'));
  assert.equal(await read(join(report.backup, 'runtime/tools/wall/server.mjs')), previous);
  assert.equal(await read(join(report.backup, 'runtime/.env')), await read('.ink-runtime/.env'));
  assert.deepEqual(await readFile(join(config.dir, report.backup, 'pixel-wall/wall.sqlite')), saved);
  await verify();
  assert.equal((await check()).state, 'current');
  // 从服务器上实际换入的模块启动读者服务，复核旧库中的读者记录与管理配置。
  const { serveWall } = await import(pathToFileURL(join(config.dir, server)));
  const service = await serveWall({
    reader: true, readerRoot: config.dir, publicOrigins: [config.origin],
    directory: join(config.dir, '.ink/pixel-wall'), port: 0,
  });
  try {
    const response = await fetch('http://127.0.0.1:' + service.address().port + '/state');
    const { paused, events } = await response.json();
    assert.equal(paused, true);
    assert.equal(events.length, 1);
    assert.equal(events[0].nick, '小王');
  } finally {
    await new Promise(resolve => service.close(resolve));
  }
});

for (const [failure, stage] of [
  ['start', '容器启动失败'], ['health', '网站健康检查失败'], ['home', '首页内容不符'], ['publish', '发布程序异常'],
]) {
  test(stage + '时恢复旧程序及被新版改写的数据库，重新启动后再次验证网站', async t => {
    const { read, calls, check, apply, verify } = await prepare(t, failure);
    const previous = await read(server);
    await assert.rejects(apply(), /已.*回滚|已.*恢复/);
    assert.equal(await read(server), previous);
    await assert.rejects(read('.ink-runtime/version'), { code: 'ENOENT' });
    const log = await calls();
    assert.equal(log.match(/up -d --force-recreate/g)?.length, 2);
    assert.match(log.slice(log.lastIndexOf('up -d')), /curl .*\/pixel-wall\/health/);
    await verify();
    assert.equal((await check()).state, 'available');
  });
}

test('旧版也无法重启时明确提示人工处理，保留可恢复的原始备份', async t => {
  const { config, read, apply, saved } = await prepare(t, 'rollback');
  const previous = await read(server);
  await assert.rejects(apply(), /人工|手动|回滚失败/);
  const backups = join(config.dir, '.ink-upgrades');
  const [backup] = await readdir(backups);
  const path = join(backups, backup);
  assert.equal(await readFile(join(path, 'runtime/tools/wall/server.mjs'), 'utf8'), previous);
  assert.deepEqual(await readFile(join(path, 'pixel-wall/wall.sqlite')), saved);
});

test('停服后数据库备份失败时直接重启旧版，原始数据库和配置保持不变', async t => {
  const { read, calls, apply, verify } = await prepare(t, 'backup');
  await assert.rejects(apply(), /备份.*已自动回滚/);
  assert.match(await read(server), /legacy/);
  assert.equal((await calls()).match(/up -d --force-recreate/g)?.length, 1);
  await verify();
});

for (const [failure, reason, message] of [
  ['lock', '上传过程中有其他发布持锁', /发布|正在运行/],
  ['corrupt', '上传文件损坏', /校验|完整性/],
  ['drift', '上传期间配置变更', /变化|变更/],
]) {
  test(reason + '时停止升级，不影响原服务或已有操作', async t => {
    const { lock, calls, read, apply } = await prepare(t, failure);
    await assert.rejects(apply(), message);
    if (failure === 'lock') assert.ok((await lstat(lock)).isDirectory());
    else await assert.rejects(lstat(lock), { code: 'ENOENT' });
    if (failure === 'drift') assert.match(await read('.ink-runtime/compose.json'), /\n$/);
    assert.match(await read(server), /legacy/);
    assert.doesNotMatch(await calls(), /stop backend|up -d/);
  });
}
