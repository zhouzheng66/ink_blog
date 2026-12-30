import { $, dialog, escape, modal, request, toast } from './common.js';

let initialized = false;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const version = value => 'v' + escape(value);
const resultText = last => {
  if (last?.state === 'updated') return '已更新到 v' + last.version;
  if (last?.state === 'rolled-back') return '新版启动失败，已自动恢复到 v' + last.version;
  if (last?.state === 'failed') return '备份或安装未完成，仍使用 v' + last.version;
  return '';
};

export function setupClientUpdate(client) {
  if (initialized) return;
  initialized = true;
  const entry = $('#client-update');
  entry.hidden = false;
  let offer, checking, error = '';
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('ink-client-update') : null;
  channel?.addEventListener('message', ({ data }) => {
    if (data === 'check' && (!$('#editor').hidden || dialog.open)) channel.postMessage('busy');
  });

  function show() {
    const notes = offer && `<section class="client-notes">
      <strong>发现新版本 ${version(offer.version)}</strong>
      <span>${(offer.size / 1048576).toFixed(1)} MB</span>
      <p>${escape(offer.notes)}</p></section>
      <p>请先保存其他窗口的修改。更新前会备份本机内容，随后重启创作台和预览服务。新版启动失败会自动回滚。</p>`;
    const message = !client.managed ? '当前使用源码启动。自动更新适用于 Mac 独立版和 Windows 桌面版。'
      : checking ? '正在检查更新…' : error || (!offer ? '已是最新版本' : '');
    modal('软件更新', `<section id="client-info">
      <p>当前版本 <b>Ink Blog ${version(client.version)}</b></p>
      ${notes || ''}
      <p role="status">${escape(message)}</p>
      <small>${escape(resultText(client.last))}</small>
      <footer>
        <button data-close>${offer ? '稍后提醒' : '关闭'}</button>
        ${client.managed && !checking ? (offer
          ? '<button class="primary" id="client-install">立即更新</button>'
          : '<button class="primary" id="client-check">重新检查</button>') : ''}
      </footer></section>`);
    if ($('#client-check')) $('#client-check').onclick = () => check(true);
    if ($('#client-install')) $('#client-install').onclick = install;
  }

  function check(interactive) {
    if (!checking) {
      checking = request('clientCheck').then(result => {
        error = '';
        offer = result.state === 'available' ? result : null;
        entry.toggleAttribute('data-available', !!offer);
        entry.title = offer ? '有新版本 v' + offer.version : '软件更新';
        if (offer && !interactive && $('#editor').hidden && !dialog.open)
          toast('发现新版本 v' + offer.version + '，可在「软件更新」中安装。');
      }).catch(e => {
        error = e.message;
        offer = null;
      }).finally(() => {
        checking = null;
        if (dialog.open && $('#client-info')) show();
      });
    }
    if (interactive) show();
  }

  async function install() {
    $('#client-install').disabled = true;
    let busy = false;
    const reply = ({ data }) => { if (data === 'busy') busy = true; };
    if (channel) {
      channel.addEventListener('message', reply);
      channel.postMessage('check');
      await wait(300);
      channel.removeEventListener('message', reply);
    }
    if (!dialog.open || !$('#client-info')) return;
    if (busy || !$('#editor').hidden) {
      error = '请先保存修改，并关闭其他创作台窗口中的编辑器和对话框。';
      return show();
    }
    try {
      modal('正在更新软件', '<p>正在确认版本…</p><div class="progress"></div>', true);
      const job = await request('clientInstall', { token: offer.token, confirm: offer.version });
      await monitor(job);
    } catch (e) {
      error = e.message;
      offer = null;
      show();
    }
  }

  async function monitor(job) {
    modal('正在更新软件', `<div class="client-progress">
      <p role="status"></p><progress max="100"></progress><div class="progress" hidden></div>
      <small>请保持创作台打开。服务切换期间会短暂断开。</small></div>`, true);
    const text = $('.client-progress p');
    const bar = $('.client-progress progress');
    const until = Date.now() + 25 * 60000;
    while (Date.now() < until) {
      text.textContent = job.message;
      bar.value = job.percent;
      await wait(800);
      const status = await request('clientStatus', {}, AbortSignal.timeout(5000)).catch(() => null);
      if (!status || status.trial) {
        text.textContent = '正在备份和重启，等待启动检查…';
        bar.removeAttribute('value');
        continue;
      }
      if (!job.id || status.last?.id === job.id) {
        location.reload();
        return;
      }
      if (status.job?.id !== job.id) throw Error('更新已中断，请重新打开创作台核对当前版本。');
      job = status.job;
      if (!job.running) throw Error(job.message);
    }
    throw Error('暂时无法确认更新结果，请查看启动日志。');
  }

  entry.onclick = () => {
    if (dialog.open) return;
    if (client.managed && !offer) check(true);
    else show();
  };
  if (!client.managed) return;
  if (client.trial || client.job?.running) {
    monitor(client.job || { message: '正在检查启动状态…', percent: 90 })
      .catch(() => location.reload());
    return;
  }
  try {
    if (client.last && localStorage.getItem('ink-update-seen') !== client.last.id) {
      toast(resultText(client.last));
      localStorage.setItem('ink-update-seen', client.last.id);
    }
  } catch {}
  check(false);
  setInterval(() => {
    if ($('#editor').hidden && !dialog.open) check(false);
  }, 12 * 3600000);
}
