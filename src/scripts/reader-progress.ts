const prose = document.querySelector<HTMLElement>('.reader-prose')!;
const progress = document.querySelector<HTMLElement>('.reader-progress')!;
const links = document.querySelectorAll<HTMLAnchorElement>('.reader-sections a');
const sections = Array.from(document.querySelectorAll<HTMLAnchorElement>('.reader-toc-side a'),
  (link) => document.getElementById(link.dataset.section!)!);
const inline = document.querySelector<HTMLDetailsElement>('.reader-toc-inline');

function updateLocation() {
  const region = prose.getBoundingClientRect();
  const range = region.height - innerHeight;
  progress.hidden = range <= 0;
  if (range > 0) {
    const amount = Math.min(1, Math.max(0, -region.top / range));
    progress.style.transform = 'scaleX(' + amount + ')';
  }
  if (!sections.length) return;
  let current = '';
  for (const heading of sections) {
    if (heading.getBoundingClientRect().top > Math.max(90, innerHeight * .18)) break;
    current = heading.id;
  }
  if (range > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 1) {
    current = sections[sections.length - 1].id;
  }
  if (current === active) return;
  active = current;
  for (const link of links) {
    if (link.dataset.section !== current) {
      link.removeAttribute('aria-current');
      continue;
    }
    link.setAttribute('aria-current', 'location');
    // 长目录里只滚动目录容器，保持正文阅读位置。
    const nav = link.parentElement!;
    if (nav.scrollHeight > nav.clientHeight && nav.clientHeight) {
      const item = link.getBoundingClientRect();
      const bounds = nav.getBoundingClientRect();
      if (item.top < bounds.top) nav.scrollTop += item.top - bounds.top;
      else if (item.bottom > bounds.bottom) nav.scrollTop += item.bottom - bounds.bottom;
    }
  }
}

let active = '';
let pending = false;
function scheduleUpdate() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    updateLocation();
  });
}
window.addEventListener('scroll', scheduleUpdate, { passive: true });
window.addEventListener('resize', scheduleUpdate);
new ResizeObserver(scheduleUpdate).observe(prose);
inline?.addEventListener('toggle', scheduleUpdate);
updateLocation();

export {};
