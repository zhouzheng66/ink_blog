import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { listSshHosts } from '../ops/ssh-hosts.mjs';

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), 'ink-ssh-config-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, config: join(root, 'config') };
}

test('本机未配置主机时返回空列表，枚举显式别名，不执行 SSH 配置中的命令', async t => {
  const { root, config } = await workspace(t);
  assert.deepEqual(await listSshHosts(config), []);
  await writeFile(config, [
    '# Host commented',
    '  hOsT   "Prod"   second third.host  # comment',
    '    HostName 192.0.2.4',
    '    User user',
    '    IdentityFile ~/.ssh/id_ed25519',
    '    ProxyCommand false',
    'Host=PROD fourth',
    'Host = "dev_a" 192.0.2.33',
    'HOST= *.example.org !excluded test? [ab]log allow',
    'Host -o @ bad;arg -- user@server "not valid" 中文',
    'Host ' + 'x'.repeat(513),
    'Host *',
    'Match exec "touch ' + join(root, 'side-effect') + '"',
    'Include non-existent',
    'Host "broken',
  ].join('\r\n'));
  assert.deepEqual(await listSshHosts(config),
    ['Prod', 'second', 'third.host', 'fourth', 'dev_a', '192.0.2.33', 'allow']);
  await assert.rejects(access(join(root, 'side-effect')), { code: 'ENOENT' });
});

test('多路径 Include 保留配置顺序，支持嵌套、通配、引号、重复引用和循环', async t => {
  const { root, config } = await workspace(t);
  const dir = join(root, 'config parts');
  await mkdir(dir);
  await writeFile(config, [
    'Host first',
    'Include="config parts/[ab]?.conf" missing "one file" # ignored',
    'Include sub-*/*.conf',
    'Host last',
  ].join('\n'));
  await writeFile(join(dir, 'b1.conf'), 'Host bravo');
  await writeFile(join(dir, 'a1.conf'), 'Host alpha\nInclude nested config');
  await writeFile(join(dir, 'c1.conf'), 'Host nope');
  await writeFile(join(root, 'nested'), 'Host nested\nInclude config');
  await writeFile(join(root, 'one file'), "Host 'quoted'");
  await mkdir(join(root, 'sub-01'));
  await writeFile(join(root, 'sub-01', 'part.conf'), 'Host group');
  await symlink(config, join(root, 'sub-01', 'link.conf'));
  assert.deepEqual(await listSshHosts(config),
    ['first', 'alpha', 'nested', 'bravo', 'quoted', 'group', 'last']);
});

test('Include 不解析私钥、凭据、二进制和超大文件', async t => {
  const { root, config } = await workspace(t);
  const key = join(root, 'my-identity');
  await writeFile(config, 'Include *\nIdentityFile "' + key + '"\nHost visible');
  await writeFile(key, 'Host skip-identity');
  await writeFile(join(root, 'id_ed25519'), 'Host skip-key');
  await writeFile(join(root, 'known_hosts'), 'Host skip-known');
  await writeFile(join(root, 'random'), '-----BEGIN OPENSSH PRIVATE KEY-----\nHost skip-secret');
  await writeFile(join(root, 'binary'), '\0\nHost skip-binary');
  await writeFile(join(root, 'large'), 'Host skip-large\n' + '#'.repeat(512 * 1024));
  await symlink(join(root, 'id_ed25519'), join(root, 'other'));
  assert.deepEqual(await listSshHosts(config), ['visible']);
});
