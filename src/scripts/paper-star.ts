const star = document.querySelector<HTMLButtonElement>('.paper-star')!;
const scene = document.querySelector<SVGSVGElement>('.paper-flight')!;
const plane = scene.querySelector<SVGGElement>('.folded-plane')!;
const sparks = scene.querySelector<SVGGElement>('.plane-sparks')!;
const route = scene.querySelector<SVGPathElement>('#flight-route')!;
const trail = scene.querySelector<SVGUseElement>('#flight-trail use')!;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

star.onclick = () => {
  if (star.hasAttribute('data-flying')) return;
  star.setAttribute('data-flying', '');
  star.dispatchEvent(new CustomEvent('desk:flight', { bubbles: true }));

  const length = route.getTotalLength();
  const start = performance.now();
  trail.setAttribute('stroke-dasharray', `260 ${length}`);
  function frame(now: number) {
    const progress = Math.min(1, Math.max(0, (now - start) / 2600));
    if (progress === 1) {
      star.removeAttribute('data-flying');
      return;
    }
    // 共用一条路径，沿切线转动机头，用蒙版只露出纸飞机身后的虚线。
    const distance = reduce.matches ? 0 : length * progress;
    const p = route.getPointAtLength(distance);
    if (!reduce.matches) {
      star.dispatchEvent(new CustomEvent('desk:look', { bubbles: true, detail: { x: p.x / 600, y: p.y / 400 } }));
    }
    const next = route.getPointAtLength(distance + 1);
    const angle = reduce.matches ? -24 : Math.atan2(next.y - p.y, next.x - p.x) * 180 / Math.PI;
    const size = reduce.matches ? 1 : Math.min(1, progress * 14, (1 - progress) * 14);
    const pose = `translate(${p.x} ${p.y}) rotate(${angle}) scale(${size})`;
    plane.setAttribute('transform', pose);
    sparks.setAttribute('transform', pose);
    trail.setAttribute('stroke-dashoffset', String(260 - distance));
    scene.style.opacity = String(size);
    if (reduce.matches) window.setTimeout(() => star.removeAttribute('data-flying'), 1000);
    else requestAnimationFrame(frame);
  }
  frame(start);
};

export {};
