import { execFile } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { stat } from 'node:fs/promises';
import { isIP } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { digest } from '../tools/release/files.mjs';
import { listSshHosts } from './ssh-hosts.mjs';
import { sshAddress, usableIPv4 } from './remote-config.mjs';
import { systemTool } from './windows.mjs';

const execute = promisify(execFile);
const changed = '本机 SSH 配置已变化，请重新打开「服务器」，核对后再保存。';

// 只解析本机 OpenSSH 的最终配置。跳板机命令等选项不返回给浏览器。
async function effective(host, configPath) {
  const args = ['-G', ...(configPath ? ['-F', configPath] : []), '--', host];
  try {
    const { stdout } = await execute(systemTool('ssh'), args,
      { timeout: 6000, maxBuffer: 1024 * 1024, windowsHide: true });
    const lines = stdout.split(/\r?\n/);
    const field = name => lines.find(line => line.startsWith(name + ' '))?.slice(name.length + 1);
    const hostname = field('hostname');
    const username = field('user');
    const port = Number(field('port'));
    if (!hostname || !username || !Number.isInteger(port) || port < 1 || port > 65535) throw Error();
    const files = lines.filter(line => line.startsWith('identityfile ')).map(line => line.slice(13));
    const binding = lines.filter(line =>
      /^(?:hostname|user|port|identityfile|identityagent|identitiesonly|proxyjump|proxycommand|hostkeyalias|certificatefile) /.test(line));
    return { hostname, username, port, files, revision: digest(JSON.stringify(binding)) };
  } catch (error) {
    if (error.code === 'ENOENT') throw Error('本机未找到 OpenSSH 的 ssh 工具。');
    throw Error('OpenSSH 无法解析这个主机，请检查 ~/.ssh/config 的语法和文件权限。');
  }
}

async function hostIP(hostname, resolve) {
  if (isIP(hostname)) return usableIPv4(hostname) ? hostname : '';
  if (!/^[a-z0-9._-]+$/i.test(hostname)) return '';
  let timer;
  try {
    const timeout = new Promise(ok => { timer = setTimeout(() => ok([]), 3000); });
    const addresses = await Promise.race([resolve(hostname, { family: 4, all: true }), timeout]);
    return addresses.map(item => item.address).filter(usableIPv4).sort()[0] || '';
  } catch { return ''; }
  finally { clearTimeout(timer); }
}

async function identityPaths(files) {
  const paths = [...new Set(files.filter(path => path && path.toLowerCase() !== 'none'))];
  // 未指定 IdentityFile 时 ssh -G 返回所有默认候选。只用文件元数据排除不存在的默认项。
  if (paths.length < 3 || !paths.every(path => /^~[\\/]\.ssh[\\/]id_[a-z0-9_]+$/i.test(path))) return paths;
  const exists = await Promise.all(paths.map(path =>
    stat(join(homedir(), path.slice(2))).then(info => info.isFile(), () => false)));
  return paths.filter((_, index) => exists[index]);
}

export function createSshProfiles({ configPath, resolve = lookup } = {}) {
  const list = () => listSshHosts(configPath);
  async function read(alias, { host = alias, optional = false } = {}) {
    // 输入中的普通主机名可以手动配置。已绑定的别名被移除后不能自动退回普通主机名。
    const aliases = await list();
    if (!aliases.includes(alias)) {
      if (typeof alias === 'string' && aliases.some(name => name.toLowerCase() === alias.toLowerCase()))
        throw Error('请按 ~/.ssh/config 中的大小写输入 SSH 别名。');
      if (optional) return null;
      throw Error('本机 SSH 配置中未找到这个别名，请核对 ~/.ssh/config 或输入其他主机。');
    }
    if (sshAddress(host) !== alias) throw Error('SSH 别名与连接主机不一致，请核对服务器地址。');
    return effective(host, configPath);
  }
  return {
    list,
    async get(alias, options) {
      const result = await read(alias, options);
      if (!result) return null;
      const { files, ...profile } = result;
      const [ip, identityFiles] = await Promise.all([hostIP(profile.hostname, resolve), identityPaths(files)]);
      return { alias, ...profile, ip, identityFiles };
    },
    async verify(config) {
      if (!config.sshAlias) return;
      if ((await read(config.sshAlias, { host: config.host })).revision !== config.sshRevision) {
        throw Error(changed);
      }
    },
  };
}

export const sshProfiles = createSshProfiles();
