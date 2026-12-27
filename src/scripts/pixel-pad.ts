import { cat } from '../lib/pixel-cat.mjs';
import { colors, frameAt, initialPixels } from '../lib/wall.mjs';
import { createBoard } from './wall/board';
import { playback } from './wall/replay';
import { read, save, subscribe, type Entry } from './wall/api';

const pad = document.querySelector<HTMLDialogElement>('#pixel-pad')!;
const get = <T extends HTMLElement = HTMLElement>(selector: string) => pad.querySelector<T>(selector)!;
const composer = get<HTMLButtonElement>('[data-place]');
const name = get<HTMLInputElement>('[data-name]');
const live = get('[data-live]');
const greeting = get('[data-greeting]');
const brush = () => Number(get<HTMLInputElement>('[name=pixel-brush]:checked').value);
const replay = playback(pad, () => { selection = -1; paint(); });
let seed = initialPixels(cat);
let events: Entry[] = [];
let board: ReturnType<typeof createBoard> | undefined;
let frame = frameAt(seed, events);
let selection = -1;
let ready = false, paused = false, posting = false;
let deadline = 0, tick = 0, speakTimer = 0;
let notice = '';
let unsubscribe: (() => void) | undefined;
try { name.value = localStorage.getItem('wall-nick') || ''; } catch {}

function say(text: string) {
  clearTimeout(speakTimer);
  greeting.textContent = text;
  speakTimer = window.setTimeout(() => { greeting.textContent = '在这里，留下你的一格吧！'; }, 3500);
}
function controls() {
  const wait = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const same = selection >= 0 && frame.pixels[selection] === brush();
  composer.disabled = !ready || paused || posting || wait > 0 || selection < 0 || same;
  const label = posting ? '正在落笔…' : !ready ? '等待连接' : paused ? '暂时只读' :
    wait ? wait + ' 秒后再画' : '留下这一格';
  const message = !ready ? '正在连接像素墙，连接后就可以落笔。' : paused ? '博主已暂停落笔，可以回放和下载。' :
    notice || (same ? '这格已经是这个颜色了，换个颜色试试。' :
    selection < 0 ? '选一格，再确认落笔。每 30 秒可画一格。' : '正在预览，确认后所有人都能看到。');
  const caption = get('[data-place] span');
  if (caption.textContent !== label) caption.textContent = label;
  const help = get('[data-help]');
  if (help.textContent !== message) help.textContent = message;
}
function paint() {
  if (!board || !pad.open) return;
  replay.render(events);
  const id = replay.revision ?? events.length;
  frame = frameAt(seed, events, id);
  board.show(frame.pixels, frame.owners, selection, brush());
  const last = events[id - 1];
  if (selection < 0 && last && last.target === null) board.describe(last.index);
  get('[data-count]').textContent = String(events.slice(0, id).filter(row => row.target === null).length);
  get('[data-color]').textContent = colors[brush()][0];
  controls();
}
function disconnected() {
  ready = false;
  live.textContent = '重连中';
  live.dataset.state = 'offline';
  controls();
}

// SSE 只传变化通知，断线重连和多人同时落笔时从本地已有版本补齐。
let syncing = false, requested = false, retry = 0;
async function refresh() {
  requested = true;
  if (syncing) return;
  clearTimeout(retry);
  syncing = true;
  try {
    while (requested) {
      requested = false;
      const data = await read(events.length);
      const oldColor = frame.pixels[selection];
      if (data.seed) { seed = data.seed; events = []; }
      events.push(...data.events);
      deadline = Date.now() + Math.max(0, data.nextAt - data.now);
      ready = true;
      paused = data.paused;
      live.textContent = paused ? '只读' : '实时同步';
      live.dataset.state = paused ? 'paused' : 'ready';
      if (selection >= 0 && oldColor !== frameAt(seed, events).pixels[selection]) {
        notice = '这格刚刚有变化，请重新选择。';
        selection = -1;
      }
      paint();
    }
    if (!unsubscribe) unsubscribe = subscribe(reason => {
      if (reason === 'dot' && !posting) {
        if (pad.open && replay.revision === null) say('又有人来画画啦！');
        if (!pad.open) document.querySelector('.desk')?.dispatchEvent(new Event('desk:pixel'));
      }
      void refresh();
    }, disconnected);
  } catch {
    disconnected();
    if (pad.open) retry = window.setTimeout(refresh, 3500);
  } finally { syncing = false; }
}

composer.onclick = async () => {
  if (composer.disabled || posting) return;
  const index = selection;
  const nick = name.value.trim();
  const mark = { index, nick, color: brush(), previous: frame.pixels[index] };
  posting = true;
  controls();
  try {
    const { id } = await save(mark);
    selection = -1;
    notice = '已保存到共创墙。第 ' + id + ' 次变化已记入回放。';
    say('收到！又多了一点颜色。');
    try { localStorage.setItem('wall-nick', nick); } catch {}
  } catch (e) {
    notice = e instanceof Error ? e.message : '没有保存成功，请重试。';
  } finally {
    await refresh();
    posting = false;
    paint();
  }
};
pad.querySelectorAll<HTMLInputElement>('[name=pixel-brush]').forEach(input => {
  input.onchange = () => { notice = ''; paint(); };
});
function openWall() {
  if (pad.open) return;
  board ??= createBoard(pad, i => {
    if (replay.revision !== null || posting) { board!.describe(i); return; }
    selection = i;
    notice = '';
    paint();
  });
  notice = '';
  pad.showModal();
  get('#pixel-title').focus({ preventScroll: true });
  pad.scrollTop = 0;
  paint();
  void refresh();
  tick = window.setInterval(controls, 250);
}
get('[data-close]').onclick = () => pad.close();
pad.onclick = event => {
  if (event.target !== pad) return;
  const { left, top, right, bottom } = pad.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) pad.close();
};
pad.onclose = () => {
  clearInterval(tick);
  clearTimeout(retry);
  replay.reset();
  if (location.hash === '#pixel-wall') history.replaceState(history.state, '', location.pathname + location.search);
};
for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-pixel-open]')) {
  button.hidden = false;
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', pad.id);
  button.addEventListener('click', openWall);
}
window.addEventListener('pagehide', () => { unsubscribe?.(); unsubscribe = undefined; });
window.addEventListener('pageshow', e => { if (e.persisted) void refresh(); });
window.addEventListener('hashchange', () => { if (location.hash === '#pixel-wall') openWall(); });
if (location.hash === '#pixel-wall') openWall();
else if (location.hostname === '127.0.0.1') void refresh();
