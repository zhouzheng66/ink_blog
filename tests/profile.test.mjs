import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { siteHandlers } from '../tools/ai/site.mjs';
import { writeJSON } from '../tools/ai/settings.mjs';

const legacy = { name: '日志', author: '旧笔名', bio: '旧简介', now: '写博客' };
const fields = { author: '新笔名', bio: '新简介', gender: 'female' };

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'ink-profile-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'profile.json');
  const remote = join(root, 'remote.json');
  await writeJSON(file, legacy);
  await writeJSON(remote, { site: 'https://blog.example.com', host: 'sample', dir: '/srv/blog' });
  const stored = async () => JSON.parse(await readFile(file, 'utf8'));
  return { api: siteHandlers(file, remote), stored };
}

test('个人资料只读本机公开信息，旧文件默认男性，保存只更新个人字段', async t => {
  const { api, stored } = await fixture(t);
  const info = await api.profileInfo();
  assert.deepEqual(info, { profile: { ...legacy, gender: 'male' } });
  assert.deepEqual(await stored(), legacy);
  const next = await api.profileSave({
    original: info.profile,
    fields: { ...fields, author: ' 新笔名 ', bio: ' 新简介 ', name: '忽略', now: ' 做设计 ', extra: '忽略' },
  });
  assert.deepEqual(next, { ...legacy, ...fields, now: '做设计' });
  assert.deepEqual(await stored(), next);
  assert.deepEqual(await api.profileInfo(), { profile: next });
});

test('旧请求未提交近况时保留原值，主动清空时隐藏近况', async t => {
  const { api, stored } = await fixture(t);
  const { profile: original } = await api.profileInfo();
  const saved = await api.profileSave({ original, fields });
  assert.equal(saved.now, legacy.now);
  const cleared = await api.profileSave({ original: saved, fields: { ...fields, now: '  ' } });
  assert.deepEqual(cleared, { ...legacy, ...fields, now: '' });
  await assert.rejects(api.profileSave({ original: saved, fields }), /资料已变化/);
  assert.deepEqual(await stored(), cleared);
});

test('个人资料与站点资料共用冲突检测，旧建站表单保持头像选择', async t => {
  const { api, stored } = await fixture(t);
  const { profile: original } = await api.siteInfo();
  const personal = await api.profileSave({ original, fields });
  await assert.rejects(api.siteSave({ original, fields: legacy }), /资料已变化/);
  const updated = await api.siteSave({ original: personal, fields: { ...legacy, name: '新站名' } });
  assert.deepEqual(updated, { ...legacy, name: '新站名', gender: 'female' });
  await assert.rejects(api.profileSave({ original: personal, fields }), /资料已变化/);
  assert.deepEqual(await stored(), updated);
});

test('拒绝空白、超长、非法类型和非法性别，接受长度上限', async t => {
  const { api, stored } = await fixture(t);
  const { profile: original } = await api.profileInfo();
  for (const invalid of [
    { author: ' ' }, { author: '笔'.repeat(61) }, { author: 1 },
    { bio: '\n' }, { bio: '文'.repeat(301) }, { bio: [] },
    { now: '近'.repeat(181) }, { now: null }, { now: [] },
    { gender: null }, { gender: undefined }, { gender: 'unknown' },
  ]) {
    await assert.rejects(api.profileSave({ original, fields: { ...fields, ...invalid } }), /资料|性别/);
  }
  assert.deepEqual(await stored(), legacy);
  const limit = { author: '笔'.repeat(60), bio: '文'.repeat(300), now: '近'.repeat(180), gender: 'male' };
  assert.deepEqual(await api.profileSave({ original, fields: limit }), { ...legacy, ...limit });
});
