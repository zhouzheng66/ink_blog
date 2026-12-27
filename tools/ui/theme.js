// 创作台与博客可独立选择外观。先读取偏好，避免加载后切换底色。
(() => {
  const html = document.documentElement;
  const key = 'ink-studio-theme';
  let mode = 'light';
  try {
    if (localStorage.getItem(key) === 'dark') mode = 'dark';
  } catch {}
  html.dataset.theme = mode;
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('#theme');
    function apply() {
      html.dataset.theme = mode;
      button.title = mode === 'dark' ? '切换到浅色模式' : '切换到深色模式';
      button.setAttribute('aria-label', button.title);
    }
    button.onclick = () => {
      mode = mode === 'dark' ? 'light' : 'dark';
      apply();
      try { localStorage.setItem(key, mode); } catch {}
    };
    apply();
  });
})();
