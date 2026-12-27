import { request } from './common.js';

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
