import { $, modal } from './common.js';
import { suggestionTask, suggestionsAvailable } from './ai-suggestion.js';

export function setupSlug(update) {
  const title = $('#title');
  const field = $('#slug');
  const status = $('#slug-status');
  let manual = false;
  let composing = false;
  let timer;
  const task = suggestionTask(({ text }) => {
    if (manual || field.readOnly || field.value) return;
    field.value = text;
    status.textContent = 'AI 生成，可修改';
    update();
  }, () => { status.textContent = '暂用自动编号'; });

  $('#slug-help').onclick = () => modal('网址短名是什么？', `
    <div class="slug-guide">
      <p>短名用来在网址中标识这篇文章。例如《Go 语言并发入门》的链接里，蓝色部分就是短名。</p>
      <code>/posts/<strong>go-concurrency</strong>/</code>
      <p>默认使用自动编号。配置模型后，输入标题停顿 1.5 秒，AI 会自动生成英文短名。只发送标题，调用可能计费。生成失败时使用自动编号。</p>
      <p>也可以用小写英文字母、数字和连字符手动填写。手动修改后，AI 会保留你的输入，直到你清空短名。</p>
      <p>首次保存后短名固定，改标题不会改变文章链接。</p>
    </div>
    <footer><button data-close>知道了</button></footer>`);

  function cancel() {
    clearTimeout(timer);
    timer = null;
    task.cancel();
  }

  function reset() {
    cancel();
    manual = composing = false;
    status.textContent = field.readOnly ? '已固定' : '可手动修改';
  }

  function generate() {
    clearTimeout(timer);
    timer = null;
    if (!suggestionsAvailable()) {
      status.textContent = '使用自动编号';
      return;
    }
    status.textContent = 'AI 生成中…';
    task.start({ action: 'slug', title: title.value.trim() });
  }

  function schedule() {
    cancel();
    if (manual || field.readOnly || composing) return;
    field.value = '';
    const value = title.value.trim();
    if (value && !suggestionsAvailable()) {
      status.textContent = '使用自动编号';
      return;
    }
    status.textContent = value ? '根据标题生成' : '可手动修改';
    if (!value) return;
    timer = setTimeout(generate, 1500);
  }

  title.addEventListener('compositionstart', () => { composing = true; cancel(); });
  title.addEventListener('compositionend', () => { composing = false; schedule(); update(); });
  title.addEventListener('input', schedule);
  field.addEventListener('input', () => {
    manual = field.value !== '';
    if (manual) status.textContent = '手动填写';
    schedule();
  });

  function finish() {
    if (timer) generate();
    return task.finish();
  }

  return { reset, cancel, finish };
}
