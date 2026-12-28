import { $, all, icon, request, escape, formatDate, problem } from './common.js';
import { articleURL, localURL } from './local-url.js';
import { edit } from './editor.js';
import { indexArticles } from './ai-usage.js';
import { review, history } from './publish.js';
import { prepareTargetRefresh } from './publish-target.js';

$('.brand').href = $('#home').href = localURL(4321);
$('#wall').href = localURL(4335, '/manage/');

let tab = 'all',
  posts = [];
function articleRow(post) {
  const url = articleURL(post.slug);
  const label = post.visible ? '公开' : post.status === 'draft' ? '草稿' : '未到期';
  const title = escape(post.title);
  const tags = post.tags
    .slice(0, 3)
    .map((tag) => '<span>' + escape(tag) + '</span>')
    .join('');
  const time = post.updatedAt ? '更新于 ' + formatDate(post.updatedAt) : formatDate(post.publishedAt);
  return `<article class="row">
    <span class="doc">${icon('doc')}</span>
    <div class="row-text">
      <button class="quiet title" data-edit="${post.slug}">${title}</button>
      <div class="meta"><span>${time}</span>${tags}</div>
    </div>
    <span class="badge ${post.visible ? 'visible' : ''}">${label}</span>
    <a class="quiet action" target="_blank" rel="noopener" href="${url}" title="预览文章" aria-label="预览 ${title}">${icon('eye')}</a>
    <button class="quiet action" data-edit="${post.slug}" title="编辑文章" aria-label="编辑 ${title}">${icon('edit')}</button>
  </article>`;
}

function render() {
  const q = $('#search').value.toLowerCase().trim();
  const groups = {
    all: posts,
    public: posts.filter((p) => p.visible),
    draft: posts.filter((p) => p.status === 'draft'),
  };
  all('[data-filter]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.filter === tab));
    button.querySelector('small').textContent = groups[button.dataset.filter].length;
  });
  const list = groups[tab].filter((p) =>
    [p.title, p.slug, p.category, ...p.tags].join(' ').toLowerCase().includes(q),
  );
  const empty = q ? '没有找到匹配的文章。' : tab === 'draft' ? '还没有草稿。' : '这里还没有文章。';
  $('#list').innerHTML = list.map(articleRow).join('') || '<p class="empty">' + empty + '</p>';
  all('[data-edit]').forEach((b) => (b.onclick = () => edit(b.dataset.edit)));
}
async function refresh() {
  const displayTarget = prepareTargetRefresh();
  try {
    const data = await request('list');
    posts = data.posts;
    indexArticles(posts);
    const categories = new Set(posts.map(post => post.category).filter(Boolean));
    $('#post-categories').replaceChildren(...Array.from(categories, name => new Option(name, name)));
    displayTarget(data);
    render();
  } catch (e) {
    problem(e);
  }
}
$('#new').onclick = () => edit();
$('#search').oninput = render;
all('[data-filter]').forEach(
  (b) =>
    (b.onclick = () => {
      tab = b.dataset.filter;
      render();
    }),
);
$('#check').onclick = () => review(false);
$('#publish').onclick = () => review(true);
$('#history').onclick = history;
window.addEventListener('inkrefresh', () => {
  tab = 'all';
  $('#search').value = '';
  refresh();
});
window.addEventListener('focus', () => {
  if ($('#editor').hidden && !$('#dialog').open) refresh();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) refresh();
});
refresh();

window.addEventListener('keydown', (event) => {
  if (event.isComposing || event.altKey) return;
  const shortcut = event.ctrlKey || event.metaKey ? event.key.toLowerCase() === 'k' : event.key === '/';
  if (!shortcut) return;
  if ($('#shelf').hidden || $('#dialog').open || event.target.matches('input, textarea, select')) return;
  event.preventDefault();
  $('#search').focus();
});
import './ai-site.js';
import './profile.js';
