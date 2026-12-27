import { diagnose, diagnosticSources, evidence, sources } from '../../ops/doctor/diagnostics.mjs';
import { availableActions, describe, executeAction, validatePlan } from '../../ops/doctor/actions.mjs';
import { askDoctor } from '../ai/deployment-doctor.mjs';
import { failureKey } from './deployment-knowledge.mjs';

function needsDoctor(category, previous) {
  return ['unknown', 'space', 'nginx', 'certificate', 'renewal'].includes(category) ||
    (previous && ['health', 'web', 'packages'].includes(category));
}

async function recall(knowledge, key, write) {
  try { return await knowledge?.lookup(key); }
  catch { write('本地知识库读取失败，继续本次分析'); }
}

const invalid = () => Error('AI 修复方案未通过本机校验，未执行该方案。');

// 远程输出均经过独立脱敏，原始日志、配置和 SSH 执行器不会传给模型。
async function investigate(context) {
  const { config, step, category, key, stage, detail, previous, run, log, write, knowledge, doctor = askDoctor } = context;
  const checks = diagnosticSources(step, config);
  const observations = {};
  const output = evidence(context.output.join('\n'), log);
  if (output && output !== detail) observations.deployment = output;
  const protectedSite = category === 'nginx' && /冲突|已有|其他|默认站点|覆盖|接管|不兼容|配置.*变化|配置入口|手动/.test(detail);
  const allowed = protectedSite ? {} : availableActions(step, category);
  const plan = await recall(knowledge, key, write);
  const history = validatePlan(plan, allowed) ? plan : undefined;
  if (history) write('找到已验证的本地方案，交由 AI 根据本次日志复核');

  async function read(source) {
    stage('读取' + sources[source]);
    observations[source] = await diagnose(source, config, run, log);
  }
  const initial = ['certificate', 'renewal'].includes(category) && checks.includes('certificate')
    ? 'certificate' : category === 'space' ? 'system' : checks[0];
  await read(initial);
  for (let i = 0; i < 3; i++) {
    const available = i < 2 ? checks.filter(source => !Object.hasOwn(observations, source)) : [];
    stage('AI 分析服务器故障');
    const result = await doctor({
      stage: context.label, category, error: detail, evidence: { ...observations },
      sources: Object.fromEntries(available.map(source => [source, sources[source]])),
      actions: { ...allowed }, history, previous,
    });
    if (!result || Object.keys(result).length !== 2 || typeof result.analysis !== 'string' ||
        !result.analysis.trim() || result.analysis.length > 300 || /[\p{Cc}\p{Cf}<>`]/u.test(result.analysis)) throw invalid();
    const analysis = log.redact(result.analysis);
    if (!analysis) throw invalid();
    context.job.analysis = analysis;
    write('AI 排障 · ' + analysis);
    if (result.stop === true) return null;
    if (available.includes(result.read)) {
      await read(result.read);
      continue;
    }
    if (!validatePlan(result.steps, allowed)) throw invalid();
    return structuredClone(result.steps);
  }
  throw invalid();
}

async function applyPlan(steps, context) {
  const { job, stage, write, requestApproval, step, config } = context;
  const operations = steps.map(describe);
  if (step === 'nginxApply' && config.origin.startsWith('https:')) {
    operations.push({ label: '重新配置博客 HTTPS', risk: '可能再次向 Let’s Encrypt 申请证书，占用签发配额。' });
  }
  if (operations.some(op => op.risk)) {
    stage('等待确认修复方案');
    await requestApproval(job, operations);
    write('已确认本次修复方案');
  }
  for (const [i, item] of steps.entries()) {
    stage('自动修复 · ' + operations[i].label);
    try {
      await executeAction(item, { ...context, attempt: job.attempt });
    } catch (error) {
      if (error.fingerprint || /指纹|登录失败|配置已变化|权限不足|管理员权限/.test(error.message)) throw error;
      return { failed: item.action, error };
    }
  }
}

// 在原步骤和最终公网验证都通过以后才由调用方提交。重试仍然失败时丢弃上一次候选。
function repairRecord(config, step, label, incident, error, log) {
  const detail = evidence([error.message, error.hint].filter(Boolean).join('\n'), log);
  const { category } = incident;
  const key = failureKey(config, step, category, detail || incident.reason);
  return {
    key, category, detail,
    solution(steps) {
      return { key, category, stage: label, steps, solution: steps.map(item => describe(item).label) };
    },
  };
}

async function builtInPlan(context, incident, record, error) {
  const { job, label, log, stage, write, analyze, knowledge } = context;
  // 内置策略仍只向模型提供固定分类摘要。历史命中只能调整原有候选顺序。
  stage('分析部署失败原因');
  const cached = await recall(knowledge, record.key, write);
  const preferred = cached?.length === 1 && cached[0]?.action;
  const actions = [...incident.actions];
  if (actions.includes(preferred)) {
    actions.splice(actions.indexOf(preferred), 1);
    actions.unshift(preferred);
    write('已参考本地知识库的成功方案');
  }
  const { action, analysis, usedAI } = await analyze({ stage: label, ...incident, actions });
  job.analysis = log.redact(analysis) || incident.reason;
  write((usedAI ? 'AI 分析 · ' : '本地分析 · ') + job.analysis);
  if (!actions.includes(action)) throw error;
  return [action === 'wait' ? { action, seconds: 5 * job.attempt } : { action }];
}

// 内置操作、模型组合方案与知识库建议共享相同的确认流程，审批结果不参与重试。
export async function recoverFailure(context, incident, error) {
  const { job, step, label, config, log, write, previous } = context;
  const record = repairRecord(config, step, label, incident, error, log);
  let attempt = { ...context, ...record };
  let plan = needsDoctor(incident.category, previous)
    ? await investigate(attempt)
    : await builtInPlan(context, incident, record, error);
  while (plan) {
    const failure = await applyPlan(plan, context);
    if (!failure) return record.solution(plan);
    if (job.attempt >= context.maxRepairs) throw Error('修复操作未成功，已达到自动修复上限。');
    job.attempt++;
    write('修复未成功，重新读取服务器状态并分析原因');
    attempt = { ...attempt, previous: {
      steps: plan, failed: failure.failed, error: evidence(failure.error.message, log),
    } };
    plan = await investigate(attempt);
  }
  throw error;
}
