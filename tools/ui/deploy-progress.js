import { approvalMarkup, repairApproval } from './deploy-approval.js';
import { $, dialog, request } from './common.js';

export const progressMarkup = `
  <details id="deploy-live" open hidden>
    <summary id="deploy-summary" hidden>部署详情与日志</summary>
    <section class="deploy-data" aria-labelledby="deploy-stage">
      <small id="deploy-target" hidden></small>
      <div class="deploy-row" role="status"><strong id="deploy-stage"></strong><b id="deploy-percent"></b></div>
      <progress id="deploy-meter" max="100" aria-label="部署进度"></progress>
      <div class="deploy-row"><small id="deploy-attempt"></small><small id="deploy-time"></small></div>
      <p id="deploy-connection" hidden></p>
      <div class="deploy-output">
        <div class="deploy-row"><span id="deploy-log-title">部署日志</span><button class="quiet" id="deploy-latest" hidden>最新日志 ↓</button></div>
        <pre id="deploy-log" tabindex="0" aria-labelledby="deploy-log-title"></pre>
      </div>
      <p id="deploy-analysis" hidden></p>
      ${approvalMarkup}
      <p id="deploy-error" role="alert" hidden></p>
      <small id="deploy-background">关闭窗口后任务仍会继续。重新打开「服务器」可查看进度。</small>
    </section>
  </details>`;

function duration(startedAt, end) {
  if (!startedAt || !end) return '';
  const seconds = Math.max(0, Math.floor((end - startedAt) / 1000));
  return '用时 ' + Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒';
}

export function deploymentProgress(getOrigin, onReport) {
  const root = $('#deploy-live');
  const approval = repairApproval();
  const options = $('#server-options');
  const log = $('#deploy-log');
  const latest = $('#deploy-latest');
  const connection = $('#deploy-connection');
  let generation = 0;
  const following = () => log.scrollHeight - log.clientHeight - log.scrollTop < 24;
  log.onscroll = () => { latest.hidden = following(); };
  latest.onclick = () => { log.scrollTop = log.scrollHeight; };

  function reset() {
    generation++;
    approval(null);
    root.hidden = true;
    root.open = true;
    $('#deploy-summary').hidden = true;
    options.disabled = false;
    connection.hidden = true;
    log.textContent = '';
    latest.hidden = true;
  }

  function draw(job) {
    const { status, progress, analysis, error, attempt, startedAt, finishedAt } = job;
    const percent = Math.min(100, Math.max(0, Math.round(progress || 0)));
    const name = job.kind === 'upgrade' ? '升级' : '部署';
    root.hidden = false;
    root.dataset.state = status;
    $('#deploy-summary').textContent = name + '详情与日志';
    $('#deploy-log-title').textContent = name + '日志';
    $('#deploy-meter').setAttribute('aria-label', name + '进度');
    $('#deploy-target').textContent = name + '目标 · ' + getOrigin();
    $('#deploy-target').hidden = status !== 'running';
    $('#deploy-stage').textContent = job.stage;
    $('#deploy-percent').textContent = percent + '%';
    $('#deploy-meter').value = percent;
    $('#deploy-attempt').textContent = attempt > 1 ? '第 ' + attempt + ' 次尝试' : '首次尝试';
    $('#deploy-time').textContent = duration(startedAt, status === 'running' ? Date.now() : finishedAt);
    $('#deploy-analysis').hidden = !analysis;
    $('#deploy-analysis').textContent = analysis ? '故障分析\n' + analysis : '';
    $('#deploy-error').hidden = !error;
    $('#deploy-error').textContent = error || '';
    $('#deploy-background').hidden = status !== 'running' || !!job.approval;
    approval(job);

    const text = job.lines?.join('\n') || '等待服务器输出…';
    if (text !== log.textContent) {
      // 阅读之前的输出时保留滚动位置，回到底部后继续跟随。
      const scroll = following() ? Infinity : log.scrollTop;
      log.textContent = text;
      log.scrollTop = Math.min(log.scrollHeight, scroll);
      latest.hidden = following();
    }
  }

  // 断线后只查询原任务，绝不重发部署或升级。关闭对话框也只停止本地轮询。
  async function watch(initial, { restore = false, expected = 'deploy', submittedAt } = {}) {
    const token = ++generation;
    const active = () => token === generation && root.isConnected && dialog.open;
    let id, failures = 0;
    options.disabled = true;
    while (active()) {
      let job = initial;
      initial = null;
      if (!job) {
        try {
          job = await request('deploymentStatus', id ? { id } : {});
        } catch {
          if (!active()) return;
          failures++;
          connection.textContent = '暂时无法读取任务状态，正在重新连接…';
          connection.hidden = root.hidden = false;
          if (!id) {
            $('#deploy-stage').textContent = '查询任务进度';
            if (failures >= 3) {
              reset();
              $('.ai .notice').textContent = '无法恢复任务进度，请检查本机服务后重新打开「服务器」。';
              return;
            }
          }
          await new Promise(resolve => setTimeout(resolve, Math.min(5000, failures * 1000)));
          continue;
        }
      }
      if (!active()) return;
      connection.hidden = true;
      failures = 0;
      const kind = job?.kind === 'upgrade' ? 'upgrade' : 'deploy';
      // 提交回包丢失时只能按目标查询。创作台和浏览器在同一台设备，排除点击前的旧任务。
      const stale = !id && submittedAt && job?.startedAt < submittedAt;
      if (!job || stale || (!restore && kind !== expected)) {
        reset();
        if (id || !restore) {
          const notice = $('.ai .notice');
          notice.textContent = '未找到本次任务记录。请先检查服务器状态，再决定是否重试。';
          notice.classList.add('error');
        }
        return;
      }
      const first = !id;
      id = job.id;
      if (first && typeof job.autoRepair === 'boolean') $('#auto-repair').checked = job.autoRepair;
      const readingLog = !first && !following();
      draw(job);
      if (job.status !== 'running') {
        options.disabled = false;
        if (job.status === 'success') {
          $('#deploy-summary').hidden = false;
          root.open = readingLog;
        }
        if (job.report) onReport(job.report, restore && first, kind);
        else if (kind === 'upgrade' && job.error) $('#deploy-error').scrollIntoView({ block: 'nearest' });
        else if (!restore || !first) root.scrollIntoView({ block: 'start' });
        return;
      }
      if (first && !job.approval) root.scrollIntoView({ block: 'start' });
      await new Promise(resolve => setTimeout(resolve, 700));
    }
  }

  return { reset, watch };
}
