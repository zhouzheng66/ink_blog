import { $, dialog, request } from './common.js';
import { field, value } from './ai.js';

export function sshFields(saved) {
  const [address = '', user = ''] = (saved?.host || '').split('@').reverse();
  return `
    <div class="pair">
      ${field('host', '服务器 IP 或 SSH 别名', address, 512)}
      ${field('username', '登录用户名（可选）', user)}
    </div>
    <small role="status" id="ssh-status"></small>
    <section id="ssh-info" aria-label="本机 SSH 配置" hidden>
      <dl>
        <div><dt>主机地址</dt><dd id="ssh-hostname"></dd></div>
        <div><dt>登录用户</dt><dd id="ssh-user"></dd></div>
        <div><dt>端口</dt><dd id="ssh-port"></dd></div>
      </dl>
      <details><summary>私钥路径</summary><div id="ssh-keys"></div></details>
      <small id="ssh-method">未找到私钥路径。OpenSSH 仍可使用本机 SSH Agent。</small>
    </section>`;
}

export function bindSshTarget(saved, onChange) {
  const address = $('#host');
  const username = $('#username');
  const panel = $('#deploy-panel');
  const status = $('#ssh-status');
  const domain = $('#domain');
  const knownAliases = new Set(saved?.sshAlias ? [saved.sshAlias] : []);
  const hostValue = () => [value('username'), value('host')].filter(Boolean).join('@');
  let generation = 0, timer, resolved;
  address.placeholder = 'IP 或 ~/.ssh/config 中的 Host';
  username.placeholder = '留空沿用 SSH 配置或本机用户名';
  for (const input of [address, username]) {
    input.autocapitalize = 'none';
    input.spellcheck = false;
  }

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
    $('#ssh-method').hidden = !!files.length;
    keys.parentElement.hidden = !files.length;
    keys.parentElement.open = files.length === 1;
    keys.previousElementSibling.textContent = '候选私钥路径（' + files.length + '）';
    $('#ssh-info').hidden = false;
    domain.placeholder = info.ip ? '留空使用 http://' + info.ip : '请填写访问域名或 IPv4';
    status.textContent = info.ip ? '' : '未取得可用 IPv4，请在下方填写访问域名或 IPv4。';
  }

  function lookup(opening = false) {
    clearTimeout(timer);
    const token = ++generation;
    const host = hostValue();
    const alias = value('host').split('@').at(-1);
    const bound = knownAliases.has(alias);
    resolved = null;
    $('#ssh-info').hidden = true;
    domain.placeholder = '留空使用 HTTP 访问 IP，填写域名使用 HTTPS';
    status.classList.remove('error');
    status.textContent = '';
    panel.disabled = false;
    if (!alias || (!bound && /^\d+(?:\.\d+){3}$/.test(alias))) {
      resolved = { host };
      return;
    }

    // 只解析本次输入的别名。切换目标后，旧请求不能更新详情或重新启用部署。
    panel.disabled = true;
    const active = () => token === generation && address.isConnected && dialog.open;
    timer = setTimeout(async () => {
      if (!active()) return;
      status.textContent = '正在读取主机信息…';
      try {
        const info = await request('sshHost', { alias, host, optional: !bound });
        if (!active()) return;
        if (info) {
          if (info.alias !== alias) throw Error('SSH 配置已变化，请重新输入别名。');
          knownAliases.add(alias);
          display(info);
          if (opening && saved?.sshRevision && saved.sshRevision !== info.revision) {
            onChange();
            status.textContent = '本机 SSH 配置已变化，请核对主机信息后重新保存。';
          }
        } else {
          status.textContent = '未在本机 SSH 配置中找到别名。使用普通主机名时，请填写访问域名或 IPv4。';
        }
        resolved = { host, info };
        panel.disabled = false;
      } catch (error) {
        if (!active()) return;
        if (opening && bound) onChange();
        status.classList.add('error');
        status.textContent = error.message;
      }
    }, opening ? 0 : 250);
  }

  address.oninput = username.oninput = () => {
    onChange();
    lookup();
  };
  lookup(true);

  return () => {
    if (!value('host')) throw Error('请填写服务器 IP 或 SSH 别名。');
    if (resolved?.host !== hostValue()) throw Error('请等待读取 SSH 主机信息，或重新输入别名。');
    const { host, info } = resolved;
    if (!info) return { host };
    if (!info.ip && !value('domain')) throw Error('请填写访问域名或 IPv4。');
    // 保留原别名和显式用户名，让 OpenSSH 应用端口、跳板机和身份选择规则。
    return { host, sshAlias: info.alias, sshRevision: info.revision };
  };
}
