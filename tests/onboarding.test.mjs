import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { siteHandlers } from '../tools/ai/site.mjs';
import { createWorkspace } from '../tools/studio/workspace.mjs';
import { onboardingHandlers, inspectBackup } from '../tools/studio/onboarding.mjs';
import { studioPublishing } from '../tools/studio/publishing.mjs';
import { projectFixture } from './fixtures/project.mjs';

const fields = { name: '独立站名', author: '新昵称', gender: 'female', now: '', bio: '一行简介' };

test('向导进度可恢复，正式提交后迟到的编辑不能重开向导或改变资料', async t => {
  const { root, profile: original } = await projectFixture(t);
  const profiles = siteHandlers(join(root, 'src/config/profile.json'));
  const api = onboardingHandlers(createWorkspace(root), profiles);
  const draft = { fields, manualName: true, original };
  await api.setupProgress(draft);
  assert.deepEqual((await createWorkspace(root).inspect()).draft, draft);
  assert.deepEqual((await profiles.profileInfo()).profile, original);
  for (const name of ['  ', '字'.repeat(81), 1]) {
    await assert.rejects(api.siteProfileSave({ fields: { ...fields, name }, original }), /资料/);
  }
  assert.equal((await createWorkspace(root).inspect()).kind, 'new');
  await assert.rejects(api.setupProgress({ ...draft, fields: { ...fields, name: '字'.repeat(81) } }), /进度/);
  assert.deepEqual(await api.siteProfileSave({ fields, original }), fields);
  await api.setupProgress(draft);
  const state = await createWorkspace(root).inspect();
  assert.equal(state.kind, 'existing');
  assert.equal(state.draft, undefined);
  assert.deepEqual((await profiles.profileInfo()).profile, fields);
});

test('站名与昵称相互独立，同一份原值的两个窗口只有一次提交能成功', async t => {
  const { root, profile: original, write } = await projectFixture(t, 'custom');
  const file = join(root, 'src/config/profile.json');
  original.extra = { custom: true };
  await write('src/config/profile.json', JSON.stringify(original));
  const first = siteHandlers(file);
  const second = siteHandlers(file);
  const name = '一座小城';
  const saved = await first.siteProfileSave({ original, fields: { ...original, name } });
  assert.deepEqual(saved, { ...original, name });
  const edits = { ...saved, author: '新笔名' };
  const results = await Promise.allSettled([first, second].map((api, i) =>
    api.siteProfileSave({ original: saved, fields: { ...edits, now: i ? '春' : '夏' } })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(results.find(r => r.status === 'rejected').reason.message, /资料已变化/);
  const { profile } = await first.profileInfo();
  assert.equal(profile.name, name);
  assert.equal(profile.author, edits.author);
  assert.deepEqual(profile.extra, original.extra);
});

test('导入入口仅核对清单，返回文件数和文章数，不能混入私有配置', () => {
  const files = ['src/content/posts/hello/index.md', 'src/config/profile.json']
    .map(path => ({ path, size: 15, sha256: 'a'.repeat(64) }));
  const manifest = { format: 'ink-blog', version: 1, files };
  assert.deepEqual(inspectBackup({ manifest }), { version: 1, count: 2, posts: 1 });
  files[1].path = '.ink/remote.json';
  assert.throws(() => inspectBackup({ manifest }), /路径/);
});

test('首发核对读取冻结候选，不确认资料无法提交，本机文章状态不随确认上传', async t => {
  const { root, write } = await projectFixture(t);
  const id = 'r12345678', target = 'https://sample.test';
  const site = 'candidates/' + id + '/site/';
  await write(site + 'index.html', '<title>我的博客</title><div class="mast"><div class="brand"><span>新作者</span></div></div>');
  await write(site + 'about/index.html', '<div class="reader-prose">这里是关于页</div>');
  const localPosts = [{ slug: 'private', title: '本机私有标题', status: 'draft', visible: false }];
  const changes = { added: [], updated: [], removed: [], siteChanged: true };
  const requests = [];
  const { handlers } = studioPublishing({ connect: async () => ({
    root, origin: target, check: () => ({ id, base: null, changes, localPosts }),
    publish: data => requests.push(data),
  }) });
  const plan = await handlers.check({ target });
  assert.deepEqual(plan.identity, { name: '我的博客', author: '新作者', about: '这里是关于页', placeholder: true });
  assert.equal(plan.states[0].state, '未上线');
  assert.equal(plan.localPosts, undefined);
  const data = { id, target, base: null };
  await assert.rejects(handlers.publish(data), /核对首次发布/);
  assert.deepEqual(requests, []);
  await handlers.publish({ ...data, confirmIdentity: true });
  assert.deepEqual(requests, [{ ...data, confirmIdentity: true }]);
});
