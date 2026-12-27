const root = document.documentElement;
const picker = document.querySelector<HTMLDetailsElement>('.picker')!;
const mast = document.querySelector<HTMLElement>('.mast')!;
const menus = mast.querySelectorAll('details');
const dark = matchMedia('(prefers-color-scheme: dark)');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
function theme(mode: string) {
  root.dataset.mode = mode;
  root.dataset.theme = mode === 'system' ? (dark.matches ? 'dark' : 'light') : mode;
  picker
    .querySelectorAll('button')
    .forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
}
picker.hidden = false;
theme(root.dataset.mode || 'light');
dark.addEventListener('change', () => theme(root.dataset.mode || 'light'));
picker.querySelectorAll('button').forEach(
  (button) =>
    (button.onclick = () => {
      const mode = button.dataset.mode!;
      theme(mode);
      try {
        localStorage.setItem('ink-theme', mode);
      } catch {}
      picker.open = false;
      picker.querySelector('summary')?.focus();
    }),
);
document.addEventListener('click', (e) =>
  menus.forEach((menu) => {
    if (!menu.contains(e.target as Node) || (e.target as Element).closest('a')) menu.open = false;
  }),
);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape')
    menus.forEach((menu) => {
      if (menu.open) {
        menu.open = false;
        menu.querySelector('summary')?.focus();
      }
    });
});
let previous = scrollY,
  moving = 0;
addEventListener(
  'scroll',
  () => {
    const delta = scrollY - previous;
    moving = delta * moving < 0 ? delta : moving + delta;
    previous = scrollY;
    if (previous <= 80 || moving <= -24 || reduce.matches) mast.classList.remove('away');
    else if (moving >= 80 && !mast.querySelector('details[open]')) mast.classList.add('away');
  },
  { passive: true },
);

// 首页的作品区与独立页面共用导航。深链接和浏览器后退都要更新当前项。
const projects = document.getElementById('projects');
if (projects) {
  function syncNav() {
    const section = location.hash === '#projects' ? '/#projects' : '/';
    for (const link of mast.querySelectorAll('nav a')) {
      if (link.getAttribute('href') === section) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }
  window.addEventListener('hashchange', syncNav);
  syncNav();
}
const shortcut = mast.querySelector('[data-search-open] kbd');
if (shortcut && !/Mac|iPad|iPhone/.test(navigator.userAgent)) shortcut.textContent = 'Ctrl K';
