import { join } from 'node:path';
import { connectRemote } from '../../ops/adapter.mjs';
import { deploymentJobs } from './deployments.mjs';

// 同一个域名可能迁移到不同的主机或部署目录。只在本机保存检查时的连接信息。
const binding = ({ origin, host, dir, sshRevision, ip }) => JSON.stringify([origin, host, dir, sshRevision, ip]);

export function studioPublishing({ connect = connectRemote, jobs = deploymentJobs } = {}) {
  let candidate, pending;

  // 每个操作重新核对保存的发布地址，避免旧页面静默改投新地址。
  async function target(data) {
    if (!data?.target) throw Error('请先在「服务器」中配置发布地址。');
    if (jobs.active()) throw Error('服务器部署中，请等待部署完成后再操作。');
    const remote = await connect();
    if (remote.origin !== data.target) throw Error('发布目标已改变，请重新检查。');
    return remote;
  }

  // 预览端口只展示最新候选。其他窗口重新检查或选择恢复版本后，旧确认不能再提交。
  async function review(action, data) {
    const service = await target(data);
    const plan = action === 'publish' ? await service.check() : await service.planRestore(data.id);
    pending = { action, id: plan.id, base: plan.base, binding: binding(service) };
    if (action === 'publish') candidate = join(service.root, 'candidates', plan.id, 'site');
    return plan;
  }

  async function apply(action, data) {
    const service = await target(data);
    if (!pending || pending.action !== action || pending.id !== data.id || pending.base !== data.base)
      throw Error('确认的版本已过期，请重新检查。');
    if (pending.binding !== binding(service)) throw Error('发布目标已改变，请重新检查。');
    pending = undefined;
    return service[action](data);
  }

  return {
    preview: () => candidate,
    handlers: {
      check: data => review('publish', data),
      publish: data => apply('publish', data),
      plan: data => review('restore', data),
      restore: data => apply('restore', data),
      history: async data => (await target(data)).status(),
    },
  };
}
