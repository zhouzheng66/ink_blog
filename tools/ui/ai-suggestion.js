import { request } from './common.js';

// 默认服务未填密钥时跳过自动推荐。自建的免密模型仍可使用。
let available = false;
export function configureSuggestions({ base, hasKey }) {
  available = !(base && !hasKey && new URL(base).hostname === 'api.openai.com');
}
export const suggestionsAvailable = () => available;

// 每个推荐任务独立取消。即使模型忽略取消，过期结果也不会回填到当前稿件。
export function suggestionTask(apply, unavailable) {
  let current;

  function cancel() {
    current?.controller.abort();
    current = null;
  }

  function start(data) {
    cancel();
    const controller = new AbortController();
    const task = { controller };
    current = task;
    task.result = request('aiGenerate', data, controller.signal)
      .then(result => { if (task === current) apply(result); })
      .catch(() => { if (task === current) unavailable(); })
      .finally(() => { if (task === current) current = null; });
  }

  // 保存时只短暂等待尚未完成的推荐，模型不可用时沿用编辑器的本地默认值。
  async function finish() {
    if (!current) return;
    const task = current;
    let timer;
    await Promise.race([task.result, new Promise(resolve => { timer = setTimeout(resolve, 1500); })]);
    clearTimeout(timer);
    if (current === task) {
      cancel();
      unavailable();
    }
  }

  return { start, cancel, finish };
}
