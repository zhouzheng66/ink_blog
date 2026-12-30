import { $, all, escape, icon, modal } from './common.js';
import { localURL } from './local-url.js';

function changes({ added, updated, removed, siteChanged }) {
  const groups = [[added, '新增'], [updated, '更新'], [removed, '下线']];
  const rows = groups.flatMap(([posts, label]) => posts.map(post => `
    <li>
      <span class="${label === '下线' ? 'danger' : 'accent'}">${label}</span>
      <div>${escape(post.title)}<small>/posts/${escape(post.slug)}/</small></div>
    </li>`));
  if (siteChanged) rows.push('<li><span>站点</span>页面、样式或资源有变更</li>');
  return rows.length ? `<ul class="changes" aria-label="整站变更" tabindex="0">${rows.join('')}</ul>` : '';
}

function notices(warnings = []) {
  if (!warnings.length) return '';
  const label = warnings.every(text => text.includes('使用未加密外链')) ? '未加密外链' : '检查提醒';
  return `<details class="publish-warnings">
    <summary>${warnings.length} 条${label}</summary>
    <div>${warnings.map(text => `<p>${escape(text)}</p>`).join('')}</div>
  </details>`;
}

function removalFields(count, hostname) {
  if (!count) return '';
  return `
    <label class="confirm">将下线 ${count} 篇文章，请输入篇数确认
      <input id="number" inputmode="numeric" autocomplete="off">
    </label>
    ${hostname ? `<label class="confirm">将下线全部文章，请输入 ${escape(hostname)} 确认
      <input id="verify-site" autocomplete="off" autocapitalize="off" spellcheck="false">
    </label>` : ''}`;
}

function firstPublication({ name, author, about, placeholder }) {
  return `<section class="first-publication">
    <strong>首次发布 · ${escape(name)}</strong>
    <p>作者 · ${escape(author)}</p>
    <p><a href="${localURL(4334, '/about/')}" target="_blank" rel="noopener">关于页 ↗</a> · ${escape(about || '暂无正文')}</p>
    ${placeholder ? '<p class="danger">可能仍在使用默认资料。可取消发布，在「站点资料」中修改后重新检查。</p>' : ''}
  </section>`;
}

function articleStates(rows) {
  if (!rows?.length) return '';
  return `<details class="article-states"><summary>本次核对的文章状态（${rows.length}）</summary>
    <ul>${rows.map(row => `<li>
      <span class="${row.state === '待下线' ? 'danger' : 'accent'}">${escape(row.state)}</span>
      <div>${escape(row.title)}<small>${escape(row.local)} · /posts/${escape(row.slug)}/</small></div>
    </li>`).join('')}</ul>
  </details>`;
}

// 发布和恢复都展示服务器地址与整站差异，使用相同的下线保护。
export function reviewPlan(target, plan, action, onApply) {
  const { id, base, files, skipped, nextCount, warnings } = plan;
  const count = plan.changes.removed.length;
  const hostname = count && nextCount === 0 ? new URL(target).hostname : '';
  const list = changes(plan.changes);
  const restoring = action === 'restore';
  const identity = !restoring && plan.identity;
  const title = restoring ? '确认恢复整站' : !list ? '检查通过，内容已是最新'
    : action === 'check' ? '检查通过' : '确认发布整站';
  const intro = restoring ? `将恢复到版本 ${id}。本地 Markdown 文件保持不变。`
    : `已核对 ${files} 个文件，${nextCount} 篇公开文章，跳过 ${skipped} 篇草稿或未到期文章。`;
  const preview = `<a class="quiet" href="${localURL(4334)}" target="_blank" rel="noopener">预览网站 ${icon('arrow')}</a>`;
  modal(title, `
    <div class="sub">服务器 · ${escape(target)}</div>
    <p>${escape(intro)}</p>
    ${!restoring && plan.build ? `<small>本次生成 ${escape(plan.build.rendered)} 篇文章页，复用 ${escape(plan.build.reused)} 篇。</small>` : ''}
    ${identity ? firstPublication(identity) : ''}
    ${notices(warnings)}
    ${list}
    ${restoring ? '' : articleStates(plan.states)}
    ${identity ? '<label class="identity-check"><input type="checkbox" id="confirm-identity">我已核对站点资料、发布地址和公开文章</label>' : ''}
    ${removalFields(count, hostname)}
    <footer>
      ${restoring ? '' : preview}
      <button data-close>${list || restoring ? '取消' : '完成'}</button>
      ${list || restoring ? `<button class="primary" id="apply">${restoring ? '确认恢复' : '发布到服务器'}</button>` : ''}
    </footer>`);

  const apply = $('#apply');
  if (!apply) return;
  if (count || identity) {
    apply.disabled = true;
    const validate = () => {
      apply.disabled = (identity && !$('#confirm-identity').checked) ||
        (!!count && $('#number').value !== String(count)) || (!!hostname && $('#verify-site').value !== hostname);
    };
    all('.confirm input, #confirm-identity').forEach(input => input.oninput = validate);
  }
  apply.onclick = () => onApply({
    id, base, confirmCount: count, confirmHost: $('#verify-site')?.value,
    confirmIdentity: $('#confirm-identity')?.checked,
  });
}
