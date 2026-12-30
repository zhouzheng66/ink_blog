import { escape, formatDate, icon } from './common.js';
import { articleURL } from './local-url.js';

const labels = { public: '公开', draft: '草稿', scheduled: '未到期' };
const byTitle = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function statusOf(post) {
  return post.visible ? 'public' : post.status === 'draft' ? 'draft' : 'scheduled';
}

function dateOf(post, order) {
  return order === 'updated' && post.updatedAt ? post.updatedAt : post.publishedAt;
}

// 排序只作用于筛选后的副本。草稿允许不填时间，升降序都将空日期放在最后。
export function sortArticles(rows, order) {
  if (order === 'title') return rows.sort((a, b) => byTitle.compare(a.title, b.title));
  const direction = order === 'earliest' ? 1 : -1;
  return rows.sort((a, b) => {
    const left = dateOf(a, order);
    const right = dateOf(b, order);
    if (!left || !right) return Number(!!right) - Number(!!left);
    return direction * (Date.parse(left) - Date.parse(right));
  });
}

function dateCell(post, order) {
  const date = dateOf(post, order);
  if (!date) return '<span class="undated">未设置</span>';
  const published = '发布时间 ' + formatDate(post.publishedAt);
  const updated = post.updatedAt ? '更新于 ' + formatDate(post.updatedAt) : '';
  const tip = updated ? published + ' · ' + updated : published;
  const extra = updated && order !== 'updated' ? '<small>' + updated + '</small>' : '';
  return `<time datetime="${escape(date)}" title="${tip}">${formatDate(date)}</time>${extra}`;
}

export function articleRow(post, order) {
  const slug = escape(post.slug);
  const title = escape(post.title);
  const status = statusOf(post);
  const tags = post.tags.map(tag => '<span>#' + escape(tag) + '</span>').join('');
  const category = escape(post.category || '未分类');
  const tip = status === 'scheduled' ? '到达发布时间后，需手动发布整站。'
    : status === 'draft' ? '仅保存在本机' : '随下次整站发布';
  return `<tr class="row">
    <th scope="row">
      <button class="quiet title" data-edit="${slug}" title="${title}">${title}</button>
      ${tags ? `<span class="article-tags" title="${escape(post.tags.join('、'))}">${tags}</span>` : ''}
    </th>
    <td class="article-category"><span title="${category}">${category}</span></td>
    <td class="article-status"><span class="badge ${status}" title="${tip}">${labels[status]}</span></td>
    <td class="article-date">${dateCell(post, order)}</td>
    <td class="article-actions">
      <a class="quiet action" target="_blank" rel="noopener" href="${articleURL(slug)}" title="预览文章" aria-label="预览 ${title}">${icon('eye')}</a>
      <button class="quiet action" data-edit="${slug}" title="编辑文章" aria-label="编辑 ${title}">${icon('edit')}</button>
    </td>
  </tr>`;
}
