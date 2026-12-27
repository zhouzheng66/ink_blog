const section = document.querySelector<HTMLElement>('#articles')!;
const group = section.querySelector<HTMLElement>('.story-grid')!;
const articles = Array.from(group.querySelectorAll<HTMLElement>('.story'), node => ({
  node, tags: JSON.parse(node.dataset.tags!) as string[],
}));
const topics = section.querySelectorAll<HTMLButtonElement>('button[data-topic]');
const views = section.querySelectorAll<HTMLButtonElement>('button[data-view]');
const footer = section.querySelector<HTMLElement>('.story-foot')!;
const more = section.querySelector<HTMLButtonElement>('[data-expand]')!;
const readout = section.querySelector<HTMLElement>('.readout')!;
let view = 'grid';
let filter = '';
let expanded = false;
try {
  if (localStorage.getItem('ink-layout') === 'list') view = 'list';
} catch {}

function render(announce = true) {
  let count = 0;
  const limit = view === 'grid' && !expanded ? 3 : Infinity;
  for (const { node, tags } of articles) {
    const match = !filter || tags.includes(filter);
    if (match) count++;
    node.hidden = !match || count > limit;
  }
  for (const button of topics) button.setAttribute('aria-pressed', String(filter === button.dataset.topic));
  for (const button of views) button.setAttribute('aria-pressed', String(view === button.dataset.view));
  group.dataset.layout = view;
  more.textContent = expanded ? '收起文章 ↑' : '展开更多文章 ↓';
  more.setAttribute('aria-expanded', String(expanded));
  footer.hidden = count <= 3 || view === 'list';
  if (announce) readout.textContent = (filter || '全部') + '，显示 ' + Math.min(count, limit) + ' 篇文章';
}
for (const button of topics) {
  button.parentElement!.hidden = false;
  button.onclick = () => { filter = button.dataset.topic!; expanded = false; render(); };
}
for (const button of views) {
  button.parentElement!.hidden = false;
  button.onclick = () => {
    view = button.dataset.view!;
    try { localStorage.setItem('ink-layout', view); } catch {}
    render();
  };
}
more.onclick = () => {
  expanded = !expanded;
  render();
  if (!expanded) section.scrollIntoView({ block:'start' });
};
render(false);
