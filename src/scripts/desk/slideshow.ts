const interval = 5000;

// 相框只用相册已有的缩略图。打开大图时交给浏览器里的相册控件翻页。
export function setupSlideshow(
  frame: HTMLButtonElement, dialog: HTMLDialogElement, thumbs: HTMLImageElement[], cover: number,
) {
  if (thumbs.length < 2) return;
  const picture = frame.querySelector('picture')!;
  const photo = picture.querySelector('img')!;
  const caption = frame.querySelector('.photo-label')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let current = cover;
  let cursor = cover;
  let visible = false;
  let hovered = false;
  let pressed = false;
  let timer = 0;

  function display(index: number, fade: boolean) {
    if (index === current) return;
    const thumb = thumbs[index];
    if (fade) {
      picture.style.backgroundImage = 'url("' + photo.src + '")';
      const transition = photo.animate([{ opacity: 0 }, { opacity: 1 }], 450);
      transition.onfinish = () => picture.style.removeProperty('background-image');
    }
    photo.src = thumb.src;
    photo.alt = thumb.alt || '第 ' + (index + 1) + ' 张照片';
    caption.textContent = thumb.alt || '相册';
    current = index;
  }

  function schedule() {
    window.clearTimeout(timer);
    const paused = !visible || document.hidden || reduced.matches || dialog.open || hovered || pressed;
    timer = paused ? 0 : window.setTimeout(advance, interval);
  }

  async function advance() {
    const ticket = timer;
    const next = (cursor + 1) % thumbs.length;
    const image = new Image();
    image.src = thumbs[next].src;
    // 慢图加载期间可能已打开相册或开始拖动。失效的请求不能改变相框。
    await image.decode().catch(() => {});
    if (ticket !== timer) return;
    cursor = next;
    if (image.naturalWidth) display(next, true);
    schedule();
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(frame);
  document.addEventListener('visibilitychange', schedule);
  reduced.addEventListener('change', schedule);
  frame.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') { hovered = true; schedule(); }
  });
  frame.addEventListener('pointerleave', () => { hovered = false; schedule(); });
  frame.addEventListener('pointerdown', () => { pressed = true; schedule(); });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    frame.addEventListener(event, () => { pressed = false; schedule(); });
  }

  return {
    pause() {
      schedule();
      return current;
    },
    resume(index: number) {
      cursor = index;
      display(index, false);
      schedule();
    },
  };
}
