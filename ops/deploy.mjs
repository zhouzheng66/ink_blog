import { connection } from './auth.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { publicOrigins, remoteConfig, withProfile } from './remote-config.mjs';
import { createStaging, inspectServer, installDependencies } from './bootstrap.mjs';
import { copyArgs, ssh } from './transport.mjs';
import { startBackend } from './images/relay.mjs';
import { stagePending, activatePending } from './pending-runtime.mjs';
import { prepareNginx } from './nginx.mjs';
import { runtime } from './runtime.mjs';

const messages = {
  docker: 'Docker 或 Compose 尚未就绪。一键部署会尝试安装并启动服务。',
  rsync: '服务器缺少 rsync。一键部署会自动补装所需软件。',
  pending: '检测到未启动的旧版安装。将备份运行文件后继续部署 Nginx。',
  legacy: '检测到旧版部署。为避免中断已有网站，不自动接管 Caddy 或替换其配置。请先安排迁移。',
  occupied: '目录非空或不可写。请选择空的专用目录。已手动部署的站点可以从文章列表直接检查整站。',
  mismatch: '该目录绑定了其他访问地址，请核对原配置或使用新目录。',
  ready: '后端和网站服务已运行。',
  fresh: '服务器可用，尚未部署。确认后将上传发布脚本并启动网站和像素墙。',
  stopped: '检测到已有部署，将启动缺失或停止的服务，保留数据。',
  upgrading: '服务器正在升级，请等待升级任务结束再部署。',
  unreachable: '容器已运行，但访问地址暂未通过验证。请检查域名解析、证书和防火墙，稍后再检测。',
};

async function checkWeb(origin, log) {
  try {
    const res = await fetch(origin + '/pixel-wall/health', { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      await res.body?.cancel();
      log('健康检查返回 HTTP ' + res.status);
      return false;
    }
    const healthy = (await res.json()).wall === true;
    if (!healthy) log('健康检查未返回预期的像素墙标记');
    return healthy;
  } catch (error) {
    log('健康检查未通过 · ' + (error.cause?.code || error.name));
    return false;
  }
}

// 分步调用，上传重试保留本次暂存目录，健康检查重试不会重新部署。
async function uploadRuntime(config, user, { run, execute, step, pending }) {
  const { host, dir } = config;
  if (!/^\d+:\d+$/.test(user)) throw Error('无法确认部署用户');
  const folder = await mkdtemp(join(tmpdir(), 'ink-install-'));
  try {
    const staging = await step('prepare', async () => {
      await runtime(folder, config, user);
      const name = await run(pending ? stagePending(dir, publicOrigins(config)) : createStaging(dir));
      if (!/^\.install-[a-zA-Z0-9]{8}$/.test(name)) throw Error('创建部署目录失败');
      return name;
    });
    try {
      await step('upload', () => execute('rsync',
        [...copyArgs, '-v', folder + '/', host + ':' + dir + '/' + staging + '/'], { timeout: 90000 }));
      await step('activate', () => run(pending
        ? activatePending(dir, publicOrigins(config), staging)
        : `cd ${dir} && test ! -e .ink-runtime && mv -T ${staging} .ink-runtime`));
    } catch (error) {
      await run(`cd ${dir} && rm -rf -- ${staging}`).catch(() => {});
      throw error;
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export async function deploy(config, start = false, executor = connection(config, ''), probe = checkWeb, monitor = {}) {
  const { host, dir, origin } = remoteConfig({ INK_SITE: config.origin, INK_SSH_HOST: config.host, INK_REMOTE_DIR: config.dir });
  const target = withProfile({ host, dir, origin }, config);
  const origins = publicOrigins(target);
  const result = state => ({ state, message: messages[state], origins });
  const { log = () => {}, sleep = delay } = monitor;
  async function execute(bin, args, options) {
    try {
      return await executor(bin, args, { onOutput: monitor.output, ...options });
    } finally { monitor.flush?.(); }
  }
  async function run(command, timeout = 25000, sensitive = false) {
    try {
      const options = { timeout, maxBuffer: 8 * 1024 * 1024 };
      if (sensitive) Object.assign(options, { sensitive, onOutput: undefined });
      const { stdout } = await execute('ssh', [...ssh, host, command], options);
      return sensitive ? stdout : stdout.trim();
    } catch (e) {
      if (e.fingerprint) throw e;
      throw Error('服务器操作失败。' + (e.stderr || e.message).slice(-700));
    }
  }
  const step = (name, work) => monitor.step ? monitor.step(name, work, run) : work();
  const inspect = async () => {
    const status = await run(inspectServer(dir, origins), 60000);
    const [state] = status.split(' ');
    if (!Object.hasOwn(messages, state)) throw Error('SSH 返回异常，请检查登录脚本');
    if (['occupied', 'mismatch', 'legacy', 'upgrading'].includes(state)) return result(state);
    return status;
  };
  let status = await step('inspect', inspect);
  if (typeof status !== 'string') return status;
  const gateway = start && await prepareNginx(target, { run, step, log, acceptTerms: monitor.acceptTerms === true });
  if (start && ['docker', 'rsync'].includes(status)) {
    log(messages[status]);
    await step('install', () => installDependencies(run));
    status = await step('recheck', async () => {
      const next = await inspect();
      if (['docker', 'rsync'].includes(next)) throw Error('安装后依赖仍不可用，请检查软件源、Docker 服务和 sudo 权限。');
      return next;
    });
    if (typeof status !== 'string') return status;
  }
  const [state, user] = status.split(' ');
  if (state !== 'ready') {
    if (!start || !['fresh', 'pending', 'stopped'].includes(state)) return result(state);
    if (state === 'fresh' || state === 'pending') {
      if (state === 'pending') log(messages.pending);
      await uploadRuntime(target, user, { run, execute, step, pending: state === 'pending' });
    } else log('复用已有运行目录，保留站点版本和像素墙数据');
    await startBackend(target, { run, execute, step, log, images: monitor.images });
  } else log('服务已运行，跳过安装和启动');
  if (gateway) await step('nginxApply', gateway.activate);
  const verify = () => step('web', async () => {
    const checks = start ? 5 : 1;
    for (let i = 0; i < checks; i++) {
      if (i) await sleep(2000);
      log(`检测主访问地址 · ${i + 1}/${checks}`);
      if (await probe(origin, log)) {
        const report = result('ready');
        if (origins[1]) {
          log('检测备用 IP 入口');
          if (!await probe(origins[1], log)) {
            report.warning = '备用 IP 暂未通过验证，请检查 80 端口。';
            report.message += ' ' + report.warning;
          }
        }
        return report;
      }
    }
    return result('unreachable');
  });
  let report;
  try {
    report = await verify();
    return report;
  } finally {
    if (gateway && report?.state !== 'ready') await gateway.rollback();
  }
}
