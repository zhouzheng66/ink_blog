export function setupPortrait(desk: HTMLElement) {
  const mascot = desk.querySelector<HTMLElement>('.mascot')!;
  const speech = desk.querySelector<HTMLElement>('.desk-speech')!;
  const head = mascot.querySelector<HTMLButtonElement>('.pat')!;
  const badge = mascot.querySelector<HTMLButtonElement>('.bear-pin')!;
  const laptop = mascot.querySelector<HTMLButtonElement>('.laptop')!;
  const cup = desk.querySelector<HTMLButtonElement>('.cup')!;
  const status = desk.querySelector<HTMLElement>('.desk-status')!;
  const confetti = desk.querySelector<SVGSVGElement>('.desk-confetti')!;
  let timer = 0;
  let strokes = 0;
  let last = 0;

  function settle() {
    window.clearTimeout(timer);
    speech.hidden = true;
    delete mascot.dataset.mood;
  }

  function react(mood: string, line: string, duration = 1900, announce = true) {
    if (mascot.hasAttribute('data-dizzy')) return;
    settle();
    const high = mascot.offsetTop < desk.clientHeight * .14;
    const x = mascot.offsetLeft + mascot.offsetWidth * .5;
    speech.textContent = line;
    confetti.style.setProperty('--from-x', (x / desk.clientWidth * 600) + 'px');
    confetti.style.setProperty('--from-y', ((mascot.offsetTop + mascot.offsetHeight * .61) / desk.clientHeight * 400) + 'px');
    speech.classList.toggle('under', high);
    speech.hidden = false;
    const margin = speech.offsetWidth / 2;
    speech.style.left = Math.min(desk.clientWidth - margin, Math.max(margin, x)) + 'px';
    speech.style.top = (mascot.offsetTop + (high ? mascot.offsetHeight * .95 : mascot.offsetHeight * .03)) + 'px';
    if (announce) status.textContent = line;
    mascot.dataset.mood = mood;
    timer = window.setTimeout(settle, duration);
  }

  function hint(button: HTMLElement, line: string) {
    const show = () => {
      if (mascot.dataset.mood && mascot.dataset.mood !== 'hello') return;
      react('hello', line, 1600, false);
    };
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' && !event.buttons) show();
    });
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) show(); });
    button.addEventListener('pointerleave', () => { if (mascot.dataset.mood === 'hello') settle(); });
  }

  hint(head, '嗨，来摸摸头？');
  hint(badge, '发现草莓熊！');
  hint(laptop, '点电脑，画一格');
  head.onclick = () => {
    const now = performance.now();
    strokes = now - last < 1600 ? strokes + 1 : 1;
    last = now;
    if (strokes === 3) {
      strokes = 0;
      react('ears', '喵？', 2800);
    } else {
      react('wink', strokes === 1 ? '嘿，你好呀！' : '头发要乱啦～', 1300);
    }
  };
  badge.onclick = () => react('berry', '送你一颗草莓！', 2200);
  laptop.addEventListener('click', settle);
  desk.addEventListener('desk:flight', settle);
  desk.addEventListener('desk:pixel', () => {
    if (!mascot.hasAttribute('data-away') && !mascot.hasAttribute('data-moving')) {
      react('wink', '又有人来画画啦！', 2300, false);
    }
  });
  desk.addEventListener('desk:depart', settle);
  desk.querySelector('.rearrange')!.addEventListener('click', settle);

  function nearFace(piece: HTMLElement) {
    if (piece !== cup) return false;
    const dx = (piece.offsetLeft + piece.offsetWidth / 2 - mascot.offsetLeft) / mascot.offsetWidth - .47;
    const dy = (piece.offsetTop + piece.offsetHeight / 2 - mascot.offsetTop) / mascot.offsetHeight - .46;
    return Math.hypot(dx, dy) < .39;
  }

  const coffee = {
    preview(piece: HTMLElement) {
      if (piece === mascot) { settle(); return; }
      if (piece !== cup) return;
      const next = nearFace(piece) ? 'offer' : 'invite';
      if (mascot.dataset.mood !== next) {
        react(next, next === 'offer' ? '松手，干杯！' : '请我喝一口？', 4000, false);
      }
    },
    accepts(piece: HTMLElement) {
      if (!nearFace(piece)) return false;
      react('coffee', '满电开工！', 2500);
      return true;
    },
    clear() {
      if (['invite', 'offer'].includes(mascot.dataset.mood || '')) settle();
    },
  };
  return { coffee, celebrate: () => react('finished', '今天的清单，搞定！', 2300) };
}
