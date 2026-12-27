// 网址是唯一筛选状态。文章与年份始终由服务端生成，恢复历史时保留原有节点。
const buttons = document.querySelectorAll<HTMLButtonElement>('.archive-tags [data-tag]');
const toggle = document.querySelector<HTMLButtonElement>('[data-tag-toggle]');
const reset = document.querySelector<HTMLAnchorElement>('[data-tag-reset]');
const message = document.querySelector<HTMLElement>('.archive-status');
const years = Array.from(document.querySelectorAll<HTMLElement>('.archive-year'), (section) => ({
  section,
  count: section.querySelector('h2 span')!,
  items: Array.from(section.querySelectorAll('li'), (row) => ({
    row, tags: JSON.parse(row.dataset.tags!) as string[],
  })),
}));

function applyFilter() {
  if (!message || !reset) return;
  const tag = new URL(location.href).searchParams.get('tag') || '';
  const expanded = toggle?.getAttribute('aria-expanded') === 'true';
  for (const button of buttons) {
    const selected = button.dataset.tag === tag;
    button.setAttribute('aria-pressed', String(selected));
    button.hidden = !expanded && !selected && button.hasAttribute('data-extra');
  }
  let total = 0;
  for (const { section, count, items } of years) {
    let matches = 0;
    for (const { row, tags } of items) {
      row.hidden = !!tag && !tags.includes(tag);
      if (!row.hidden) matches++;
    }
    section.hidden = !matches;
    count.textContent = matches + ' 篇';
    total += matches;
  }
  reset.hidden = !!total;
  message.textContent = !tag ? '' : total ? tag + ' · ' + total + ' 篇' : '没有找到该标签下的文章';
}

for (const button of buttons) {
  button.disabled = false;
  button.addEventListener('click', () => {
    const url = new URL(location.href);
    const tag = button.dataset.tag;
    if (tag) url.searchParams.set('tag', tag);
    else url.searchParams.delete('tag');
    if (url.href !== location.href) history.pushState(null, '', url);
    applyFilter();
  });
}
if (toggle) {
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    const expanded = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.querySelector('span')!.textContent = expanded ? '收起标签' : '更多标签';
    applyFilter();
  });
}
window.addEventListener('popstate', applyFilter);
applyFilter();
export {};
