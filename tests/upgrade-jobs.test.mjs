import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { remember } from '../ops/auth.mjs';
import { createDeploymentJobs } from '../tools/studio/deployments.mjs';
import { studioPublishing } from '../tools/studio/publishing.mjs';
import { remoteHandlers } from '../tools/studio/remote.mjs';

const password = 'temporary-secret';
const available = {
  state: 'available', localVersion: 'v1.1.0', serverVersion: 'v1.0.0',
  message: '服务运行正常，可以升级到本机版本。', changes: ['更新发布程序'],
};
const plan = { ...available, base: 'private-baseline', snapshot: 'private-snapshot' };
const upgraded = {
  state: 'upgraded', localVersion: 'v1.1.0', serverVersion: 'v1.1.0',
  message: '已验证新版服务器。', backup: '.ink-backups/previous',
};

async function fixture(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'ink-upgrade-jobs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  t.after(() => remember(null, ''));
  const file = join(dir, 'remote.json');
  const jobs = createDeploymentJobs({
    connect: (_, fingerprint) => async () => fingerprint,
    checkUpgrade: async () => plan,
    upgrade: async () => assert.fail('未授权执行升级'),
    ...options,
  });
  const api = remoteHandlers(file, jobs);
  const saved = await api.remoteSave({ host: '192.0.2.42', password });
  return { api, jobs, saved, file };
}

test('升级只接受本机保存的版本快照，指纹须核对，确认只使用一次', async t => {
  const fingerprint = 'SHA256:' + 'x'.repeat(43);
  const gate = Promise.withResolvers();
  let runs = 0;
  const { api, saved, jobs } = await fixture(t, {
    async checkUpgrade(_, execute) {
      if (await execute() !== fingerprint) throw Object.assign(Error('核对指纹'), { fingerprint });
      return plan;
    },
    async upgrade(config, base, execute, step) {
      runs++;
      assert.equal(base, plan.base);
      assert.equal(config.host, saved.host);
      assert.equal(Object.hasOwn(config, 'password'), false);
      step('备份旧版程序和配置', 40);
      assert.equal(await execute(), fingerprint);
      await gate.promise;
      return upgraded;
    },
  });
  await assert.rejects(api.upgradeStart(saved), /确认已失效/);
  assert.deepEqual(await api.upgradeCheck(saved), { state: 'verify', fingerprint });
  const { token, ...report } = await api.upgradeCheck({ ...saved, fingerprint });
  assert.deepEqual(report, available);
  assert.ok(token);
  const request = { ...saved, token, base: 'tampered', fingerprint: 'tampered' };
  const job = await api.upgradeStart(request);
  assert.equal(job.kind, 'upgrade');
  assert.equal(job.progress, 40);
  assert.equal(job.status, 'running');
  assert.match(job.lines.join(' '), /备份旧版/);
  assert.ok(jobs.active());
  const { handlers } = studioPublishing({ jobs });
  await assert.rejects(handlers.publish({ target: saved.origin }), /等待/);
  await assert.rejects(api.remoteSave(saved), /升级/);
  await assert.rejects(api.deploymentStart(saved), /升级/);
  await assert.rejects(api.upgradeCheck(saved), /升级/);
  await assert.rejects(api.upgradeStart(request), /升级/);
  assert.equal(await api.deploymentStatus({ id: 'missing' }), null);
  assert.equal((await api.deploymentStatus({})).id, job.id);
  gate.resolve();
  const result = await api.deploymentStatus({ id: job.id });
  assert.equal(result.status, 'success');
  assert.equal(result.progress, 100);
  assert.deepEqual(result.report, upgraded);
  assert.doesNotMatch(JSON.stringify(result), /private-|temporary-secret|192\.0\.2/);
  assert.equal(jobs.active(), false);
  await assert.rejects(api.upgradeStart(request), /确认已失效/);
  assert.equal(runs, 1);
});

test('更换主机、目录、访问地址、SSH 配置或解析 IP 后，旧确认均失效', async t => {
  const { api, file } = await fixture(t);
  const saved = {
    origin: 'https://blog.mydomain.test', host: 'blog', dir: '/srv/blog',
    sshAlias: 'blog', sshRevision: 'a'.repeat(64), ip: '192.0.2.42',
  };
  const replace = config => writeFile(file, JSON.stringify({ ...config, site: config.origin }));
  for (const change of [
    { host: 'user@blog' }, { dir: '/srv/other' }, { origin: 'https://other.mydomain.test' },
    { sshRevision: 'b'.repeat(64) }, { ip: '192.0.2.43' },
  ]) {
    await replace(saved);
    const { token } = await api.upgradeCheck(saved);
    const changed = { ...saved, ...change };
    await replace(changed);
    await assert.rejects(api.upgradeStart({ ...saved, token }), /服务器设置已改变/);
    await assert.rejects(api.upgradeStart({ ...changed, token }), /确认已失效/);
  }
});

test('版本相同、不可升级、重新检查、重新保存或确认超时均不能启动旧方案', async t => {
  let state = 'available';
  const { api, saved } = await fixture(t, { checkUpgrade: async () => ({ ...plan, state }) });
  for (const next of ['current', 'blocked', 'available']) {
    state = 'available';
    const { token } = await api.upgradeCheck(saved);
    state = next;
    const report = await api.upgradeCheck(saved);
    assert.equal(Boolean(report.token), state === 'available');
    await assert.rejects(api.upgradeStart({ ...saved, token }), /确认已失效/);
  }
  const { token } = await api.upgradeCheck(saved);
  await api.remoteSave(saved);
  await assert.rejects(api.upgradeStart({ ...saved, token }), /确认已失效/);
  const expired = await fixture(t, { upgradeTimeout: 0 });
  const old = await expired.api.upgradeCheck(expired.saved);
  await assert.rejects(expired.api.upgradeStart({ ...expired.saved, token: old.token }), /确认已失效/);
});

test('失败任务保留回滚结论，进度和错误脱敏，不让 AI 重试或复用确认', async t => {
  let runs = 0, analyses = 0;
  const { api, saved } = await fixture(t, {
    analyze: () => analyses++,
    async upgrade(config, _, execute, step) {
      runs++;
      step('校验 ' + config.host + ' ' + password, 80);
      throw Error('健康检查失败，已自动回滚。' + config.host + ' ' + password);
    },
  });
  const { token } = await api.upgradeCheck(saved);
  const data = { ...saved, token, autoRepair: true };
  const { id } = await api.upgradeStart(data);
  const job = await api.deploymentStatus({ id });
  assert.equal(job.status, 'failed');
  assert.match(job.error, /已自动回滚/);
  assert.match(job.lines.join(' '), /已自动回滚/);
  assert.doesNotMatch(JSON.stringify(job), /192\.0\.2|temporary-secret/);
  assert.equal(runs, 1);
  assert.equal(analyses, 0);
  await assert.rejects(api.upgradeStart(data), /确认已失效/);
});

test('检查异常不会泄漏凭据，后台再遇未知指纹时必须重新检查', async t => {
  const fingerprint = 'SHA256:' + 'y'.repeat(43);
  let checks = 0;
  const { api, saved } = await fixture(t, {
    async checkUpgrade(config) {
      if (!checks++) throw Error('无法连接 ' + config.host + ' ' + password);
      return plan;
    },
    async upgrade() { throw Object.assign(Error('重新核对指纹'), { fingerprint }); },
  });
  await assert.rejects(api.upgradeCheck(saved), error => {
    assert.match(error.message, /无法连接/);
    assert.doesNotMatch(error.message, /192\.0\.2|temporary-secret/);
    return true;
  });
  const { token } = await api.upgradeCheck(saved);
  const request = { ...saved, token };
  await api.upgradeStart(request);
  const job = await api.deploymentStatus({});
  assert.equal(job.status, 'verify');
  assert.deepEqual(job.report, { state: 'verify', fingerprint });
  await assert.rejects(api.upgradeStart(request), /确认已失效/);
});
