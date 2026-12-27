import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { connection, deploymentLog } from '../../ops/auth.mjs';
import { deploy } from '../../ops/deploy.mjs';
import { classifyFailure, repair, repairLabels } from '../../ops/recovery.mjs';
import { analyzeFailure } from '../ai/deployment.mjs';

const steps = {
  inspect: ['连接 SSH，检查服务器', 5],
  install: ['安装或启动服务器依赖', 20],
  recheck: ['复查 Docker、Compose 和 rsync', 40],
  prepare: ['准备运行文件和暂存目录', 48],
  upload: ['通过 rsync 上传运行文件', 55],
  activate: ['启用本次部署配置', 65],
  compose: ['获取镜像并启动网站和像素墙', 72],
  web: ['验证网站访问地址', 92],
};
const maxRepairs = 2;

function monitorDeployment(job, log, analyze, sleep) {
  const write = text => log.append(text + '\n');
  function stage(label) {
    job.stage = label;
    write('· ' + label);
  }

  async function step(name, work, run) {
    const [label, progress] = steps[name];
    job.progress = progress;
    while (true) {
      stage(label);
      try {
        const value = await work();
        if (value?.state && value.state !== 'ready') {
          const hint = name === 'web' ? log.lines.slice(-3).join(' ') : '';
          throw Object.assign(Error(value.message), { state: value.state, hint });
        }
        return value;
      } catch (error) {
        if (error.fingerprint) throw error;
        const incident = classifyFailure(name, error);
        const detail = log.redact(error.message) || incident.reason;
        write('步骤失败 · ' + detail);
        if (!job.autoRepair || job.attempt > maxRepairs) {
          if (job.autoRepair) write('已达到自动修复上限，停止重试');
          job.analysis = incident.reason;
          throw error;
        }
        stage('分析部署失败原因');
        const { action, analysis, usedAI } = await analyze({ stage: label, ...incident });
        job.analysis = log.redact(analysis) || incident.reason;
        write((usedAI ? 'AI 分析 · ' : '本地分析 · ') + job.analysis);
        if (!incident.actions.includes(action)) throw error;
        stage('自动修复 · ' + repairLabels[action]);
        await repair(action, run, sleep, job.attempt);
        job.attempt++;
        write('继续部署 · 第 ' + job.attempt + ' 次尝试');
      }
    }
  }
  return { step, sleep, log: write, output: log.append, flush: log.flush };
}

async function runJob(job, config, fingerprint, options) {
  const { connect = connection, analyze = analyzeFailure, sleep = delay, probe } = options;
  const log = deploymentLog(config);
  job.lines = log.lines;
  const monitor = monitorDeployment(job, log, analyze, sleep);
  try {
    const execute = connect(config, fingerprint);
    job.report = await deploy(config, true, execute, probe, monitor);
    job.progress = 100;
    job.stage = '部署完成';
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
      job.stage = '部署未完成';
      job.error = log.redact(error.message) || '请检查部署日志。';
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
  const active = () => job?.status === 'running';
  const matches = config => config && target && ['host', 'origin', 'dir', 'sshRevision', 'ip'].every(key => target[key] === config[key]);
  function status(config, id) {
    if (!job || !matches(config) || (id && id !== job.id)) return null;
    return structuredClone(job);
  }
  function start(config, { fingerprint = '', autoRepair = true } = {}) {
    if (active()) {
      if (!matches(config)) throw Error('另一个服务器正在部署，请稍后再试。');
      return status(config);
    }
    const { host, origin, dir, sshAlias, sshRevision, ip } = config;
    target = { host, origin, dir, sshAlias, sshRevision, ip };
    job = {
      id: randomUUID(), status: 'running', stage: '准备部署', progress: 0, attempt: 1,
      lines: [], startedAt: Date.now(), finishedAt: null, autoRepair: autoRepair === true,
    };
    const current = job;
    void runJob(current, target, fingerprint, options).catch(() => {
      current.status = 'failed';
      current.stage = '部署未完成';
      current.finishedAt = Date.now();
      current.error = '本机部署任务异常，请重新检测服务器状态。';
    });
    return status(config);
  }
  return { active, status, start };
}

export const deploymentJobs = createDeploymentJobs();
