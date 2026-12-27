import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertDefaultsUnchanged, inspectNginx } from '../ops/nginx-inspect.mjs';

const names = ['blog.alpha.test', '192.0.2.10'];
const managedPath = '/etc/nginx/conf.d/zz-blog.conf';
const header = (file, value) => '# configuration file ' + file + ':\n' + value + '\n';
const root = value => header('/etc/nginx/nginx.conf', value);
const main = root('events {} http { include /etc/nginx/conf.d/*.conf; }');
const other = header('/etc/nginx/conf.d/alpha.conf', 'server { listen 80; server_name alpha.test; }');
const own = header(managedPath, 'server { listen 80; server_name blog.alpha.test; }');

test('按 http 层级寻找独立入口，忽略注释、引号中的指令及其他上下文', () => {
  const dump = root(`events {}
    stream { server { listen 443; server_name blog.alpha.test; } }
    http {
      # server { server_name blog.alpha.test; }
      log_format main 'include /unrelated/*; } # server_name blog.alpha.test;';
      include /etc/nginx/conf.d/*.conf;
      include "/etc/nginx/sites-enabled/*";
      server {
        listen 0.0.0.0:80 default_server;
        server_name example.test;
        location / { return 200 "${'$'}{request_uri}"; }
        include /etc/nginx/snippets/*.conf;
      }
    }`);
  assert.deepEqual(inspectNginx(dump, { names }), {
    directory: '/etc/nginx/sites-enabled', conflicts: [],
    hasHttp: true, hasHttps: false, hasHttpDefault: true, hasHttpsDefault: false,
  });
  assert.equal(inspectNginx(dump, { names, managedPath }).directory, '/etc/nginx/conf.d');
});

test('发现分文件站点、嵌套 include 中的 IP 和域名冲突，仅忽略已确认的受管文件', () => {
  const nested = header('/etc/nginx/conf.d/nested.conf',
    'server { listen *:443 ssl default_server; include snippets/names; }');
  const shared = header('/etc/nginx/snippets/names', 'server_name other.test\n "192.0.2.10";');
  const dump = main + nested + shared + own;
  assert.deepEqual(inspectNginx(dump, { names }).conflicts, names);
  const info = inspectNginx(dump, { names, managedPath });
  assert.deepEqual(info.conflicts, [names[1]]);
  assert.ok(info.hasHttps && info.hasHttpsDefault);
  assert.equal(info.hasHttp, false);
  assert.deepEqual(inspectNginx(dump + header('/etc/nginx/conf.d/sibling.conf',
    'server { server_name BLOG.Alpha.TEST; }'), { names, managedPath }).conflicts, names);
});

test('覆盖多级通配、点前缀、后缀通配以及可能命中的 PCRE，不执行服务器正则', () => {
  const check = rule => inspectNginx('http { include /etc/nginx/conf.d/*.conf; server { server_name ' +
    rule + '; } }', { names }).conflicts;
  for (const rule of ['*.test', '.blog.alpha.test', 'blog.*', '~^blog\\..+$', '~^.+\\.alpha\\.test$']) {
    assert.deepEqual(check(rule), [names[0]]);
  }
  for (const rule of ['_', 'api.*', '*.blog.alpha.test', '~^api\\..+$', '~^.+\\.beta\\.test$']) {
    assert.deepEqual(check(rule), []);
  }
  assert.deepEqual(check('~^(.+)+$'), names);
  assert.deepEqual(check('$hostname'), names);
});

test('拒绝相对、越级、重复或错误上下文中的目录，不泄露配置内容', () => {
  for (const content of [
    'include config/*.conf;', 'include /etc/nginx/../sites/*;',
    'include /etc/nginx/conf.d/*; include /etc/nginx/conf.d/*.conf;',
    'server { include /etc/nginx/conf.d/*.conf; }',
    'include "/tmp/unsafe path/*.conf";', 'include /etc/nginx/single.conf;',
    'include /etc/nginx/conf.d/*.conf; server {',
  ]) {
    assert.throws(() => inspectNginx('http { # never-log-secret\n' + content + ' }', { names }),
      error => /Nginx/.test(error.message) && !error.message.includes('never-log-secret'));
  }
});

test('保护同一端口的默认站点，允许保留显式默认和追加其他监听', () => {
  const explicit = other.replace('listen 80;', 'listen 80 default_server;');
  assert.doesNotThrow(() => assertDefaultsUnchanged(main + other, main + other + own));
  assert.doesNotThrow(() => assertDefaultsUnchanged(main + explicit, main + own + explicit));
  assert.doesNotThrow(() => assertDefaultsUnchanged(main + other, main + other + own.replace('80;', '443 ssl;')));
  assert.throws(() => assertDefaultsUnchanged(main + other, main + own + other), /默认站点/);
  assert.throws(() => assertDefaultsUnchanged(main + other, main + other + own.replace('80;', '80 default_server;')), /默认站点/);
  assert.throws(() => assertDefaultsUnchanged(main + other, main), /默认站点/);
});

test('按监听地址和端口分别比对，未写 listen 的 server 默认按 80 处理', () => {
  for (const listen of ['[::]:443 ssl', '192.0.2.11:80', '443 ssl']) {
    const before = other.replace('80;', listen + ';');
    assert.doesNotThrow(() => assertDefaultsUnchanged(main + before, main + own + before));
    assert.throws(() => assertDefaultsUnchanged(main + before, main + own.replace('80;', listen + ';') + before),
      /默认站点/);
  }
  const implied = other.replace('listen 80;', '');
  assert.throws(() => assertDefaultsUnchanged(main + implied, main + own + implied), /默认站点/);
});
