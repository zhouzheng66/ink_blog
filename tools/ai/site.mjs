import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { remoteHandlers, savedServer } from '../studio/remote.mjs';
import { writeJSON } from './settings.mjs';
import { serialize } from '../studio/documents/write.mjs';
import { resolve } from 'node:path';

function text(raw, limit, { optional = false } = {}) {
  const value = typeof raw === 'string' && raw.trim();
  if (optional && value === '') return '';
  if (!value || value.length > limit) throw Error('请填写完整资料，并检查字数限制');
  return value;
}

// 旧资料没有头像性别。读取和校验原稿时采用同一个默认值，不在读取时改写文件。
const normalize = profile => ({ gender: 'male', ...profile });

export function siteHandlers(profile = 'src/config/profile.json', remote = '.ink/remote.json') {
  const read = async () => normalize(JSON.parse(await readFile(profile, 'utf8')));

  async function save({ fields, original }, mode) {
    const personal = mode === 'personal';
    const current = await read();
    if (!original || !isDeepStrictEqual(current, normalize(original)))
      throw Error('资料已变化，请重新打开站点资料后再试');
    const gender = mode === 'legacy' ? current.gender : fields?.gender;
    if (gender !== 'male' && gender !== 'female') throw Error('请选择有效的性别');
    const next = {
      ...current,
      author: text(fields?.author, 60),
      bio: text(fields?.bio, 300),
      gender,
      name: personal ? current.name : text(fields?.name, 80),
      now: personal && fields.now === undefined ? current.now : text(fields.now, 180, { optional: mode !== 'legacy' }),
    };
    await writeJSON(profile, next);
    return next;
  }

  // 不同窗口的读取、原值比较和整组写入必须排在同一个队列中。
  const update = mode => data => serialize(resolve(profile), () => save(data, mode));
  return {
    profileInfo: async () => ({ profile: await read() }),
    profileSave: update('personal'),
    siteProfileSave: update('full'),
    siteInfo: async () => ({ profile: await read(), remote: await savedServer(remote), platform: process.platform }),
    siteSave: update('legacy'),
    ...remoteHandlers(remote),
  };
}
