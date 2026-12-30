import { deploymentJobs } from './deployments.mjs';
import { sameServer } from './upgrade-confirmation.mjs';
import { remoteSettings } from '../../ops/adapter.mjs';
import { remoteConfig, withProfile } from '../../ops/remote-config.mjs';
import { sshProfiles } from '../../ops/ssh-profile.mjs';
import { connection, hasPassword, remember } from '../../ops/auth.mjs';
import { deploy } from '../../ops/deploy.mjs';
import { chat } from '../ai/provider.mjs';
import { settings, writeJSON } from '../ai/settings.mjs';

const display = config => config && { ...config, hasPassword: hasPassword(config) };
export const savedServer = async file => display(await remoteSettings(file));

export function remoteHandlers(file, jobs = deploymentJobs, profiles = sshProfiles) {
  function requireIdle() {
    if (jobs.active()) throw Error('服务器正在部署或升级，请在「服务器」中查看进度。');
  }
  async function current(data) {
    const saved = await remoteSettings(file);
    if (!sameServer(saved, data)) throw Error('服务器设置已改变，请先重新保存');
    return saved;
  }
  return {
    sshHosts: () => profiles.list(),
    sshHost: ({ alias, host, optional }) => profiles.get(alias, { host, optional: optional === true }),
    async deploymentStart(data) {
      return jobs.start(await current(data), data);
    },
    async upgradeCheck(data) {
      requireIdle();
      return jobs.checkUpgrade(await current(data), data);
    },
    async upgradeStart(data) {
      return jobs.startUpgrade(await current(data), data);
    },
    async deploymentDecision(data) {
      return jobs.decide(await remoteSettings(file), data);
    },
    async deploymentStatus({ id }) {
      return jobs.status(await remoteSettings(file), id);
    },
    async remoteSave({ host, site, dir = '/srv/blog', password = '', reuse = false, sshAlias, sshRevision }) {
      requireIdle();
      let profile = {};
      if (sshAlias !== undefined) {
        const info = await profiles.get(sshAlias, { host });
        if (sshRevision !== info.revision) throw Error('SSH 配置已变化，请重新输入别名，核对后再保存。');
        if (!site && !info.ip) throw Error('没有可用的 IPv4 地址，请填写访问域名或 IPv4。');
        site ||= info.ip;
        profile = { sshAlias, sshRevision: info.revision, ip: info.ip };
      }
      const config = withProfile(remoteConfig({ INK_SITE: site, INK_SSH_HOST: host, INK_REMOTE_DIR: dir }), profile);
      if (typeof password !== 'string' || /[\r\n\0]/.test(password) || password.length > 1024)
        throw Error('密码不能包含换行或空字符，长度不超过 1024 个字符。');
      await writeJSON(file, { site: config.origin, host, dir, ...profile });
      jobs.clearUpgrade();
      if (!reuse || password || !hasPassword(config)) remember(config, password);
      return display(config);
    },
    async remoteForget() {
      jobs.clearUpgrade();
      remember(null, '');
      return { ok: true };
    },
    async remoteDeploy(data) {
      const { origin, start, advice, fingerprint = '' } = data;
      requireIdle();
      const saved = await current(data);
      if (start === true && !advice) jobs.clearUpgrade();
      let report;
      try {
        report = await deploy(saved, start === true && !advice, connection(saved, fingerprint), undefined, { acceptTerms: data.acceptTerms });
      } catch (error) {
        if (error.fingerprint) return { state: 'verify', fingerprint: error.fingerprint };
        throw error;
      }
      if (advice) {
        report.advice = await chat(await settings(),
          '你是博客部署助手。根据检测结果用中文给出三条简短操作建议。创作台一键部署会按需安装 Docker、Compose 和 rsync，复用或安装 Nginx 并启动像素墙。域名需事先解析到服务器，自动用 Certbot 申请并续期 HTTPS 证书。已有站点冲突时停止。就绪后可检查整站，预览并确认发布。不要提供命令或索要凭据。',
          { status: report.message, access: origin.startsWith('https:') ? 'HTTPS 域名' : 'HTTP IPv4' });
      }
      return report;
    },
  };
}
