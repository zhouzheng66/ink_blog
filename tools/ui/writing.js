import { $, dialog, request, toast } from './common.js';
import { inlinePolicy } from './inline-policy.js';
import { configureSuggestions } from './ai-suggestion.js';
import {
  clearWriting, describePrompt, isSummary, preview, showAccepted, showError, showProgress, showPrompt,
} from './writing-view.js';

const body = $('#body');
const title = $('#title');
const prompt = $('#writing-prompt');
const editor = $('#editor');
let enabled = false;
let composing = false;
let accepting = false;
let session;
const policy = inlinePolicy();

export function resetWriting() {
  cancelWriting();
  composing = false;
  policy.reset(body.value);
}

function configure(config) {
  configureSuggestions(config);
  enabled = config.inlineEnabled === true;
  policy.baseline(body.value);
  if (session?.action === 'inline' || session?.timer) cancelWriting();
}

export function cancelWriting() {
  if (!session) return;
  const pending = session.timer;
  clearTimeout(pending);
  clearTimeout(session.expiry);
  session.controller.abort();
  session = null;
  if (!pending) clearWriting();
}

// 一次建议只绑定一篇稿件的一个光标位置。即使服务商忽略取消，也不能复用旧结果。
function begin() {
  cancelWriting();
  session = {
    value: body.value, start: body.selectionStart, end: body.selectionEnd,
    title: title.value, controller: new AbortController(),
  };
  return session;
}

function current(draft) {
  return draft === session && !editor.hidden && !editor.inert && !dialog.open &&
    draft.value === body.value && draft.title === title.value &&
    draft.start === body.selectionStart && draft.end === body.selectionEnd;
}

function payload(draft, action) {
  const { title, value, start, end } = draft;
  const selection = value.slice(start, end);
  if (action === 'summary') {
    return { action, title, body: selection || value, prompt: prompt.value.trim().slice(3).trim() };
  }
  const inline = action === 'inline';
  const context = {
    action, title, before: value.slice(Math.max(0, start - (inline ? 480 : 3000)), start),
    after: value.slice(end, end + (inline ? 80 : 1000)),
  };
  return inline ? context : { ...context, selection, prompt: prompt.value.trim() };
}

async function generate(draft, action) {
  if (!current(draft)) return;
  const inline = action === 'inline';
  const data = payload(draft, action);
  if (inline && (!enabled || document.hidden || document.activeElement !== body || !policy.allow(draft, data)))
    return cancelWriting();
  draft.timer = null;
  draft.action = action;
  showProgress(inline);
  try {
    const { text } = await request('aiGenerate', data, draft.controller.signal);
    if (!current(draft)) return;
    if (!text?.trim()) {
      if (inline) return cancelWriting();
      throw Error('没有可用的建议，请调整要求后重试');
    }
    draft.text = text;
    body.focus({ preventScroll: true });
    preview(draft, text, action === 'summary');
  } catch (error) {
    if (!current(draft)) return;
    if (!inline) return showError(error.message);
    policy.pause();
    cancelWriting();
    toast('行内补全已暂停 1 分钟。' + error.message);
  }
}

function schedule(event) {
  cancelWriting();
  if (composing || event.isComposing) return;
  if (!enabled || accepting || document.activeElement !== body || body.selectionStart !== body.selectionEnd)
    return policy.baseline(body.value);
  const type = event.type === 'compositionend' ? 'insertFromComposition' : event.inputType || '';
  const delay = policy.delay(body.value, body.selectionStart, type);
  if (!delay) return;
  const draft = begin();
  draft.timer = setTimeout(() => generate(draft, 'inline'), delay);
}

function replace(start, end, text) {
  // 优先走浏览器的编辑命令，使采纳进入原生撤销历史。
  accepting = true;
  try {
    body.setSelectionRange(start, end);
    if (!document.execCommand?.(text ? 'insertText' : 'delete', false, text)) {
      body.setRangeText(text, start, end, 'end');
      body.dispatchEvent(new Event('input', { bubbles: true }));
    }
  } finally {
    accepting = false;
    policy.baseline(body.value);
  }
}

function accept() {
  const { action, start, end, text, value } = session;
  cancelWriting();
  if (action === 'summary') {
    $('#summary').value = text;
    $('#summary').dispatchEvent(new Event('input', { bubbles: true }));
    toast('摘要已更新');
    return;
  }
  replace(start, end, text);
  // WebKit 可能将连续输入和采纳合并为一次撤销。短暂保留单独撤回这次采纳的机会。
  if (body.value === value || body.value !== value.slice(0, start) + text + value.slice(end)) return;
  const accepted = begin();
  accepted.undo = () => {
    replace(start, start + text.length, value.slice(start, end));
    body.setSelectionRange(start, end);
  };
  accepted.expiry = setTimeout(cancelWriting, 5000);
  showAccepted();
}

function onKey(event) {
  if (event.isComposing || composing || event.keyCode === 229 || dialog.open || editor.inert) return;
  const { key, metaKey, ctrlKey, altKey, shiftKey, target } = event;
  if ((metaKey || ctrlKey) && !altKey && !shiftKey && key.toLowerCase() === 'j') {
    if (target !== body && target !== title && target !== prompt) return;
    event.preventDefault();
    const previous = prompt.value;
    if (target !== prompt) showPrompt(begin(), previous);
    return;
  }
  if (!session || target !== body && target !== prompt) return;
  if (key === 'Escape') {
    if (session.action === 'inline') policy.pause();
    const undo = current(session) && session.undo;
    if (session.action || undo || target === prompt) {
      event.preventDefault();
      event.stopPropagation();
    }
    cancelWriting();
    body.focus({ preventScroll: true });
    if (undo) undo();
    return;
  }
  if (metaKey || ctrlKey || altKey || shiftKey) return;
  if (key === 'Enter' && target === prompt) {
    event.preventDefault();
    if (!prompt.readOnly) generate(session, isSummary() ? 'summary' : 'compose');
  } else if (key === 'Tab' && session.text && current(session)) {
    event.preventDefault();
    accept();
  }
}

export function setupWriting() {
  clearWriting();
  request('aiSettings').then(configure).catch(() => { /* 未配置时保留普通写作 */ });
  window.addEventListener('inkaisettings', event => configure(event.detail));
  editor.addEventListener('keydown', onKey);
  body.addEventListener('input', schedule);
  body.addEventListener('compositionstart', () => { composing = true; cancelWriting(); });
  body.addEventListener('compositionend', event => { composing = false; schedule(event); });
  prompt.addEventListener('input', event => {
    event.stopPropagation(); // 写作要求不属于文章，不能触发未保存提示。
    describePrompt();
  });
  const moved = () => { if (session && !current(session)) cancelWriting(); };
  document.addEventListener('selectionchange', moved);
  body.addEventListener('selectionchange', moved);
  editor.addEventListener('focusout', event => {
    if (event.relatedTarget !== prompt && event.relatedTarget !== body) cancelWriting();
  });
  body.addEventListener('pointerdown', cancelWriting);
  $('#writing-mirror').addEventListener('mousedown', event => {
    if (event.offsetX >= event.currentTarget.clientWidth) return;
    event.preventDefault();
    cancelWriting();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelWriting(); });
}
