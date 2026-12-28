import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { remoteHandlers, savedServer } from '../studio/remote.mjs';
import { writeJSON } from './settings.mjs';

function text(raw, limit) {
  const value = typeof raw === 'string' && raw.trim();
  if (!value || value.length > limit) throw Error('请填写完整资料，并检查字数限制');
  return value;
}

// 旧资料没有头像性别。读取和校验原稿时采用同一个默认值，不在读取时改写文件。
const normalize = profile => ({ gender: 'male', ...profile });

export function siteHandlers(profile = 'src/config/profile.json', remote = '.ink/remote.json') {
  const read = async () => normalize(JSON.parse(await readFile(profile, 'utf8')));

  async function save({ fields, original }, personal) {
    const current = await read();
    if (!original || !isDeepStrictEqual(current, normalize(original)))
      throw Error('资料已变化，请重新打开' + (personal ? '个人资料' : '建站助手'));
    const gender = personal ? fields?.gender : current.gender;
    if (gender !== 'male' && gender !== 'female') throw Error('请选择有效的性别');
    const next = {
      author: text(fields?.author, 60),
      bio: text(fields?.bio, 300),
      gender,
      name: personal ? current.name : text(fields?.name, 80),
      now: personal ? current.now : text(fields?.now, 180),
    };
    await writeJSON(profile, next);
    return next;
  }

  return {
    profileInfo: async () => ({ profile: await read() }),
    profileSave: data => save(data, true),
    siteInfo: async () => ({ profile: await read(), remote: await savedServer(remote), platform: process.platform }),
    siteSave: data => save(data, false),
    ...remoteHandlers(remote),
  };
}
