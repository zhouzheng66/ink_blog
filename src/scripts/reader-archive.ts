// URL 保留当前分类和标签。只隐藏原有文章节点，保留收藏状态和阅读位置。
const group = document.querySelector<HTMLElement>('.archive-categories');
const categories = document.querySelectorAll<HTMLButtonElement>('.archive-categories [data-category]');
const buttons = document.querySelectorAll<HTMLButtonElement>('.archive-tags [data-tag]');
const toggle = document.querySelector<HTMLButtonElement>('[data-tag-toggle]');
const reset = document.querySelector<HTMLAnchorElement>('[data-tag-reset]');
const message = document.querySelector<HTMLElement>('.archive-status');
const series = document.querySelector<HTMLElement>('[data-series]');
const years = Array.from(document.querySelectorAll<HTMLElement>('section.archive-year'), (section) => ({
  section,
  list: section.querySelector('ul')!,
  count: section.querySelector('h2 span')!,
  items: Array.from(section.querySelectorAll('li'), (row) => ({
    row, tags: JSON.parse(row.dataset.tags!) as string[],
  })),
}));

function showTags(counts: Map<string, number>, tag: string) {
  const expanded = toggle?.getAttribute('aria-expanded') === 'true';
  const popular = [...counts.keys()].sort((a, b) =>
    counts.get(b)! - counts.get(a)! || a.localeCompare(b, 'zh-Hans-CN')).slice(0, 8);
  for (const button of buttons) {
    const name = button.dataset.tag!;
    const selected = name === tag;
    button.setAttribute('aria-pressed', String(selected));
    if (!name) continue;
    button.hidden = !selected && (!counts.has(name) || (!expanded && !popular.includes(name)));
    button.querySelector('small')!.textContent = String(counts.get(name) || 0);
  }
  if (toggle) toggle.hidden = counts.size <= 8;
}

function applyFilter() {
  if (!message || !reset || !series) return;
  const params = new URL(location.href).searchParams;
  const category = params.get('category') || '';
  const tag = params.get('tag') || '';
  for (const button of categories) {
    button.setAttribute('aria-pressed', String(button.dataset.category === category));
  }
  const counts = new Map<string, number>();
  const visible: HTMLLIElement[] = [];
  for (const { section, list, count, items } of years) {
    if (!series.hidden) list.append(...items.map(({ row }) => row));
    let matches = 0;
    for (const { row, tags } of items) {
      const included = !category || row.dataset.category === category;
      if (included) for (const name of tags) counts.set(name, (counts.get(name) || 0) + 1);
      row.hidden = !included || (!!tag && !tags.includes(tag));
      if (!row.hidden) {
        visible.push(row);
        matches++;
      }
    }
    section.hidden = !matches;
    count.textContent = matches + ' 篇';
  }
  // 系列的发表时间可能与讲次不同。只在单个分类内、每篇都有序号时切换阅读顺序。
  const total = visible.length;
  series.hidden = !category || !total || !visible.every(row => row.dataset.order);
  if (!series.hidden) {
    for (const { section } of years) section.hidden = true;
    visible.sort((a, b) => Number(a.dataset.order) - Number(b.dataset.order));
    series.querySelector('ul')!.append(...visible);
  }
  showTags(counts, tag);
  reset.hidden = !!total;
  const filter = [category, tag].filter(Boolean).join(' / ');
  message.textContent = !filter ? '' : total
    ? filter + ' · ' + total + ' 篇' + (series.hidden ? '' : ' · 按系列顺序')
    : '没有符合筛选条件的文章';
}

function select(key: 'category' | 'tag', value: string) {
  const url = new URL(location.href);
  // 切换分类时总是从该分类的所有文章开始。
  if (key === 'category') url.searchParams.delete('tag');
  if (value) url.searchParams.set(key, value);
  else url.searchParams.delete(key);
  if (url.href !== location.href) history.pushState(null, '', url);
  applyFilter();
}

if (group) group.hidden = false;
for (const button of categories) {
  button.addEventListener('click', () => select('category', button.dataset.category!));
}
for (const button of buttons) {
  button.disabled = false;
  button.addEventListener('click', () => select('tag', button.dataset.tag!));
}
toggle?.addEventListener('click', () => {
  const expanded = toggle.getAttribute('aria-expanded') !== 'true';
  toggle.setAttribute('aria-expanded', String(expanded));
  toggle.querySelector('span')!.textContent = expanded ? '收起标签' : '更多标签';
  applyFilter();
});
window.addEventListener('popstate', applyFilter);
applyFilter();
export {};
