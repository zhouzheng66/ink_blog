import { width, height, colors } from '../../lib/wall.mjs';
import type { Entry } from './api';

const coords = (i: number) => (i % width + 1) + ', ' + (Math.floor(i / width) + 1);
const date = new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

export function createBoard(root: HTMLDialogElement, select: (index: number) => void) {
  const grid = root.querySelector<HTMLElement>('.pw-grid')!;
  const point = root.querySelector<HTMLElement>('[data-point]')!;
  const author = root.querySelector<HTMLElement>('[data-author]')!;
  const cells: HTMLElement[] = [];
  let cursor = 0;
  let chosen = -1;
  let pixels: number[] = [];
  let owners = new Map<number, Entry>();

  function describe(i: number) {
    const event = owners.get(i);
    point.textContent = i < 0 ? 'X · Y' : coords(i);
    author.textContent = i < 0 ? '移动鼠标或点选格子，查看落笔人' :
      event ? event.nick + ' · ' + date.format(event.at) : '初始插画 · 还没有人画过这格';
  }
  function focus(i: number) {
    cells[cursor].tabIndex = -1;
    cursor = i;
    cells[i].tabIndex = 0;
    cells[i].focus({ preventScroll: true });
    describe(i);
  }
  for (let y = 0; y < height; y++) {
    const row = document.createElement('div');
    row.setAttribute('role', 'row');
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const cell = document.createElement('div');
      cell.setAttribute('role', 'gridcell');
      cell.tabIndex = i === 0 ? 0 : -1;
      cell.onpointerenter = () => describe(i);
      cell.onclick = () => { focus(i); select(i); };
      row.append(cell);
      cells.push(cell);
    }
    grid.append(row);
  }
  grid.onpointerleave = () => describe(chosen);
  grid.onkeydown = event => {
    const directions: Record<string,number> = { ArrowLeft: cursor % width ? -1 : 0,
      ArrowRight: cursor % width === width - 1 ? 0 : 1, ArrowUp: -width, ArrowDown: width };
    if (event.key === 'Enter' || event.key === ' ') select(cursor);
    else if (Object.hasOwn(directions, event.key)) {
      const i = cursor + directions[event.key];
      if (cells[i]) {
        focus(i);
        cells[i].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      }
    } else return;
    event.preventDefault();
  };
  const zoom = root.querySelector<HTMLButtonElement>('[data-zoom]')!;
  zoom.onclick = () => {
    const active = grid.toggleAttribute('data-zoomed');
    zoom.title = active ? '缩小画布' : '放大画布';
    zoom.setAttribute('aria-label', zoom.title);
    zoom.setAttribute('aria-pressed', String(active));
    if (active && chosen >= 0) cells[chosen].scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' });
  };
  function show(next: number[], by: Map<number, Entry>, selected: number, brush: number) {
    owners = by;
    pixels = next;
    chosen = selected;
    cells.forEach((cell, i) => {
      const selected = i === chosen;
      const color = selected ? brush : pixels[i];
      const owner = owners.get(i)?.id ?? 0;
      const tag = [color,owner,selected].join('/');
      if (tag === cell.dataset.value) return;
      cell.dataset.value = tag;
      cell.style.backgroundColor = colors[color][1];
      cell.setAttribute('aria-selected', String(selected));
      cell.setAttribute('aria-label', [coords(i), colors[color][0], owners.get(i)?.nick || '初始插画'].join(' '));
    });
    describe(chosen);
  }
  root.querySelector<HTMLButtonElement>('[data-save]')!.onclick = () => {
    const image = document.createElement('canvas');
    image.width = width * 24; image.height = height * 24;
    const ctx = image.getContext('2d')!;
    pixels.forEach((pixel, i) => {
      ctx.fillStyle = colors[pixel][1];
      ctx.fillRect((i % width) * 24, Math.floor(i / width) * 24, 24, 24);
    });
    const link = document.createElement('a');
    link.download = 'zhou-pixel-wall.png';
    link.href = image.toDataURL();
    link.click();
  };
  return { show, describe };
}
