import { bindDrag, type Point } from './drag';
import { portraitLift } from './portrait-lift';

const positionKey = 'zhou-floating-position';
const fraction = (value: number) => Math.max(0, Math.min(1, value));

function readPosition(): Point | null {
  try {
    const saved = JSON.parse(localStorage.getItem(positionKey) || 'null');
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) {
      return { x: fraction(saved.x), y: fraction(saved.y) };
    }
  } catch {}
  return null;
}

export function enablePositioning(dock: HTMLElement, prepare: () => void, refresh: () => void) {
  const viewport = document.documentElement;
  const button = dock.querySelector<HTMLButtonElement>('.sidekick-button')!;
  const toggle = dock.querySelector<HTMLButtonElement>('.sidekick-toggle')!;
  const reset = dock.querySelector<HTMLButtonElement>('.sidekick-reset')!;
  const mast = document.querySelector<HTMLElement>('.mast')!;
  const lift = portraitLift(dock);
  let saved = readPosition();
  let position = saved;
  let origin: Point;

  // 记录中心相对视口的位置。收起或切换横竖屏时由 CSS 根据实际尺寸限位。
  function display(point: Point | null) {
    position = point;
    dock.toggleAttribute('data-placed', !!point);
    dock.toggleAttribute('data-left', !!point && point.x < .5);
    dock.toggleAttribute('data-high', !!point && point.y < .38);
    if (point) {
      dock.style.setProperty('--cx', point.x * 100 + '%');
      dock.style.setProperty('--cy', point.y * 100 + '%');
    }
    refresh();
  }

  function save(point: Point | null) {
    saved = point;
    try {
      if (point) localStorage.setItem(positionKey, JSON.stringify(point));
      else localStorage.removeItem(positionKey);
    } catch {}
  }

  function start() {
    const box = dock.getBoundingClientRect();
    origin = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    prepare();
  }
  function move(delta: Point) {
    display({
      x: fraction((origin.x + delta.x) / viewport.clientWidth),
      y: fraction((origin.y + delta.y) / viewport.clientHeight),
    });
  }
  function restore() {
    prepare();
    save(null);
    display(null);
  }

  function handle(element: HTMLButtonElement) {
    return bindDrag(element, {
      enabled: () => element === button || dock.hasAttribute('data-folded'),
      start() {
        start();
        dock.dataset.moving = '';
        if (element === button) lift.start();
      },
      move(delta) {
        move(delta);
        if (element === button) lift.move(delta);
      },
      end(cancelled) {
        delete dock.dataset.moving;
        if (cancelled) display(saved);
        else save(position);
        if (element === button) lift.end(cancelled);
        refresh();
      },
      nudge(delta) {
        start();
        move(delta);
        save(position);
      },
    });
  }

  const cancelButton = handle(button);
  const cancelBadge = handle(toggle);
  function cancel() { cancelButton(); cancelBadge(); lift.reset(); }
  window.addEventListener('blur', cancel);
  window.addEventListener('pageshow', () => { saved = readPosition(); display(saved); });
  reset.onclick = () => {
    restore();
    button.focus({ preventScroll: true });
  };
  button.addEventListener('keydown', event => {
    if (event.key === 'Home' && position && !dock.hasAttribute('data-moving')) {
      event.preventDefault();
      restore();
    }
  });
  // 此时外层模块还在初始化，首帧再计算自动停靠的避让距离。
  if (saved) display(saved);
  return {
    cancel,
    constrain() {
      if (!position) return false;
      dock.style.setProperty('--mast-height', mast.offsetHeight + 'px');
      dock.toggleAttribute('data-near-clock', viewport.clientWidth * (1 - position.x) < 152 + dock.offsetWidth / 2);
      return true;
    },
  };
}
