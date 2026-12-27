'use strict';

const find = selector => document.querySelector(selector);
const search = find('#search');
const topic = find('#topic');
const statusMenu = find('#status');
const flag = find('#flag');
const clearButton = find('#reset');
const buttons = [...document.querySelectorAll('nav button')];

// 统一全角、大小写和连接符，让 ERC721 和 ERC-721 都能找到同一篇。
function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[\s\-_.·/]/g, '');
}

const sections = [...document.querySelectorAll('.group')].map(section => {
  const name = section.querySelector('h2 b').textContent;
  const notes = [...section.querySelectorAll('li')].map(element => ({
    element,
    terms: normalize([name, element.dataset.search, element.textContent].join(' '))
  }));
  return { section, notes, count: section.querySelector('h2 span') };
});

function updateCatalog() {
  const words = search.value.trim().split(/\s+/).map(normalize);
  let total = 0;
  for (const { section, notes, count } of sections) {
    const inTopic = !topic.value || section.id === topic.value;
    let visible = 0;
    for (const { element, terms } of notes) {
      const { status, tag } = element.dataset;
      const matches = inTopic && (!statusMenu.value || statusMenu.value === status)
        && (!flag.value || flag.value === tag) && words.every(word => terms.includes(word));
      element.hidden = !matches;
      if (matches) visible++;
    }
    section.hidden = visible === 0;
    count.textContent = visible + ' 条';
    total += visible;
  }
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.id === topic.value)));
  clearButton.hidden = !(topic.value || statusMenu.value || flag.value || search.value);
  find('#empty').hidden = total !== 0;
  find('#count').textContent = '共 ' + total + ' 条';
}

function applyFilters() {
  updateCatalog();
  const catalog = find('#catalog');
  if (catalog.getBoundingClientRect().top < 0) catalog.scrollIntoView({ block: 'start' });
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    topic.value = button.dataset.id;
    applyFilters();
  });
}
search.addEventListener('input', applyFilters);
for (const menu of [topic, statusMenu, flag]) menu.addEventListener('change', applyFilters);
clearButton.addEventListener('click', () => {
  for (const control of [search, topic, statusMenu, flag]) control.value = '';
  applyFilters();
  search.focus({ preventScroll: true });
});
updateCatalog();
