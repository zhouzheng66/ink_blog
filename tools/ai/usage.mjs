import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { writeJSON } from './settings.mjs';

const groups = {
  automatic: ['inline', 'slug', 'metadata'],
  manual: ['compose', 'summary', 'outline', 'draft', 'continue', 'polish'],
  cover: ['cover'],
};
const articleId = /^(?:post:[a-z0-9]+(?:-[a-z0-9]+)*|draft:[a-z0-9-]+)$/;
const count = z.number().int().nonnegative().safe();
const bucket = z.object({ calls: count, tokens: count, unknown: count });
const schema = z.record(z.string().regex(articleId), z.object({
  title: z.string(), updatedAt: count, automatic: bucket, manual: bucket, cover: bucket,
}));
const empty = () => ({ calls: 0, tokens: 0, unknown: 0 });
const valid = value => Number.isSafeInteger(value) && value >= 0;

function totalTokens(usage) {
  if (valid(usage?.total_tokens)) return usage.total_tokens;
  const input = usage?.prompt_tokens ?? usage?.input_tokens;
  const output = usage?.completion_tokens ?? usage?.output_tokens;
  return valid(input) && valid(output) && valid(input + output) ? input + output : null;
}

async function load(path) {
  try { return schema.parse(JSON.parse(await readFile(path, 'utf8'))); }
  catch (error) {
    if (error.code === 'ENOENT') return {};
    throw Error('无法读取本机用量记录，已保留原文件');
  }
}

export function createUsageStore(path = '.ink/ai-usage.json') {
  const savedDrafts = new Map();
  let queue = Promise.resolve();
  let warning = '';

  // 并行生成的请求按结束顺序累计。统计异常不能让写作失败或影响保存原稿。
  function update(edit) {
    queue = queue.then(async () => {
      const rows = await load(path);
      if (edit(rows)) await writeJSON(path, rows);
    }).catch(() => { warning = '部分统计未能写入本机，用量记录可能不完整。'; });
    return queue;
  }

  function reporter(id, { action, title }) {
    if (typeof id !== 'string' || id.length > 110 || !articleId.test(id)) return;
    const group = Object.keys(groups).find(key => groups[key].includes(action));
    if (!group) return;
    const name = typeof title === 'string' ? title.trim().slice(0, 180) : '';
    return usage => update(rows => {
      const saved = savedDrafts.get(id);
      const key = saved?.key || id;
      const row = rows[key] ??= { automatic: empty(), manual: empty(), cover: empty() };
      row.title = saved?.title || name || row.title || '未命名文章';
      row.updatedAt = Date.now();
      const tokens = totalTokens(usage);
      row[group].calls++;
      if (tokens === null) row[group].unknown++;
      else row[group].tokens += tokens;
      return true;
    });
  }

  function saved(id, { slug, title }) {
    const key = 'post:' + slug;
    if (typeof id !== 'string' || !articleId.test(id) || !articleId.test(key)) return;
    const draft = id.startsWith('draft:');
    if (!draft && id !== key) return;
    return update(rows => {
      if (draft) {
        // 已经发出、尚未返回的请求仍带草稿编号，保存后按正式短名归入同一篇。
        savedDrafts.set(id, { key, title });
        if (rows[id]) {
          if (!rows[key]) rows[key] = rows[id];
          else {
            for (const group of Object.keys(groups)) {
              for (const metric of ['calls', 'tokens', 'unknown'])
                rows[key][group][metric] += rows[id][group][metric];
            }
            rows[key].updatedAt = Math.max(rows[key].updatedAt, rows[id].updatedAt);
          }
          delete rows[id];
        }
      }
      if (!rows[key] || (!draft && rows[key].title === title)) return false;
      rows[key].title = title;
      return true;
    });
  }

  async function read() {
    await queue;
    const rows = await load(path);
    const articles = Object.entries(rows).map(([id, row]) => ({ id, ...row }));
    return { articles: articles.sort((a, b) => b.updatedAt - a.updatedAt), warning };
  }

  return { reporter, saved, read };
}

export const articleUsage = createUsageStore();
