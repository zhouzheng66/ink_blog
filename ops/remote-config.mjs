import { isIPv4 } from 'node:net';
import { posix } from 'node:path';

export const usableIPv4 = ip => isIPv4(ip) && !/^(0|127|169\.254)\./.test(ip) && Number(ip.split('.')[0]) < 224;

export function remoteConfig(env) {
  const { INK_SSH_HOST: host, INK_REMOTE_DIR: dir, INK_SITE: site } = env;
  if (typeof host !== 'string' || host.length > 512 || !/^(?:[a-z_][a-z0-9_-]*@)?[a-z0-9][a-z0-9._-]*$/i.test(host)) {
    throw new Error('请填写服务器 IP、用户@主机或本机 SSH 别名');
  }
  if (typeof dir !== 'string' || dir.length > 4096 || !/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+$/.test(dir) || posix.normalize(dir) !== dir) {
    throw new Error('请填写博客专用绝对目录，例如 /srv/blog');
  }
  const server = host.split('@').at(-1);
  const raw = typeof site === 'string' ? site.trim().replace(/\/$/, '') : '';
  if (site != null && typeof site !== 'string') throw Error('站点地址格式错误');
  if (site && !raw) throw Error('访问地址格式错误');
  const name = raw.replace(/^https?:\/\//i, '') || server;
  if (usableIPv4(name) && !/^https:/i.test(raw)) return { host, dir, origin: 'http://' + name };
  if (!raw || /^http:/i.test(raw) || name.length > 253 ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/i.test(name) ||
      /(^|\.)(?:localhost|example|example\.(?:com|org|net)|invalid|local)$/i.test(name)) {
    throw new Error('请填写正式域名或 IPv4 地址，不含端口和路径。SSH 地址为 IP 时可以留空');
  }
  const url = URL.parse('https://' + name);
  if (!url || isIPv4(url.hostname)) throw Error('请使用标准域名或点分十进制 IPv4 地址');
  return { host, dir, origin: url.origin };
}

// 配置中只记录别名、访问 IP 和配置摘要，不持久化账号或私钥路径。
export function withProfile(config, { sshAlias, sshRevision, ip = '' }) {
  if (sshAlias === undefined) return config;
  if (sshAlias !== config.host || sshAlias.includes('@') ||
      typeof sshRevision !== 'string' || !/^[a-f0-9]{64}$/.test(sshRevision) ||
      (ip !== '' && !usableIPv4(ip))) throw Error('本机 SSH 目标无效，请重新选择主机。');
  return { ...config, sshAlias, sshRevision, ip };
}

export function publicOrigins({ host, origin, sshAlias, ip }) {
  const address = sshAlias ? ip : host.split('@').at(-1);
  return origin.startsWith('https:') && usableIPv4(address) ? [origin, 'http://' + address] : [origin];
}

export const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
export const decode = (value) => JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
