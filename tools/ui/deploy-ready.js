import { $, dialog, icon } from './common.js';
import { review } from './publish.js';

export const readyMarkup = `
  <section id="deploy-ready" aria-labelledby="ready-origin" hidden>
    <div class="ready-site">
      ${icon('validate')}
      <div>
        <strong id="ready-origin"></strong>
        <small id="ready-alternate" hidden></small>
      </div>
    </div>
    <p id="ready-warning" role="status" hidden></p>
    <p id="ready-hint"></p>
    <footer>
      <button class="quiet" id="edit-server">修改设置</button>
      <button id="ready-upgrade-check">检查升级</button>
      <button data-close>稍后发布</button>
      <button id="use-server" class="primary">检查整站</button>
    </footer>
  </section>`;

export function hideReady() {
  $('#deploy-ready').hidden = true;
  $('#dialog-title').textContent = '服务器设置';
}

export function showReady(origin, result, title) {
  const alternate = result.origins?.find(url => url !== origin);
  $('#dialog-title').textContent = title;
  $('#ready-origin').textContent = origin;
  $('#ready-alternate').hidden = !alternate;
  $('#ready-alternate').textContent = alternate ? '备用地址 · ' + alternate : '';
  $('#ready-warning').hidden = !result.warning;
  $('#ready-warning').textContent = result.warning || '';
  $('#ready-hint').textContent = [
    '部署不会自动发布文章。检查后可预览整站，确认后才会发布。',
    $('#editor').hidden ? '' : '编辑器中尚未保存的修改不会参与发布。',
  ].join('');
  $('#use-server').onclick = () => review(true, origin);
  $('#edit-server').onclick = () => {
    hideReady();
    $('#host').focus();
  };
  $('#deploy-ready').hidden = false;
  dialog.scrollTop = 0;
}
