const prose = document.querySelector<HTMLElement>('.reader-prose')!;
const toast = document.querySelector<HTMLElement>('.reader-toast')!;
const pageUrl = new URL(location.pathname, location.origin);
let toastTimer: number;

function announce(message: string) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toastTimer = window.setTimeout(() => { toast.textContent = ''; }, 2000);
}

async function copyLink(id = '') {
  const url = new URL(pageUrl);
  url.hash = id;
  try {
    await navigator.clipboard.writeText(url.href);
    announce('链接已复制');
  } catch {
    const dialog = document.querySelector<HTMLDialogElement>('.reader-copy-dialog')!;
    const input = dialog.querySelector('input')!;
    input.value = url.href;
    dialog.showModal();
    input.focus();
    input.select();
  }
}

const pageCopy = document.querySelector<HTMLButtonElement>('[data-copy-article]');
if (pageCopy) {
  pageCopy.hidden = false;
  pageCopy.addEventListener('click', () => copyLink());
}

const template = document.querySelector<HTMLTemplateElement>('#reader-section-control')!;
for (const heading of prose.querySelectorAll<HTMLElement>('h2[id], h3[id], h4[id], h5[id], h6[id]')) {
  if (heading.closest('.footnotes')) continue;
  const button = template.content.firstElementChild!.cloneNode(true) as HTMLButtonElement;
  button.setAttribute('aria-label', '复制本节链接 · ' + heading.textContent);
  button.addEventListener('click', () => copyLink(heading.id));
  heading.append(button);
}

for (const block of prose.querySelectorAll('.code-sample')) {
  const code = block.querySelector('pre')!;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '复制';
  button.setAttribute('aria-live', 'polite');
  let timer: number;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent ?? '');
      button.textContent = '已复制';
      clearTimeout(timer);
      timer = window.setTimeout(() => { button.textContent = '复制'; }, 2000);
    } catch {
      code.focus();
      window.getSelection()?.selectAllChildren(code);
      announce('代码已选中，请手动复制');
    }
  });
  block.querySelector('.code-toolbar')!.append(button);
}

// 保留普通链接和浏览器的组合键行为。原生对话框负责焦点约束、Esc 与关闭后的焦点恢复。
const viewer = document.querySelector<HTMLDialogElement>('.reader-image-dialog')!;
if (typeof viewer.showModal === 'function') {
  for (const link of prose.querySelectorAll<HTMLAnchorElement>('a[data-zoom]')) {
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const image = new Image();
      image.src = link.href;
      image.alt = link.querySelector('img')!.alt;
      viewer.querySelector('figure')!.replaceChildren(image);
      link.focus({ preventScroll: true });
      viewer.showModal();
    });
  }
  viewer.addEventListener('click', (event) => {
    if (event.target === viewer) viewer.close();
  });
}

export {};
