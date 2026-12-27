import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeploymentJobs } from '../tools/studio/deployments.mjs';
import { remoteHandlers } from '../tools/studio/remote.mjs';
import { remember } from '../ops/auth.mjs';
import { fakeNginx } from './fixtures/nginx.mjs';

const config = { host: '192.0.2.33', origin: 'http://192.0.2.33', dir: '/srv/blog' };
const noDelay = async () => {};
const answer = action => ({ analysis: '测试诊断说明', usedAI: true, action });

function jobsFor(execute, options) {
  return createDeploymentJobs({ connect: () => fakeNginx(execute), sleep: noDelay, probe: async () => true, ...options });
}
async function finished(jobs, includeApproval = false) {
  for (let i = 0; i < 200; i++) {
    const report = jobs.status(config);
    if (report?.status !== 'running' || (includeApproval && report.approval)) return report;
    await delay(5);
  }
  assert.fail('部署未按时结束');
}

test('无需用户名即可启动，运行中能取到脱敏增量日志，重复请求复用任务，拒绝切换服务器', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ink-tasks-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  t.after(() => remember(null, ''));
  const password = 'a$mock-secret';
  const gate = Promise.withResolvers();
  let connections = 0;
  const jobs = jobsFor(async (bin, args, { onOutput }) => {
    connections++;
    assert.equal(args.at(-2), config.host);
    onOutput('连接 ' + config.host + ' 完成\n敏感字段 a$mo');
    onOutput('ck-secret\n');
    onOutput('启动警告\n', 'stderr');
    await gate.promise;
    return { stdout: 'ready' };
  });
  const api = remoteHandlers(join(dir, 'remote.json'), jobs);
  const saved = await api.remoteSave({ host: config.host, password });
  assert.equal(await api.deploymentStatus({}), null);
  await assert.rejects(api.deploymentStart({ ...saved, dir: '/srv/other' }), /已改变/);
  const initial = await api.deploymentStart(saved);
  const snapshot = await api.deploymentStatus({});
  assert.equal(initial.id, snapshot.id);
  assert.equal(snapshot.status, 'running');
  assert.equal(snapshot.finishedAt, null);
  assert.match(snapshot.lines.join(' '), /启动警告/);
  assert.doesNotMatch(JSON.stringify(snapshot), /192\.0|mock-secret/);
  snapshot.lines.push('mutated');
  assert.ok(!jobs.status(config).lines.includes('mutated'));
  assert.equal((await api.deploymentStart(saved)).id, snapshot.id);
  await assert.rejects(api.remoteSave({ host: 'other' }), /正在部署/);
  assert.equal(await api.deploymentStatus({ id: 'missing' }), null);
  assert.equal(jobs.status({ ...config, host: 'other' }), null);
  gate.resolve();
  const done = await finished(jobs);
  assert.equal(done.status, 'success');
  assert.equal(done.progress, 100);
  assert.ok(done.finishedAt >= done.startedAt);
  assert.equal(connections, 1);
});

test('第一次连接等待用户核对指纹，绝不向模型发送主机信息', async () => {
  const fingerprint = 'SHA256:' + 'x'.repeat(43);
  let queried = false;
  const jobs = createDeploymentJobs({
    connect: (target, fp) => fakeNginx(async () => {
      if (fp !== fingerprint) throw Object.assign(Error('核对指纹'), { fingerprint });
      return { stdout: 'ready' };
    }), probe: async () => true, analyze: async () => { queried = true; },
  });
  jobs.start(config);
  assert.deepEqual((await finished(jobs)).report, { state: 'verify', fingerprint });
  jobs.start(config, { fingerprint });
  assert.equal((await finished(jobs)).status, 'success');
  assert.equal(queried, false);
});

test('AI 根据本地分类选择刷新索引，重试安装和启动 Docker，继续部署到验证完成', async () => {
  const steps = [], calls = [];
  let installed = false, docker = false, refreshed = false;
  const jobs = jobsFor(async (bin, args) => {
    const command = args.at(-1);
    if (command.startsWith('set -e')) {
      steps.push('inspect');
      return { stdout: installed ? 'stopped' : 'rsync' };
    }
    if (command.includes('ink_admin sh -c')) {
      steps.push('install');
      if (!refreshed) throw Error('Unable to locate package private-package');
      installed = true;
    } else if (command.includes('ink_admin apt-get update')) {
      steps.push('refresh');
      refreshed = true;
    } else if (command.includes('ink_admin systemctl start docker')) {
      steps.push('startDocker');
      docker = true;
    } else if (command.includes('up -d')) {
      steps.push('compose');
      if (!docker) throw Error('Cannot connect to the Docker daemon');
    } else assert.fail('执行了额外的远程操作');
    return { stdout: '' };
  }, { analyze: async data => { calls.push(data); return answer(data.actions[0]); } });
  jobs.start(config);
  const pending = await finished(jobs, true);
  assert.match(pending.approval.operations[0].risk, /其他.*容器/);
  assert.equal(docker, false);
  jobs.decide(config, { id: pending.id, approvalId: pending.approval.id, allow: true });
  const done = await finished(jobs);
  assert.equal(done.status, 'success');
  assert.equal(done.attempt, 3);
  assert.deepEqual(steps, ['inspect','install','refresh','install','inspect','compose','startDocker','compose']);
  assert.deepEqual(calls.map(data => data.category), ['packages','docker']);
  assert.doesNotMatch(JSON.stringify(calls), /private-package|192\.0|srv\/blog/);
  assert.match(done.lines.join(' '), /AI 分析.*自动修复.*继续部署.*通过访问验证/);
});

test('上传中断重用同一暂存目录，入口延迟就绪仅复验网站', async () => {
  const paths = [];
  let checks = 0, activations = 0;
  const jobs = jobsFor(async (bin, args) => {
    const command = args.at(-1);
    if (bin === 'rsync') {
      paths.push(command);
      if (paths.length === 1) throw Error('rsync error: partial transfer');
    } else if (command.startsWith('set -e')) return { stdout: 'fresh 1000:1000' };
    else if (command.includes('mktemp')) return { stdout: '.install-abc12345' };
    else if (command.includes('mv -T')) activations++;
    return { stdout: '' };
  }, { analyze: async data => answer(data.actions[0]), probe: async () => ++checks > 5 });
  jobs.start(config);
  assert.equal((await finished(jobs)).status, 'success');
  assert.equal(paths.length, 2);
  assert.equal(paths[0], paths[1]);
  assert.equal(activations, 1);
  assert.equal(checks, 6);
});

test('不可自动处理的错误、越权动作和关闭自动修复均不执行额外操作', async () => {
  for (const reason of ['occupied','mismatch','Permission denied (publickey)','port is already allocated','host key verification failed','connection reset']) {
    for (const autoRepair of [true, false]) {
      let requests = 0, ai = 0;
      const jobs = jobsFor(async () => {
        requests++;
        if (['occupied','mismatch'].includes(reason)) return { stdout: reason };
        throw Error(reason);
      }, { analyze: async () => { ai++; return answer('startDocker'); } });
      jobs.start(config, { autoRepair });
      const done = await finished(jobs);
      assert.equal(done.status, 'failed');
      assert.equal(requests, 1);
      assert.equal(ai, Number(autoRepair));
      assert.ok(done.error);
    }
  }
});

test('连续超时只执行两次自动修复，之后可重新发起新任务', async () => {
  let runs = 0;
  const jobs = jobsFor(async () => { runs++; throw Error('connection timed out'); },
    { analyze: async () => answer('wait') });
  const initial = jobs.start(config);
  const done = await finished(jobs);
  assert.equal(done.status, 'failed');
  assert.equal(runs, 3);
  assert.match(done.lines.join(' '), /修复上限/);
  assert.notEqual(jobs.start(config, { autoRepair: false }).id, initial.id);
  await finished(jobs);
});
