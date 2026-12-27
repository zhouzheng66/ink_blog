import { $, dialog, request, problem } from './common.js';
import { changeTarget } from './publish.js';
import { panel, field, value } from './ai.js';
import { sshFields, sshHosts } from './ssh-hosts.js';
import { deploymentProgress, progressMarkup } from './deploy-progress.js';

$('#server-settings').onclick = async () => {
  try { serverPanel((await request('siteInfo')).remote); }
  catch (error) { problem(error); }
};

function form(saved) {
  const address = saved?.ip || saved?.host.split('@').at(-1);
  const inferred = address && saved.origin === 'http://' + address;
  return `
    <fieldset id="server-options">
      ${sshFields(saved)}
      <label>密码（可选）<input type="password" id="password" maxlength="1024" autocomplete="off"></label>
      <p>密码可用于 sudo，仅在本机内存中保留 30 分钟，不发送给 AI。</p>
      <button class="quiet" id="forget-password" hidden>清除临时密码</button>
      ${field('domain', '域名（可选）', inferred ? '' : saved?.origin || '', 260)}
      <details><summary>高级设置</summary>${field('dir', '服务器专用目录', saved?.dir || '/srv/blog')}</details>
      <fieldset class="panel" id="deploy-panel">
        <p>一键部署会保存设置，按需用 root 或 sudo 安装 Docker、Compose 和 rsync，启动网站和像素墙。请预留 80 端口，使用域名时还需 443。文章需另行发布。</p>
        <label class="repair-option"><input id="auto-repair" type="checkbox" checked>失败时由 AI 分析并尝试自动修复</label>
        <small>仅向模型发送脱敏摘要。最多修复两次，成功后从失败步骤继续。</small>
        <footer>
          <button class="quiet" id="save-remote">仅保存</button>
          <button id="diagnose" class="assist">AI 部署建议</button>
          <button id="inspect">检测服务器</button>
          <button class="primary" id="deploy">一键部署</button>
        </footer>
      </fieldset>
    </fieldset>
    ${progressMarkup}
    <p hidden class="steps" id="report"></p>
    <footer id="deploy-result">
      <button id="trust-server" class="primary" hidden>指纹一致，继续</button>
      <button id="use-server" class="primary" hidden>切换到服务器</button>
    </footer>`;
}

export function serverPanel(saved) {
  const run = panel('服务器设置', form(saved));
  const progress = deploymentProgress(() => saved.origin, report => showReport('deploy', report));
  const password = $('#password');
  dialog.addEventListener('close', () => { password.value = ''; }, { once: true });
  $('#username').placeholder = '留空沿用 SSH 配置或本机用户名';
  function reflectAuth() {
    $('#forget-password').hidden = !saved?.hasPassword;
    password.placeholder = saved?.hasPassword ? '本机会话已有密码，输入可替换' : '已配置本机私钥时留空';
  }
  function reset() {
    progress.reset();
    for (const id of ['report', 'trust-server', 'use-server']) $('#' + id).hidden = true;
  }
  const sshTarget = sshHosts(saved, () => {
    saved = null;
    password.value = '';
    $('.ai .notice').textContent = '';
    reset();
    reflectAuth();
  });
  reflectAuth();
  if (saved) progress.watch(null, true);
  for (const id of ['host', 'username', 'domain', 'dir', 'password']) {
    $('#' + id).oninput = () => {
      reset();
      if (id === 'host' || id === 'username') password.value = '';
      if (id !== 'password') {
        saved = null;
        reflectAuth();
      }
    };
  }
  $('#forget-password').onclick = () => run('清除中…', () => request('remoteForget'), () => {
    password.value = '';
    saved = null;
    reflectAuth();
    reset();
    return '已清除临时密码，将使用本机 SSH 私钥。';
  });

  function showReport(mode, result) {
    const report = $('#report');
    report.hidden = false;
    if (result.state === 'verify') {
      report.textContent = '首次连接 ' + saved.host + '。请与服务器控制台中的 SSH 主机指纹核对。\n' + result.fingerprint;
      $('#trust-server').hidden = false;
      $('#trust-server').onclick = () => action(mode, result.fingerprint);
    } else {
      report.textContent = [result.message, ...(result.origins || []), result.advice].filter(Boolean).join('\n');
      $('#use-server').hidden = result.state !== 'ready';
    }
    if (mode !== 'deploy') {
      const target = ['verify', 'ready'].includes(result.state) ? $('#deploy-result') : report;
      target.scrollIntoView({ block: 'end' });
    }
  }

  function action(mode, fingerprint = '') {
    reset();
    const deploy = mode === 'deploy';
    const message = deploy ? '正在提交部署任务…' : mode === 'save' ? '正在保存设置…' : '正在检查服务器…';
    const autoRepair = $('#auto-repair').checked;
    return run(message, async () => {
      const config = await request('remoteSave', {
        ...sshTarget(), site: value('domain'), dir: value('dir'), password: password.value, reuse: saved?.hasPassword,
      });
      saved = config;
      password.value = '';
      if (password.isConnected) reflectAuth();
      window.dispatchEvent(new Event('inkrefresh'));
      if (mode === 'save') return;
      if (deploy) {
        try { return await request('deploymentStart', { ...config, fingerprint, autoRepair }); }
        catch (error) {
          // 请求可能已被接受。网络中断时查询实际进度，避免在服务器上重复执行。
          if (error instanceof TypeError || error instanceof SyntaxError) return null;
          throw error;
        }
      }
      return request('remoteDeploy', { ...config, advice: mode === 'ai', fingerprint });
    }, result => {
      if (mode === 'save') return '已保存设置，访问地址为 ' + saved.origin;
      if (deploy) progress.watch(result);
      else showReport(mode, result);
    });
  }
  $('#save-remote').onclick = () => action('save');
  $('#inspect').onclick = () => action('inspect');
  $('#diagnose').onclick = () => action('ai');
  $('#deploy').onclick = () => action('deploy');
  $('#use-server').onclick = () => changeTarget(saved.origin);
}
