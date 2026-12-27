import { followGaze } from './gaze';
import { enablePositioning } from './sidekick-position';
import { setupTools } from './sidekick-controls';
import { setupReactions } from './portrait-reactions';

const dock = document.querySelector<HTMLElement>('.sidekick')!;
const desk = document.querySelector<HTMLElement>('.desk');
const home = document.querySelector<HTMLElement>('.mascot');
const art = document.querySelector<SVGSVGElement>('.portrait-art')!;
const button = dock.querySelector<HTMLButtonElement>('.sidekick-button')!;
const toggle = dock.querySelector<HTMLButtonElement>('.sidekick-toggle')!;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const gaze = followGaze(art, desk);
const controls = new Set<Element>();
const hideTools = setupTools(dock);
const clearMessage = setupReactions(dock, home);
let traveling = false;
let active: Animation | undefined;
let queued = false;
const placement = enablePositioning(dock, () => {
  active?.cancel();
  clearMessage();
}, () => { schedule(); gaze(); });

function fold(folded: boolean) {
  clearMessage();
  dock.toggleAttribute('data-folded', folded);
  toggle.setAttribute('aria-expanded', String(!folded));
  toggle.title = folded ? '展开人物，拖动换位置' : '收起人物';
  toggle.setAttribute('aria-label', toggle.title);
  gaze();
  if (traveling) makeRoom();
}
try { fold(sessionStorage.getItem('zhou-folded') === 'yes'); } catch {}
toggle.onclick = () => {
  const folded = !dock.hasAttribute('data-folded');
  fold(folded);
  try { sessionStorage.setItem('zhou-folded', folded ? 'yes' : 'no'); } catch {}
};

// 保持同一个人物节点，只切换所在容器。位置与尺寸由两处实际边界决定。
function transfer(away: boolean, animate: boolean) {
  hideTools();
  placement.cancel();
  traveling = away;
  active?.cancel();
  clearMessage();
  const moving = animate && home && !reduce.matches && !dock.hasAttribute('data-folded');
  const start = moving ? art.getBoundingClientRect() : null;
  dock.hidden = !away;
  gaze();
  if (!home) return;
  home.toggleAttribute('data-away', away);
  if (away) {
    desk!.dispatchEvent(new CustomEvent('desk:depart'));
    button.append(art);
  } else {
    home.prepend(art);
  }

  if (!start || !start.width) return;
  const end = art.getBoundingClientRect();
  if (!end.width || end.bottom < 0 || start.bottom < 0) return;
  const dx = start.left + start.width / 2 - end.left - end.width / 2;
  const dy = start.top + start.height / 2 - end.top - end.height / 2;
  active = art.animate([
    { transform: `translate(${dx}px,${dy}px) scale(${start.width / end.width})` },
    { transform: 'translate(0,0) scale(1)' },
  ], { duration: 460, easing: 'cubic-bezier(.2,.72,.24,1)' });
  active.onfinish = gaze;
}

// 只看进入视口的操作按钮。用原本的停靠位置判断，侧移后不会来回跳。
function makeRoom() {
  if (placement.constrain()) return;
  const rect = dock.getBoundingClientRect();
  const edge = dock.offsetLeft - 14;
  let inset = 0;
  for (const control of controls) {
    const box = control.getBoundingClientRect();
    if (box.right > edge && box.top < rect.bottom + 12 && box.bottom > rect.top - 18) {
      inset = Math.max(inset, dock.offsetLeft + dock.offsetWidth + 10 - box.left);
    }
  }
  dock.style.setProperty('--aside', -Math.round(inset) + 'px');
}

function update(animate = true) {
  const bounds = home?.getBoundingClientRect();
  if (home?.hasAttribute('data-moving')) return;
  // 回程预留一小段距离，避免在临界点来回切换。
  const away = bounds
    ? bounds.top + bounds.height * .24 < (traveling ? 92 : 64)
    : scrollY > (traveling ? 70 : 120);
  if (away !== traveling) transfer(away, animate);
  if (traveling) makeRoom();
}

function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; update(); });
}
window.addEventListener('scroll', schedule, { passive: true });
window.addEventListener('resize', schedule);
window.addEventListener('pageshow', () => update(false));
const observeControls = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) controls.add(entry.target);
    else controls.delete(entry.target);
  }
  schedule();
});
for (const control of document.querySelectorAll('main [data-save-post], .reader-actions, .reader-adjacent a svg')) {
  observeControls.observe(control);
}
dock.addEventListener('transitionend', event => {
  if (event.target === dock) { schedule(); gaze(); }
});
new IntersectionObserver(([entry]) => {
  dock.toggleAttribute('data-footer', entry.isIntersecting);
}).observe(document.querySelector('.site-footer')!);
update(false);

export {};
