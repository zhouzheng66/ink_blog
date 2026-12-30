import { $, escape, icon, modal } from './common.js';
import { localURL } from './local-url.js';

export function albumDialog() {
  modal('主页相册', `
    <section id="album-manager">
      <p>主页相框先显示封面，再按顺序每 5 秒换一张。照片保存在本机，随整站发布后公开。</p>
      <div class="album-toolbar">
        <input id="album-files" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple hidden>
        <button id="album-add" aria-describedby="album-formats">${icon('plus')}添加照片</button>
        <small id="album-formats">可多选 JPG、PNG、WebP、AVIF，每张最多 10 MB</small>
      </div>
      <div id="album-empty">
        <div aria-hidden="true">${icon('picture')}</div>
        <strong>还没有照片</strong>
        <small>第一张照片会自动成为封面</small>
      </div>
      <ul id="album-photos" aria-label="照片列表"></ul>
      <footer>
        <div role="status" id="album-status"></div>
        <a id="album-preview" class="quiet" href="${localURL(4321, '/#album')}" target="_blank" rel="noopener">预览相册${icon('arrow')}</a>
        <button id="album-save" class="primary" disabled>保存说明</button>
      </footer>
    </section>
    <dialog id="album-confirm" aria-labelledby="confirm-title" aria-describedby="confirm-detail">
      <form method="dialog">
        <h2 id="confirm-title"></h2>
        <p id="confirm-detail"></p>
        <footer>
          <button value="cancel" autofocus>取消</button>
          <button class="danger" value="ok"></button>
        </footer>
      </form>
    </dialog>`);
}

// 使用页面内的确认框，独立版 WebKit 也能正常取消。
export function confirmAction(title, detail, action) {
  const prompt = $('#album-confirm');
  $('#confirm-title').textContent = title;
  $('#confirm-detail').textContent = detail;
  prompt.querySelector('[value=ok]').textContent = action;
  prompt.returnValue = '';
  prompt.showModal();
  return new Promise(resolve => {
    prompt.addEventListener('close', () => resolve(prompt.returnValue === 'ok'), { once: true });
  });
}

export function photoCard({ id, caption }, index, count, cover) {
  const label = `第 ${index + 1} 张照片`;
  return `
    <li data-index="${index}" aria-label="${label}">
      <img src="/album/${escape(id)}-thumb.webp" alt="${escape(caption || label)}" loading="lazy">
      <input type="text" maxlength="80" aria-label="${label}的说明" placeholder="添加说明（选填）" value="${escape(caption)}">
      <div class="album-actions">
        <button data-action="cover" aria-pressed="${id === cover}" ${id === cover ? 'disabled' : ''}>
          ${id === cover ? icon('validate') + '主页封面' : '设为封面'}
        </button>
        <button data-action="prev" title="前移" aria-label="前移${label}" ${index ? '' : 'disabled'}>${icon('chevron')}</button>
        <button data-action="next" title="后移" aria-label="后移${label}" ${index < count - 1 ? '' : 'disabled'}>${icon('chevron')}</button>
        <button data-action="delete" title="删除" aria-label="删除${label}">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7"/>
          </svg>
        </button>
      </div>
    </li>`;
}
