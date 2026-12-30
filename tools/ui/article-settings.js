import { $, dialog } from './common.js';

export function setupArticleSettings() {
  const editor = $('#editor');
  const panel = $('#article-settings');
  const toggle = $('#focus');
  const state = editor.elements.namedItem('publication');
  const description = $('#status-description');

  function setExpanded(expanded) {
    // 保留控件和未保存的值，收起时将整栏移出键盘导航。
    panel.inert = !expanded;
    toggle.setAttribute('aria-expanded', String(expanded));
    const label = expanded ? '收起文章设置' : '展开文章设置';
    toggle.querySelector('span').textContent = label;
    toggle.title = expanded ? label : label + '（Esc）';
  }

  toggle.onclick = event => {
    setExpanded(panel.inert);
    // 键盘操作保留开关焦点。鼠标或桌面菜单收起设置后可以直接继续写作。
    const keyboard = event.detail === 0 && document.activeElement === toggle;
    if (panel.inert && !keyboard && matchMedia('(pointer: fine)').matches)
      $('#body').focus({ preventScroll: true });
  };
  editor.addEventListener('invalid', event => {
    if (panel.inert && panel.contains(event.target)) {
      setExpanded(true);
      // 浏览器会立刻定位校验失败的控件，无需等待侧栏滑入。
      $('.workspace').getAnimations({ subtree: true }).forEach(animation => animation.finish());
    }
  }, true);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.inert && !event.isComposing && !dialog.open)
      setExpanded(true);
  });

  return {
    reset(article) {
      setExpanded(true);
      state.value = article?.status === 'published' ? 'published' : 'draft';
    },
    get status() { return state.value; },
    update(article) {
      const draft = state.value === 'draft';
      const unpublish = draft && article?.visible;
      const scheduled = !draft && Date.parse($('#date').value) > Date.now();
      $('#save').textContent = draft ? '保存草稿' : '保存文章';
      description.classList.toggle('warning', !!unpublish);
      description.textContent = unpublish ? '若已上线，下次发布整站时将下线。'
        : draft ? '仅在本机可见，不会随整站发布。'
        : scheduled ? '到达发布时间前，访客不可见。' : '保存到本机后，随下次整站发布。';
      $('#schedule-note').hidden = !scheduled;
    },
  };
}
