import { $, dialog, request } from './common.js';
import { field, value } from './ai.js';

export function sshFields(saved) {
  const [address = '', user = ''] = (saved?.sshAlias ? '' : saved?.host || '').split('@').reverse();
  return `
    <div class="ssh-chooser">
      <label for="ssh-alias">本机 SSH 主机 <small>~/.ssh/config</small></label>
      <button type="button" id="ssh-refresh" class="quiet">刷新</button>
      <select id="ssh-alias"><option value="">手动输入</option></select>
      <small role="status" id="ssh-status"></small>
    </div>
    <div class="pair" id="ssh-manual">
      ${field('host', '服务器 IP 或 SSH 别名', address)}
      ${field('username', '登录用户名（可选）', user)}
    </div>
    <section id="ssh-info" aria-label="已选 SSH 主机" hidden>
      <dl>
        <div><dt>主机地址</dt><dd id="ssh-hostname"></dd></div>
        <div><dt>登录用户</dt><dd id="ssh-user"></dd></div>
        <div><dt>端口</dt><dd id="ssh-port"></dd></div>
      </dl>
      <details><summary>私钥路径</summary><div id="ssh-keys"></div></details>
      <small id="ssh-method"></small>
    </section>`;
}

export function sshHosts(saved, onChange) {
  const select = $('#ssh-alias');
  const status = $('#ssh-status');
  const domain = $('#domain');
  const initial = saved?.sshAlias || '';
  let generation = 0, selected;
  const active = token => token === generation && select.isConnected && dialog.open;

  function display(info) {
    $('#ssh-hostname').textContent = [info.hostname, info.ip && info.ip !== info.hostname ? info.ip : '']
      .filter(Boolean).join(' · ');
    $('#ssh-user').textContent = info.username;
    $('#ssh-port').textContent = info.port;
    const keys = $('#ssh-keys');
    const files = info.identityFiles || [];
    keys.replaceChildren(...files.map(path => {
      const line = document.createElement('code');
      line.textContent = path;
      return line;
    }));
    $('#ssh-method').textContent = files.length
      ? '连接时由 OpenSSH 按别名使用本机配置。这里只显示候选路径。'
      : '未找到私钥路径。OpenSSH 仍可使用本机 SSH Agent 或已填写的密码。';
    keys.parentElement.hidden = !files.length;
    keys.parentElement.open = files.length === 1;
    keys.previousElementSibling.textContent = '私钥路径（' + files.length + '）';
    $('#ssh-info').hidden = false;
    domain.placeholder = info.ip ? '留空使用 http://' + info.ip : '请填写访问域名或 IPv4';
    status.textContent = info.ip ? '' : '未取得可用 IPv4，请在下方填写访问域名或 IPv4。';
  }

  // 始终保留原别名作为目标，不能用解析结果覆盖端口、跳板机或身份选择规则。
  async function load(alias, refresh, opening = false) {
    const token = ++generation;
    selected = null;
    $('#ssh-manual').hidden = !!alias;
    $('#ssh-info').hidden = true;
    $('#deploy-panel').disabled = !!alias;
    domain.placeholder = '留空使用 HTTP 访问 IP，填写域名使用 HTTPS';
    status.classList.remove('error');
    status.textContent = refresh ? '正在读取本机配置…' : '';
    try {
      if (refresh) {
        const aliases = await request('sshHosts');
        if (!active(token)) return;
        select.replaceChildren(new Option('手动输入', ''), ...aliases.map(name => new Option(name, name)));
        if (alias && !aliases.includes(alias)) {
          select.add(new Option(alias + '（配置已移除）', alias));
          select.value = alias;
          throw Error('本机配置中未找到该主机，请重新选择或手动输入。');
        }
        select.value = alias;
        if (!aliases.length) status.textContent = '未找到 SSH 主机，可手动填写服务器地址。';
      }
      if (!alias) return;
      status.textContent = '正在读取主机信息…';
      const info = await request('sshHost', { alias });
      if (!active(token)) return;
      if (info.alias !== alias) throw Error('SSH 配置已变化，请刷新。');
      display(info);
      if (opening && saved?.sshRevision && saved.sshRevision !== info.revision) {
        onChange();
        status.textContent = '本机 SSH 配置已变化，请核对主机信息后重新保存。';
      }
      selected = info;
      $('#deploy-panel').disabled = false;
    } catch (error) {
      if (!active(token)) return;
      status.classList.add('error');
      status.textContent = error.message;
    }
  }

  if (initial) select.add(new Option(initial, initial, true, true));
  select.onchange = () => {
    onChange();
    load(select.value, false);
  };
  $('#ssh-refresh').onclick = () => {
    if (select.value) onChange();
    load(select.value, true);
  };
  load(initial, true, true);

  return () => {
    const alias = select.value;
    if (alias) {
      if (selected?.alias !== alias) throw Error('请等待读取 SSH 主机信息，或刷新配置后重试。');
      if (!selected.ip && !value('domain')) throw Error('请填写访问域名或 IPv4。');
      return { host: alias, sshAlias: alias, sshRevision: selected.revision };
    }
    if (!value('host')) throw Error('请填写服务器 IP 或 SSH 别名。');
    return { host: [value('username'), value('host')].filter(Boolean).join('@') };
  };
}
