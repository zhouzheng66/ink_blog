import { $, all, escape, request, modal, problem, formatDate, icon } from './common.js';
import { currentTarget, showStatus } from './publish-target.js';
import { reviewPlan } from './publish-review.js';

const busy = (title, message) =>
  modal(title, '<div class="progress"></div><p>' + escape(message) + '</p>', true);

// 检查、确认和提交都绑定同一个地址，目标改变后必须重新检查。
function send(target, action, data = {}) {
  if (!target || target !== currentTarget()) throw Error('发布目标已改变，请重新检查。');
  return request(action, { ...data, target });
}

function confirmPlan(target, plan, action) {
  const restoring = action === 'restore';
  reviewPlan(target, plan, action, async payload => {
    busy(restoring ? '正在恢复' : '正在发布', '正在更新 ' + target + ' 并验证站点…');
    try {
      const { current, origins } = await send(target, restoring ? 'restore' : 'publish', payload);
      showStatus(target, current);
      const ip = origins?.find(url => /^http:\/\/\d{1,3}(?:\.\d{1,3}){3}$/.test(url) && url !== target);
      const alternate = ip ? `<a href="${escape(ip)}/" target="_blank" rel="noopener">通过 IP 访问</a>` : '';
      modal(restoring ? '已恢复到所选版本' : '发布成功', `
        <p>${escape(target)} 已更新，${escape(plan.nextCount)} 篇文章可供阅读。</p>
        <small>当前版本 ${escape(current)}</small>
        <footer>${alternate}<button data-close>完成</button>
          <a class="button primary" href="${escape(target)}/" target="_blank" rel="noopener">查看站点 ${icon('arrow')}</a>
        </footer>`);
    } catch (error) {
      problem(error);
    }
  });
}

export async function review(publish, target = currentTarget()) {
  if (!target) return $('#configure-server').click();
  busy('正在检查整站', '正在读取 ' + target + ' 的版本，生成公开页面并检查链接、图片和订阅源…');
  try {
    const plan = await send(target, 'check');
    showStatus(target, plan.base);
    confirmPlan(target, plan, publish ? 'publish' : 'check');
  } catch (error) {
    modal('整站检查未完成', `
      <p class="sub">本次检查地址 · ${escape(target)}</p>
      <p class="problem">${escape(error.message)}</p>
      <footer><button id="check-settings" class="quiet">服务器设置</button><button data-close>关闭</button>
        <button class="primary" id="retry-check">重新检查</button></footer>`);
    $('#check-settings').onclick = () => $('#server-settings').click();
    $('#retry-check').onclick = () => review(publish, target);
  }
}

export async function history() {
  const target = currentTarget();
  if (!target) return $('#configure-server').click();
  try {
    busy('正在读取版本', '读取历史发布记录…');
    const data = await send(target, 'history');
    const { current } = data;
    showStatus(target, current);
    const html = data.versions
      .map((v) => {
        const date = new Date(v.createdAt);
        return (
          '<li><div><strong>' +
          formatDate(v.createdAt) +
          ' ' +
          date.toTimeString().slice(0, 8) +
          '</strong> · ' +
          v.posts +
          ' 篇<small>' +
          escape(v.id) +
          '</small></div>' +
          (current === v.id
            ? '<span class="badge visible">当前版本</span>'
            : '<button data-restore="' + escape(v.id) + '">恢复此版本</button>') +
          '</li>'
        );
      })
      .join('');
    modal(
      '版本恢复',
      '<p>' +
        escape(target) +
        ' · 恢复整站不会覆盖本地源稿。</p><ul class="versions">' +
        html +
        '</ul>' +
        (data.versions.length < 2 ? '<p>保留最近 5 个发布版本。发布新内容后，即可恢复到旧版。</p>' : '') +
        '<footer><button data-close>关闭</button></footer>',
    );
    all('[data-restore]').forEach(
      (b) =>
        (b.onclick = async () => {
          busy('正在对比版本', '核对将要恢复的内容…');
          try {
            confirmPlan(target, await send(target, 'plan', { id: b.dataset.restore }), 'restore');
          } catch (e) {
            problem(e);
          }
        }),
    );
  } catch (e) {
    problem(e);
  }
}
