import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { createRemote } from '../ops/adapter.mjs';
import { decode, encode } from '../ops/remote-config.mjs';
import { reuseFiles } from '../ops/reuse.mjs';
import { readCandidate, uploadCandidate } from '../ops/upload.mjs';
import { windowsTransfer } from '../ops/windows.mjs';
import { snapshotFiles, verifyFiles, writeJson } from '../tools/release/files.mjs';
import { createStore, newId } from '../tools/release/store.mjs';

const exec = promisify(execFile);
const server = fileURLToPath(new URL('../ops/server.mjs', import.meta.url));
const config = { host: 'demo', dir: '/srv/blog', origin: 'https://blog.mydomain.test' };
const before = {
  'index.html': 'old', 'rss.xml': '<rss/>', 'sitemap-index.xml': '<sitemapindex/>',
  'posts/old/index.html': 'unchanged', '_astro/one.png': 'image', 'removed.txt': 'gone',
};
const after = { ...before, 'index.html': 'new', 'posts/new/index.html': 'added' };
delete after['removed.txt'];

async function files(site, items) {
  for (const [name, text] of Object.entries(items)) {
    await mkdir(dirname(join(site, name)), { recursive: true });
    await writeFile(join(site, name), text);
  }
  return snapshotFiles(site);
}

async function fixture(t, execute) {
  const root = await mkdtemp(join(tmpdir(), 'ink-transfer-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createStore(root);
  const base = newId(), id = newId();
  const previous = {
    id: base, origin: config.origin, files: await files(store.release(base), before),
    articles: [], templateHash: 'old', createdAt: new Date().toISOString(),
  };
  await store.save(previous);
  await store.activate(base);
  const original = process.cwd();
  let remote;
  try {
    process.chdir(root);
    remote = createRemote(config, execute);
  } finally { process.chdir(original); }
  const folder = join(remote.root, 'candidates', id);
  const data = {
    id, base, origin: config.origin, files: await files(join(folder, 'site'), after),
    articles: [], templateHash: 'new',
  };
  await writeJson(join(folder, 'manifest.json'), data);
  return { ...config, root, store, remote, folder, data, previous };
}

test('协商后仅上传清单和变更，发布进程补齐未变化文件、校验并切换，保留上版', async t => {
  let stage;
  const { root, remote, store, data, previous } = await fixture(t, async (bin, args) => {
    if (bin === 'ssh') {
      const payload = args.at(-1).match(/ops\/server\.mjs ([\w-]+)/)[1];
      const message = decode(payload);
      if (message.command === 'start') assert.equal(message.request.incremental, 1);
      const response = await invoke(message);
      if (message.command === 'prepare') {
        assert.deepEqual(response.files, previous.files);
        response.files['../../author.txt'] = response.files['rss.xml'];
      }
      return { stdout: JSON.stringify(response) };
    }
    assert.equal(bin, 'rsync');
    assert.equal(args.at(-1), 'demo:/srv/blog/candidates/' + data.id + '/');
    stage = args.at(-2);
    const scp = await windowsTransfer(bin, args);
    assert.deepEqual(scp.args.slice(-3, -1).sort(), ['./manifest.json', './site']);
    assert.deepEqual(Object.keys(await snapshotFiles(join(stage, 'site'))), ['index.html', 'posts/new/index.html']);
    await cp(stage, store.candidate(data.id), { recursive: true });
  });
  // 在临时目录启动真实发布进程。域名响应取自当前版本，不连接外部网络。
  const mock = join(root, 'mock.mjs');
  await writeFile(mock, `import { readFile } from 'node:fs/promises';
    globalThis.fetch = async url => {
      const path = new URL(url).pathname;
      return new Response(await readFile('current' + (path.endsWith('/') ? path + 'index.html' : path)));
    };`);
  async function invoke(options) {
    const env = { ...process.env, NODE_OPTIONS: '--import=' + pathToFileURL(mock), INK_WALL_ORIGINS: config.origin };
    const { stdout } = await exec(process.execPath, [server, encode({ origin: config.origin, ...options })], { cwd: root, env });
    return JSON.parse(stdout);
  }
  const oldClient = newId();
  assert.deepEqual(await invoke({ command: 'prepare', id: oldClient }), { id: oldClient });
  await assert.rejects(invoke({ command: 'prepare', id: newId(), base: newId(), incremental: 1 }), /版本发生变化/);
  assert.equal((await remote.publish(data)).current, data.id);
  await verifyFiles(store.release(data.id), data.files);
  await verifyFiles(store.release(data.base), previous.files);
  await assert.rejects(readdir(stage), { code: 'ENOENT' });
});

test('旧服务端按完整候选接收，rsync 对同长度变更按内容判断，Windows 可直接上传', async t => {
  const item = await fixture(t);
  const { data, store, root, folder } = item;
  const prepared = { id: data.id };
  const sent = await uploadCandidate(async (bin, args) => {
    assert.equal(args.at(-2), folder + '/');
    const scp = await windowsTransfer(bin, args);
    assert.equal(scp.cwd, folder + '/');
    assert.ok(!scp.args.includes('--checksum'));
    const flags = args.slice(args.indexOf('--checksum'), -2);
    assert.deepEqual(flags, ['--checksum', '--copy-dest=/srv/blog/releases/' + data.base]);
    if (process.platform === 'win32') return;
    const dest = store.candidate(data.id);
    await mkdir(dest, { recursive: true });
    const { stdout } = await exec('rsync', ['-ri', ...flags.map(flag => flag.replace(config.dir, root)), folder + '/', dest + '/']);
    assert.match(stdout, /index.html/);
    assert.doesNotMatch(stdout, />f.*(?:rss.xml|one.png|old\/index.html)/);
    await verifyFiles(join(dest, 'site'), data.files);
  }, { ...item, prepared });
  assert.equal(sent, false);
});

test('首发不引用旧版本，拒绝错配和本机候选篡改，失败清理暂存目录', async t => {
  const item = await fixture(t);
  const { data, folder, previous } = item;
  const prepared = { id: data.id, incremental: 1, base: data.base, files: previous.files };
  await uploadCandidate(async (_, args) => {
    assert.equal(args.at(-2), folder + '/');
    assert.ok(!args.includes('--checksum'));
  }, { ...item, data: { ...data, base: null }, prepared: { id: data.id } });
  await assert.rejects(uploadCandidate(assert.fail, { ...item, prepared: { ...prepared, base: newId() } }), /基线版本/);
  let stage;
  await assert.rejects(uploadCandidate(async (_, args) => {
    stage = args.at(-2);
    throw Error('传输中断');
  }, { ...item, prepared }), /传输中断/);
  await assert.rejects(readdir(stage), { code: 'ENOENT' });
  await writeFile(join(folder, 'site/index.html'), 'bad');
  await assert.rejects(readCandidate(folder), /候选文件已变化/);
});

test('复用拒绝路径回退、中间链接和目标覆盖，候选与旧版写入相互独立', async t => {
  const { store, root, data, previous } = await fixture(t);
  const source = join(store.candidate(data.id), 'site');
  const baseline = store.release(data.base);
  await mkdir(source, { recursive: true });
  const reuse = () => reuseFiles({ source, next: data, previous }, baseline);
  const key = '../secret.txt';
  previous.files[key] = data.files[key] = data.files['rss.xml'];
  await assert.rejects(reuse(), /路径无效/);
  delete data.files[key];
  await rm(source, { recursive: true });
  await mkdir(source);
  await symlink(root, join(source, '_astro'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(reuse(), /符号链接/);
  await assert.rejects(readFile(join(root, 'one.png')), { code: 'ENOENT' });
  await rm(source, { recursive: true });
  await reuse();
  await assert.rejects(reuse(), { code: 'EEXIST' });
  await writeFile(join(source, '_astro/one.png'), 'edited');
  assert.equal(await readFile(join(baseline, '_astro/one.png'), 'utf8'), 'image');
});
