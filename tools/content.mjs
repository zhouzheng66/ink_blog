import { readdir, readFile, mkdir, lstat, rename, writeFile, rm } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { articleSchema, visibleAt, slugRule } from '../src/lib/schema.mjs';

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
export async function readPost(slug, now = Date.now()) {
  const dir = directory(slug),
    file = join(dir, 'index.md');
  try {
    if (!(await lstat(dir)).isDirectory() || !(await lstat(file)).isFile()) throw Error('无效的文章路径');
    const source = await readFile(file, 'utf8');
    const parts = /^\uFEFF?---\r?\n([^]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
    if (!parts) throw Error('请在文件顶部填写 YAML 文章信息');
    const meta = fields(parse(parts[1]));
    return {
      slug,
      ...meta,
      visible: visibleAt(meta, now),
      revision: fingerprint(source),
      body: source.slice(parts[0].length).replace(/^\r?\n/, ''),
    };
  } catch (error) {
    throw Error(file + ' · ' + error.message);
  }
}
export async function readPosts(now = Date.now()) {
  const dirs = (await readdir(base, { withFileTypes: true })).filter(
    (d) => d.isDirectory() && !d.name.startsWith('.'),
  );
  const entries = await Promise.all(dirs.map((d) => readPost(d.name, now)));
  return entries.sort(
    (a, b) =>
      Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0) || a.slug.localeCompare(b.slug),
  );
}

// 原子替换。若编辑器已保存过新版，保留磁盘内容并让用户决定如何合并。
export async function savePost(data, isNew) {
  const slug = data.slug,
    dir = directory(slug),
    file = join(dir, 'index.md');
  const body = data.body;
  if (typeof body !== 'string') throw Error('缺少正文');
  const now = new Date().toISOString();
  const existing = isNew ? null : await readPost(slug);
  const meta = fields({
    ...data,
    publishedAt: data.publishedAt || (data.status === 'published' ? now : undefined),
    updatedAt: existing?.visible && Date.parse(data.publishedAt || now) <= Date.now() ? now : undefined,
  });
  if (meta.status === 'published' && !body.trim()) throw Error('公开文章的正文不能为空');
  if (isNew) {
    try {
      await mkdir(dir);
    } catch (e) {
      if (e.code === 'EEXIST') throw Error('网址短名已使用，请换一个');
      throw e;
    }
  }
  const tmp = join(dir, '.' + randomUUID() + '.tmp');
  try {
    if (isNew) await mkdir(join(dir, 'images'));
    const previous = existing ? parse((await readFile(file, 'utf8')).split(/^\uFEFF?---\s*$/m)[1]) : {};
    const raw =
      '---\n' + stringify({ ...previous, ...meta }, { lineWidth: 0 }) + '---\n\n' + body.trimEnd() + '\n';
    await writeFile(tmp, raw, { flag: 'wx' });
    if (existing && data.revision !== (await readPost(slug)).revision)
      throw Error('文件已在外部编辑器中修改，请先复制当前正文并重新打开文章。');
    await rename(tmp, file);
  } finally {
    await rm(tmp, { force: true });
  }
  return readPost(slug);
}
