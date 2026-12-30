import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { connection, deploymentLog } from '../../ops/auth.mjs';
import { deploy } from '../../ops/deploy.mjs';
import { upgrade } from '../../ops/upgrade.mjs';
import { classifyFailure } from '../../ops/recovery.mjs';
import { sameServer, upgradeConfirmation } from './upgrade-confirmation.mjs';
import { recoverFailure } from './deployment-doctor.mjs';
import { deploymentApproval } from './deployment-approval.mjs';
import { deploymentKnowledge } from './deployment-knowledge.mjs';
import { analyzeFailure } from '../ai/deployment.mjs';

const steps = {
  inspect: ['连接 SSH，检查服务器', 5],
  nginxCheck: ['检查 Nginx、网站端口和域名冲突', 10],
  nginxInstall: ['补装 Nginx 和验证工具', 15],
  install: ['安装或启动服务器依赖', 20],
  recheck: ['复查 Docker、Compose 和 rsync', 40],
  prepare: ['准备运行文件和暂存目录', 48],
  upload: ['上传运行文件', 55],
  activate: ['启用本次部署配置', 65],
  compose: ['检查服务器镜像并启动后端', 68],
  imagePlatform: ['检测服务器 Docker 架构', 70],
  imageFetch: ['在本机准备对应架构的镜像', 72],
  imageUpload: ['通过 SSH 上传镜像', 75],
  imageLoad: ['校验并导入服务器 Docker', 78],
  resume: ['使用已导入的镜像继续启动后端', 80],
  nginxApply: ['配置 Nginx 站点并验证访问入口', 82],
  web: ['验证网站访问地址', 92],
};
const maxRepairs = 2;

function monitorDeployment(job, log, config, options) {
  const { analyze = analyzeFailure, sleep = delay, doctor, knowledge, requestApproval } = options;
  const verified = [];
  const write = text => log.append(text + '\n');
  function stage(label, progress) {
    if (progress !== undefined) job.progress = progress;
    job.stage = log.redact(label);
    write('· ' + job.stage);
  }

  async function step(name, work, run) {
    const [label, progress] = steps[name];
    job.progress = progress;
    let candidate;
    while (true) {
      stage(label);
      try {
        const value = await work();
        if (value?.state && value.state !== 'ready') {
          const hint = name === 'web' ? log.lines.slice(-3).join(' ') : '';
          throw Object.assign(Error(value.message), { state: value.state, hint });
        }
        if (candidate) verified.push(candidate);
        return value;
      } catch (error) {
        if (error.fingerprint || error.state === 'upgrading') throw error;
        const incident = classifyFailure(name, error);
        const start = log.lines.lastIndexOf('· ' + label);
        const output = start < 0 ? [] : log.lines.slice(start + 1).slice(-8);
        const detail = log.redact(error.message) || incident.reason;
        write('步骤失败 · ' + detail);
        if (!job.autoRepair || job.attempt > maxRepairs) {
          if (job.autoRepair) write('已达到自动修复上限，停止重试');
          job.analysis = incident.reason;
          throw error;
        }
        candidate = await recoverFailure({
          job, step: name, label, config, log, stage, write, run, sleep, analyze, doctor, knowledge,
          requestApproval, maxRepairs, output, previous: candidate?.steps,
        }, incident, error);
        job.attempt++;
        write('继续部署 · 第 ' + job.attempt + ' 次尝试');
      }
    }
  }
  async function remember() {
    if (!knowledge || !verified.length) return;
    try {
      await knowledge.save(verified);
      write('已将验证通过的修复方案保存到本地知识库');
    } catch { write('本地知识库保存失败，本次部署已通过验证'); }
  }
  return { step, stage, sleep, remember, log: write, output: log.append, flush: log.flush };
}

async function runJob(job, config, fingerprint, options) {
  const { connect = connection, probe, upgrade: apply = upgrade } = options;
  const upgrading = job.kind === 'upgrade';
  const action = upgrading ? '升级' : '部署';
  const log = deploymentLog(config);
  job.lines = log.lines;
  const monitor = monitorDeployment(job, log, config, options);
  try {
    const execute = connect(config, fingerprint);
    if (upgrading) {
      // 升级由服务器完成切换和回滚，不交给部署排障逻辑重试。
      job.report = await apply(config, options.base, execute, monitor.stage);
    } else {
      job.report = await deploy(config, true, execute, probe, { ...monitor, acceptTerms: options.acceptTerms });
      if (job.report.state === 'ready') await monitor.remember();
    }
    job.progress = 100;
    job.stage = action + '完成';
    job.status = 'success';
    monitor.log(job.report.message);
    if (job.attempt > 1) monitor.log('修复后已通过访问验证');
  } catch (error) {
    if (error.fingerprint) {
      job.status = 'verify';
      job.stage = '等待确认 SSH 主机指纹';
      job.report = { state: 'verify', fingerprint: error.fingerprint };
    } else {
      job.status = 'failed';
      job.stage = action + '未完成';
      job.error = log.redact(error.message) || '请检查' + action + '日志。';
      monitor.log(job.error);
    }
    monitor.log(job.stage);
  } finally {
    log.flush();
    job.finishedAt = Date.now();
  }
}

// 仅在本机内存保留当前目标最近的任务。快照不持有 SSH 会话或模型配置。
export function createDeploymentJobs(options = {}) {
  let job, target;
  const approval = deploymentApproval(options.approvalTimeout);
  const plan = upgradeConfirmation(options);
  const active = () => job?.status === 'running';
  const matches = config => sameServer(target, config);
  function status(config, id) {
    if (!job || !matches(config) || (id && id !== job.id)) return null;
    return structuredClone(job);
  }
  function decide(config, data) {
    if (!active() || !matches(config)) throw Error('部署目标或任务已变化，无法确认。');
    approval.decide(job, data);
    return status(config);
  }
  function launch(config, kind, { fingerprint, autoRepair, acceptTerms, base }) {
    const action = kind === 'upgrade' ? '升级' : '部署';
    const { host, origin, dir, sshAlias, sshRevision, ip } = config;
    target = { host, origin, dir, sshAlias, sshRevision, ip };
    job = {
      id: randomUUID(), kind, status: 'running', stage: '准备' + action, progress: 0, attempt: 1,
      lines: [], startedAt: Date.now(), finishedAt: null,
    };
    if (kind === 'deploy') job.autoRepair = autoRepair === true;
    const current = job;
    void runJob(current, target, fingerprint, { ...options, base, acceptTerms, requestApproval: approval.request }).catch(() => {
      current.status = 'failed';
      current.stage = action + '未完成';
      current.finishedAt = Date.now();
      current.error = '本机' + action + '任务异常，请重新检测服务器状态。';
    });
    return status(config);
  }
  function start(config, { fingerprint = '', autoRepair = true, acceptTerms = false } = {}) {
    if (active()) {
      if (job.kind === 'upgrade') throw Error('服务器正在升级，请在「服务器」中查看进度。');
      if (!matches(config)) throw Error('另一个服务器正在部署，请稍后再试。');
      return status(config);
    }
    plan.clear();
    return launch(config, 'deploy', { fingerprint, autoRepair, acceptTerms });
  }
  function startUpgrade(config, { token }) {
    if (active()) throw Error('服务器正在部署或升级，请在「服务器」中查看进度。');
    return launch(config, 'upgrade', plan.take(config, token));
  }
  return { active, status, start, decide, checkUpgrade: plan.check, startUpgrade, clearUpgrade: plan.clear };
}

export const deploymentJobs = createDeploymentJobs({ knowledge: deploymentKnowledge() });
