import { $, request } from './common.js';

export const approvalMarkup = `
  <section id="repair-confirm" aria-labelledby="repair-heading" hidden>
    <strong id="repair-heading">修复方案需要确认</strong>
    <ol id="repair-operations"></ol>
    <small id="repair-expiry"></small>
    <p id="repair-decision-error" role="alert" hidden></p>
    <footer>
      <button id="deny-repair">拒绝并停止</button>
      <button class="primary" id="allow-repair">确认并继续部署</button>
    </footer>
  </section>`;

// 轮询和重新打开窗口都只能展示服务器当前待确认的方案，不能自动提交决定。
export function repairApproval() {
  const root = $('#repair-confirm');
  const allow = $('#allow-repair');
  const deny = $('#deny-repair');
  const error = $('#repair-decision-error');
  let shown;
  function show(job) {
    const approval = job?.approval;
    root.hidden = !approval;
    if (!approval) { shown = null; return; }
    if (approval.id === shown) return;
    shown = approval.id;
    error.hidden = true;
    deny.disabled = allow.disabled = false;
    $('#repair-operations').replaceChildren(...approval.operations.map(({ label, risk }) => {
      const row = document.createElement('li');
      row.textContent = label;
      if (risk) {
        const impact = document.createElement('p');
        impact.textContent = risk;
        row.append(impact);
      }
      return row;
    }));
    const time = new Date(approval.expiresAt).toLocaleTimeString('zh-CN', { hour12: false });
    $('#repair-expiry').textContent = '仅确认本次方案。' + time + ' 前未确认将停止部署，关闭窗口不会授权。';
    async function decide(value) {
      if (approval.id !== shown || !root.isConnected || allow.disabled) return;
      deny.disabled = allow.disabled = true;
      error.hidden = true;
      try {
        await request('deploymentDecision', { id: job.id, approvalId: approval.id, allow: value });
      } catch {
        if (approval.id !== shown) return;
        error.hidden = false;
        error.textContent = '未能确认操作结果，请核对最新进度。';
        deny.disabled = allow.disabled = false;
      }
    }
    allow.onclick = () => decide(true);
    deny.onclick = () => decide(false);
    root.scrollIntoView({ block: 'nearest' });
  }
  return show;
}
