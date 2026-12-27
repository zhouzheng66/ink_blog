import { readFile } from 'node:fs/promises';
import { remoteHandlers, savedServer } from '../studio/remote.mjs';
import { writeJSON } from './settings.mjs';

export function siteHandlers(profile = 'src/config/profile.json', remote = '.ink/remote.json') {
  const read = async () => JSON.parse(await readFile(profile, 'utf8'));
  return {
    siteInfo: async () => ({ profile: await read(), remote: await savedServer(remote) }),
    async siteSave({ fields, original }) {
      if (JSON.stringify(await read()) !== JSON.stringify(original)) throw Error('资料已变化，请重新打开建站助手');
      const next = {};
      for (const [key, max] of Object.entries({ name: 80, author: 60, bio: 300, now: 180 })) {
        const value = fields[key]?.trim();
        if (!value || value.length > max) throw Error('请填写完整站点资料，并检查字数限制');
        next[key] = value;
      }
      await writeJSON(profile, next);
      return next;
    },
    ...remoteHandlers(remote),
  };
}
