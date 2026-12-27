import { bindDrag, type Point } from '../drag';
import { portraitLift } from '../portrait-lift';

interface DropTarget {
  preview(piece: HTMLElement): void;
  accepts(piece: HTMLElement): boolean;
  clear(): void;
}

const positionsKey = 'paper-positions';

export function movableDesk(desk: HTMLElement, target: DropTarget) {
  const pieces = desk.querySelectorAll<HTMLElement>('[data-piece]');
  const reset = desk.querySelector<HTMLButtonElement>('.rearrange')!;
  const hint = desk.querySelector<HTMLElement>('.desk-hint')!;
  const status = desk.querySelector<HTMLElement>('.desk-status')!;
  let positions: Record<string, Point> = {};
  let layer = 5;

  function update() {
    reset.hidden = Object.keys(positions).length === 0;
    hint.hidden = !reset.hidden;
    try { localStorage.setItem(positionsKey, JSON.stringify(positions)); } catch {}
  }

  function position(piece: HTMLElement, point?: Point) {
    const key = piece.dataset.piece!;
    if (!point) {
      piece.style.removeProperty('top');
      piece.style.removeProperty('left');
      piece.style.removeProperty('z-index');
      delete positions[key];
      return;
    }
    // 只保存桌面内的相对位置，为右下角的整理按钮留出空间。
    const maxX = .985 - piece.offsetWidth / desk.clientWidth;
    const maxY = .93 - piece.offsetHeight / desk.clientHeight;
    const x = Math.max(.015, Math.min(point.x, maxX));
    const y = Math.max(.04, Math.min(point.y, maxY));
    piece.style.left = x * 100 + '%';
    piece.style.top = y * 100 + '%';
    positions[key] = { x, y };
  }

  function setupPiece(piece: HTMLElement) {
    const lift = piece.dataset.piece === 'zhou' ? portraitLift(piece) : null;
    let origin: Point;
    let previous: Point | undefined;

    function move({ x, y }: Point) {
      position(piece, { x: (origin.x + x) / desk.clientWidth, y: (origin.y + y) / desk.clientHeight });
    }

    function pickUp() {
      origin = { x: piece.offsetLeft, y: piece.offsetTop };
      previous = positions[piece.dataset.piece!];
      piece.style.zIndex = String(++layer);
    }

    const cancel = bindDrag(piece, {
      start() {
        pickUp();
        piece.dataset.moving = '';
        lift?.start();
      },
      move(delta) {
        move(delta);
        target.preview(piece);
        lift?.move(delta);
      },
      end(cancelled) {
        if (cancelled || target.accepts(piece)) position(piece, previous);
        target.clear();
        delete piece.dataset.moving;
        lift?.end(cancelled);
        update();
      },
      nudge(delta) {
        pickUp();
        move(delta);
        update();
      },
    });
    window.addEventListener('blur', cancel);
    if (lift) {
      desk.addEventListener('desk:depart', lift.reset);
      reset.addEventListener('click', lift.reset);
    }
  }

  for (const piece of pieces) setupPiece(piece);
  try {
    const stored = JSON.parse(localStorage.getItem(positionsKey) || '{}');
    // 接续旧版橘猫的摆放位置。
    for (const piece of pieces) {
      const key = piece.dataset.piece!;
      const point = stored[key] ?? (key === 'zhou' ? stored.cat : null);
      if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) position(piece, point);
    }
  } catch {}
  update();
  reset.onclick = () => {
    for (const piece of pieces) position(piece);
    update();
    status.textContent = '桌面已整理';
  };
}
