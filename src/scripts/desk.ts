import { movableDesk } from './desk/move';
import { setupPortrait } from './desk/portrait';

const desk = document.querySelector<HTMLElement>('.desk')!;
const portrait = setupPortrait(desk);
movableDesk(desk, portrait.coffee);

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
