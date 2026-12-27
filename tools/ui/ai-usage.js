import { $, escape, request } from './common.js';

const labels = { automatic: '自动推荐', manual: '手动写作', cover: '封面生成' };
const format = value => value.toLocaleString('zh-CN');
const empty = { calls: 0, tokens: 0, unknown: 0 };
let catalog = [];

// 复用文章列表的标题和短名。没有使用过 AI 的稿件也可按标题找到。
export function indexArticles(posts) {
  catalog = posts.map(({ slug, title }) => ({ id: 'post:' + slug, title }));
}

function sum(items) {
  const result = { ...empty };
  for (const item of items) {
    result.calls += item.calls;
    result.tokens += item.tokens;
    result.unknown += item.unknown;
  }
  return result;
}

function articleList(articles) {
  const rows = new Map(articles.map(row => [row.id, row]));
  for (const post of catalog) rows.set(post.id, { ...rows.get(post.id), ...post });
  const active = $('#editor').dataset.articleId;
  if (active) {
    const title = $('#title').value.trim() || '未命名文章';
    rows.set(active, { ...rows.get(active), id: active, title, current: true });
  }
  return [...rows.values()].sort((a, b) => Number(!!b.current) - Number(!!a.current));
}

function cell({ calls, tokens, unknown }, label) {
  const amount = calls && unknown === calls ? '—' : format(tokens);
  const missing = unknown ? `<small class="usage-missing">${format(unknown)} 次未知</small>` : '';
  return `<td data-label="${label}">${amount}<small>${format(calls)} 次</small>${missing}</td>`;
}

function render(root, { articles, warning }) {
  const rows = articleList(articles);
  const keys = Object.keys(labels).filter(key => key !== 'cover' || rows.some(row => row.cover?.calls));
  const totals = keys.map(key => sum(rows.map(row => row[key] || empty)));
  const all = sum(totals);
  root.innerHTML = `
    <div class="usage-totals">
      <div><small>累计调用</small><strong>${format(all.calls)} 次</strong></div>
      <div><small>已报告 Token</small><strong>${all.calls && all.unknown === all.calls ? '—' : format(all.tokens)}</strong></div>
      <div><small>用量未知</small><strong>${format(all.unknown)} 次</strong></div>
    </div>
    ${warning ? '<p class="error">' + escape(warning) + '</p>' : ''}
    <input type="search" placeholder="搜索文章标题或网址短名" aria-label="搜索文章用量">
    <div class="usage-table">
      <table aria-label="各篇文章的 Token 和调用次数" class="${keys.includes('cover') ? 'with-cover' : ''}">
        <thead><tr><th>文章</th>${keys.map(key => '<th>' + labels[key] + '</th>').join('')}<th>合计</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <small>上行为 Token，下行为调用次数。未返回用量的请求只计次数，包括失败或取消的请求。</small>
    <small>自动推荐含续写、短名、标签和摘要推荐。手动写作含主动生成、改写及摘要。仅统计本机启用记录后的文章请求。</small>`;

  const search = root.querySelector('input');
  const list = root.querySelector('tbody');
  function filter() {
    const query = search.value.trim().toLowerCase();
    const matches = rows.filter(row => row.title.toLowerCase().includes(query) ||
      (row.id.startsWith('post:') && row.id.slice(5).includes(query)));
    const metric = (item, index) => cell(item, labels[keys[index]]);
    const total = `<tr class="usage-total"><th>全部文章</th>${totals.map(metric).join('')}${cell(all, '合计')}</tr>`;
    const items = matches.map(row => {
      const groups = keys.map(key => row[key] || empty);
      const slug = row.id.startsWith('post:') ? row.id.slice(5) : '未保存草稿';
      const mark = row.current ? '<span>当前</span>' : '';
      return `<tr><th scope="row">${mark}${escape(row.title)}<small>${escape(slug)}</small></th>
        ${groups.map(metric).join('')}${cell(sum(groups), '合计')}</tr>`;
    }).join('');
    const blank = query ? '没有匹配的文章' : '还没有文章调用记录';
    list.innerHTML = (query ? '' : total) + (items || `<tr><td colspan="${keys.length + 2}">${blank}</td></tr>`);
    root.querySelector('.usage-table').scrollTop = 0;
  }
  search.oninput = filter;
  filter();
}

export function setupUsage() {
  const connection = $('#ai-connection');
  const root = $('#ai-usage');
  const modelTab = $('#ai-model-tab');
  const usageTab = $('#ai-usage-tab');
  function show(usage) {
    connection.hidden = usage;
    root.hidden = !usage;
    modelTab.setAttribute('aria-pressed', String(!usage));
    usageTab.setAttribute('aria-pressed', String(usage));
  }
  modelTab.onclick = () => show(false);
  usageTab.onclick = async () => {
    show(true);
    root.textContent = '正在读取本机用量…';
    try {
      const data = await request('aiUsage');
      if (root.isConnected) render(root, data);
    } catch (error) {
      root.textContent = '读取统计失败，请重试。' + error.message;
    }
  };
}
