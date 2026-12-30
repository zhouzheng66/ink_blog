import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { readJson, writeJson } from '../release/files.mjs';
import { parseManifest } from './backup/manifest.mjs';
import { identifyDocuments } from './documents/identity.mjs';
import { serialize } from './documents/write.mjs';

const version = z.literal(1);
const stepName = z.string().trim().min(1).max(64);
const draftFields = z.record(z.unknown()).refine(data => Buffer.byteLength(JSON.stringify(data)) <= 32768);
const initialization = z.object({
  version, projectId: z.string().uuid(), origin: z.enum(['new', 'existing']),
  completed: z.boolean(), step: stepName, draft: draftFields.optional(),
});
const documents = z.object({
  version, ids: z.record(z.string().regex(/^\d+:\d+:-?\d+$/), z.string().uuid()),
});
const migration = z.object({
  version, id: z.string().uuid(), manifest: z.unknown().transform(parseManifest),
  log: z.array(z.object({
    phase: z.enum(['prepared', 'verified', 'switching', 'completed', 'cancelled']),
    at: z.string().datetime(),
  })).nonempty(),
});
const transitions = {
  prepared: ['verified', 'cancelled'],
  verified: ['switching', 'cancelled'],
  switching: ['completed', 'cancelled'],
};
const event = phase => ({ phase, at: new Date().toISOString() });

async function readOptional(file, schema) {
  try {
    if (!(await lstat(file)).isFile()) throw Error('记录路径无效');
    return schema.parse(await readJson(file));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw Error('无法读取工作区记录，已保留原文件 ' + file, { cause: error });
  }
}

// 只有安装包提供的显式标志和空目录同时存在才进入新装流程。
// 标志不完整、旧项目从未初始化或作者移走了所有文章，都按存量项目保护。
async function freshInstall(root, posts) {
  try {
    const marker = await readOptional(join(root, 'INK-NEW-PROJECT.json'), z.object({ version }));
    return !!marker && !(await readdir(posts)).some(name => !name.startsWith('.'));
  } catch {
    return false;
  }
}

export function createWorkspace(root = process.cwd()) {
  const base = resolve(root, '.ink');
  const dir = join(base, 'workspace');
  const posts = resolve(root, 'src/content/posts');
  const identity = join(dir, 'documents.json');
  const setup = join(dir, 'initialization.json');
  const journal = join(dir, 'migration.json');

  const run = work => serialize(dir, async () => {
    for (const folder of [base, dir]) {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      if (!(await lstat(folder)).isDirectory()) throw Error('工作区目录无效');
    }
    return work();
  });

  async function load() {
    const previous = await readOptional(setup, initialization);
    if (previous) return previous;
    const fresh = await freshInstall(root, posts);
    const state = {
      version: 1, projectId: randomUUID(), origin: fresh ? 'new' : 'existing',
      completed: !fresh, step: fresh ? 'welcome' : 'done',
    };
    await writeJson(setup, state);
    return state;
  }

  async function inspect(state = null) {
    const current = state ?? await load();
    const entry = await readOptional(journal, migration);
    const phase = entry?.log.at(-1).phase;
    if (phase && transitions[phase]) {
      // 未完成的迁移由用户确认后继续。列表不返回完整清单，也不自动覆盖或删除项目。
      return { ...current, kind: 'interrupted', migration: { id: entry.id, phase, count: entry.manifest.files.length } };
    }
    return { ...current, kind: current.completed ? 'existing' : 'new' };
  }

  async function progress(step, draft) {
    const state = await inspect();
    if (state.completed || state.kind === 'interrupted') return state;
    const changes = draft === undefined ? {} : { draft };
    const next = initialization.safeParse({ ...state, step, ...changes });
    if (!next.success) throw Error('向导进度无效，请检查输入内容');
    await writeJson(setup, next.data);
    return inspect(next.data);
  }

  async function complete() {
    const state = await load();
    if (state.completed) return state;
    delete state.draft;
    state.completed = true;
    state.step = 'done';
    await writeJson(setup, state);
    return state;
  }

  async function identifyAll(records) {
    const index = await readOptional(identity, documents) ?? { version: 1, ids: {} };
    const { articles, changed } = await identifyDocuments(posts, records, index.ids);
    if (changed) await writeJson(identity, index);
    return articles;
  }

  // 这里只维护持久化迁移清单和阶段日志。文件复制、校验和回退由迁移调用方执行。
  async function beginMigration(manifest) {
    if ((await inspect()).kind === 'interrupted') throw Error('上次迁移尚未完成，请先核对');
    const entry = { version: 1, id: randomUUID(), manifest: parseManifest(manifest), log: [event('prepared')] };
    await writeJson(journal, entry);
    return entry;
  }

  async function advanceMigration(id, phase) {
    const entry = await readOptional(journal, migration);
    if (!entry || entry.id !== id || !transitions[entry.log.at(-1).phase]?.includes(phase))
      throw Error('迁移记录已变化，请重新核对');
    // 先保存完成状态。最后一步中断时仍保留 switching 供重启后再次核对。
    if (phase === 'completed') await complete();
    entry.log.push(event(phase));
    await writeJson(journal, entry);
    return entry;
  }

  return {
    inspect: () => run(inspect),
    progress: (step, draft) => run(() => progress(step, draft)),
    complete: () => run(async () => inspect(await complete())),
    identify: post => run(async () => (await identifyAll([post]))[0]),
    identifyAll: records => run(() => identifyAll(records)),
    beginMigration: manifest => run(() => beginMigration(manifest)),
    migration: () => run(() => readOptional(journal, migration)),
    advanceMigration: (id, phase) => run(() => advanceMigration(id, phase)),
  };
}
