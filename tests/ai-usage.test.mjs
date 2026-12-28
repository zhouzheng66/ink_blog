import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createUsageStore } from '../tools/ai/usage.mjs';
import { generate } from '../tools/ai/actions.mjs';

async function workspace(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ink-usage-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, 'usage.json');
}

test('并发写作按草稿区分，保存改名与迟到的调用归入正式文章，重新加载保留用量', async t => {
  const path = await workspace(t);
  const store = createUsageStore(path);
  const report = (id, action) => store.reporter(id, { action, title: '同名文章', body: '不可记录的正文' });
  const late = report('draft:1', 'compose');
  await Promise.all([
    report('draft:1', 'inline')({ prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 }),
    report('draft:1', 'slug')({ prompt_tokens: 10, completion_tokens: 5 }),
    report('draft:1', 'metadata')({ input_tokens: 30, output_tokens: 10 }),
    report('draft:2', 'compose')({ total_tokens: 10 }),
  ]);
  await store.saved('draft:1', { slug: 'new-address', title: '新文章' });
  await late({ total_tokens: 65 });
  await report('post:new-address', 'summary')({ total_tokens: 0 });
  await report('post:new-address', 'cover')();
  await store.saved('post:new-address', { slug: 'new-address', title: '最终标题' });
  const { articles } = await createUsageStore(path).read();
  assert.equal(articles.length, 2);
  const article = articles.find(row => row.id === 'post:new-address');
  assert.equal(article.title, '最终标题');
  assert.deepEqual(article.automatic, { calls: 3, tokens: 175, unknown: 0 });
  assert.deepEqual(article.manual, { calls: 2, tokens: 65, unknown: 0 });
  assert.deepEqual(article.cover, { calls: 1, tokens: 0, unknown: 1 });
  assert.equal(articles.find(row => row.id === 'draft:2').manual.tokens, 10);
  const info = await stat(path);
  assert.ok(info.isFile());
  if (process.platform !== 'win32') assert.equal(info.mode & 0o777, 0o600);
  assert.doesNotMatch(await readFile(path, 'utf8'), /不可记录的正文/);
  assert.equal(report('post:new-address', 'test'), undefined);
  assert.equal(report('post:new-address', 'site'), undefined);
});

test('只计已发出的模型调用，格式错误仍计已知用量，取消或缺失用量不虚构数字', async t => {
  const path = await workspace(t);
  const store = createUsageStore(path);
  const controller = new AbortController();
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    requests.push(raw);
    if (requests.length === 3) return controller.abort();
    res.end(JSON.stringify({
      usage: requests.length === 1 ? { total_tokens: 45 } : undefined,
      choices: [{ message: { content: '模型生成内容' } }],
    }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const config = { base: 'http://127.0.0.1:' + server.address().port, text: 'mock', key: 'private-key' };
  const call = (action, signal) => {
    const data = { action, title: '测试文稿', prompt: '写作指令', body: '私有内容' };
    const recordUsage = store.reporter('draft:abc', data);
    return generate(data, { ...config, recordUsage }, signal);
  };
  await assert.rejects(call('inline'), /开启行内补全/);
  await assert.rejects(call('compose', AbortSignal.abort()), { name: 'AbortError' });
  await assert.rejects(call('metadata'), /有效的标签/);
  assert.equal((await call('compose')).text, '模型生成内容');
  await assert.rejects(call('compose', controller.signal), { name: 'AbortError' });
  assert.equal(requests.length, 3);
  assert.ok(requests.every(body => !body.includes('draft:abc')));
  const [row] = (await store.read()).articles;
  assert.deepEqual(row.automatic, { calls: 1, tokens: 45, unknown: 0 });
  assert.deepEqual(row.manual, { calls: 2, tokens: 0, unknown: 2 });
  assert.doesNotMatch(await readFile(path, 'utf8'), /private-key|写作指令|私有内容|模型生成内容/);
});

test('统计文件异常不覆盖原文件，也不阻止后续写作', async t => {
  const path = await workspace(t);
  await writeFile(path, 'invalid');
  const store = createUsageStore(path);
  await store.reporter('post:demo', { action: 'compose' })({ total_tokens: 1 });
  assert.equal(await readFile(path, 'utf8'), 'invalid');
  await assert.rejects(store.read(), /保留原文件/);
});
