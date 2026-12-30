import { randomUUID } from 'node:crypto';
import { connection, deploymentLog } from '../../ops/auth.mjs';
import { checkUpgrade } from '../../ops/upgrade.mjs';

const keys = ['host', 'origin', 'dir', 'sshAlias', 'sshRevision', 'ip'];
export const sameServer = (a, b) => a && b && keys.every(key => a[key] === b[key]);

// 只保留最近一次检查。浏览器不能指定实际升级基线，或将确认转给另一台主机。
export function upgradeConfirmation(options) {
  const { connect = connection, checkUpgrade: inspect = checkUpgrade, upgradeTimeout = 10 * 60_000 } = options;
  let pending, timer;
  function clear() {
    clearTimeout(timer);
    pending = undefined;
  }
  async function check(config, { fingerprint = '' }) {
    clear();
    const log = deploymentLog(config);
    try {
      const result = await inspect(config, connect(config, fingerprint));
      const { state, localVersion, serverVersion, message, changes, base } = result;
      const report = { state, localVersion, serverVersion, message, changes };
      if (state !== 'available') return report;
      if (!base) throw Error('无法确认服务器程序版本，请重新检查升级。');
      const token = randomUUID();
      pending = { config: { ...config }, base, fingerprint, token, expiresAt: Date.now() + upgradeTimeout };
      timer = setTimeout(clear, upgradeTimeout);
      timer.unref();
      return { ...report, token };
    } catch (error) {
      if (error.fingerprint) return { state: 'verify', fingerprint: error.fingerprint };
      throw Error(log.redact(error.message) || '无法检查升级，请重新检测服务器。');
    }
  }
  function take(config, token) {
    if (!pending || pending.token !== token || !sameServer(pending.config, config) || Date.now() >= pending.expiresAt)
      throw Error('升级确认已失效或目标已变化，请重新检查升级。');
    const { base, fingerprint } = pending;
    clear();
    return { base, fingerprint };
  }
  return { check, take, clear };
}
