export const $ = (selector) => document.querySelector(selector);
export const all = (selector) => [...document.querySelectorAll(selector)];
export function imageBytes(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(Error('无法读取图片，请重新选择'));
    reader.readAsDataURL(file);
  });
}
export function escape(value) {
  const el = document.createElement('span');
  el.textContent = String(value);
  return el.innerHTML.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
export async function request(method, data = {}, signal) {
  const headers = { 'Content-Type': 'application/json', 'X-Ink': 'studio' };
  if (['aiGenerate', 'create', 'save'].includes(method)) {
    const id = $('#editor')?.dataset.articleId;
    if (id) headers['X-Ink-Article'] = id;
  }
  const res = await fetch('/api/' + method, {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
    keepalive: method === 'setupProgress',
    signal,
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
export const icons = {
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  portfolio: 'M3 7h18v13H3zM8 7V4h8v3M3 12q9 4 18 0M12 13v3',
  folder: 'M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20',
  sort: 'M3 6h11M3 11h8M3 16h5M17 5v15m-4-4 4 4 4-4',
  compact: 'M4 5h16M4 10h16M4 15h16M4 20h16',
  comfortable: 'M4 4h16M4 8h9M4 15h16M4 19h9',
  chevron: 'm9 5 7 7-7 7',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm6 4v3',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c-5.5 5.3-5.5 14.7 0 20 5.5-5.3 5.5-14.7 0-20Z',
  plus: 'M12 4v16M4 12h16',
  back: 'M20 12H4m7-7-7 7 7 7',
  arrow: 'M5 19 19 5H6m13 0v13',
  server: 'M5 3h14q2 0 2 2v4q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM5 13h14q2 0 2 2v4q0 2-2 2H5q-2 0-2-2v-4q0-2 2-2ZM7 7h.2M7 17h.2',
  history: 'M3 11a9 9 0 1 1 2 7M3 4v7h6m3-4v5l3 2',
  validate: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12l3 3 5-6',
  send: 'M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3',
  search: 'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  edit: 'm16 4 4 4M4 20l5-1L21 7a3 3 0 0 0-4-4L5 15 4 20ZM14 20h7',
  eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  quote: 'M5 13H3V5h7v7q0 6-6 7M16 13h-2V5h7v7q0 6-6 7',
  link: 'M10 8l4-4a4.4 4.4 0 0 1 6 6l-4 4M14 16l-4 4a4.4 4.4 0 0 1-6-6l4-4M8 16l8-8',
  code: 'm7 6-5 6 5 6M17 6l5 6-5 6M14 4l-4 16',
  picture: 'M3 3h18v18H3zM3 17l6-6 5 5 3-3 4 4M16 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  close: 'M6 6l12 12m0-12L6 18',
  doc: 'M5 2h9l5 5v15H5V2Zm9 0v6h5M9 12h6m-6 4h5',
};
export const icon = (name) =>
  '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[name] +
  '"/></svg>';
all('i[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
let timer;
export function toast(text) {
  clearTimeout(timer);
  $('#feedback').textContent = text;
  $('#feedback').hidden = false;
  timer = setTimeout(() => ($('#feedback').hidden = true), 3600);
}
export const dialog = $('#dialog');
export function modal(title, html, wait = false) {
  dialog.innerHTML =
    '<header><h2 id="dialog-title">' +
    escape(title) +
    '</h2>' +
    (wait ? '' : '<button class="quiet" data-close aria-label="关闭">' + icon('close') + '</button>') +
    '</header>' +
    html;
  dialog.oncancel = (e) => {
    if (wait) e.preventDefault();
  };
  all('[data-close]').forEach((el) => (el.onclick = () => dialog.close()));
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
export function problem(e) {
  modal(
    '操作没有完成',
    '<p class="problem">' + escape(e.message) + '</p><footer><button data-close>知道了</button></footer>',
  );
}
export const formatDate = (stamp) =>
  stamp ? new Date(stamp).toLocaleDateString('sv-SE').replaceAll('-', '.') : '未设置';
