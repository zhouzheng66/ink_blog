import { frameAt, colors, width } from './wall.mjs';
import { localURL } from './local-url.js';

const $ = key => document.querySelector(key);
$('#studio').href = localURL(4322);
$('#wall').href = localURL(4321, '/#pixel-wall');

const canvas = $('canvas').getContext('2d');
const slider = $('#version');
const dialog = $('dialog');
let seed = [], log = [], paused = false, selected = 0, timer = 0, confirming;
const when = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function say(text) {
  clearTimeout(timer);
  $('.note').textContent = text;
  timer = setTimeout(() => { $('.note').textContent = ''; }, 4000);
}
function draw(id) {
  selected = id;
  slider.value = String(id);
  $('#frame').textContent = id === log.length ? '最新画面 · #' + id : '历史预览 · #' + id;
  $('#restore').disabled = id >= log.length;
  $('#latest').disabled = id === log.length;
  const { pixels } = frameAt(seed, log, id);
  pixels.forEach((color, i) => {
    canvas.fillStyle = colors[color][1];
    canvas.fillRect(i % width, Math.floor(i / width), 1, 1);
  });
  const items = $('#history');
  items.replaceChildren();
  // 历史很长时，列表只显示选择位置前后的记录，滑块仍可以到达全部版本。
  const start = Math.max(0, Math.min(log.length - 19, id - 9));
  for (let i = Math.min(log.length, start + 19); i >= start; i--) {
    const row = log[i - 1];
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.setAttribute('aria-current', String(i === id));
    const text = document.createElement('span');
    text.textContent = '#' + i + '　' + (!row ? '初始插画' : row.target !== null ? '恢复到 #' + row.target : row.nick);
    const time = document.createElement('small');
    time.textContent = row ? when.format(row.at) : '';
    button.append(text, time);
    button.onclick = () => draw(i);
    li.append(button);
    items.append(li);
  }
}
async function sync() {
  try {
    const version = log.length;
    const res = await fetch('/state?since=' + version);
    if (!res.ok) throw Error();
    const data = await res.json();
    if (version !== log.length) return;
    const follow = selected === log.length;
    if (data.seed) { seed = data.seed; log = []; }
    log.push(...data.events);
    paused = data.paused;
    slider.max = String(log.length);
    slider.disabled = !log.length;
    $('#pause').textContent = paused ? '重新开放落笔' : '暂停落笔';
    $('#pause').disabled = false;
    $('#status').textContent = '本机共创墙　·　' + (paused ? '已暂停' : '开放中') +
      '　·　' + log.filter(row => row.target === null).length + ' 笔　·　' + (log.length + 1) + ' 个版本';
    draw(follow ? log.length : Math.min(selected, log.length));
  } catch { $('#status').textContent = '连接中断，正在重试…'; }
}
async function manage(data) {
  try {
    const response = await fetch('/manage', { method: 'POST', headers: {
      'Content-Type': 'application/json', 'X-Ink': 'manage',
    }, body: JSON.stringify(data) });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    selected = log.length;
    say('target' in data ? '已恢复，原先的记录也保留了。' : data.pause ? '已暂停落笔。' : '已开放落笔。');
  } catch (e) { say(e.message); }
  await sync();
}
$('#pause').onclick = () => manage({ version: log.length, pause: !paused });
slider.oninput = () => draw(Number(slider.value));
$('#latest').onclick = () => draw(log.length);
$('#restore').onclick = () => {
  confirming = { target: selected, version: log.length };
  $('#summary').textContent = '访客将看到版本 #' + selected + ' 的画面。当前版本 #' + log.length + ' 仍可恢复。';
  dialog.showModal();
};
$('#cancel').onclick = () => dialog.close();
$('#confirm').onclick = () => { dialog.close(); void manage(confirming); };
const stream = new EventSource('/events');
stream.onmessage = sync;
stream.onerror = () => { $('#status').textContent = '连接中断，正在重试…'; };
