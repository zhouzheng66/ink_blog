export type Point = { x: number; y: number };
interface Options {
  enabled?: () => boolean;
  start: () => void;
  move: (delta: Point) => void;
  end: (cancelled: boolean) => void;
  nudge: (delta: Point) => void;
}

const arrows: Record<string, Point> = {
  ArrowLeft: { x: -14, y: 0 }, ArrowRight: { x: 14, y: 0 },
  ArrowUp: { x: 0, y: -14 }, ArrowDown: { x: 0, y: 14 },
};

// 桌面物件和随行人物使用同一套手势。保留原按钮的焦点和短按行为。
export function bindDrag(element: HTMLElement, actions: Options) {
  let press: { id: number; x: number; y: number; handle: Element } | null = null;
  let moved = false;

  // 首帧移开人物后，浏览器可能在按下位置发起底层链接的原生拖拽。
  const preventNativeDrag = (event: DragEvent) => event.preventDefault();
  const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') finish(true); };
  element.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || press) return;
    moved = false;
    if (actions.enabled?.() === false) return;
    const handle = (event.target as Element).closest('button') ?? element;
    handle.setPointerCapture(event.pointerId);
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, handle };
    document.addEventListener('dragstart', preventNativeDrag, true);
    document.addEventListener('keydown', escape);
  });
  element.addEventListener('pointermove', event => {
    if (!press || event.pointerId !== press.id) return;
    const delta = { x: event.clientX - press.x, y: event.clientY - press.y };
    if (!moved) {
      if (Math.hypot(delta.x, delta.y) < 6) return;
      moved = true;
      actions.start();
    }
    actions.move(delta);
  });

  function finish(cancelled: boolean) {
    if (!press) return;
    const { id, handle } = press;
    press = null;
    document.removeEventListener('dragstart', preventNativeDrag, true);
    document.removeEventListener('keydown', escape);
    if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
    if (moved) actions.end(cancelled);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    element.addEventListener(type, event => {
      if (press?.id === event.pointerId) finish(type !== 'pointerup');
    });
  }
  // 浏览器可能在放手后补发一次 click，键盘激活的 detail 为 0。
  element.addEventListener('click', event => {
    if (!moved || !event.detail) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    moved = false;
  }, true);
  element.addEventListener('keydown', event => {
    const step = arrows[event.key];
    if (!step || press || actions.enabled?.() === false || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    actions.nudge(step);
  });
  return () => finish(true);
}
