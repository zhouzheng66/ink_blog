import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDeploymentLog } from '../ops/deployment-log.mjs';
import { listSshHosts } from '../ops/ssh-hosts.mjs';
import { copyArgs, ssh } from '../ops/transport.mjs';
import { systemTool, windowsTransfer } from '../ops/windows.mjs';

async function folder(t) {
  const root = await mkdtemp(join(tmpdir(), '墨 博客-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('Windows 固定使用系统 OpenSSH 和 tar，SSH 只用已信任的主机与公钥，命令使用 LF', async () => {
  assert.equal(systemTool('ssh', 'win32', 'D:\\Windows'), 'D:\\Windows\\System32\\OpenSSH\\ssh.exe');
  assert.equal(systemTool('scp', 'win32', 'D:\\Windows'), 'D:\\Windows\\System32\\OpenSSH\\scp.exe');
  assert.equal(systemTool('tar', 'win32', 'D:\\Windows'), 'D:\\Windows\\System32\\tar.exe');
  assert.equal(systemTool('ssh', 'darwin'), 'ssh');
  const cmd = await windowsTransfer('ssh', [...ssh, 'blog', "set -e\r\necho 'test'\r\n"]);
  assert.equal(cmd.bin, 'ssh');
  assert.deepEqual(cmd.args.slice(-2), ['blog', "set -e\necho 'test'\n"]);
  for (const flag of ['StrictHostKeyChecking=yes', 'BatchMode=yes', 'PreferredAuthentications=publickey'])
    assert.ok(cmd.args.includes(flag));
  await assert.rejects(windowsTransfer('other', []), /不支持/);
});

test('Windows 用 SCP 上传候选目录内容，镜像单独保存为 image.tar，盘符不进入源参数', async t => {
  const root = await folder(t);
  const candidate = join(root, 'candidate');
  await mkdir(join(candidate, 'site'), { recursive: true });
  await writeFile(join(candidate, 'manifest.json'), '{}');
  await writeFile(join(candidate, 'site', 'index.html'), '文章');
  const remote = 'publisher@blog:/srv/blog/candidates/r12345678/';
  const files = await windowsTransfer('rsync', [...copyArgs, '-v', candidate + '/', remote]);
  assert.equal(files.bin, 'scp');
  assert.equal(files.cwd, candidate + '/');
  assert.equal(files.args.at(-1), remote);
  assert.deepEqual(files.args.slice(-3, -1).sort(), ['./manifest.json', './site']);
  assert.ok(files.args.includes('-r'));
  assert.ok(files.args.includes('StrictHostKeyChecking=yes'));
  assert.ok(files.args.includes('BatchMode=yes'));
  const image = join(root, 'node-24-alpine-linux-arm64.tar');
  await writeFile(image, 'test');
  const target = 'blog:/srv/blog/.image-test/image.tar';
  const upload = await windowsTransfer('rsync', [...copyArgs, '--partial', '--checksum', image, target]);
  assert.equal(upload.cwd, root);
  assert.deepEqual(upload.args.slice(-2), ['./node-24-alpine-linux-arm64.tar', target]);
  assert.ok(!upload.args.includes('-r'));
  await symlink(root, join(candidate, 'site', 'redirect'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(windowsTransfer('rsync', [...copyArgs, candidate + '/', remote]), /链接/);
});

test('带盘符的 Windows SSH 路径支持通配 Include、忽略密钥文件并隐藏日志中的用户目录', async t => {
  const root = await folder(t);
  const dir = join(root, 'config parts');
  await mkdir(dir);
  const config = join(root, 'config');
  const identity = join(dir, 'private.conf');
  await writeFile(config, 'Host test\r\nInclude "' + join(dir, '*.conf') + '"\r\nIdentityFile "' + identity + '"\r\n');
  await writeFile(join(dir, 'win.conf'), 'Host remote\r\n');
  await writeFile(identity, 'Host ignored\r\n');
  assert.deepEqual(await listSshHosts(config), ['test', 'remote']);
  const log = createDeploymentLog();
  assert.doesNotMatch(log.redact('load key "C:\\Users\\Jane Doe\\.ssh\\id_test": denied'), /Jane|Doe|id_test/);
});
