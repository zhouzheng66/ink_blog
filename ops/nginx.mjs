import { readFile } from 'node:fs/promises';
import { digest } from '../tools/release/files.mjs';
import { privilege } from './transport.mjs';
import { backendPort } from './runtime.mjs';
import { publicOrigins } from './remote-config.mjs';
import { nginxSite } from './nginx-site.mjs';
import { assertCompatibleListeners, assertDefaultsUnchanged, inspectNginx } from './nginx-inspect.mjs';

const script = name => readFile(new URL('./nginx-' + name + '.sh', import.meta.url), 'utf8');
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
const encode = value => Buffer.from(value).toString('base64');
const environment = 'set -eu\nexport PATH=/usr/local/sbin:/usr/local/nginx/sbin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin\n';

async function command(stage, scripts, args) {
  const body = (await Promise.all(scripts.map(script))).join('\n');
  return privilege + '# ink-nginx:' + stage + '\nink_admin sh -c ' +
    quote(environment + body) + ' ink-nginx ' + args.map(quote).join(' ');
}

function inventory(output) {
  const [flags, ...lines] = output.split(/\r?\n/);
  if (!/^(yes|no)( (yes|no)){3}$/.test(flags)) throw Error('Nginx 环境检测返回异常，请检查登录脚本。');
  const [installed, certbot, curl, ipv6] = flags.split(' ').map(flag => flag === 'yes');
  const dump = lines.join('\n');
  if (installed && !dump.startsWith('# configuration file /')) throw Error('无法获取有效的 Nginx 配置。');
  return { installed, certbot, curl, ipv6, dump };
}

// 配置按部署目录和入口绑定。只复用内容完全一致的文件，绝不替换手工编辑后的站点。
export function nginxPlan(config, { dump, ipv6 }) {
  const names = publicOrigins(config).map(url => new URL(url).hostname);
  const id = digest(JSON.stringify([config.dir, names])).slice(0, 16);
  const tls = config.origin.startsWith('https:');
  const options = {
    upstream: '127.0.0.1:' + backendPort(config.dir), ipv6,
    challengeRoot: '/var/lib/zhou-blog/' + id + '/acme',
    certDir: '/etc/zhou-blog/' + id + '/letsencrypt/live/' + names[0],
  };
  const render = tls => '# zhou-blog ' + id + '\n' + nginxSite(config, { ...options, tls });
  const http = render(false), site = tls ? render(true) : http;
  const { directory } = inspectNginx(dump, { names });
  const path = directory + '/zzzz-zhou-blog-' + id + '.conf';
  const header = '# configuration file ' + path + ':\n';
  const existing = dump.includes(header);
  const section = dump.split(header)[1]?.split(/^# configuration file \//m)[0];
  if (existing && section.trimEnd() !== site.trimEnd()) throw Error('Nginx 同名配置已存在或被修改，已停止覆盖。');
  const managedPath = existing ? path : undefined;
  assertCompatibleListeners(dump, tls, managedPath);
  const { conflicts } = inspectNginx(dump, { names, managedPath });
  if (conflicts.length) throw Error('Nginx 已有站点匹配该域名或 IP，已停止部署，请先核对站点绑定。');

  if (!existing) {
    // 按文件名顺序模拟 include，并保留其他 include 和主文件中内联 server 的相对位置。
    const next = [...dump.matchAll(/^# configuration file (\/[^\n]+):$/gm)]
      .find(([, file]) => file.startsWith(directory + '/') && file > path);
    const offset = next?.index ?? dump.length;
    const candidate = dump.slice(0, offset) + header + site + '\n' + dump.slice(offset);
    assertDefaultsUnchanged(dump, candidate);
  }
  return { path, id, name: names[0], http, site, existing, snapshot: digest(dump.replace(/\n+$/, '')) };
}

export async function prepareNginx(config, { run, step, log, acceptTerms }) {
  const protocol = config.origin.startsWith('https:') ? 'https' : 'http';
  const tls = protocol === 'https';
  const inspect = async () => {
    const output = await run(await command('inspect', ['preflight'], [protocol]), 45000, true);
    const info = inventory(output);
    const plan = info.installed ? nginxPlan(config, info) : null;
    if (tls && !acceptTerms) throw Error('请在服务器设置中确认 Let’s Encrypt 服务协议后再申请 HTTPS 证书。');
    return { ...info, plan };
  };
  let info = await step('nginxCheck', inspect);
  log(info.installed ? '复用服务器已有的 Nginx' : '服务器未安装 Nginx，将按需补装');
  const incomplete = state => !state.installed || !state.curl || (tls && !state.certbot);
  if (incomplete(info)) {
    info = await step('nginxInstall', async () => {
      await run(await command('install', ['install'], [protocol, tls ? 'need-cert' : 'reuse']), 900000);
      const next = await inspect();
      if (incomplete(next)) throw Error('Nginx 或验证工具安装后仍不可用。');
      return next;
    });
  }
  const { id, name, path, site, http, existing, snapshot } = info.plan;
  const base = [id, name, protocol, path, digest(site)];
  let created = false;
  return {
    async activate() {
      const args = [...base, existing ? 'reuse' : 'create', snapshot, encode(http), encode(site)];
      const scripts = tls ? ['common', 'renewal', 'apply'] : ['common', 'apply'];
      const output = await run(await command('apply', scripts, args), 420000);
      created = output.split('\n').at(-1) === 'created';
    },
    async rollback() {
      if (!created) return;
      log('外部访问验证未通过，撤回本次新增的 Nginx 站点');
      await run(await command('rollback', ['common', 'rollback'], base), 45000);
    },
  };
}
