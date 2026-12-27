import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deploy } from '../ops/deploy.mjs';
import { nginxPlan } from '../ops/nginx.mjs';
import { backendPort } from '../ops/runtime.mjs';
import { classifyFailure } from '../ops/recovery.mjs';

const config = { host: 'writer@192.0.2.10', origin: 'https://blog.mydomain.test', dir: '/srv/blog' };
const ipOnly = { ...config, origin: 'http://192.0.2.10' };
const header = path => '# configuration file ' + path + ':\n';
const main = header('/etc/nginx/nginx.conf') + 'events {} http { include /etc/nginx/conf.d/*.conf; }\n\n';
const oldSite = header('/etc/nginx/conf.d/app.conf') +
  'server { listen 80; server_name app.mydomain.test; set $token private_token; }\n\n';
const original = main + oldSite;
const options = { dump: original, ipv6: true };
const initial = nginxPlan(config, options);

test('独立站点只指向对应回环端口，重复部署复用签发后的配置，手工修改后禁止覆盖', () => {
  const { path, site, http, id } = initial;
  assert.equal(path, '/etc/nginx/conf.d/zzzz-zhou-blog-' + id + '.conf');
  assert.ok(site.includes('proxy_pass http://127.0.0.1:' + backendPort(config.dir) + ';'));
  assert.ok(site.includes('ssl_certificate /etc/zhou-blog/' + id + '/letsencrypt/live/blog.mydomain.test/fullchain.pem;'));
  assert.ok(site.includes('listen [::]:443 ssl;'));
  assert.doesNotMatch(http, /ssl_certificate|listen 443/);
  assert.equal(initial.existing, false);
  for (const dump of [original + header(path) + site, main + header(path) + site + '\n' + oldSite]) {
    assert.equal(nginxPlan(config, { ...options, dump }).existing, true);
  }
  for (const changed of [http, site + '\n# manual edit', site.replace('308', '302')]) {
    assert.throws(() => nginxPlan(config, { ...options, dump: original + header(path) + changed }), /已停止覆盖/);
  }
});

test('遇到不兼容监听、默认站点将改变或域名冲突时不加载配置', () => {
  for (const listen of ['443', '80 ssl', '443 ssl proxy_protocol', '[::]:80 ipv6only=off']) {
    assert.throws(() => nginxPlan(config, { dump: original.replace('80;', listen + ';') }), /协议/);
  }
  for (const name of ['blog.mydomain.test', '*.mydomain.test', '192.0.2.10']) {
    assert.throws(() => nginxPlan(config, { dump: original.replace('app.mydomain.test', name) }), /已有站点/);
  }
  const inline = main.replace('*.conf;', '*.conf; server { listen 80; server_name old.test; }');
  assert.throws(() => nginxPlan(config, { dump: inline }), /默认站点/);
  assert.throws(() => nginxPlan(config, { dump: original.replace('app.conf', 'zzzzz.conf') }), /默认站点/);
});

function fixture({ first = 'yes yes yes yes', dump = original, server = 'ready', changed = true } = {}) {
  const commands = [], stages = [], logs = [];
  let installed = false;
  async function execute(bin, args, options) {
    assert.equal(bin, 'ssh');
    const command = args.at(-1);
    const action = command.match(/# ink-nginx:(\w+)/)?.[1];
    commands.push([action, command]);
    switch (action) {
      case 'inspect': {
        assert.equal(options.onOutput, undefined);
        assert.equal(options.sensitive, true);
        const flags = installed ? 'yes yes yes yes' : first;
        return { stdout: flags + '\n' + (flags.startsWith('yes') ? dump : '') };
      }
      case 'install':
        installed = true;
        return { stdout: '' };
      case 'apply':
        return { stdout: changed ? 'created\n' : 'unchanged\n' };
      case 'rollback':
        return { stdout: '' };
      default:
        assert.ok(command.startsWith('set -e'));
        return { stdout: server };
    }
  }
  const run = (target = config, probe = async () => true, acceptTerms = true) =>
    deploy(target, true, execute, probe, {
      step(name, fn) { stages.push(name); return fn(); },
      log: value => logs.push(value), output: value => logs.push(value), sleep: async () => {}, acceptTerms,
    });
  return { commands, stages, logs, run };
}

test('先检测再补装缺少的 Nginx 和证书工具，二次检测通过后才启用', async () => {
  for (const first of ['no no yes no', 'yes no yes yes', 'yes yes no yes']) {
    const f = fixture({ first });
    assert.equal((await f.run()).state, 'ready');
    assert.deepEqual(f.stages, ['inspect', 'nginxCheck', 'nginxInstall', 'nginxApply', 'web']);
    assert.deepEqual(f.commands.map(([action]) => action), [undefined, 'inspect', 'install', 'inspect', 'apply']);
    assert.match(f.commands[2][1], /'https' 'need-cert'$/);
    assert.match(f.commands.at(-1)[1], /certbot certonly --webroot/);
    assert.doesNotMatch(f.commands.at(-1)[1], /--nginx|--standalone|restart nginx/);
    assert.doesNotMatch(f.logs.join(' '), /private_token/);
  }
});

test('手动绑定的旧网站不被接管，非空目录、旧版运行目录及未授权签发均提前停止', async () => {
  for (const server of ['legacy', 'occupied', 'mismatch']) {
    const f = fixture({ server });
    assert.equal((await f.run()).state, server);
    assert.equal(f.commands.length, 1);
  }
  const f = fixture({ first: 'yes no no yes', dump: original.replace('app.mydomain', 'blog.mydomain'), server: 'docker' });
  await assert.rejects(f.run(), /已有站点/);
  assert.deepEqual(f.stages, ['inspect', 'nginxCheck']);
  assert.doesNotMatch(f.logs.join(' '), /private_token/);
  const missing = fixture({ first: 'no no no no' });
  await assert.rejects(missing.run(config, undefined, false), /协议/);
  assert.equal(missing.commands.length, 2);
});

test('纯 IP 入口复用 Nginx，不安装 Certbot，不签发证书', async () => {
  const f = fixture({ first: 'yes no yes no' });
  assert.equal((await f.run(ipOnly, undefined, false)).state, 'ready');
  assert.deepEqual(f.stages, ['inspect', 'nginxCheck', 'nginxApply', 'web']);
  assert.doesNotMatch(f.commands.at(-1)[1], /certbot certonly|--agree-tos/);
});

test('公网检查重试全部失败只撤回新增站点，不动已有配置；备用 IP 不通不撤回 HTTPS', async () => {
  for (const changed of [true, false]) {
    const f = fixture({ changed });
    let probes = 0;
    assert.equal((await f.run(config, async () => { probes++; return false; })).state, 'unreachable');
    assert.equal(probes, 5);
    assert.equal(f.commands.at(-1)[0], changed ? 'rollback' : 'apply');
  }
  const f = fixture();
  const result = await f.run(config, async origin => origin === config.origin);
  assert.match(result.message, /备用 IP/);
  assert.equal(f.commands.at(-1)[0], 'apply');
});

test('证书和站点冲突没有自动重试权限，包管理器锁允许等待', () => {
  for (const message of ['HTTPS 证书签发失败', 'Nginx 配置发生变化', 'Nginx 站点与预期内容不一致']) {
    assert.deepEqual(classifyFailure('nginxApply', Error(message)).actions, []);
  }
  assert.deepEqual(classifyFailure('nginxInstall', Error('could not get lock')).actions, ['wait']);
});
