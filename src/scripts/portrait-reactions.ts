const reactions = {
  wave: ['我也来啦！', 1900],
  love: ['送你一颗心！', 2000],
  spark: ['有灵感了！', 1850],
  tune: ['一起摇摆～', 2150],
  snooze: ['眯一小会儿…', 2650],
  curious: ['下一篇读什么？', 1850],
  wink: ['嘿，又见面啦！', 1500],
  ears: ['喵？', 2000],
} as const;
type Mood = keyof typeof reactions;

// 点击时一轮内不重复，第三次连续轻点仍然能找到猫耳彩蛋。
function shuffledMoods() {
  const choices: Mood[] = ['wave', 'love', 'spark', 'tune', 'snooze', 'curious', 'wink'];
  let bag: Mood[] = [];
  return (last?: Mood) => {
    if (!bag.length) bag = [...choices];
    const available = bag.filter(mood => mood !== last);
    const pool = available.length ? available : bag;
    const next = pool[Math.floor(Math.random() * pool.length)];
    bag.splice(bag.indexOf(next), 1);
    return next;
  };
}

export function setupReactions(dock: HTMLElement, home: HTMLElement | null) {
  const button = dock.querySelector<HTMLButtonElement>('.sidekick-button')!;
  const words = dock.querySelector<HTMLElement>('.sidekick-words')!;
  const desk = home?.closest('.desk');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const pick = shuffledMoods();
  const pickIdle = shuffledMoods();
  let owner: HTMLElement | null = null;
  let last: Mood | undefined;
  let finish = 0;
  let idle = 0;
  let hover = 0;
  let taps = 0;
  let lastTap = -Infinity;

  function ready(host: HTMLElement) {
    return !document.hidden && !reduce.matches && host.getClientRects().length > 0
      && !host.matches('[data-moving], [data-landing], [data-dizzy], [data-folded], [data-away], [data-mood]')
      && !document.querySelector('dialog[open], [data-flying], [data-moving]');
  }

  function schedule() {
    window.clearTimeout(idle);
    if (document.hidden || reduce.matches) return;
    idle = window.setTimeout(() => {
      const host = dock.hidden ? home : dock;
      if (host && ready(host) && !host.matches(':hover, :has(:focus-visible)')) {
        play(host, pickIdle(last));
      } else schedule();
    }, 9000 + Math.random() * 9000);
  }

  function stop() {
    window.clearTimeout(finish);
    window.clearTimeout(hover);
    window.clearTimeout(idle);
    if (owner && owner.dataset.mood === last) delete owner.dataset.mood;
    owner = null;
    words.textContent = '';
  }

  function clear() {
    stop();
    schedule();
  }

  function play(host: HTMLElement, mood: Mood, speak = false) {
    stop();
    const [line, duration] = reactions[mood];
    owner = host;
    host.dataset.mood = last = mood;
    if (speak) words.textContent = line;
    finish = window.setTimeout(clear, duration);
  }

  button.addEventListener('click', () => {
    const now = performance.now();
    taps = now - lastTap < 1200 ? taps + 1 : 1;
    lastTap = now;
    play(dock, taps === 3 ? 'ears' : pick(last), true);
    if (taps === 3) taps = 0;
  });
  button.addEventListener('pointerenter', event => {
    if (event.buttons || event.pointerType !== 'mouse') return;
    hover = window.setTimeout(() => {
      if (ready(dock)) play(dock, pickIdle(last));
    }, 240);
  });
  button.addEventListener('pointerleave', () => window.clearTimeout(hover));

  // 原有的桌面彩蛋优先。打断自动表情时不清除用户触发的表情。
  function interruptDesk() { if (owner === home) clear(); }
  for (const type of ['pointerover', 'pointerdown', 'focusin', 'desk:flight']) {
    desk?.addEventListener(type, interruptDesk, true);
  }
  document.addEventListener('visibilitychange', clear);
  reduce.addEventListener('change', clear);
  schedule();
  return clear;
}
