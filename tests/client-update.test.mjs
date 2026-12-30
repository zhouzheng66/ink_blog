import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildUpdate } from '../tools/packaging/update-package.mjs';
import { signRelease } from '../tools/packaging/sign-update.mjs';
import { authenticate, checkRelease, downloadPackage, newer, platforms } from '../tools/client-update/feed.mjs';
import { updateService } from '../tools/client-update/service.mjs';
import { install } from '../tools/client-update/install.mjs';
import { slots, unpack } from '../tools/client-update/package.mjs';
import { recoverProgram, switchProgram } from '../tools/client-update/transaction.mjs';
import { importLegacy } from '../tools/client-update/migrate.mjs';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const personal = ['src/content/posts/旧稿/index.md', 'src/content/pages/about.md', 'src/content/album/index.json',
  'src/content/album/image.webp', 'src/config/profile.json', 'src/config/site.ts', 'public/custom.jpg',
  '.ink/remote.json', '.ink/pixel-wall/board.db', '.ink/workspace/documents.json', '.ink/recovery/edits.txt',
  '.ink/ai-usage.json', '.ink/deployment-knowledge.json'];

async function put(root, path, value) {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), value);
}

async function setup(t, platform = platforms[0]) {
  const work = await mkdtemp(join(tmpdir(), 'ink-update-'));
  t.after(() => rm(work, { force: true, recursive: true }));
  const root = join(work, '项目'), stage = join(work, 'release');
  for (const [dir, version] of [[root, '1.0.1'], [stage, '1.1.0']]) {
    for (const path of slots.filter(path => path !== 'engine')) {
      if (/\.(json|mjs|ts)$/.test(path)) await put(dir, path, version);
      else await put(dir, path + '/file', version);
    }
    await put(dir, 'package.json', JSON.stringify({ name: 'zhou-journal', version }));
    for (const path of ['tools/ui/index.html','tools/ui/app.js','node_modules/astro/astro.js',
      'runtime/node-LICENSE.txt','runtime/node.exe','runtime/bin/node']) await put(dir, path, version);
  }
  const token = randomUUID();
  for (const path of personal) await put(root, path, token);
  await put(stage, 'src/config/profile.json', '不应替换作者');
  const { file, release } = await buildUpdate(stage, join(work, 'out'), platform);
  const envelope = signRelease(release, privateKey);
  const id = randomUUID();
  const dir = join(root, '.ink/client-updates', id);
  const run = (host, download) => install(root, { id, envelope }, host, {
    platform, key: async () => publicKey,
    download: download ?? (async (_, dest) => { await cp(file, dest); return dest; }),
  });
  const checkData = async location => {
    for (const path of personal) assert.equal(await readFile(join(location, path), 'utf8'), token);
  };
  return { work, root, stage, release, envelope, file, run, id, dir, checkData };
}

test('更新清单只接受正确发行者、目标平台和有效版本，拒绝降级和篡改', async t => {
  const { envelope, release, file, work } = await setup(t);
  assert.ok(newer('1.10.1', '1.9.9'));
  assert.ok(!newer('1.0.0', '1.0.1'));
  assert.throws(() => newer('1.0.1-beta', '1.0.0'));
  assert.throws(() => authenticate({ ...envelope, payload: envelope.payload + ' ' }, publicKey, release.platform));
  assert.throws(() => authenticate(envelope, publicKey, platforms[1]));
  assert.throws(() => signRelease({ ...release, expires: 1 }, privateKey));
  const calls = [];
  const checked = await checkRelease(publicKey, release.platform, async url => {
    calls.push(url);
    return calls.length === 1 ? new Response('', { status: 503 }) : Response.json(envelope);
  });
  assert.deepEqual(checked.release, release);
  assert.equal(calls.length, 2);
  const bytes = await readFile(file);
  const dest = join(work, 'download');
  const fetched = await downloadPackage(release, dest, () => {}, async () => new Response(bytes));
  assert.deepEqual(await readFile(fetched), bytes);
  await assert.rejects(downloadPackage(release, dest + 'bad', () => {},
    async () => new Response(Buffer.alloc(release.size))), /完整性/);
});

test('客户端仅安装用户刚刚确认的版本，拒绝重复确认和源码目录原地升级', async t => {
  const { release, envelope } = await setup(t);
  const sent = [];
  const service = updateService({
    managed: true, version: '1.0.0', key: async () => publicKey,
    check: async () => ({ envelope, release }), submit: data => sent.push(data),
  });
  const { clientCheck, clientInstall } = service.handlers;
  const offer = await clientCheck();
  assert.throws(() => clientInstall({ ...offer, confirm: '2.0.0' }));
  const request = { token: offer.token, confirm: offer.version };
  const job = clientInstall(request);
  assert.equal(service.busy(), true);
  assert.throws(() => clientInstall(request));
  assert.equal(sent.length, 1);
  service.receive({ type: 'progress', id: job.id, failed: true });
  assert.equal(service.busy(), false);
  assert.throws(() => clientInstall(request));
  await assert.rejects(updateService({}).handlers.clientCheck(), /源码/);
});

for (const platform of platforms) {
  test(platform + ' · 安装后保留原稿、相册、配置、自定义资源和可核对的备份', async t => {
    const { root, dir, run, checkData } = await setup(t, platform);
    const starts = [];
    await run({ send() {}, async stop() {}, async start(trial) { starts.push(trial); } });
    assert.deepEqual(starts, [true]);
    assert.equal(await readFile(join(root, 'tools/start.mjs'), 'utf8'), '1.1.0');
    assert.equal(await readFile(join(dir, 'previous/tools/start.mjs'), 'utf8'), '1.0.1');
    await checkData(root);
    await checkData(join(dir, 'backup'));
    assert.equal(await recoverProgram(root), false);
  });

  test(platform + ' · 启动失败自动恢复旧程序，移走新增运行时，不用旧副本覆盖用户的外部编辑', async t => {
    const { root, run, dir, checkData } = await setup(t, platform);
    const starts = [];
    await run({ send() {}, async stop() {}, async start(trial) {
      starts.push(trial);
      if (trial) {
        await put(root, 'src/content/posts/new/index.md', '外部修改');
        throw Error('模拟新版启动失败');
      }
    } });
    assert.deepEqual(starts, [true, false]);
    assert.equal(await readFile(join(root, 'tools/start.mjs'), 'utf8'), '1.0.1');
    await assert.rejects(readdir(join(root, 'engine')), { code: 'ENOENT' });
    assert.equal(await readFile(join(root, 'src/content/posts/new/index.md'), 'utf8'), '外部修改');
    await checkData(root);
    await checkData(join(dir, 'backup'));
  });
}

test('断电后连恢复动作本身也可重试，包括切换到一半的目录', async t => {
  const { root, id, dir, file, release, checkData } = await setup(t);
  await mkdir(dir, { recursive: true });
  await unpack(file, join(dir, 'incoming'), release);
  await switchProgram(root, id, release);
  await rename(join(root, 'node_modules'), join(dir, 'incoming/node_modules'));
  assert.equal(await recoverProgram(root), true);
  assert.equal(await recoverProgram(root), false);
  assert.equal(await readFile(join(root, 'node_modules/file'), 'utf8'), '1.0.1');
  await checkData(root);
});

test('异常更新包不能写入用户目录或解压目录以外的位置', async t => {
  const { work, release, root, checkData } = await setup(t);
  for (const path of ['../../x', 'src/content/index.md', 'tools/ui/../../x', 'src/config/site.ts',
    'ops/CON.txt', 'ops/a:b', 'ops/x\\y', 'engine/../runtime', '.ink/remote.json']) {
    const fake = join(work, randomUUID());
    await writeFile(fake, gzipSync(JSON.stringify([path, 0]) + '\n'));
    await assert.rejects(unpack(fake, join(work, randomUUID()), release), /路径/);
  }
  await checkData(root);
});

test('备份遇到符号链接时中止，不覆盖旧程序或链接目标', { skip: process.platform === 'win32' }, async t => {
  const { root, dir, file, release, id, checkData } = await setup(t);
  await mkdir(dir, { recursive: true });
  await unpack(file, join(dir, 'incoming'), release);
  await symlink(root, join(root, 'public/link'));
  await assert.rejects(switchProgram(root, id, release), /链接/);
  assert.equal(await recoverProgram(root), false);
  await checkData(root);
});

test('首次接续旧版 Mac 用户目录使用独立副本', async t => {
  const { root, stage, checkData } = await setup(t);
  await put(root, 'MACOS-SOURCE.txt', 'legacy');
  await put(stage, 'INK-NEW-PROJECT.json', '{}');
  await mkdir(join(stage, 'src/content/posts'), { recursive: true });
  await importLegacy(root, stage);
  await checkData(root);
  await checkData(stage);
  await put(stage, 'src/config/profile.json', '新版修改');
  await checkData(root);
});

test('已有用户稿件的目录不能用作旧版迁移暂存区', async t => {
  const { root, stage, checkData } = await setup(t);
  await put(root, 'MACOS-SOURCE.txt', 'legacy');
  await put(stage, 'INK-NEW-PROJECT.json', '{}');
  await put(stage, 'src/content/posts/private/index.md', '保留');
  await assert.rejects(importLegacy(root, stage), /已有用户内容/);
  assert.equal(await readFile(join(stage, 'src/content/posts/private/index.md'), 'utf8'), '保留');
  await checkData(root);
});

test('下载失败只清理本次临时目录，旧服务和用户文件不变', async t => {
  const { root, dir, run, checkData } = await setup(t);
  const reports = [];
  let stopped = false;
  await run({ send(msg) { reports.push(msg); }, async stop() { stopped = true; } }, async (_, path) => {
    await writeFile(path, 'incomplete');
    throw Error('模拟下载被中断');
  });
  assert.equal(stopped, false);
  assert.equal(reports.at(-1).failed, true);
  await assert.rejects(readdir(dir), { code: 'ENOENT' });
  await checkData(root);
});
