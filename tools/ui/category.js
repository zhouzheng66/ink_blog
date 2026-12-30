import { $ } from './common.js';

const field = $('#category');
const list = $('#post-categories');
let categories = [];
let active = -1;

export function indexCategories(posts) {
  const names = new Set(posts.map(post => post.category).filter(Boolean));
  categories = Array.from(names, categoryButton);
  if (field === document.activeElement) show();
}

function categoryButton(name, index) {
  const button = document.createElement('button');
  button.type = 'button';
  button.tabIndex = -1;
  button.id = 'category-option-' + index;
  button.setAttribute('role', 'option');
  button.textContent = button.title = name;
  button.onclick = () => {
    if (field.value !== name) {
      field.value = name;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    close();
  };
  return button;
}

function close() {
  list.children[active]?.removeAttribute('aria-selected');
  active = -1;
  field.removeAttribute('aria-activedescendant');
  field.setAttribute('aria-expanded', 'false');
  list.hidden = true;
}

function show(event) {
  close();
  // 已有分类在重新聚焦时也可直接换选，开始输入后再按关键词过滤。
  const query = event?.type === 'input' ? field.value.trim().toLowerCase() : '';
  const matches = categories.filter(button => button.title.toLowerCase().includes(query));
  list.replaceChildren(...matches);
  if (!matches.length) return;
  list.hidden = false;
  list.scrollTop = 0;
  field.setAttribute('aria-expanded', 'true');
}

// 焦点留在输入框，让点击、键盘选取和自由输入共用同一个字段。
list.onmousedown = event => event.preventDefault();
field.onfocus = field.oninput = show;
field.onclick = () => { if (list.hidden) show(); };
field.onblur = close;
field.onkeydown = event => {
  if (event.isComposing || event.keyCode === 229 || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    if (active >= 0) list.children[active].click();
    else close();
  } else if (event.key === 'Escape' && !list.hidden) {
    event.preventDefault();
    event.stopPropagation();
    close();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (list.hidden) show();
    if (list.hidden) return;
    event.preventDefault();
    const options = list.children;
    options[active]?.removeAttribute('aria-selected');
    if (event.key === 'ArrowDown') active = (active + 1) % options.length;
    else active = active <= 0 ? options.length - 1 : active - 1;
    const next = options[active];
    next.setAttribute('aria-selected', 'true');
    field.setAttribute('aria-activedescendant', next.id);
    next.scrollIntoView({ block: 'nearest' });
  }
};
