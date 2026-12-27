import { $ } from './common.js';

const body = $('#body');
const mirror = $('#writing-mirror');
const ghost = $('#writing-ghost');
const chat = $('#writing-chat');
const prompt = $('#writing-prompt');
const help = $('#writing-help');
const status = $('#writing-status');
const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ J' : 'Ctrl J';

export function clearWriting() {
  chat.hidden = mirror.hidden = true;
  mirror.classList.remove('preview', 'scrollable');
  prompt.value = '';
  prompt.readOnly = false;
  for (const node of [ghost, $('#writing-before'), $('#writing-after'), $('#writing-summary'), $('#writing-error'), status])
    node.textContent = '';
  help.innerHTML = `<kbd>${shortcut}</kbd> AI 写作`;
}

export function showAccepted() {
  help.innerHTML = '<kbd>Esc</kbd> 撤回本次采纳';
  status.textContent = '已采纳。五秒内按 Esc 可以撤回';
}

// 镜像只排版，不写入正文。光标前后分开渲染，长建议也能让后文自然换行。
function layout({ value, start, end }, suggestion) {
  $('#writing-before').textContent = value.slice(0, start);
  ghost.textContent = suggestion;
  $('#writing-after').textContent = value.slice(suggestion ? end : start);
  mirror.hidden = false;
  mirror.scrollTop = body.scrollTop;
}

function positionChat() {
  if (chat.hidden) return;
  const caret = ghost.getBoundingClientRect();
  const area = body.getBoundingClientRect();
  const edge = Math.max(0, area.width - chat.offsetWidth);
  chat.style.left = Math.min(edge, Math.max(0, caret.left - area.left - 42)) + 'px';
  const above = caret.bottom + chat.offsetHeight + 20 > Math.min(innerHeight, area.bottom) &&
    caret.top > Math.max(0, area.top) + chat.offsetHeight + 10;
  const y = above ? caret.top - chat.offsetHeight - 10 : caret.bottom + 10;
  chat.style.top = Math.max(0, Math.min(y - area.top, area.height - chat.offsetHeight)) + 'px';
}

export function isSummary() {
  return /^\/摘要(?:\s|$)/.test(prompt.value.trim());
}

export function describePrompt() {
  const selected = body.selectionStart !== body.selectionEnd;
  const scope = isSummary()
    ? selected ? '摘要 · 发送标题与选区' : '摘要 · 发送标题与全文'
    : selected ? '改写选区 · 含标题与上下文' : '插入光标处 · 含标题与上下文';
  $('#writing-scope').textContent = scope;
  prompt.style.height = 'auto';
  prompt.style.height = prompt.scrollHeight + 'px';
}

export function showPrompt(range, instruction) {
  layout(range, '');
  chat.hidden = prompt.hidden = false;
  $('#writing-summary').hidden = true;
  $('#writing-submit').innerHTML = '<kbd>Enter</kbd> 生成';
  prompt.placeholder = range.start === range.end
    ? '想写什么？留空续写，输入 /摘要 生成摘要'
    : '想怎么改？留空润色，输入 /摘要 提炼选区';
  prompt.value = instruction;
  describePrompt();
  positionChat();
  prompt.focus({ preventScroll: true });
  prompt.select();
  chat.scrollIntoView({ block: 'nearest' });
}

export function showProgress(inline) {
  if (inline) {
    help.textContent = '正在补全…';
    return;
  }
  prompt.readOnly = true;
  $('#writing-error').textContent = '';
  $('#writing-submit').textContent = status.textContent = '正在写作…';
}

export function showError(message) {
  prompt.readOnly = false;
  $('#writing-error').textContent = message;
  $('#writing-submit').innerHTML = '<kbd>Enter</kbd> 重试';
  status.textContent = '';
  prompt.focus({ preventScroll: true });
}

export function preview(range, text, summary) {
  const action = summary ? '设为摘要' : range.start === range.end ? '采纳' : '替换选区';
  help.innerHTML = `<kbd>Tab</kbd> ${action} <kbd>Esc</kbd> 取消`;
  status.textContent = `${text}。按 Tab ${action}，Esc 取消`;
  if (summary) {
    prompt.hidden = true;
    $('#writing-summary').hidden = false;
    $('#writing-summary').textContent = text;
    $('#writing-scope').textContent = '摘要建议';
    $('#writing-submit').innerHTML = '<kbd>Tab</kbd> 设为摘要';
    return;
  }
  chat.hidden = true;
  layout(range, text);
  mirror.classList.add('preview');
  const area = mirror.getBoundingClientRect();
  const first = ghost.getClientRects()[0];
  const last = ghost.getBoundingClientRect();
  // 靠近底部时优先展示完整建议。多屏长文从建议开头开始阅读。
  if (first.top < area.top) mirror.scrollTop += first.top - area.top - 12;
  else if (last.bottom > area.bottom - 12)
    mirror.scrollTop += Math.min(first.top - area.top - 12, last.bottom - area.bottom + 12);
  mirror.classList.toggle('scrollable', mirror.scrollHeight > mirror.clientHeight);
}

new ResizeObserver(positionChat).observe(chat);
new ResizeObserver(() => {
  if (!chat.hidden) positionChat();
  else if (!mirror.hidden) mirror.classList.toggle('scrollable', mirror.scrollHeight > mirror.clientHeight);
}).observe(body);
body.addEventListener('scroll', () => {
  if (chat.hidden) return;
  mirror.scrollTop = body.scrollTop;
  positionChat();
});
