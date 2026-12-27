// 用指针类型判断输入方式，兼顾触屏电脑接入鼠标的情况。
export function setupTools(dock: HTMLElement) {
  let timer = 0;
  function hide() {
    window.clearTimeout(timer);
    delete dock.dataset.tools;
  }
  function show(touch: boolean) {
    window.clearTimeout(timer);
    dock.dataset.tools = touch ? 'tap' : 'hover';
    if (touch) timer = window.setTimeout(hide, 4000);
  }

  function reveal(event: PointerEvent) {
    if (event.pointerType === 'mouse' && dock.dataset.tools !== 'hover') show(false);
  }
  dock.addEventListener('pointerenter', reveal);
  dock.addEventListener('pointermove', reveal);
  dock.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') hide();
  });
  // 捕获阶段读取拖动状态，防止松开时把一次拖动判成点按。
  dock.addEventListener('pointerup', event => {
    if (event.pointerType !== 'mouse' && !dock.hasAttribute('data-moving')) show(true);
  }, true);
  document.addEventListener('pointerdown', event => {
    if (!dock.contains(event.target as Node)) hide();
  }, true);
  window.addEventListener('scroll', () => {
    if (dock.dataset.tools === 'tap') hide();
  }, { passive: true });
  window.addEventListener('blur', hide);
  return hide;
}
