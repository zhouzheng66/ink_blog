import { movableDesk } from './desk/move';
import { setupPortrait } from './desk/portrait';

const desk = document.querySelector<HTMLElement>('.desk')!;
const status = desk.querySelector<HTMLElement>('.desk-status')!;
const portrait = setupPortrait(desk);
movableDesk(desk, portrait.coffee);

const photos = [
  ['ocean', '夏日海边的白帆', 'Summer'],
  ['walk', '山坡上的小屋', 'Slow walks'],
  ['design', '几何色彩拼贴', 'Play time'],
  ['write', '窗边的电脑', 'Hello world!'],
];
const snapshot = desk.querySelector<HTMLButtonElement>('.snapshot')!;
let current = 0;
snapshot.onclick = () => {
  current = (current + 1) % photos.length;
  const [file, alt, label] = photos[current];
  snapshot.querySelector('img')!.src = '/paper/' + file + '.webp';
  snapshot.querySelector('img')!.alt = alt;
  snapshot.querySelector('span')!.textContent = label;
  status.textContent = alt;
};

const checklist = desk.querySelectorAll<HTMLButtonElement>('.memo button');
const key = 'desk-todos-' + new Date().toLocaleDateString('sv-SE');
let done = [true, false, false];
try {
  const day = JSON.parse(localStorage.getItem('paper-todos') || 'null');
  if (day?.key === key && Array.isArray(day.done)) done = day.done;
} catch {}
checklist.forEach((button, i) => {
  button.disabled = false;
  button.setAttribute('aria-checked', String(!!done[i]));
  button.onclick = () => {
    done[i] = !done[i];
    button.setAttribute('aria-checked', String(done[i]));
    try { localStorage.setItem('paper-todos', JSON.stringify({ key, done })); } catch {}
    if (done.every(Boolean)) portrait.celebrate();
  };
});
