// 只消费本次检查的本地输入与发布引擎计算的差异。草稿也可能对应一篇待下线的旧文。
function localLabel(post) {
  if (post.visible) return '纳入下次发布';
  return post.status === 'draft' ? '草稿' : '未到期';
}

function unknownState(target, plan, stale, uncertain) {
  if (!target) return '未配置服务器';
  if (uncertain) return '结果待核实';
  if (stale) return '请重新检查';
  if (!plan?.changes) return '尚未核对';
}

export function publicationState({ posts, plan, target, stale = false, uncertain = false }) {
  const unknown = unknownState(target, plan, stale, uncertain);
  if (unknown) {
    return posts.map(post => ({ slug: post.slug, title: post.title, local: localLabel(post), state: unknown }));
  }

  const { added, updated, removed } = plan.changes;
  const changes = new Map();
  for (const { slug } of added) changes.set(slug, '待上线');
  for (const { slug } of updated) changes.set(slug, '待更新');
  for (const { slug } of removed) changes.set(slug, '待下线');
  const localSlugs = new Set(posts.map(post => post.slug));
  const rows = posts.map(post => ({
    slug: post.slug, title: post.title, local: localLabel(post),
    state: changes.get(post.slug) ?? (post.visible ? '已上线' : '未上线'),
  }));
  // 回收或从磁盘移走的原稿已不在列表中，仍需呈现本次下线影响。
  for (const { slug, title } of removed) {
    if (!localSlugs.has(slug)) rows.push({ slug, title, local: '本机已移除', state: '待下线' });
  }
  return rows;
}
