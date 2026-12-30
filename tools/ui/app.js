import { $, request, problem } from './common.js';
import { setupShelf, updateShelf } from './article-shelf.js';
import { localURL } from './local-url.js';
import { edit } from './editor.js';
import { indexCategories } from './category.js';
import { indexArticles } from './ai-usage.js';
import { review, history } from './publish.js';
import { prepareTargetRefresh } from './publish-target.js';
import { showWorkspace } from './onboarding.js';
import { setupAlbum } from './album.js';
import { setupClientUpdate } from './client-update.js';
import { openProjects } from './projects.js';

$('.brand').href = $('#home').href = localURL(4321);
$('#wall').href = localURL(4335, '/manage/');
$('#projects').onclick = openProjects;

setupShelf(edit);
setupAlbum();

// 本机预览可以直达作品管理。消费一次定位信息，避免刷新时反复弹出。
function openProjectLink() {
  if (location.hash !== '#projects') return;
  window.history.replaceState(window.history.state, '', location.pathname + location.search);
  openProjects();
}
window.addEventListener('hashchange', openProjectLink);
openProjectLink();

let revision = 0;
async function refresh() {
  const ticket = ++revision;
  const displayTarget = prepareTargetRefresh();
  try {
    const data = await request('list');
    if (ticket !== revision) return;
    if (data.client?.trial || data.client?.job?.running) return setupClientUpdate(data.client);
    const { posts } = data;
    indexArticles(posts);
    indexCategories(posts);
    displayTarget(data);
    updateShelf(posts);
    showWorkspace(data);
    if (data.client) setupClientUpdate(data.client);
    $('#shelf').dataset.ready = 'true';
  } catch (e) {
    if (ticket === revision) problem(e);
  }
}
$('#check').onclick = () => review(false);
$('#publish').onclick = () => review(true);
$('#history').onclick = history;
window.addEventListener('inkrefresh', refresh);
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
import './server-settings.js';
