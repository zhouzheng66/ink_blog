import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeploymentLog } from '../ops/deployment-log.mjs';

const target = { host: 'writer@192.0.2.12', origin: 'https://blog.mydomain.test', dir: '/srv/articles' };

test('部署日志按流组装并实时回调，去除回车、颜色、重复行和镜像进度条', () => {
  const seen = [];
  const log = createDeploymentLog(target, [], line => seen.push(line));
  log.append('\x1b[3');
  log.append('2mInstalling ');
  log.append('warning\r', 'stderr');
  assert.deepEqual(seen, ['warning']);
  log.append('Docker\x1b[0m\r\nInstalling Docker\n');
  log.append('894abc123 Downloading [====>  ] 3MB\rExtracting [==> ] 5MB\r');
  log.append('backend Started');
  assert.deepEqual(seen, ['warning', 'Installing Docker']);
  log.flush();
  log.flush();
  assert.deepEqual(log.lines, ['warning', 'Installing Docker', 'backend Started']);
  assert.deepEqual(seen, log.lines);
});

test('组装后再脱敏，命令回显、口令、私钥与主机资料不进入日志和回调', () => {
  const seen = [];
  const password = ' first/$secret$ ';
  const log = createDeploymentLog(target, [password], line => seen.push(line));
  log.append('first/');
  log.append('-----BEGIN OPENSSH PRIVATE KEY-----\nhidden first line\n', 'stderr');
  log.append('$secret$\n+ echo hiddenEcho\n');
  log.append('hidden second line\n-----END OPENSSH PRIVATE KEY-----\n', 'stderr');
  log.append('ssh: connect to host 192.0.2.12 port 22: Connection refused\n');
  log.append('writer BAD via BLOG.MYDOMAIN.TEST at /srv/articles/new\n');
  log.append('Failed https://writer:unsafe@remote.test/a?token=private\n');
  log.append('API_KEY="sensitive"\nAuthorization: Bearer sensitive\n');
  log.append('value ' + encodeURIComponent(password) + '\n');
  log.append('bad user writer@192.0.2.12\n');
  log.append('rsync error: error in socket IO\n');
  const output = seen.join('\n');
  assert.deepEqual(seen, log.lines);
  assert.doesNotMatch(output, /unsafe|sensitive|private|writer|first|secret|hidden|192\.0|mydomain|articles/i);
  assert.match(output, /Connection refused/);
  assert.match(output, /error in socket IO/);
});

test('一次性处理多行错误，不把命令正文或凭据作为错误转发', () => {
  const log = createDeploymentLog(target, ['ab$!cd']);
  assert.doesNotMatch(log.redact('Command failed: ssh -o test\nsh -c sensitive'), /sensitive/);
  const error = log.redact('permission denied ab$!cd\n-----BEGIN RSA PRIVATE KEY-----\nunsafe\n-----END RSA PRIVATE KEY-----\nBad gateway');
  assert.doesNotMatch(error, /unsafe|PRIVATE|ab\$/);
  assert.match(error, /permission denied/);
  assert.match(error, /Bad gateway/);
  assert.deepEqual(log.lines, []);
});

test('过长片段丢弃整行，缓存只保留最近 200 条、每条不超过 500 字符', () => {
  const log = createDeploymentLog(target);
  log.append('x'.repeat(9000));
  log.append('unsafe tail\nrecovered\n');
  assert.doesNotMatch(log.lines.join(' '), /unsafe/);
  assert.equal(log.lines.at(-1), 'recovered');
  for (let n = 0; n < 300; n++) log.append(n + ' ' + '日志 '.repeat(200) + '\n');
  assert.equal(log.lines.length, 200);
  assert.match(log.lines[0], /^100 /);
  assert.ok(log.lines.every(line => line.length <= 500));
});
