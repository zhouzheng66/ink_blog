import { $ } from './common.js';
import { suggestionTask, suggestionsAvailable } from './ai-suggestion.js';

// 比较相同首尾之间的修改量，避免改几个字就重新生成。短文按比例，长文最多 240 字。
function changed(previous, next) {
  if (previous.title !== next.title) return true;
  const a = previous.body, b = next.body;
  if (a === b) return false;
  const shorter = Math.min(a.length, b.length);
  const longer = Math.max(a.length, b.length);
  let start = 0, end = 0;
  while (start < shorter && a[start] === b[start]) start++;
  while (end < shorter - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return longer - start - end >= Math.min(240, longer * 0.4);
}

export function setupMetadata() {
  const fields = [$('#tags'), $('#summary')];
  const placeholders = fields.map(field => field.placeholder);
  const note = $('#metadata-note');
  const dismissed = new Set();
  let timer, source, message, proposals;
  let attempted = false;
  let composing = false;
  const open = field => !field.value.trim() && !dismissed.has(field);
  const suggestion = field => open(field) ? proposals[field.id] : '';
  const task = suggestionTask(({ tags, summary }) => {
    proposals = { tags: tags.join('，'), summary };
    message = '';
    render();
  }, () => {
    message = '暂无 AI 推荐，仍可正常保存';
    render();
  });

  function render() {
    fields.forEach((field, i) => {
      const value = suggestion(field);
      field.placeholder = value || placeholders[i];
      field.toggleAttribute('data-suggested', !!value);
      $('#' + field.id + '-hint').textContent = value ? 'Tab 采纳 · Esc 忽略' : '';
    });
    if (fields.some(suggestion)) note.textContent = '留空保存时自动采用 AI 推荐';
    else if (!suggestionsAvailable()) note.textContent = '标签和摘要可留空，未填写摘要时会从正文摘取。';
    else if (fields.some(open)) note.textContent = message || 'AI 根据标题和正文开头推荐，留空自动采用';
    else note.textContent = '';
  }

  function cancel() {
    clearTimeout(timer);
    task.cancel();
  }

  function reset() {
    cancel();
    source = null;
    attempted = composing = false;
    proposals = {};
    dismissed.clear();
    message = '';
    render();
  }

  function context() {
    return { title: $('#title').value.trim(), body: $('#body').value.trim().slice(0, 3000) };
  }

  function recommend() {
    clearTimeout(timer);
    if (!suggestionsAvailable()) return;
    const data = context();
    if (composing || !fields.some(open) || !data.title || !data.body || source && !changed(source, data)) return;
    attempted = true;
    source = data;
    proposals = {};
    message = 'AI 正在推荐标签和摘要…';
    render();
    task.start({ action: 'metadata', ...data });
  }

  function onEdit(event) {
    clearTimeout(timer);
    if (event.isComposing || composing) return;
    const data = context();
    if (source && changed(source, data)) {
      task.cancel();
      proposals = {};
      source = null;
      message = '';
      render();
    }
    // 每篇稿件仅主动请求一次。之后只在进入空字段或保存时按需刷新。
    if (!attempted && data.title && fields.some(open) && data.body.replace(/\s/g, '').length >= 80) {
      timer = setTimeout(recommend, 6000);
    }
  }

  for (const input of [$('#title'), $('#body')]) {
    input.addEventListener('compositionstart', () => { composing = true; clearTimeout(timer); });
    input.addEventListener('compositionend', event => { composing = false; onEdit(event); });
    input.addEventListener('input', onEdit);
  }
  for (const field of fields) {
    field.addEventListener('focus', () => { if (open(field)) recommend(); });
    field.addEventListener('input', () => { dismissed.delete(field); render(); });
    field.addEventListener('keydown', event => {
      const value = suggestion(field);
      if (!value || event.isComposing || event.keyCode === 229 ||
          event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.key === 'Tab') {
        event.preventDefault();
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dismissed.add(field);
        render();
      }
    });
  }

  function finish() {
    if (!fields.some(open)) return cancel();
    recommend();
    return task.finish();
  }

  function values() {
    const [tags, summary] = fields.map(field => field.value.trim() || suggestion(field) || '');
    return { tags: tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean), summary };
  }

  function saved() {
    for (const field of fields) {
      if (suggestion(field)) field.value = suggestion(field);
    }
    render();
  }

  return { reset, cancel, finish, values, saved };
}
