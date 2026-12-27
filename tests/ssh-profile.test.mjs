import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSshProfiles } from '../ops/ssh-profile.mjs';
import { remoteHandlers, savedServer } from '../tools/studio/remote.mjs';
import { connection, remember } from '../ops/auth.mjs';
import { createRemote, remoteSettings } from '../ops/adapter.mjs';
import { deploy } from '../ops/deploy.mjs';
import { publicOrigins } from '../ops/remote-config.mjs';
import { fakeNginx } from './fixtures/nginx.mjs';

const sample = `Host blog backup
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

async function fixture(t, content = sample, resolve) {
  const root = await mkdtemp(join(tmpdir(), 'ink-alias-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  t.after(() => remember(null, ''));
  const configPath = join(root, 'config'), file = join(root, 'remote.json');
  await writeFile(configPath, content, { mode: 0o600 });
  const profiles = createSshProfiles({ configPath, resolve });
  const api = remoteHandlers(file, undefined, profiles);
  return { api, file, configPath, profiles };
}

const selection = ({ alias, revision }) => ({ host: alias, sshAlias: alias, sshRevision: revision });

test('使用真实 ssh -G 读取指定别名的用户、端口和多条路径，隐藏其他选项', async t => {
  const { api } = await fixture(t);
  assert.deepEqual(await api.sshHosts(), ['blog', 'backup']);
  const { revision, ...info } = await api.sshHost({ alias: 'blog' });
  assert.match(revision, /^[0-9a-f]{64}$/);
  assert.deepEqual(info, {
    alias: 'blog', hostname: '192.0.2.33', ip: '192.0.2.33', username: 'blog-user', port: 2211,
    identityFiles: ['~/.ssh/blog deploy', '~/.ssh/second'],
  });
  for (const alias of ['-V', 'other', 'blog; false', 'blog@backup', '*']) {
    await assert.rejects(api.sshHost({ alias }), /未找到/);
  }
});

test('域名留空采用配置 IP，配置域名后同时生成两个访问入口，部署和发布保留原 SSH 别名', async t => {
  const { api, file } = await fixture(t);
  const data = selection(await api.sshHost({ alias: 'blog' }));
  const ipOnly = await api.remoteSave({ ...data, ip: '192.0.2.44', username: 'wrong', port: 33, password: 'fake-secret' });
  assert.equal(ipOnly.origin, 'http://192.0.2.33');
  assert.equal(ipOnly.host, 'blog');
  assert.deepEqual(await savedServer(file), ipOnly);
  assert.doesNotMatch(await readFile(file, 'utf8'), /fake-secret|blog-user|\.ssh|2211|private-option|wrong/);
  await api.remoteSave({ ...data, site: 'blog.mydomain.test' });
  const config = await remoteSettings(file);
  const origins = ['https://blog.mydomain.test', 'http://192.0.2.33'];
  assert.deepEqual(publicOrigins(config), origins);
  const probes = [];
  const report = await deploy(config, true, fakeNginx(async (bin, args) => {
    assert.equal(args.at(-2), 'blog');
    assert.ok(args.at(-1).includes(origins.join(',')));
    return { stdout: 'ready' };
  }), async url => { probes.push(url); return true; }, { acceptTerms: true });
  assert.deepEqual(report.origins, origins);
  assert.deepEqual(probes, origins);
  const client = createRemote(config, async (bin, args) => {
    assert.equal(args.at(-2), 'blog');
    return { stdout: '{"versions":[]}' };
  });
  assert.deepEqual((await client.status()).versions, []);
});

test('别名指向的配置更改后停止旧连接，重新选择不会复用先前的密码', async t => {
  const { api, file, configPath, profiles } = await fixture(t);
  const original = selection(await api.sshHost({ alias: 'blog' }));
  const saved = await api.remoteSave({ ...original, password: 'temporary' });
  assert.equal(saved.hasPassword, true);
  const config = await remoteSettings(file);
  await profiles.verify(config);
  await writeFile(configPath, sample.replace('2211', '2222'));
  await assert.rejects(profiles.verify(config), /已变化/);
  await assert.rejects(connection(config, '', profiles)('invalid', []), /已变化/);
  await assert.rejects(api.remoteSave(original), /已变化/);
  const next = selection(await api.sshHost({ alias: 'blog' }));
  assert.equal((await api.remoteSave({ ...next, reuse: true })).hasPassword, false);
  await assert.rejects(api.deploymentStart(saved), /已改变/);
  await writeFile(configPath, 'Host new-host\n');
  await assert.rejects(api.sshHost({ alias: 'blog' }), /未找到/);
});

test('主机名按需解析 IPv4，无有效 IPv4 时允许独立配置访问域名', async t => {
  const config = 'Host via-dns\n HostName machine.mydomain.test\n IdentityFile none\n';
  let online = true;
  const { api } = await fixture(t, config, async () => online ? [{ address: '127.0.0.1' }, { address: '192.0.2.40' }] : []);
  const resolved = await api.sshHost({ alias: 'via-dns' });
  assert.equal(resolved.ip, '192.0.2.40');
  assert.deepEqual(resolved.identityFiles, []);
  assert.equal((await api.remoteSave(selection(resolved))).origin, 'http://192.0.2.40');
  online = false;
  const info = await api.sshHost({ alias: 'via-dns' });
  assert.equal(info.ip, '');
  await assert.rejects(api.remoteSave(selection(info)), /IPv4/);
  const saved = await api.remoteSave({ ...selection(info), site: 'blog.mydomain.test' });
  assert.deepEqual(publicOrigins(saved), ['https://blog.mydomain.test']);
});
