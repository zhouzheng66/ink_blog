import { $, all, escape, icon } from './common.js';
import { articleRow, sortArticles, statusOf } from './article-list.js';

const search = $('#search');
const categories = $('#shelf-categories');
const category = $('#shelf-category');
const sort = $('#shelf-sort');
const compact = $('#compact');
const filters = all('[data-filter]');
const list = $('#list');
const catalog = $('.catalog');
let posts = [];
let tab = 'all';
let folders = [null];

// null 表示不限制分类，空字符串对应尚未填写分类的稿件。
function renderCategories() {
  const selected = folders[category.selectedIndex];
  const counts = new Map();
  for (const post of posts) {
    const name = post.category || '';
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  folders = [null, ...Array.from(counts.keys()).filter(Boolean)];
  if (counts.has('')) folders.push('');
  const names = folders.map(name => name === null ? '全部分类' : name || '未分类');
  category.replaceChildren(...names.map((name, index) => new Option(name, index)));
  category.selectedIndex = Math.max(0, folders.indexOf(selected));
  categories.innerHTML = folders.map((name, index) => {
    const label = escape(names[index]);
    const total = name === null ? posts.length : counts.get(name);
    return `<button class="quiet" data-folder="${index}" title="${label}">
      ${icon(index ? 'folder' : 'grid')}<span>${label}</span><small>${total}</small>
    </button>`;
  }).join('');
}

function filterPosts() {
  const query = search.value.trim().toLowerCase();
  const folder = folders[category.selectedIndex];
  const counts = { all: 0, public: 0, draft: 0, scheduled: 0 };
  const matches = posts.filter(post => {
    if (folder != null && (post.category || '') !== folder) return false;
    if (query) {
      const text = [post.title, post.slug, post.category, ...post.tags].join(' ');
      const tagMatch = query.startsWith('#') && post.tags.some(tag => ('#' + tag).toLowerCase().includes(query));
      if (!tagMatch && !text.toLowerCase().includes(query)) return false;
    }
    const status = statusOf(post);
    counts.all++;
    counts[status]++;
    return tab === 'all' || tab === status;
  });
  return { counts, matches };
}

function render() {
  const { counts, matches } = filterPosts();
  for (const button of categories.children) {
    button.setAttribute('aria-pressed', String(+button.dataset.folder === category.selectedIndex));
  }
  for (const button of filters) {
    const key = button.dataset.filter;
    button.setAttribute('aria-pressed', String(key === tab));
    button.querySelector('small').textContent = counts[key];
  }
  const order = sort.value;
  $('.date-col').textContent = order === 'updated' ? '更新时间' : '发布时间';
  list.innerHTML = sortArticles(matches, order).map(post => articleRow(post, order)).join('');
  $('#shelf-results').textContent = '共 ' + matches.length + ' 篇文章';
  $('.articles').hidden = !matches.length;
  $('.shelf-empty').hidden = !!matches.length;
  if (matches.length) return;
  $('#reset-shelf').hidden = !posts.length;
  $('#shelf-message').textContent = !posts.length ? '还没有文章，点击「新建文章」开始写作。'
    : search.value.trim() || category.selectedIndex > 0 ? '没有符合筛选条件的文章。'
    : tab === 'draft' ? '还没有草稿。' : '还没有公开文章。';
}

function changeFilter() {
  render();
  // 长列表中工具栏保持可见。更换条件时从第一篇读起。
  if (catalog.getBoundingClientRect().top < 0) catalog.scrollIntoView({ block: 'start' });
}

function setCompact(enabled) {
  catalog.classList.toggle('compact', enabled);
  compact.setAttribute('aria-pressed', String(enabled));
  compact.title = enabled ? '切换到标准列表' : '切换到紧凑列表';
}

export function setupShelf(edit) {
  try { setCompact(localStorage.getItem('ink-studio-compact') === 'true'); } catch {}
  compact.onclick = () => {
    // 在长列表中切换行高时，保留工具栏下方第一篇文章的位置。
    const edge = $('.browse').getBoundingClientRect().bottom;
    const anchor = Array.from(list.rows).find(row => row.getBoundingClientRect().top >= edge);
    const top = anchor?.getBoundingClientRect().top;
    const enabled = compact.getAttribute('aria-pressed') !== 'true';
    setCompact(enabled);
    if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - top);
    try { localStorage.setItem('ink-studio-compact', String(enabled)); } catch {}
  };
  categories.onclick = event => {
    const button = event.target.closest('[data-folder]');
    if (!button) return;
    category.selectedIndex = +button.dataset.folder;
    changeFilter();
  };
  for (const button of filters) {
    button.onclick = () => {
      tab = button.dataset.filter;
      changeFilter();
    };
  }
  category.onchange = sort.onchange = search.oninput = changeFilter;
  $('#reset-shelf').onclick = () => {
    tab = 'all';
    search.value = '';
    category.selectedIndex = 0;
    changeFilter();
    search.focus({ preventScroll: true });
  };

  let origin;
  function openEditor(button) {
    origin = { button, scroll: window.scrollY };
    edit(button.dataset.edit);
  }
  $('#new').onclick = event => openEditor(event.currentTarget);
  list.onclick = event => {
    const button = event.target.closest('[data-edit]');
    if (button) openEditor(button);
  };
  window.addEventListener('inkrefresh', () => {
    if (!origin) return;
    window.scrollTo(0, origin.scroll);
    origin.button.focus({ preventScroll: true });
    origin = null;
  });
}

export function updateShelf(data) {
  // 预览窗口切回时通常没有改稿。保留原节点和焦点，但仍检查文章是否到达公开时间。
  if (data.length && data.length === posts.length && data.every((post, i) =>
    post.revision && post.revision === posts[i].revision &&
    post.slug === posts[i].slug && post.visible === posts[i].visible)) return;
  const active = document.activeElement;
  posts = data;
  const scheduled = posts.some(post => statusOf(post) === 'scheduled');
  $('[data-filter="scheduled"]').hidden = !scheduled;
  if (!scheduled && tab === 'scheduled') tab = 'all';
  renderCategories();
  render();
  if (active?.dataset.edit) {
    const selector = active.classList.contains('title') ? '.title' : '.action';
    list.querySelector(`${selector}[data-edit="${active.dataset.edit}"]`)?.focus({ preventScroll: true });
  }
}
