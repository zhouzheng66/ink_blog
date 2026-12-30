import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { parse, stringify } from 'yaml';
import { articleSchema, visibleAt, slugRule } from '../src/lib/schema.mjs';
import { createPostScanner, withPostFile } from './studio/documents/scan.mjs';
import { createArticle, replaceArticle, serialize } from './studio/documents/write.mjs';

const base = 'src/content/posts';
const fingerprint = (text) => createHash('sha256').update(text).digest('hex');
function directory(slug) {
  if (typeof slug !== 'string' || slug.length > 100 || !slugRule.test(slug))
    throw Error('网址短名只能使用小写字母、数字和单连字符');
  if (process.platform === 'win32' && /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(slug))
    throw Error('此网址短名是 Windows 保留名称，请换一个');
  return join(base, slug);
}
export function fields(raw) {
  const result = articleSchema.safeParse(raw);
  if (!result.success)
    throw Error(result.error.issues.map((i) => i.path.join('.') + ' · ' + i.message).join('\n'));
  return result.data;
}
function parseRecord(slug, source, now) {
  const parts = /^\uFEFF?---\r?\n([^]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!parts) throw Error('请在文件顶部填写 YAML 文章信息');
  const header = parse(parts[1]);
  const meta = fields(header);
  const post = {
    slug,
    ...meta,
    visible: visibleAt(meta, now),
    revision: fingerprint(source),
    body: source.slice(parts[0].length).replace(/^\r?\n/, ''),
  };
  return { header, post };
}

async function loadRecord(file, slug, now) {
  return parseRecord(slug, await readFile(file, 'utf8'), now);
}
// 编辑和保存冲突检查始终读取最新原文，只有批量扫描复用未改动的稿件。
function readRecord(slug, now) {
  return withPostFile(directory(slug), file => loadRecord(file, slug, now));
}
export async function readPost(slug, now = Date.now()) {
  return (await readRecord(slug, now)).post;
}
export const readPosts = createPostScanner({ base, directory, loadRecord });

// 保存、上传及后续的回收站操作复用同一把稿件锁。读取与构建不写入私有数据。
export async function withArticleWrite(slug, operation) {
  return serialize(resolve(directory(slug)), operation);
}

export async function savePost(data, isNew) {
  return withArticleWrite(data.slug, () => commitPost(data, isNew));
}

function checkRevision(expected, actual) {
  if (expected !== actual)
    throw Error('文件已在外部编辑器中修改，请先复制当前正文并重新打开文章。');
}

async function commitPost(data, isNew) {
  const slug = data.slug,
    dir = directory(slug),
    file = join(dir, 'index.md');
  const body = data.body;
  if (typeof body !== 'string') throw Error('缺少正文');
  const now = new Date().toISOString();
  const existing = isNew ? null : await readRecord(slug, Date.now());
  if (existing) checkRevision(data.revision, existing.post.revision);
  const meta = fields({
    ...data,
    publishedAt: data.publishedAt || (data.status === 'published' ? now : undefined),
    updatedAt: existing?.post.visible && Date.parse(data.publishedAt || now) <= Date.now() ? now : undefined,
  });
  if (meta.status === 'published' && !body.trim()) throw Error('公开文章的正文不能为空');
  const raw =
    '---\n' + stringify({ ...existing?.header, ...meta }, { lineWidth: 0 }) + '---\n\n' + body.trimEnd() + '\n';
  // 保存结果必须对应本次写入的字节。提交后重新读盘可能拿到外部编辑器的下一版修订号。
  const { post } = parseRecord(slug, raw, Date.now());
  if (isNew) await createArticle(dir, raw);
  else await replaceArticle(file, raw, async () => checkRevision(data.revision, (await readPost(slug)).revision));
  return post;
}
