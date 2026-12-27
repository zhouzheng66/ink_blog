import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createDeploymentJobs } from '../tools/studio/deployments.mjs';
import { deploymentKnowledge } from '../tools/studio/deployment-knowledge.mjs';
import { remoteHandlers } from '../tools/studio/remote.mjs';
import { askDoctor } from '../tools/ai/deployment-doctor.mjs';
import { fakeNginx } from './fixtures/nginx.mjs';

const target = { host: 'tester@192.0.2.32', origin: 'http://192.0.2.32', dir: '/srv/private-blog' };
const analysis = '检查发现博客目录缺失，建议补建后复验。';
const mkdir = { action: 'ensureDirectory', directory: 'wall' };
const restart = { action: 'restartBackend' };
const plan = steps => ({ analysis, steps });
const noDelay = async () => {};

async function waitFor(jobs, predicate = job => job.status !== 'running') {
  for (let n = 0; n < 300; n++) {
    const snapshot = jobs.status(target);
    if (predicate(snapshot)) return snapshot;
    await delay(5);
  }
  assert.fail('部署未按预期推进');
}

async function fixture(t, doctor, overrides = {}) {
  const root = await mkdtemp(join(tmpdir(), 'ink-doctor-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'knowledge.json');
  const checks = [], repairs = [], queries = [];
  let launches = 0;
  const execute = fakeNginx(async (bin, args, options) => {
    assert.equal(bin, 'ssh');
    const command = args.at(-1);
    if (command.startsWith('set -e')) return { stdout: 'stopped' };
    if (command.includes('up -d --no-recreate')) {
      if (++launches % 2) {
        options.onOutput('driver module error at /srv/private-blog\ntoken=token123\n', 'stderr');
        throw Error('unfamiliar driver issue at /srv/private-blog');
      }
      return { stdout: '' };
    }
    if (command.includes('# ink-diagnose:')) {
      assert.equal(options.sensitive, true);
      assert.equal(options.onOutput, undefined);
      const name = command.match(/# ink-diagnose:(\w+)/)[1];
      checks.push(name);
      return { stdout: 'ENOENT /srv/private-blog/test 192.0.2.32\npassword=hidden-value\nAuthorization: Bearer abcdef\n' +
        'error: private.example.test contact tester@private.test\napi_key=token123' };
    }
    if (command.includes('# ink-repair:')) {
      const name = command.match(/# ink-repair:(\w+)/)[1];
      repairs.push(name);
      if (overrides.failAction === name) throw Error('repair refused on 192.0.2.32');
      return { stdout: '' };
    }
    throw Error('未知操作');
  });
  const jobs = createDeploymentJobs({
    connect: () => execute, sleep: noDelay, knowledge: deploymentKnowledge(path),
    doctor: input => { queries.push(input); return doctor(input); },
    probe: async () => true, approvalTimeout: 2000,
    analyze: async () => ({ action: 'stop', analysis: '拒绝继续', usedAI: true }), ...overrides,
  });
  const api = remoteHandlers(join(root, 'remote.json'), jobs);
  const saved = await api.remoteSave({ host: target.host, dir: target.dir });
  return { jobs, api, saved, path, checks, repairs, queries };
}

test('未知故障允许模型追加检查并组合低风险操作，复验后记录，下一次提供相同目标的成功方案', async t => {
  const steps = [mkdir, { action: 'wait', seconds: 2 }];
  const f = await fixture(t, input => input.evidence.docker ? plan(steps) : { analysis, read: 'docker' });
  for (let n = 1; n <= 2; n++) {
    f.jobs.start(target);
    const done = await waitFor(f.jobs);
    assert.equal(done.status, 'success', done.error);
    assert.equal(done.attempt, 2);
    assert.equal(done.approval, undefined);
    assert.deepEqual(f.checks.slice(-2), ['backend', 'docker']);
    assert.match(f.queries.at(-1).evidence.backend, /ENOENT/);
    assert.match(f.queries.at(-1).evidence.deployment, /driver module error/);
    assert.deepEqual(f.queries.at(-1).history, n === 1 ? undefined : steps);
    const saved = await readFile(f.path, 'utf8');
    const { records } = JSON.parse(saved);
    assert.equal(records.length, 1);
    assert.equal(records[0].successes, n);
    assert.deepEqual(records[0].steps, steps);
    assert.equal((await stat(f.path)).mode & 0o777, 0o600);
    assert.doesNotMatch(saved, /ENOENT|tester|analysis|192\.0|private-blog|ink_admin/);
    assert.doesNotMatch(JSON.stringify(f.queries), /hidden-value|abcde|token123|192\.0|private-blog|private\.example|tester@/);
    assert.doesNotMatch(done.lines.join(' '), /ENOENT|hidden-value/);
  }
  assert.deepEqual(f.repairs, ['ensureDirectory', 'ensureDirectory']);
});

test('高风险方案在第一项操作前暂停，只接受匹配服务器、任务和方案的一次性确认', async t => {
  const f = await fixture(t, () => plan([mkdir, restart]));
  await f.api.deploymentStart(f.saved);
  const pending = await waitFor(f.jobs, job => job.approval);
  const decision = { id: pending.id, approvalId: pending.approval.id, allow: true };
  assert.equal(f.jobs.active(), true);
  assert.deepEqual(f.repairs, []);
  assert.match(pending.approval.operations[1].risk, /中断/);
  assert.throws(() => f.jobs.decide({ ...target, host: 'different' }, decision), /目标/);
  for (const change of [{ id: 'stale' }, { approvalId: 'old' }, { allow: 'true' }])
    await assert.rejects(f.api.deploymentDecision({ ...decision, ...change }), /失效/);
  assert.deepEqual(f.repairs, []);
  pending.approval.operations[1].label = 'tampered';
  assert.notEqual((await f.api.deploymentStatus({})).approval.operations[1].label, 'tampered');
  await f.api.deploymentDecision(decision);
  await assert.rejects(f.api.deploymentDecision(decision));
  assert.equal((await waitFor(f.jobs)).status, 'success');
  assert.deepEqual(f.repairs, ['ensureDirectory', 'restartBackend']);
  f.jobs.start(target);
  const again = await waitFor(f.jobs, job => job.approval);
  assert.notEqual(again.approval.id, decision.approvalId);
  f.jobs.decide(target, { id: again.id, approvalId: again.approval.id, allow: false });
  assert.match((await waitFor(f.jobs)).error, /拒绝/);
  assert.deepEqual(f.repairs, ['ensureDirectory', 'restartBackend']);
});

test('补装新依赖需确认，超时和拒绝都不会执行或写入知识库', async t => {
  for (const timeout of [false, true]) {
    const f = await fixture(t, () => plan([{ action: 'installPackage', package: 'libxyz-dev' }]),
      { approvalTimeout: timeout ? 100 : 2000 });
    f.jobs.start(target);
    const job = await waitFor(f.jobs, job => job.approval);
    assert.match(job.approval.operations[0].label, /libxyz-dev/);
    if (!timeout) f.jobs.decide(target, { id: job.id, approvalId: job.approval.id, allow: false });
    assert.match((await waitFor(f.jobs)).error, timeout ? /超时/ : /拒绝/);
    assert.deepEqual(f.repairs, []);
    await assert.rejects(readFile(f.path), { code: 'ENOENT' });
  }
});

test('首轮修复操作本身失败后使用新日志重新分析，只保存通过验证的替代方案', async t => {
  const f = await fixture(t, input => input.previous ? plan([{ action: 'retry' }]) : plan([mkdir]),
    { failAction: 'ensureDirectory' });
  f.jobs.start(target);
  const job = await waitFor(f.jobs);
  assert.equal(job.status, 'success');
  assert.equal(job.attempt, 3);
  assert.equal(f.queries[1].previous.failed, 'ensureDirectory');
  assert.doesNotMatch(f.queries[1].previous.error, /192\.0/);
  assert.deepEqual(JSON.parse(await readFile(f.path)).records[0].steps, [{ action: 'retry' }]);
});

test('越权读取、额外命令、注入参数和模型自行授权都不执行，关闭修复不读取日志', async t => {
  for (const reply of [
    { analysis, read: 'shadow' }, { analysis, read: 'backend' }, { ...plan([mkdir]), command: 'untrusted' },
    plan([{ action: 'installPackage', package: 'curl;id' }]), plan([{ ...mkdir, directory: '../../data' }]),
    plan([{ ...restart, approved: true }]), plan([{ action: 'runShell' }]), plan([mkdir, { action: 'wait', seconds: 600 }]),
  ]) {
    const f = await fixture(t, () => reply);
    f.jobs.start(target);
    assert.match((await waitFor(f.jobs)).error, /未通过本机校验/);
    assert.deepEqual(f.checks, ['backend']);
    assert.deepEqual(f.repairs, []);
  }
  const f = await fixture(t, () => plan([mkdir]));
  f.jobs.start(target, { autoRepair: false });
  assert.equal((await waitFor(f.jobs)).status, 'failed');
  assert.deepEqual(f.checks, []);
  assert.deepEqual(f.queries, []);
});

test('部署最终验证失败不保存中间方案，知识库损坏不阻断部署', async t => {
  const f = await fixture(t, () => plan([mkdir]), { probe: async () => false });
  f.jobs.start(target);
  assert.equal((await waitFor(f.jobs)).status, 'failed');
  await assert.rejects(readFile(f.path), { code: 'ENOENT' });
  const broken = () => { throw Error('private path'); };
  const g = await fixture(t, () => plan([mkdir]), { knowledge: { lookup: broken, save: broken } });
  g.jobs.start(target);
  const done = await waitFor(g.jobs);
  assert.equal(done.status, 'success');
  assert.match(done.lines.join(' '), /知识库保存失败/);
  assert.doesNotMatch(done.lines.join(' '), /private path/);
});

test('模型超时、不可用、回显密钥或非法输出均停止', async () => {
  const config = { base: 'https://ai.test/v1', key: 'secret-key' };
  const loadSettings = async () => config;
  for (const reply of ['invalid', JSON.stringify({ analysis: config.key, steps: [mkdir] })]) {
    assert.equal((await askDoctor({}, { loadSettings, complete: async () => reply })).stop, true);
  }
  const timeout = await askDoctor({}, { loadSettings, complete: () => new Promise(() => {}), timeoutMs: 10 });
  assert.equal(timeout.stop, true);
  assert.match(timeout.analysis, /超时/);
});
