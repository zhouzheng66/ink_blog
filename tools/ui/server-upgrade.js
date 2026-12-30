import { $ } from './common.js';

export const upgradeMarkup = `
  <section id="upgrade-panel" aria-labelledby="upgrade-heading">
    <div class="deploy-row">
      <div>
        <strong id="upgrade-heading">服务器程序</strong>
        <small>保存设置并检查服务器版本。</small>
      </div>
      <button id="upgrade-check">检查升级</button>
    </div>
    <div id="upgrade-info" hidden>
      <strong id="upgrade-target"></strong>
      <dl>
        <div><dt>本地客户端版本</dt><dd id="upgrade-local"></dd></div>
        <div><dt>服务器程序版本</dt><dd id="upgrade-server"></dd></div>
      </dl>
      <p id="upgrade-status" role="status"></p>
      <small id="upgrade-backup" hidden></small>
      <details id="upgrade-changes" hidden>
        <summary>查看更新内容</summary>
        <ul></ul>
      </details>
      <div id="upgrade-actions" hidden>
        <p>升级会先备份，网站和像素墙将短暂停服。文章、发布记录、域名、证书和像素墙数据都会保留。升级失败会自动回滚。</p>
        <button id="upgrade" class="primary">一键升级</button>
      </div>
    </div>
  </section>`;

export function upgradePanel(start) {
  const info = $('#upgrade-info');
  const changes = $('#upgrade-changes');
  const button = $('#upgrade');

  function reset() {
    info.hidden = $('#upgrade-actions').hidden = true;
    button.onclick = null;
    changes.open = false;
  }

  function show(config, result, fingerprint) {
    reset();
    info.hidden = false;
    info.dataset.state = result.state;
    $('#upgrade-target').textContent = config.origin;
    $('#upgrade-local').textContent = result.localVersion || '未知';
    $('#upgrade-server').textContent = result.serverVersion || '未识别';
    $('#upgrade-status').textContent = result.message;
    const backup = $('#upgrade-backup');
    backup.hidden = !result.backup;
    backup.textContent = result.backup ? '服务器备份目录 · ' + config.dir + '/' + result.backup : '';
    changes.hidden = !result.changes?.length;
    changes.querySelector('ul').replaceChildren(...(result.changes || []).map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
    // 仅使用本次检查返回的目标和确认凭据，编辑设置后立即撤销按钮。
    if (result.state === 'available' && result.token) {
      $('#upgrade-actions').hidden = false;
      button.onclick = () => start({ ...config, token: result.token, fingerprint });
    }
    $('#upgrade-panel').scrollIntoView({ block: 'nearest' });
  }
  return { reset, show };
}
