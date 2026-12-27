type Point = { x: number; y: number };

// 用屏幕坐标统一处理工作桌和悬浮状态，避免滚动或拖动后仍朝向旧位置。
export function followGaze(art: SVGSVGElement, desk: HTMLElement | null) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let cursor: Point | null = null;
  let plane: Point | null = null;
  let pending = 0;
  let flightEnd = 0;

  function draw() {
    pending = 0;
    const target = plane ?? cursor;
    let dx = 0, dy = 0;
    if (target && !reduce.matches && art.isConnected) {
      const box = art.getBoundingClientRect();
      if (!box.width) return;
      // 眼镜中点在原稿的 (604, 605)。沿椭圆限制瞳孔的活动范围。
      const x = target.x - (box.left + box.width * .4817);
      const y = target.y - (box.top + box.height * .4825);
      const distance = Math.hypot(x, y, box.width * .27);
      dx = x / distance;
      dy = y / distance;
    }
    // 眼镜有倾角，先把视线换成镜框内的方向，再延迟带动头部。
    const style = art.style;
    style.setProperty('--look-x', ((dx + .14 * dy) * 23).toFixed(1) + 'px');
    style.setProperty('--look-y', ((dy - .14 * dx) * 12).toFixed(1) + 'px');
    style.setProperty('--lean', (dx * 4.8).toFixed(1) + 'deg');
    style.setProperty('--lift', (dy * 11).toFixed(1) + 'px');
  }

  function update() {
    if (!pending) pending = requestAnimationFrame(draw);
  }
  function rest() {
    cursor = null;
    update();
  }
  window.addEventListener('pointermove', event => {
    if (reduce.matches || event.pointerType === 'touch') return;
    cursor = { x: event.clientX, y: event.clientY };
    if (!plane) update();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', rest);
  window.addEventListener('blur', rest);
  reduce.addEventListener('change', rest);
  window.addEventListener('resize', update);
  window.addEventListener('scroll', update, { passive: true });

  function stopFlight() {
    clearTimeout(flightEnd);
    plane = null;
    update();
  }
  desk?.addEventListener('desk:depart', stopFlight);
  desk?.addEventListener('desk:flight', () => {
    clearTimeout(flightEnd);
    flightEnd = window.setTimeout(stopFlight, 2600);
  });
  desk?.addEventListener('desk:look', event => {
    if (reduce.matches || !desk.contains(art)) return;
    const { x, y } = (event as CustomEvent<Point>).detail;
    const box = desk.getBoundingClientRect();
    plane = { x: box.left + x * box.width, y: box.top + y * box.height };
    update();
  });
  return update;
}
