import { randomUUID } from 'node:crypto';

// 审批只绑定本机内存里的这一项任务和方案。浏览器不能提交或替换操作参数。
export function deploymentApproval(timeout = 10 * 60_000) {
  let pending;
  function request(job, operations) {
    if (pending) throw Error('已有待确认的修复方案');
    const id = randomUUID();
    job.approval = { id, operations, expiresAt: Date.now() + timeout };
    return new Promise((resolve, reject) => {
      function finish(allow, expired = false) {
        clearTimeout(timer);
        pending = undefined;
        delete job.approval;
        if (allow) resolve();
        else reject(Error(expired ? '修复确认已超时，未执行该方案。' : '已拒绝该修复方案，部署停止。'));
      }
      const timer = setTimeout(() => finish(false, true), timeout);
      pending = { job, id, finish };
    });
  }
  function decide(job, { id, approvalId, allow }) {
    if (!pending || pending.job !== job || id !== job.id || approvalId !== pending.id || typeof allow !== 'boolean')
      throw Error('修复确认已失效，请查看最新部署进度。');
    const expired = Date.now() >= job.approval.expiresAt;
    pending.finish(allow && !expired, expired);
  }
  return { request, decide };
}
