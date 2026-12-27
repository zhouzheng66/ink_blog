type Article = { slug: string; title: string; date: string };
const key = 'ink-bookmarks';
const dialog = document.querySelector<HTMLDialogElement>('#saved-posts')!;
const open = document.querySelector<HTMLButtonElement>('[data-saved-open]')!;
const list = dialog.querySelector('ul')!;
const message = document.getElementById('saved-message')!;
// 与快捷搜索共用公开清单。下线和草稿不会在收藏里留出失效链接。
const articles: Article[] = JSON.parse(document.getElementById('site-search')!.dataset.articles!);
const bySlug = new Map(articles.map(post => [post.slug, post]));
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
  const post = bySlug.get(button.dataset.savePost!);
  if (!post) return;
  const active = saved.has(post.slug);
  button.hidden = false;
  button.title = active ? '取消收藏' : '收藏文章';
  button.setAttribute('aria-label', button.title + ' · ' + post.title);
  button.setAttribute('aria-pressed', String(active));
}

function sync() {
  saves.forEach(label);
  const slugs = Array.from(saved).filter(slug => bySlug.has(slug)).reverse();
  open.querySelector('i')!.hidden = !slugs.length;
  if (!dialog.open) return;
  const template = dialog.querySelector('template')!.content;
  list.replaceChildren(...slugs.map(slug => {
    const post = bySlug.get(slug)!;
    const row = template.cloneNode(true) as DocumentFragment;
    row.querySelector('a')!.href = '/posts/' + slug + '/';
    row.querySelector('span')!.textContent = post.title;
    row.querySelector('small')!.textContent = post.date;
    const button = row.querySelector('button')!;
    button.dataset.savePost = slug;
    label(button);
    return row;
  }));
  dialog.querySelector<HTMLElement>('.saved-empty')!.hidden = !!slugs.length;
}

if (typeof dialog.showModal === 'function') {
  saved = read();
  open.hidden = false;
  open.onclick = () => { dialog.showModal(); sync(); };
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  document.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-save-post]');
    const slug = button?.dataset.savePost;
    if (!slug || !button || !bySlug.has(slug)) return;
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
    if (event.persisted) { saved = read(); sync(); }
  });
  sync();
}
export {};
