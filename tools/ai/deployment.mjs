import { chat } from './provider.mjs';
import { settings } from './settings.mjs';

const supported = new Set(['retry', 'wait', 'startDocker', 'refreshPackages', 'recheckWeb']);
const prompt = `你是博客部署诊断助手。输入是程序生成的阶段、故障说明、分类和本次允许的操作。
用简短中文解释最可能的原因和下一步。区分推测和已知事实，避免声称已执行操作。不要提供命令、网址或索要凭据。
只输出 JSON，包含 analysis（120 字以内纯文本）和 action（从 actions 中选一个，或选择 stop）。
retry 表示重试，wait 表示等待后重试，startDocker 表示启动 Docker 服务，refreshPackages 表示刷新软件包索引，recheckWeb 表示重新检测网站。
需要人工处理、证据不足或 actions 为空时选择 stop。`;

// 模型只能在本次故障已授权的操作中选择。解释文字仅供界面显示。
function parse(text, actions, key) {
  const data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/gi, ''));
  if (!data || Object.keys(data).some(k => !['analysis', 'action'].includes(k))) return;
  const { analysis, action } = data;
  if (action !== 'stop' && !actions.includes(action)) return;
  if (typeof analysis !== 'string' || !analysis.trim() || analysis.length > 240 ||
      /[\p{Cc}\p{Cf}<>`]/u.test(analysis) || (key && analysis.includes(key))) return;
  return { analysis: analysis.trim(), action, usedAI: true };
}

// stage 和 reason 来自本地分类器的固定文案。单独组装输入，防止附带原始日志或登录配置。
export async function analyzeFailure({ stage, reason, category, actions }, options = {}) {
  if (![stage, reason, category].every(value => typeof value === 'string' && value.trim() && value.length <= 300)) {
    return { analysis: '故障摘要不完整，请检查本机部署日志。', action: 'stop', usedAI: false };
  }
  const { loadSettings = settings, complete = chat, timeoutMs = 15000 } = options;
  const allowed = Array.isArray(actions) ? actions.filter(action => supported.has(action)) : [];
  const fallback = note => ({
    analysis: `${note}，采用本地判断。${reason}`,
    action: allowed[0] ?? 'stop',
    usedAI: false,
  });
  const controller = new AbortController();
  let timer;
  try {
    const config = await loadSettings();
    if (!config.key && new URL(config.base).hostname === 'api.openai.com')
      return fallback('尚未配置文本模型密钥');
    const summary = { stage, reason, category, actions: allowed };
    const limit = new Promise(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve(); }, timeoutMs);
    });
    const reply = await Promise.race([complete(config, prompt, summary, controller.signal), limit]);
    if (controller.signal.aborted) return fallback('AI 分析超时');
    return parse(reply, allowed, config.key) ?? fallback('AI 建议未通过校验');
  } catch {
    return fallback(controller.signal.aborted ? 'AI 分析超时' : 'AI 分析暂时不可用');
  } finally {
    clearTimeout(timer);
  }
}
