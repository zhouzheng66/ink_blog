import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { analyzeFailure } from '../tools/ai/deployment.mjs';

const incident = {
  stage: '安装依赖', reason: '软件包索引可能已过期。', category: 'packages',
  actions: ['retry', 'refreshPackages'],
};
const loadSettings = async () => ({ base: 'https://model.test/v1', key: 'test-secret', text: 'model' });

test('免密本机模型只接收分类摘要，不能读取部署日志或 SSH 配置', async t => {
  const reply = { analysis: '软件源索引可能过期，可先刷新索引。', action: 'refreshPackages' };
  let request;
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    request = JSON.parse(body);
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const config = { base: 'http://127.0.0.1:' + server.address().port + '/v1', key: '', text: 'local' };
  const data = {
    ...incident, actions: [...incident.actions, 'notAnAction'], lines: ['private-log'],
    password: 'private-password', config: { host: 'private-host' },
  };
  const result = await analyzeFailure(data, { loadSettings: async () => config });
  assert.deepEqual(result, { ...reply, usedAI: true });
  assert.equal(request.model, 'local');
  assert.deepEqual(JSON.parse(request.messages[1].content), incident);
  assert.doesNotMatch(JSON.stringify(request), /private-|notAnAction/);
});

test('模型可以建议停止，不能添加修复动作、命令或回显密钥', async () => {
  const analysis = '请核对服务器设置。';
  const run = (output, actions = incident.actions) => analyzeFailure({ ...incident, actions }, {
    loadSettings, complete: async () => JSON.stringify(output),
  });
  assert.deepEqual(await run({ analysis, action: 'stop' }), { analysis, usedAI: true, action: 'stop' });
  for (const invalid of [
    { analysis, action: 'startDocker' },
    { analysis, action: 'refreshPackages', command: 'INJECTED' },
    { analysis: 'test-secret', action: 'refreshPackages' },
    { analysis: '<b>INJECTED</b>', action: 'refreshPackages' },
    { analysis, action: ['refreshPackages'] },
  ]) {
    const result = await run(invalid);
    assert.equal(result.usedAI, false);
    assert.equal(result.action, 'retry');
    assert.doesNotMatch(result.analysis, /test-secret|INJECTED/);
  }
  assert.equal((await run({ analysis, action: 'retry' }, [])).action, 'stop');
});

test('默认服务未配置、模型报错和异常摘要均有本地提示，不泄露异常详情', async () => {
  let called = false;
  const complete = async () => { called = true; throw Error('private-error'); };
  const defaults = async () => ({ base: 'https://api.openai.com/v1', key: '' });
  const unset = await analyzeFailure(incident, { loadSettings: defaults, complete });
  assert.equal(called, false);
  assert.equal(unset.action, 'retry');
  assert.match(unset.analysis, /未配置/);
  const invalid = await analyzeFailure({ ...incident, reason: { log: 'private-log' } }, { loadSettings, complete });
  assert.equal(called, false);
  assert.equal(invalid.action, 'stop');
  const failure = await analyzeFailure({ ...incident, actions: [] }, { loadSettings, complete });
  assert.equal(called, true);
  assert.equal(failure.action, 'stop');
  assert.equal(failure.usedAI, false);
  assert.doesNotMatch(failure.analysis, /private-error/);
});

test('分析超时通知模型中止请求，按预设动作继续部署', async () => {
  let aborted = false;
  const complete = (config, prompt, summary, signal) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => { aborted = true; reject(signal.reason); });
  });
  const result = await analyzeFailure(incident, { loadSettings, complete, timeoutMs: 10 });
  assert.equal(aborted, true);
  assert.equal(result.usedAI, false);
  assert.equal(result.action, 'retry');
  assert.match(result.analysis, /超时/);
});
