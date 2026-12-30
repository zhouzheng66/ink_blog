import { setupSlideshow } from './slideshow';

function setupViewer(dialog: HTMLDialogElement, frame: HTMLButtonElement) {
  const stage = dialog.querySelector<HTMLElement>('.album-stage');
  if (!stage) return;
  const photo = stage.querySelector<HTMLImageElement>('[data-photo]')!;
  const preview = stage.querySelector<HTMLImageElement>('[data-preview]')!;
  const message = stage.querySelector('p')!;
  const caption = dialog.querySelector('figcaption')!;
  const position = dialog.querySelector<HTMLElement>('.album-position')!;
  const strip = dialog.querySelector<HTMLElement>('.album-strip')!;
  const links = Array.from(strip.querySelectorAll('a'));
  let current = links.findIndex(link => link.hasAttribute('aria-current'));
  const slideshow = setupSlideshow(frame, dialog, links.map(link => link.querySelector('img')!), current);

  function show(index: number) {
    const previous = links[current];
    previous.removeAttribute('aria-current');
    previous.tabIndex = -1;
    current = (index + links.length) % links.length;
    const link = links[current];
    link.tabIndex = 0;
    link.setAttribute('aria-current', 'true');
    if (strip.contains(document.activeElement)) link.focus({ preventScroll: true });
    strip.scrollLeft = link.offsetLeft - (strip.clientWidth - link.offsetWidth) / 2;

    const thumb = link.querySelector('img')!;
    const text = thumb.alt;
    position.textContent = (current + 1) + ' / ' + links.length;
    caption.textContent = text;
    message.hidden = true;
    // 大图按需加载。网络较慢时先显示本张缩略图，避免上一张照片和新说明同时出现。
    photo.hidden = true;
    preview.hidden = false;
    preview.src = thumb.src;
    photo.alt = text || '第 ' + (current + 1) + ' 张照片';
    photo.src = link.href;
  }

  photo.onload = photo.onerror = () => {
    preview.hidden = true;
    photo.hidden = !photo.naturalWidth;
    message.hidden = !photo.hidden;
  };
  if (links.length > 1) {
    links.forEach((link, index) => {
      link.onclick = event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        show(index);
      };
    });
    dialog.querySelector<HTMLButtonElement>('[data-previous]')!.onclick = () => show(current - 1);
    dialog.querySelector<HTMLButtonElement>('[data-next]')!.onclick = () => show(current + 1);
    dialog.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      switch (event.key) {
        case 'ArrowLeft': show(current - 1); break;
        case 'ArrowRight': show(current + 1); break;
        case 'Home': show(0); break;
        case 'End': show(links.length - 1); break;
        default: return;
      }
      event.preventDefault();
    });
    // 只在大图上识别单指横滑，保留浏览器的纵向滚动和双指缩放。
    let start: PointerEvent | null = null;
    stage.onpointerdown = event => {
      start = event.isPrimary && event.pointerType === 'touch' ? event : null;
    };
    stage.onpointercancel = () => { start = null; };
    stage.onpointerup = event => {
      if (!start || start.pointerId !== event.pointerId) return;
      const dx = event.clientX - start.clientX;
      const dy = event.clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > Math.max(40, Math.abs(dy) * 1.5)) show(current + (dx < 0 ? 1 : -1));
    };
  }
  dialog.addEventListener('close', () => slideshow?.resume(current));
  return () => show(slideshow?.pause() ?? current);
}

const album = document.querySelector<HTMLDialogElement>('#album')!;
const frame = document.querySelector<HTMLButtonElement>('.snapshot')!;
const displayPhoto = setupViewer(album, frame);
function openAlbum() {
  if (album.open) return;
  album.showModal();
  displayPhoto?.();
}

frame.onclick = openAlbum;
album.querySelector<HTMLButtonElement>('[data-album-close]')!.onclick = () => album.close();
album.onclick = event => {
  if (event.target === album) album.close();
};
album.onclose = () => {
  if (location.hash === '#album') history.replaceState(history.state, '', location.pathname + location.search);
  frame.focus({ preventScroll: true });
};

function previewAlbum() {
  if (location.hash === '#album') openAlbum();
}
window.addEventListener('hashchange', previewAlbum);
previewAlbum();

export {};
