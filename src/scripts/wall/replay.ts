import { colors } from '../../lib/wall.mjs';
import type { Entry } from './api';

export function playback(root: HTMLDialogElement, repaint: () => void) {
  const find = <T extends HTMLElement = HTMLElement>(key: string) => root.querySelector<T>(key)!;
  const change = find<HTMLButtonElement>('[data-history]');
  const play = find<HTMLButtonElement>('[data-play]');
  const range = find<HTMLInputElement>('.pw-replay input');
  const list = find('[data-entries]');
  let revision: number | null = null;
  let timer = 0;

  function stop() {
    window.clearInterval(timer);
    timer = 0;
    play.setAttribute('aria-pressed', 'false');
    play.setAttribute('aria-label', '播放历史');
  }
  function jump(id: number) {
    stop();
    revision = id;
    repaint();
  }
  function mode(enabled: boolean) {
    stop();
    revision = enabled ? 0 : null;
    find('.pw-replay').hidden = !enabled;
    find('.pw-log').hidden = !enabled;
    find('.pw-compose').hidden = enabled;
    change.setAttribute('aria-pressed', String(enabled));
    find('[data-history] span').textContent = enabled ? '退出回放' : '回放';
    repaint();
  }
  play.onclick = () => {
    if (timer) return stop();
    const last = Number(range.max);
    if (revision === last) jump(0);
    play.setAttribute('aria-pressed', 'true');
    play.setAttribute('aria-label', '暂停回放');
    timer = window.setInterval(() => {
      revision = Math.min(last, (revision ?? 0) + 1);
      if (revision >= last) stop();
      repaint();
    }, Math.max(110, Math.min(660, 30000 / last)));
  };
  range.oninput = () => jump(Number(range.value));
  change.onclick = () => mode(revision === null);
  find('[data-return]').onclick = () => mode(false);

  function render(events: Entry[]) {
    if (revision === null) return;
    const total = events.length;
    revision = Math.min(revision, total);
    range.max = String(total);
    range.value = String(revision);
    range.disabled = play.disabled = !total;
    find('[data-step]').textContent = revision + ' / ' + total;
    const entry = events[revision - 1];
    find('[data-history-info]').textContent = entry ? new Date(entry.at).toLocaleString('zh-CN') :
      total ? '从初始插画开始，播放每次变化。' : '这是初始插画。第一笔会开启回放。';
    list.replaceChildren();
    const start = Math.max(0, Math.min(revision - 2, total - 5));
    for (const row of events.slice(start, start + 5)) {
      const item = document.createElement('button');
      item.setAttribute('aria-current', String(row.id === revision));
      const swatch = document.createElement('i');
      swatch.style.backgroundColor = row.target != null ? 'var(--soft)' : colors[row.color][1];
      const text = document.createElement('span');
      text.textContent = row.target != null ? '恢复到 #' + row.target : row.nick;
      const version = document.createElement('small');
      version.textContent = '#' + row.id;
      item.append(swatch, text, version);
      item.onclick = () => jump(row.id);
      list.append(item);
    }
  }
  return { render, get revision() { return revision; }, reset: () => mode(false) };
}
