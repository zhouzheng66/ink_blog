import { $, all, escape, request, modal, problem, dialog, formatDate, icon } from './common.js';
const local = 'http://127.0.0.1:4333';
let target = local,
  remote,
  current;
const station = () => (target === local ? '本地演示站' : new URL(target).host);
const send = (action, data = {}) => request(action, { ...data, target });
const busy = (title, message) =>
  modal(title, '<div class="progress"></div><p>' + escape(message) + '</p>', true);
function showStatus(data) {
  current = data.current;
  $('#dest').textContent = station();
  $('#empty').hidden = !!current;
  $('#reader').hidden = !current;
  $('#reader').href = target + '/';
  $('#reader').textContent = '查看已发布版本 ↗';
}
export function displayTarget(data) {
  remote = data.remote;
  $('#switch').hidden = !remote;
  if (!remote || target !== remote) target = local;
  if (target === local) showStatus(data);
}
export async function changeTarget(requested) {
  const next = typeof requested === 'string' ? requested : target === local ? remote : local;
  if (!next) return;
  modal(
    '切换发布目标',
    '<p>切换到 ' +
      escape(next) +
      ' 并查询站点版本？</p><footer><button data-close>取消</button><button id="switch-confirm" class="primary">切换</button></footer>',
  );
  $('#switch-confirm').onclick = async () => {
    busy('查询发布状态', '正在连接 ' + next);
    try {
      const data = await request('history', { target: next });
      if (next !== local) remote = next;
      target = next;
      showStatus(data);
      dialog.close();
    } catch (e) {
      problem(e);
    }
  };
}
function changes({ added, updated, removed, siteChanged }) {
  const rows = [
    [added, '新增'],
    [updated, '更新'],
    [removed, '下线'],
  ]
    .map(([group, tag]) =>
      group
        .map(
          (p) =>
            '<li><span class="' +
            (tag === '下线' ? 'danger' : 'accent') +
            '">' +
            tag +
            '</span><div>' +
            escape(p.title) +
            '<small>/posts/' +
            escape(p.slug) +
            '/</small></div></li>',
        )
        .join(''),
    )
    .join('');
  return (
    '<ul class="changes">' +
    rows +
    (siteChanged ? '<li><span>站点</span>页面、样式或资源有变更</li>' : '') +
    '</ul>'
  );
}
async function reviewPlan(plan, action) {
  const { id, base, files, skipped, nextCount, changes: delta } = plan;
  const count = delta.removed.length;
  const any = !!(delta.siteChanged || delta.added.length || delta.updated.length || count);
  const restoring = action === 'restore';
  const hostname = new URL(target).hostname;
  const confirmation = count
    ? '<label class="confirm">将下线 ' +
      count +
      ' 篇文章，请输入篇数确认<input id="number" inputmode="numeric" autocomplete="off"></label>' +
      (nextCount === 0
        ? '<label class="confirm">将下线全部文章，请输入 ' +
          escape(hostname) +
          ' 确认<input id="verify-site"></label>'
        : '')
    : '';
  const title = restoring
    ? '确认恢复整站'
    : !any
      ? '检查通过，内容已是最新'
      : action === 'check'
        ? '检查通过'
        : '确认发布整站';
  const intro = restoring
    ? '将恢复到版本 ' + id + '。本地 Markdown 文件保持不变。'
    : '已核对 ' +
      files +
      ' 个文件，' +
      nextCount +
      ' 篇公开文章，跳过 ' +
      skipped +
      ' 篇草稿或未到期文章。';
  modal(
    title,
    '<div class="sub">' +
      escape(station()) +
      ' · ' +
      escape(target) +
      '</div><p>' +
      escape(intro) +
      '</p>' +
      (plan.warnings || []).map((w) => '<p class="problem">' + escape(w) + '</p>').join('') +
      changes(delta) +
      confirmation +
      '<footer>' +
      (restoring
        ? ''
        : '<a class="quiet" href="http://127.0.0.1:4334/" target="_blank" rel="noopener">预览网站 ' +
          icon('arrow') +
          '</a>') +
      '<button data-close>' +
      (any ? '取消' : '完成') +
      '</button>' +
      (any || restoring
        ? '<button class="primary" id="apply">' +
          (restoring ? '确认恢复' : target === local ? '发布到本地' : '发布到服务器') +
          '</button>'
        : '') +
      '</footer>',
  );
  const apply = $('#apply');
  if (!apply) return;
  if (count) {
    apply.disabled = true;
    all('.confirm input').forEach(
      (i) =>
        (i.oninput = () => {
          apply.disabled =
            $('#number').value !== String(count) ||
            (nextCount === 0 && $('#verify-site').value !== hostname);
        }),
    );
  }
  apply.onclick = async () => {
    const payload = { id, base, confirmCount: count, confirmHost: $('#verify-site')?.value };
    busy(restoring ? '正在恢复' : '正在发布', '正在切换版本并验证站点…');
    try {
      const data = await send(restoring ? 'restore' : 'publish', payload);
      showStatus(data);
      const ip = data.origins?.find(url => /^http:\/\/\d{1,3}(?:\.\d{1,3}){3}$/.test(url) && url !== target);
      const alternate = ip ? '<a href="' + escape(ip) + '/" target="_blank" rel="noopener">通过 IP 访问</a>' : '';
      modal(
        restoring ? '已恢复到所选版本' : '发布成功',
        '<p>' +
          escape(station()) +
          ' 已更新，' +
          nextCount +
          ' 篇文章可供阅读。</p><small>当前版本 ' +
          escape(current) +
          '</small><footer>' + alternate + '<button data-close>完成</button><a class="button primary" href="' +
          escape(target) +
          '/" target="_blank" rel="noopener">查看站点 ' +
          icon('arrow') +
          '</a></footer>',
      );
    } catch (e) {
      problem(e);
    }
  };
}
export async function review(publish) {
  busy('正在检查整站', '生成公开页面，检查站内链接、图片、RSS 与站点地图…');
  try {
    await reviewPlan(await send('check'), publish ? 'publish' : 'check');
  } catch (e) {
    problem(e);
  }
}
export async function history() {
  try {
    busy('正在读取版本', '读取历史发布记录…');
    const data = await send('history');
    showStatus(data);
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
        escape(station()) +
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
            await reviewPlan(await send('plan', { id: b.dataset.restore }), 'restore');
          } catch (e) {
            problem(e);
          }
        }),
    );
  } catch (e) {
    problem(e);
  }
}
