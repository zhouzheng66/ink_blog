// offsetTop/Left 是未平移的停靠点。始终从这里起算，滚动回来时人物才能回到原位。
export function avoidControls(dock: HTMLElement, tools: HTMLElement, controls: Set<Element>) {
  const gap = 14;
  const folded = dock.hasAttribute('data-folded');
  const width = dock.offsetWidth + (folded ? 0 : tools.offsetWidth);
  const height = Math.max(dock.offsetHeight, tools.offsetHeight);
  const right = dock.offsetLeft + dock.offsetWidth;
  const bottom = dock.offsetTop + (dock.offsetHeight + height) / 2;
  const boxes = Array.from(controls, control => control.getBoundingClientRect())
    .filter(box => box.width && box.height && box.top < bottom + gap)
    .sort((a, b) => b.right - a.right);

  // 先尝试在原高度向左避让，提前给展开的工具留位。整行可点击的上下篇
  // 没有水平空隙时，逐行向上找最近的空位，避免把人物挤出屏幕。
  const above = boxes.map(box => Math.floor(box.top) - gap).sort((a, b) => b - a);
  for (const y of [bottom, ...above]) {
    if (y - height < gap) break;
    let x = right;
    for (const box of boxes) {
      if (box.top - gap >= y || box.bottom + gap <= y - height) continue;
      if (box.right + gap <= x - width) break;
      x = Math.min(x, Math.floor(box.left) - gap);
    }
    if (x - width < gap) continue;
    dock.removeAttribute('data-crowded');
    dock.style.setProperty('--aside', (x - right) + 'px ' + (y - bottom) + 'px');
    return;
  }
  // 横屏或大字号下没有完整空位，暂时让出点击区域，保留尺寸供下一帧重算。
  dock.setAttribute('data-crowded', '');
}
