import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { createRemote } from '../ops/adapter.mjs';
import { studioPublishing } from '../tools/studio/publishing.mjs';

const target = 'https://blog.mydomain.test';
const request = { target, id: 'r12345678', base: null };

test('保存作品后清除旧预览和发布确认，恢复历史版本仍可单独确认', async () => {
  const plan = () => ({ id: request.id, base: null });
  const { handlers, preview, invalidatePreview } = studioPublishing({
    connect: async () => ({
      origin: target, root: 'work', check: plan, planRestore: plan,
      publish: () => assert.fail('不能发布旧作品'), restore: () => 'ok',
    }),
  });
  await handlers.check(request);
  assert.ok(preview());
  invalidatePreview();
  assert.equal(preview(), undefined);
  await assert.rejects(handlers.publish(request), /已过期/);
  await handlers.plan(request);
  invalidatePreview();
  assert.equal(await handlers.restore(request), 'ok');
});

test('创作台拒绝缺失、本地和过期地址，部署中不可操作服务器', async () => {
  let deploying = false;
  const { handlers, preview } = studioPublishing({
    connect: async () => ({ origin: target }),
    jobs: { active: () => deploying },
  });
  for (const action of Object.values(handlers)) {
    await assert.rejects(action({}), /配置发布地址/);
    await assert.rejects(action({ target: 'http://127.0.0.1:4333' }), /发布目标已改变/);
    await assert.rejects(action({ target: 'https://old.mydomain.test' }), /发布目标已改变/);
  }
  deploying = true;
  for (const action of Object.values(handlers)) await assert.rejects(action(request), /部署中/);
  assert.equal(preview(), undefined);
});

test('检查保留服务器候选预览，确认发布及恢复时重新核对目标', async () => {
  const root = join('.ink', 'remote', 'blog.mydomain.test');
  const calls = [];
  const remote = {
    origin: target, root,
    check() { calls.push('check'); return { id: request.id, base: null }; },
    status() { calls.push('history'); return { current: null, versions: [] }; },
    publish(data) { calls.push(['publish', data]); },
    planRestore(id) { calls.push(['plan', id]); return { id, base: null }; },
    restore(data) { calls.push(['restore', data]); },
  };
  const { handlers, preview } = studioPublishing({ connect: async () => ({ ...remote }) });
  assert.deepEqual(await handlers.history(request), { current: null, versions: [] });
  assert.deepEqual(await handlers.check(request), { id: request.id, base: null });
  assert.equal(preview(), join(root, 'candidates', request.id, 'site'));
  remote.origin = 'https://new.mydomain.test';
  await assert.rejects(handlers.publish(request), /发布目标已改变/);
  await assert.rejects(handlers.restore(request), /发布目标已改变/);
  assert.deepEqual(calls, ['history', 'check']);
  remote.origin = target;
  await handlers.publish(request);
  await handlers.plan(request);
  await handlers.restore(request);
  assert.deepEqual(calls.slice(2), [['publish', request], ['plan', request.id], ['restore', request]]);
});

test('同域名更换主机、目录、SSH 配置或访问 IP 后，原发布和恢复确认均失效', async () => {
  const original = { origin: target, host: 'old', dir: '/srv/blog', sshRevision: 'a'.repeat(64), ip: '192.0.2.1' };
  let config = original;
  const calls = [];
  const plan = () => ({ id: request.id, base: null });
  const { handlers } = studioPublishing({
    connect: async () => ({
      ...createRemote(config, async () => assert.fail('离线测试不应连接服务器')),
      check: plan, planRestore: plan,
      publish: () => calls.push('publish'), restore: () => calls.push('restore'),
    }),
  });
  for (const [review, submit] of [['check', 'publish'], ['plan', 'restore']]) {
    for (const change of [{ host: 'new' }, { dir: '/srv/new' }, { sshRevision: 'b'.repeat(64) }, { ip: '192.0.2.2' }]) {
      config = original;
      await handlers[review](request);
      config = { ...original, ...change };
      await assert.rejects(handlers[submit](request), /发布目标已改变/);
    }
  }
  assert.deepEqual(calls, []);
});

test('只能确认最近一次检查或恢复计划，拒绝旧候选、错误基准和重复提交', async () => {
  const calls = [];
  let id = request.id;
  const { handlers, preview } = studioPublishing({
    connect: async () => ({
      origin: target, root: 'work',
      check: () => ({ id, base: null }),
      planRestore: version => ({ id: version, base: null }),
      publish: data => calls.push(['publish', data.id]),
      restore: data => calls.push(['restore', data.id]),
    }),
  });
  await assert.rejects(handlers.publish(request), /已过期/);
  await handlers.check(request);
  id = 'r87654321';
  const latest = { target, ...await handlers.check({ target }) };
  assert.equal(preview(), join('work', 'candidates', id, 'site'));
  await assert.rejects(handlers.publish(request), /已过期/);
  await assert.rejects(handlers.publish({ ...latest, base: request.id }), /已过期/);
  await handlers.plan(latest);
  await assert.rejects(handlers.publish(latest), /已过期/);
  await handlers.plan(request);
  await assert.rejects(handlers.restore(latest), /已过期/);
  await handlers.check({ target });
  await assert.rejects(handlers.restore(request), /已过期/);
  await handlers.publish(latest);
  await assert.rejects(handlers.publish(latest), /已过期/);
  assert.deepEqual(calls, [['publish', id]]);
});
