import { searchIndex, type SearchPost } from './search-index';

const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();

function setupSearch(dialog: HTMLDialogElement) {
  const input = dialog.querySelector('input')!;
  const list = dialog.querySelector<HTMLElement>('#search-options')!;
  const matches = list.querySelector<HTMLElement>('[data-matches]')!;
  const shortcuts = list.querySelector<HTMLElement>('[data-shortcuts]')!;
  const label = list.querySelector<HTMLElement>('#search-label')!;
  const template = dialog.querySelector('template')!.content.firstElementChild!;
  const triggers = document.querySelectorAll<HTMLButtonElement>('[data-search-open]');
  let index: (SearchPost & { text: string })[] | undefined;
  let options: HTMLAnchorElement[] = [];
  let active = -1;

  function select(position: number, scroll = true) {
    options[active]?.setAttribute('aria-selected', 'false');
    active = position;
    const item = options[active];
    if (!item) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    item.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', item.id);
    if (scroll) item.scrollIntoView({ block: 'nearest' });
  }

  function render() {
    if (!index) return;
    const query = normalize(input.value);
    const terms = query.split(/\s+/);
    const results = query
      ? index.filter(({ text }) => terms.every((term) => text.includes(term)))
      : index.slice(0, 5);
    // 快捷链接节点在筛选时保留，先移除之前的选中态。
    select(-1, false);
    shortcuts.hidden = !!query;
    label.textContent = !query
      ? (results.length ? '最近发布' : '还没有公开文章')
      : (results.length ? '找到 ' + results.length + ' 篇文章' : '没有找到相关文章，试试其他关键词。');

    matches.replaceChildren(...results.map((post, i) => {
      const link = template.cloneNode(true) as HTMLAnchorElement;
      link.id = 'search-result-' + i;
      link.href = '/posts/' + post.slug + '/';
      link.querySelector('span')!.textContent = post.title;
      link.querySelector('small')!.textContent = post.date;
      return link;
    }));
    options = Array.from(list.querySelectorAll<HTMLAnchorElement>('[role="group"]:not([hidden]) a'));
    select(0, false);
    list.scrollTop = 0;
  }

  async function load() {
    label.textContent = '正在读取文章列表…';
    select(-1, false);
    options = [];
    matches.replaceChildren();
    shortcuts.hidden = true;
    try {
      index = (await searchIndex()).map(post => ({
        ...post,
        text: normalize([post.title, post.category, ...post.tags, post.summary].join(' ')),
      }));
      render();
    } catch {
      label.textContent = '暂时无法读取文章列表，请重新打开搜索重试。';
      shortcuts.hidden = false;
    }
  }

  function open() {
    if (!dialog.open) {
      input.value = '';
      if (index) render();
      else void load();
      dialog.showModal();
    }
    input.focus({ preventScroll: true });
  }

  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    index = undefined;
    if (dialog.open) void load();
  });

  document.addEventListener('keydown', (event) => {
    if (event.isComposing || event.altKey || event.shiftKey || event.defaultPrevented) return;
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
    if (!dialog.open && document.querySelector('dialog[open]')) return;
    event.preventDefault();
    open();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
    if (event.target !== input || !options.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      options[active].click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      select((active + offset + options.length) % options.length);
    }
  });
  input.addEventListener('input', render);
  list.addEventListener('pointermove', (event) => {
    const link = (event.target as Element).closest('a');
    if (link && event.pointerType === 'mouse' && options[active] !== link)
      select(options.indexOf(link), false);
  });
  dialog.addEventListener('click', (event) => {
    const target = event.target as Element;
    if (target === dialog || target.closest('button, a')) dialog.close();
  });
  for (const trigger of triggers) {
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', dialog.id);
    trigger.setAttribute('aria-keyshortcuts', 'Meta+k Control+k');
    trigger.addEventListener('click', open);
    trigger.hidden = false;
  }
}

const dialog = document.querySelector<HTMLDialogElement>('#site-search');
if (dialog && typeof dialog.showModal === 'function') setupSearch(dialog);

export {};
