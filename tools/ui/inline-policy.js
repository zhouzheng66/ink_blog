// 自动续写只在正文行尾触发，跳过 Markdown 标题、围栏代码和正在输入的网址。
function prose(value, caret) {
  if (caret < value.length && value[caret] !== '\n') return false;
  const before = value.slice(0, caret);
  const line = before.slice(before.lastIndexOf('\n') + 1);
  if (/^\s*(?:#{1,6}\s|```|~~~|!\[)|https?:\/\/\S+$/i.test(line)) return false;
  let fence;
  for (const [, marker] of before.matchAll(/^ {0,3}(`{3,}|~{3,})/gm)) {
    if (!fence) fence = marker;
    else if (marker.startsWith(fence)) fence = null;
  }
  return !fence;
}

export function inlinePolicy() {
  let length = 0;
  let written = 0;
  let nextAllowed = 0;
  const recent = [];

  function baseline(value) {
    length = value.length;
    written = 0;
  }

  function reset(value) {
    baseline(value);
    recent.length = 0;
    nextAllowed = 0;
  }

  function delay(value, caret, inputType) {
    const added = value.length - length;
    length = value.length;
    if (inputType.startsWith('delete')) {
      written = Math.max(0, written + Math.min(added, 0));
      return 0;
    }
    if (!['insertText', 'insertCompositionText', 'insertFromComposition', 'insertLineBreak', 'insertParagraph'].includes(inputType)) {
      written = 0;
      return 0;
    }
    // 以实际增加的文字为准，避免把输入法的组词和上屏事件重复计数。
    if (added > 0) {
      const inserted = value.slice(Math.max(0, caret - added), caret);
      written += inserted.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
    }
    if (written < 12 || Date.now() < nextAllowed) return 0;
    if (/[，。！？、：；…,.!?:;\n]/.test(value[caret - 1])) return 2500;
    return written >= 24 ? 4000 : 0;
  }

  function allow({ value, start }, payload) {
    if (Date.now() < nextAllowed || !prose(value, start)) return false;
    const key = JSON.stringify(payload);
    if (recent.includes(key)) return false;
    recent.push(key);
    if (recent.length > 8) recent.shift();
    // 已经发出的请求即使被取消也可能计费，间隔从发出时开始计算。
    written = 0;
    nextAllowed = Date.now() + 20000;
    return true;
  }

  function pause() {
    nextAllowed = Date.now() + 60000;
  }

  return { baseline, reset, delay, allow, pause };
}
