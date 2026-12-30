import { z } from 'zod';
import { backupKind } from './paths.mjs';
import { scanFiles } from './scan.mjs';

export { backupKind };

const checksum = z.string().regex(/^[0-9a-f]{64}$/);
const size = z.number().int().nonnegative().safe();
const details = z.object({ size, sha256: checksum }).strict();
const entry = details.extend({ path: z.string() });
const header = { format: z.literal('ink-blog') };
const current = z.object({
  ...header, version: z.literal(1), files: z.array(entry).min(1),
}).strict();

// v0 是旧目录适配器可用的路径表，不把普通发布清单或无版本 JSON 当作用户备份。
const legacy = z.object({
  ...header, version: z.literal(0), files: z.record(details),
}).strict();

function upgrade(input) {
  if (input?.version !== 0) return input;
  const result = legacy.safeParse(input);
  if (!result.success) throw Error('旧版备份清单的文件记录不完整');
  const files = Object.entries(result.data.files).map(([path, info]) => ({ path, ...info }));
  return { format: 'ink-blog', version: 1, files };
}

// 只检查清单，不据此宣称已验证文件内容或可恢复。两种版本都必须经过同一白名单。
export function parseManifest(input) {
  if (input?.format !== 'ink-blog') throw Error('请选择 Ink Blog 备份清单');
  if (![0, 1].includes(input.version)) throw Error('不支持该备份格式版本，请检查应用版本');
  const result = current.safeParse(upgrade(input));
  if (!result.success) throw Error('备份清单无效，请检查文件名、大小与 SHA-256 摘要');
  const files = new Set();
  const directories = new Set();
  for (const { path } of result.data.files) {
    if (!backupKind(path)) throw Error('备份清单包含不支持的文件或路径');
    const key = path.toLowerCase().normalize('NFC');
    if (files.has(key) || directories.has(key)) throw Error('备份清单存在同名文件或目录冲突');
    for (let i = key.indexOf('/'); i >= 0; i = key.indexOf('/', i + 1)) {
      const parent = key.slice(0, i);
      if (files.has(parent)) throw Error('备份清单存在文件与目录冲突');
      directories.add(parent);
    }
    files.add(key);
  }
  return result.data;
}

export async function createManifest(root, options) {
  return parseManifest({ format: 'ink-blog', version: 1, files: await scanFiles(root, options) });
}
