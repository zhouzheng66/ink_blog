import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSshProfiles } from '../../ops/ssh-profile.mjs';
import { remoteHandlers } from '../../tools/studio/remote.mjs';
import { remember } from '../../ops/auth.mjs';

export const sample = `Host blog backup
  HostName 192.0.2.33
  User blog-user
  Port 2211
  IdentityFile "~/.ssh/blog deploy"
  IdentityFile ~/.ssh/second
  ProxyCommand /bin/false private-option
Host *
  User other
  Port 22
`;

export async function sshFixture(t, content = sample, resolve = async () => []) {
  const root = await mkdtemp(join(tmpdir(), 'ink-alias-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  t.after(() => remember(null, ''));
  const configPath = join(root, 'config'), file = join(root, 'remote.json');
  await writeFile(configPath, content, { mode: 0o600 });
  const profiles = createSshProfiles({ configPath, resolve });
  const api = remoteHandlers(file, undefined, profiles);
  return { api, file, configPath, profiles };
}
