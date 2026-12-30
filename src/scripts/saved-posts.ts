import { searchIndex, type SearchPost } from './search-index';
const key = 'ink-bookmarks';
const dialog = document.querySelector<HTMLDialogElement>('#saved-posts')!;
const open = document.querySelector<HTMLButtonElement>('[data-saved-open]')!;
const list = dialog.querySelector('ul')!;
const message = document.getElementById('saved-message')!;
const empty = dialog.querySelector<HTMLElement>('.saved-empty')!;
const status = document.createElement('p');
status.setAttribute('role', 'status');
list.before(status);
let bySlug: Map<string, SearchPost> | undefined;
const saves = document.querySelectorAll<HTMLButtonElement>('button[data-save-post]');
let saved: Set<string>;
let toast = 0;

function read() {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(data)) return new Set<string>(data.filter(slug => typeof slug === 'string'));
  } catch {}
  return new Set<string>();
}

function label(button: HTMLButtonElement) {
  const slug = button.dataset.savePost!;
  const active = saved.has(slug);
  button.hidden = false;
  button.title = active ? '取消收藏' : '收藏文章';
  button.setAttribute('aria-label', button.title + ' · ' + button.dataset.saveTitle);
  button.setAttribute('aria-pressed', String(active));
}

async function load() {
  status.hidden = false;
  status.textContent = '正在读取收藏…';
  empty.hidden = true;
  list.replaceChildren();
  try {
    bySlug = new Map((await searchIndex()).map(post => [post.slug, post]));
    sync();
  } catch {
    status.textContent = '暂时无法读取文章列表，请重新打开收藏重试。';
  }
}

function sync() {
  saves.forEach(label);
  // 页面已有的收藏按钮可直接使用。展示列表时再核对公开清单，过滤下线文章。
  const slugs = Array.from(saved).filter(slug => !bySlug || bySlug.has(slug)).reverse();
  open.querySelector('i')!.hidden = !slugs.length;
  if (!dialog.open) return;
  if (slugs.length && !bySlug) {
    void load();
    return;
  }
  status.hidden = true;
  const template = dialog.querySelector('template')!.content;
  list.replaceChildren(...slugs.map(slug => {
    const post = bySlug!.get(slug)!;
    const row = template.cloneNode(true) as DocumentFragment;
    row.querySelector('a')!.href = '/posts/' + slug + '/';
    row.querySelector('span')!.textContent = post.title;
    row.querySelector('small')!.textContent = post.date;
    const button = row.querySelector('button')!;
    button.dataset.savePost = slug;
    button.dataset.saveTitle = post.title;
    label(button);
    return row;
  }));
  empty.hidden = !!slugs.length;
}

if (typeof dialog.showModal === 'function') {
  saved = read();
  open.hidden = false;
  open.onclick = () => { dialog.showModal(); sync(); };
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  document.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-save-post]');
    const slug = button?.dataset.savePost;
    if (!slug || !button?.dataset.saveTitle) return;
    const index = [...list.querySelectorAll('button')].indexOf(button);
    const removed = saved.delete(slug);
    if (!removed) saved.add(slug);
    let note = removed ? '已取消收藏' : '已加入我的收藏';
    try { localStorage.setItem(key, JSON.stringify([...saved])); }
    catch {
      note += '，仅本页有效';
      dialog.querySelector('.saved-info')!.textContent = '浏览器未允许保存，收藏仅本页有效。';
    }
    sync();
    if (dialog.open) {
      const buttons = list.querySelectorAll('button');
      (buttons[index] || buttons[index - 1] || dialog.querySelector('form button') as HTMLElement).focus();
    } else {
      message.textContent = note;
      clearTimeout(toast);
      toast = window.setTimeout(() => { message.textContent = ''; }, 1700);
    }
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) { saved = read(); sync(); }
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) { bySlug = undefined; saved = read(); sync(); }
  });
  sync();
}
export {};
