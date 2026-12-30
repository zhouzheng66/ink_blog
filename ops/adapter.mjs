import { connection } from './auth.mjs';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { createPublisher } from '../tools/release/index.mjs';
import { readJson } from '../tools/release/files.mjs';
import { validateId } from '../tools/release/store.mjs';
import { encode, remoteConfig, withProfile } from './remote-config.mjs';
import { ssh, serverCommand } from './transport.mjs';
import { readCandidate, uploadCandidate } from './upload.mjs';

// 缺少或误填配置时不接触网络。界面只接收已校验的显示信息。
export async function remoteSettings(file = '.ink/remote.json') {
  try {
    const data = await readJson(file);
    const config = remoteConfig({ INK_SITE: data.site, INK_SSH_HOST: data.host, INK_REMOTE_DIR: data.dir });
    return withProfile(config, data);
  } catch {
    return null;
  }
}

export async function connectRemote() {
  const config = await remoteSettings();
  if (!config) throw new Error('请检查 .ink/remote.json 中的站点、SSH 别名与服务器目录');
  return createRemote(config);
}

// 仅接受服务端读取的配置，不使用浏览器传入的 SSH 主机与路径。
export function createRemote(config, execute = connection(config)) {
  const { host, dir, origin } = remoteConfig({ INK_SITE: config.origin, INK_SSH_HOST: config.host, INK_REMOTE_DIR: config.dir });
  const hostname = new URL(origin).hostname;
  const root = resolve('.ink/remote', hostname);
  async function invoke(command, options = {}) {
    const payload = encode({ command, origin, ...options });
    try {
      const { stdout } = await execute('ssh', [...ssh, host, serverCommand(dir, payload)],
        { maxBuffer: 16 * 1024 * 1024, timeout: 35_000 });
      return JSON.parse(stdout);
    } catch (error) {
      throw new Error('远程操作失败。' + (error.stderr?.trim() || error.message));
    }
  }

  const local = createPublisher({ root, origin, readBaseline: () => invoke('baseline') });

  async function submit(action, { id, base, confirmCount, confirmHost }) {
    validateId(id);
    if (base !== null) validateId(base);
    const request = { id, base, confirmCount, confirmHost };
    if (action === 'publish') {
      const candidate = root + '/candidates/' + id;
      const data = await readCandidate(candidate);
      if (data.id !== id || data.base !== base || data.origin !== origin) throw new Error('候选版本或目标域名发生变化，请重新检查');
      const current = await invoke('baseline');
      if ((current?.id ?? null) !== base) throw new Error('当前线上版本发生变化，请重新检查');
      const slugs = new Set(data.articles.map((article) => article.slug));
      const count = current?.articles.filter((p) => !slugs.has(p.slug)).length || 0;
      if (count && (confirmCount !== count || (!slugs.size && confirmHost !== hostname))) {
        throw new Error('请确认下线篇数与清空站点的目标域名');
      }
      const prepared = await invoke('prepare', { id, base, incremental: 1 });
      if (await uploadCandidate(execute, { host, dir, folder: candidate, data, prepared })) request.incremental = 1;
    }
    try {
      const { key } = await invoke('start', { action, request });
      for (let i = 0; i < 90; i++) {
        await wait(2000);
        const result = await invoke('result', { job: key });
        if (result.state === 'failed') throw new Error(result.error);
        if (result.state === 'success') return await invoke('status');
      }
      throw new Error('等待服务器响应超时');
    } catch (error) {
      throw new Error(error.message + '\n请先查询远程状态，再决定是否重试。');
    }
  }

  return {
    root, host, dir, origin, sshRevision: config.sshRevision, ip: config.ip,
    check: local.check,
    publish: (request) => submit('publish', request),
    restore: (request) => submit('restore', request),
    planRestore: (id) => invoke('plan', { id: validateId(id) }),
    status: () => invoke('status'),
  };
}
