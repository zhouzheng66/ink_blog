import type { Point } from './drag';
import { createShakeDetector } from './portrait-shake.mjs';

// 位置由拖动模块保存。这里只管理摆幅、晃晕和落地时的反应。
export function portraitLift(host: HTMLElement) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let previousX = 0;
  let previousTime = 0;
  let rest = 0;
  let shake: ReturnType<typeof createShakeDetector> | undefined;
  let recovery = 0;

  function straighten() {
    window.clearTimeout(rest);
    host.style.removeProperty('--swing-angle');
  }

  function reset() {
    straighten();
    shake = undefined;
    window.clearTimeout(recovery);
    delete host.dataset.dizzy;
    delete host.dataset.landing;
  }

  function start() {
    reset();
    shake = createShakeDetector(host.offsetWidth);
    previousX = 0;
    previousTime = performance.now();
  }

  function move(point: Point) {
    const now = performance.now();
    if (shake?.(point, now)) {
      host.dataset.dizzy = 'held';
      shake = undefined;
    }
    if (reduced.matches) return;
    const { x } = point;
    const speed = (x - previousX) / Math.max(8, now - previousTime);
    previousX = x;
    previousTime = now;
    // 向右拎时，电脑和身体稍稍落在左边。快速甩动也限制在 11 度内。
    const angle = 11 * Math.tanh(speed / .9);
    host.style.setProperty('--swing-angle', angle.toFixed(2) + 'deg');
    window.clearTimeout(rest);
    rest = window.setTimeout(straighten, 85);
  }

  function end(cancelled: boolean) {
    if (cancelled) return reset();
    shake = undefined;
    straighten();
    if (!reduced.matches) host.dataset.landing = '';
    // 拎着多久都不计时，落地回弹结束后继续晕一会儿。
    if (host.hasAttribute('data-dizzy')) {
      host.dataset.dizzy = 'resting';
      recovery = window.setTimeout(() => { delete host.dataset.dizzy; }, 3200);
    }
  }

  // 回弹中可以立刻再拎起或点按。取消、切换页面和减少动效均不留残余姿态。
  function interrupt() {
    if (!host.hasAttribute('data-moving')) reset();
  }
  host.addEventListener('pointerdown', interrupt, true);
  host.addEventListener('keydown', interrupt, true);
  function finishLanding(event: AnimationEvent) {
    if (event.animationName === 'zhou-land') delete host.dataset.landing;
  }
  host.addEventListener('animationend', finishLanding);
  host.addEventListener('animationcancel', finishLanding);
  reduced.addEventListener('change', reset);
  return { start, move, end, reset };
}
