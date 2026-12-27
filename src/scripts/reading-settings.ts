const root = document.documentElement;
const settings = document.querySelector<HTMLElement>('.reading-settings')!;
const trigger = settings.querySelector<HTMLButtonElement>('.reading-trigger')!;
const panel = settings.querySelector<HTMLElement>('#reading-panel')!;
const exit = settings.querySelector<HTMLButtonElement>('[data-exit-focus]')!;
const radios = panel.querySelectorAll<HTMLInputElement>('input[type="radio"]');
const storageKey = 'ink-reading';

function applyOptions(save = false) {
  const size = panel.querySelector<HTMLInputElement>('[name="size"]:checked')!.value;
  const font = panel.querySelector<HTMLInputElement>('[name="font"]:checked')!.value;
  root.dataset.readingSize = size;
  root.dataset.readingFont = font;
  if (save) {
    try {
      if (size === 'normal' && font === 'sans') localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify({ size, font }));
    } catch { /* 存储不可用时保留本页设置。 */ }
  }
}

try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
  for (const option of radios) {
    if (saved?.[option.name] === option.value) option.checked = true;
  }
} catch { /* 忽略无效偏好。 */ }
applyOptions();
settings.hidden = false;
panel.addEventListener('change', () => applyOptions(true));
panel.querySelector('[data-reset-reading]')!.addEventListener('click', () => {
  for (const option of radios) option.checked = option.defaultChecked;
  applyOptions(true);
});

function showPanel(open: boolean) {
  panel.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
  if (open) {
    panel.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    panel.querySelector<HTMLInputElement>('input:checked')!.focus({ preventScroll: true });
  }
}
trigger.addEventListener('click', () => showPanel(panel.hidden));
function closeOutside(event: Event) {
  if (!panel.hidden && !settings.contains(event.target as Node)) showPanel(false);
}
document.addEventListener('pointerdown', closeOutside);
document.addEventListener('focusin', closeOutside);

function focusReading(on: boolean) {
  const text = document.querySelector<HTMLElement>('.reader-prose')!;
  const start = text.getBoundingClientRect().top;
  showPanel(false);
  root.toggleAttribute('data-reading-focus', on);
  exit.hidden = !on;
  trigger.hidden = on;
  // 导航和文内目录重新出现时，保留视口中正在阅读的段落。
  if (start < 0) window.scrollBy({ top: text.getBoundingClientRect().top - start, behavior: 'instant' });
  (on ? exit : trigger).focus({ preventScroll: true });
}
panel.querySelector('[data-enter-focus]')!.addEventListener('click', () => focusReading(true));
exit.addEventListener('click', () => focusReading(false));
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
  if (!panel.hidden) {
    showPanel(false);
    trigger.focus({ preventScroll: true });
  } else if (!exit.hidden) {
    focusReading(false);
  }
});

export {};
