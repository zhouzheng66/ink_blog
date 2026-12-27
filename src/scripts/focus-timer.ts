type Session = { minutes: number } & ({ deadline: number } | { paused: number });
const key = 'ink-focus-timer';
const minute = 60_000;
const panel = document.querySelector<HTMLDialogElement>('#focus-timer')!;
const chip = document.querySelector<HTMLButtonElement>('#focus-chip')!;
const notice = document.querySelector<HTMLElement>('#focus-notice')!;
const form = panel.querySelector('form')!;
const options = form.querySelector('fieldset')!;
const custom = options.querySelector('input')!;
const presets = Array.from(options.querySelectorAll('button'));
const toggle = form.querySelector<HTMLButtonElement>('[type=submit]')!;
const clock = form.querySelector<HTMLElement>('.ft-time')!;
const arc = form.querySelector<SVGCircleElement>('.ft-arc')!;
const label = form.querySelector<HTMLElement>('.ft-state')!;
const hint = form.querySelector<HTMLElement>('.ft-hint')!;

let session: Session | null = null;
let minutes = 25;
let wakeup = 0;
let localOnly = false;

function valid(value: number) {
  return Number.isInteger(value) && value >= Number(custom.min) && value <= Number(custom.max);
}

// 保存截止时间，切换文章或电脑休眠都不会让倒计时慢下来。
function remaining() {
  if (!session) return minutes * minute;
  if ('paused' in session) return session.paused;
  return Math.min(minutes * minute, Math.max(0, session.deadline - Date.now()));
}

function render() {
  clearTimeout(wakeup);
  const left = remaining();
  const seconds = Math.ceil(left / 1000);
  const text = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
  const mode = !session ? 'idle' : !left ? 'done' : 'paused' in session ? 'paused' : 'running';
  clock.textContent = text;
  arc.style.strokeDashoffset = String(100 * (1 - left / (minutes * minute)));
  const state = { idle: '准备开始', running: '专注中', paused: '已暂停', done: '时间到，休息一下' }[mode];
  if (label.textContent !== state) label.textContent = state;
  panel.dataset.state = chip.dataset.state = mode;
  toggle.textContent = { idle: '开始专注', running: '暂停', paused: '继续', done: '再来一次' }[mode];
  options.disabled = mode === 'running' || mode === 'paused';
  for (const preset of presets) {
    preset.setAttribute('aria-pressed', String(!custom.value && Number(preset.dataset.minutes) === minutes));
  }
  chip.hidden = !session;
  chip.querySelector('span')!.textContent = mode === 'done' ? '时间到' : text;
  chip.setAttribute('aria-label', '打开专注计时，' + state + '，剩余 ' + text);
  notice.textContent = mode === 'done' && !panel.open ? state : '';
  hint.textContent = localOnly ? '浏览器未能保存进度，计时仅在本页有效。'
    : mode === 'done' ? '这一轮已完成。站起来，喝口水吧。'
    : mode === 'paused' ? '计时已暂停。重置后可更换时长。'
    : '静音计时，关闭面板后仍会继续。';
  if (mode === 'running' && !document.hidden) wakeup = window.setTimeout(render, left % 1000 || 1000);
}

// 只在开始、暂停、继续和结束时写入。禁用存储时仍可在当前页使用。
function save(next: Session | null) {
  session = next;
  try {
    if (next) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
  } catch { localOnly = true; }
  render();
}

function restore() {
  if (localOnly) return render();
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    session = null;
    if (valid(saved?.minutes)) {
      const duration = saved.minutes * minute;
      if (Number.isSafeInteger(saved.deadline) && saved.deadline > 0 && saved.deadline <= Date.now() + duration) {
        session = { minutes: saved.minutes, deadline: saved.deadline };
      } else if (Number.isSafeInteger(saved.paused) && saved.paused > 0 && saved.paused <= duration) {
        session = { minutes: saved.minutes, paused: saved.paused };
      }
    }
    if (session) {
      minutes = session.minutes;
      custom.value = presets.some(btn => Number(btn.dataset.minutes) === minutes) ? '' : String(minutes);
    }
  } catch (error) {
    if (error instanceof SyntaxError) session = null;
    else localOnly = true;
  }
  render();
}

function openTimer(event: Event) {
  if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
  render();
  panel.showModal();
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-focus-open]')) {
  button.hidden = false;
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', panel.id);
  button.addEventListener('click', openTimer);
}
chip.addEventListener('click', openTimer);
panel.querySelector<HTMLButtonElement>('[data-dismiss]')!.onclick = () => panel.close();
panel.onclick = event => {
  if (event.target !== panel) return;
  const { left, top, right, bottom } = panel.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) panel.close();
};
panel.onclose = () => {
  if (!remaining()) save(null);
};

for (const preset of presets) {
  preset.onclick = () => {
    minutes = Number(preset.dataset.minutes);
    custom.value = '';
    if (session) save(null);
    else render();
  };
}
custom.oninput = () => {
  minutes = valid(custom.valueAsNumber) ? custom.valueAsNumber : 25;
  if (session) save(null);
  else render();
};
form.onsubmit = event => {
  event.preventDefault();
  const left = remaining();
  if (session && 'deadline' in session && left) save({ minutes, paused: left });
  else save({ minutes, deadline: Date.now() + (left || minutes * minute) });
};
form.querySelector<HTMLButtonElement>('[data-reset]')!.onclick = () => {
  if (!custom.validity.valid) custom.value = '';
  save(null);
};

window.addEventListener('storage', event => {
  if (event.key === key || event.key === null) restore();
});
window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
document.addEventListener('visibilitychange', render);
restore();

export {};
