import { isUtf8 } from 'node:buffer';
import { lstat, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { isMap, isScalar, isSeq, parseDocument, Scalar } from 'yaml';
import { projectSchema } from '../../src/lib/projects.mjs';
import { digest } from '../release/files.mjs';
import { replaceArticle, serialize } from './documents/write.mjs';

// 允许手写的项目扩展字段随作品一起排序和保存。
const list = projectSchema.passthrough().array();
function validate(projects) {
  const result = list.safeParse(projects);
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    if (!path.length) throw Error('作品列表格式无效');
    throw Error('第 ' + (path[0] + 1) + ' 项作品 · ' + (path.length > 1 ? message : '格式无效'));
  }
  return result.data.map(({ href, hidden, ...fields }) => ({
    ...fields,
    ...(href && { href }),
    ...(hidden && { hidden }),
  }));
}

function editNode(doc, node, before, after) {
  for (const key of Object.keys(before)) {
    if (!Object.hasOwn(after, key)) node.delete(key);
  }
  for (const [key, value] of Object.entries(after)) {
    if (isDeepStrictEqual(value, before[key])) continue;
    const previous = node.get(key, true);
    if (typeof value === 'string' && isScalar(previous)) {
      previous.value = value;
      previous.type = Scalar.QUOTE_DOUBLE;
    } else node.set(key, doc.createNode(value));
  }
}

// 编辑一件作品时原地改字段，排序或删除时移动原节点，让手写注释随作品保留。
function projectNodes(doc, nodes, before, after) {
  const edits = [...after.keys()].filter(i => !isDeepStrictEqual(before[i], after[i]));
  const [index] = edits;
  if (before.length === after.length && edits.length === 1 && isMap(nodes[index])) {
    editNode(doc, nodes[index], before[index], after[index]);
    return nodes;
  }

  const originals = Map.groupBy(before.keys(), i => JSON.stringify(before[i]));
  return after.map(project => {
    const original = originals.get(JSON.stringify(project))?.shift();
    return original === undefined ? doc.createNode(project) : nodes[original];
  });
}

function parsePage(source) {
  const match = /^(\uFEFF?---[ \t]*(\r?\n))([^]*?\n)---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!match) throw Error('请检查关于页 about.md 顶部的 YAML 信息');
  const [, opening, newline, header] = match;
  const doc = parseDocument(header);
  if (doc.errors.length || !isMap(doc.contents) || typeof doc.get('title') !== 'string')
    throw Error('关于页 about.md 的 YAML 信息或标题无效');
  const { projects = [] } = doc.toJS();
  const data = { projects: validate(projects), revision: digest(source) };

  function update(next) {
    // 只更新 YAML 中的作品列表，保留其他字段、注释、换行习惯和原始 Markdown 正文。
    const sequence = doc.get('projects');
    if (isSeq(sequence)) {
      sequence.items = projectNodes(doc, sequence.items, data.projects, next);
      sequence.flow = next.length === 0;
    } else doc.set('projects', doc.createNode(next));
    // 为日期等看似有类型的字符串加引号，避免 Astro 将其读成其他类型。
    const yaml = doc.toString({ lineWidth: 0, defaultKeyType: 'PLAIN', defaultStringType: 'QUOTE_DOUBLE' });
    return opening + yaml.replaceAll('\n', newline) + source.slice(opening.length + header.length);
  }
  return { data, update };
}

function checkRevision(expected, actual) {
  if (expected !== actual) throw Error('关于页或作品已变化，请重新打开「我的作品」后再试');
}

export function projectHandlers(root = process.cwd()) {
  const file = resolve(root, 'src/content/pages/about.md');

  async function read() {
    try {
      let dir = root;
      for (const part of ['src', 'content', 'pages']) {
        dir = join(dir, part);
        if (!(await lstat(dir)).isDirectory()) throw Error('关于页目录无效，请检查是否使用了符号链接');
      }
      if (!(await lstat(file)).isFile()) throw Error('关于页 about.md 必须是普通文件');
      const bytes = await readFile(file);
      if (!isUtf8(bytes)) throw Error('请将关于页 about.md 保存为 UTF-8 编码');
      return bytes.toString('utf8');
    } catch (error) {
      if (error.code === 'ENOENT') throw Error('找不到关于页 src/content/pages/about.md，请检查博客目录');
      throw error;
    }
  }

  async function save(payload) {
    const source = await read();
    checkRevision(payload?.revision, digest(source));
    const next = parsePage(source).update(validate(payload.projects));
    const { data } = parsePage(next);
    await replaceArticle(file, next, async () => checkRevision(payload.revision, digest(await read())));
    return data;
  }

  return {
    projectsInfo: async () => parsePage(await read()).data,
    projectsSave: payload => serialize(file, () => save(payload)),
  };
}
