import { $, dialog, request, problem } from './common.js';
import { configureRemote } from './publish-target.js';
import { hideReady, readyMarkup, showReady } from './deploy-ready.js';
import { panel, field, value } from './ai.js';
import { sshFields, bindSshTarget } from './ssh-hosts.js';
import { deploymentProgress, progressMarkup } from './deploy-progress.js';
import { upgradeMarkup, upgradePanel } from './server-upgrade.js';

$('#configure-server').onclick = $('#server-settings').onclick = async () => {
  try {
    const { remote, platform } = await request('siteInfo');
    serverPanel(remote, platform);
  }
  catch (error) { problem(error); }
};

function form(saved, windows) {
  const address = saved?.ip || saved?.host.split('@').at(-1);
  const inferred = address && saved.origin === 'http://' + address;
  return `
    ${readyMarkup}
    <fieldset id="server-options">
      ${sshFields(saved)}
      ${windows ? '<p>请先在 Windows OpenSSH 中核对主机指纹，并配置私钥或 ssh-agent 登录。文件通过 SCP 上传。</p>' : ''}
      <label>${windows ? 'sudo 密码' : '密码'}（可选）<input type="password" id="password" maxlength="1024" autocomplete="off"></label>
      <p>密码${windows ? '仅' : '可'}用于 sudo，仅在本机内存中保留 30 分钟，不发送给 AI。</p>
      <button class="quiet" id="forget-password" hidden>清除临时密码</button>
      ${field('domain', '域名（可选）', inferred ? '' : saved?.origin || '', 260)}
      <details><summary>高级设置</summary>${field('dir', '服务器专用目录', saved?.dir || '/srv/blog')}</details>
      <fieldset class="panel" id="deploy-panel">
        ${upgradeMarkup}
        <p>自动复用或安装 Nginx，单独配置博客站点。域名或端口冲突时停止。</p>
        <small id="nginx-access"></small>
        <small>部署时保存设置，用 root 或 sudo 按需补装依赖。文章需另行发布。</small>
        <label class="repair-option"><input id="auto-repair" type="checkbox" checked>失败时由 AI 分析并尝试自动修复</label>
        <small>遇到未知错误，AI 会按需查看脱敏日志。最多修复两轮，高风险操作需确认。验证通过后，方案存入本地知识库。</small>
        <small id="cert-terms" hidden>点击「一键部署」即表示同意 <a href="https://letsencrypt.org/repository/" target="_blank" rel="noopener noreferrer">Let’s Encrypt 服务协议</a>，授权申请及自动续期证书。</small>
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
    <footer id="deploy-result" hidden>
      <button id="trust-server" class="primary">指纹一致，继续</button>
    </footer>`;
}

async function submitJob(method, data) {
  try { return await request(method, data); }
  catch (error) {
    // 请求可能已被接受。网络中断时查询实际进度，避免在服务器上重复执行。
    if (error instanceof TypeError || error instanceof SyntaxError) return null;
    throw error;
  }
}

function serverPanel(saved, platform) {
  const windows = platform === 'win32';
  configureRemote(saved?.origin);
  const run = panel('服务器设置', form(saved, windows));
  const progress = deploymentProgress(() => saved.origin, (report, restored, kind) => showReport(kind, report, restored));
  const upgrade = upgradePanel(data => {
    reset();
    const submittedAt = Date.now();
    return run('正在提交升级任务…', () => submitJob('upgradeStart', data), job => {
      progress.watch(job, { expected: 'upgrade', submittedAt: job ? null : submittedAt });
    });
  });
  const password = $('#password');
  dialog.addEventListener('close', () => { password.value = ''; }, { once: true });
  function reflectAccess() {
    const site = value('domain');
    const tls = !!site && !/^(?:http:\/\/)?[0-9.]+\/?$/i.test(site);
    $('#cert-terms').hidden = !tls;
    $('#nginx-access').textContent = tls
      ? '请先将域名解析到服务器，放行 80 和 443 端口。部署会自动配置 HTTPS 和 HTTP 跳转。'
      : '仅用 IP 时通过 HTTP 访问，请放行 80 端口。填写域名后可自动配置 HTTPS。';
  }
  reflectAccess();
  function reflectAuth() {
    $('#forget-password').hidden = !saved?.hasPassword;
    password.placeholder = saved?.hasPassword ? '本机会话已有密码，输入可替换'
      : windows ? '无需 sudo 密码时留空' : '已配置本机私钥时留空';
  }
  function reset() {
    progress.reset();
    upgrade.reset();
    hideReady();
    $('#report').hidden = $('#deploy-result').hidden = true;
  }
  const sshTarget = bindSshTarget(saved, () => {
    saved = null;
    password.value = '';
    $('.ai .notice').textContent = '';
    reset();
    reflectAuth();
  });
  reflectAuth();
  if (saved) progress.watch(null, { restore: true });
  for (const id of ['domain', 'dir', 'password']) {
    $('#' + id).oninput = () => {
      reset();
      if (id === 'domain') reflectAccess();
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

  function showReport(mode, result, restored = false, fingerprint = '') {
    const report = $('#report');
    if (mode === 'upgrade' && result.state !== 'verify') {
      if (result.state === 'upgraded') $('#dialog-title').textContent = restored ? '上次升级成功' : '升级完成';
      upgrade.show(saved, result, fingerprint);
      return;
    }
    if (result.state === 'ready') {
      const title = mode !== 'deploy' ? '服务器已就绪' : restored ? '上次部署成功' : '部署完成';
      showReady(saved.origin, result, title);
      report.hidden = !result.advice;
      report.textContent = result.advice || '';
      return;
    }
    report.hidden = false;
    if (result.state === 'verify') {
      report.textContent = '首次连接 ' + saved.host + '。请与服务器控制台中的 SSH 主机指纹核对。\n' + result.fingerprint;
      $('#deploy-result').hidden = false;
      $('#trust-server').textContent = mode === 'upgrade' ? '指纹一致，重新检查升级' : '指纹一致，继续';
      $('#trust-server').onclick = () => action(mode, result.fingerprint);
    } else {
      report.textContent = [result.message, ...(result.origins || []), result.advice].filter(Boolean).join('\n');
    }
    const target = result.state === 'verify' ? $('#deploy-result') : report;
    target.scrollIntoView({ block: 'end' });
  }

  function action(mode, fingerprint = '') {
    reset();
    const deploy = mode === 'deploy';
    const message = deploy ? '正在提交部署任务…' : mode === 'save' ? '正在保存设置…' : '正在检查服务器…';
    const autoRepair = $('#auto-repair').checked;
    const acceptTerms = deploy && !$('#cert-terms').hidden;
    return run(message, async () => {
      const config = await request('remoteSave', {
        ...sshTarget(), site: value('domain'), dir: value('dir'), password: password.value, reuse: saved?.hasPassword,
      });
      saved = config;
      password.value = '';
      if (password.isConnected) reflectAuth();
      configureRemote(config.origin);
      if (mode === 'save') return;
      if (deploy) return submitJob('deploymentStart', { ...config, fingerprint, autoRepair, acceptTerms });
      if (mode === 'upgrade') return request('upgradeCheck', { ...config, fingerprint });
      return request('remoteDeploy', { ...config, advice: mode === 'ai', fingerprint });
    }, result => {
      if (mode === 'save') return '已保存设置，尚未检测 ' + saved.origin + '。已手动部署的站点可回到文章列表检查整站。';
      if (deploy) progress.watch(result);
      else showReport(mode, result, false, fingerprint);
    });
  }
  $('#save-remote').onclick = () => action('save');
  $('#inspect').onclick = () => action('inspect');
  $('#diagnose').onclick = () => action('ai');
  $('#deploy').onclick = () => action('deploy');
  $('#upgrade-check').onclick = $('#ready-upgrade-check').onclick = () => action('upgrade');
}
