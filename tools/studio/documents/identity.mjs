import { randomUUID } from 'node:crypto';
import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { slugRule } from '../../../src/lib/schema.mjs';

// 写入 index.md 时会换文件，因此跟踪文章目录。目录改名后仍是原稿，
// 删除后重用短名则分配新编号。此处只处理本机身份，不往 Markdown 塞入私有字段。
async function directoryKey(posts, slug) {
  if (typeof slug !== 'string' || !slugRule.test(slug)) throw Error('文章短名无效');
  const info = await lstat(join(posts, slug), { bigint: true });
  if (!info.isDirectory()) throw Error('文章目录无效');
  return [info.dev, info.ino, info.birthtimeNs].join(':');
}

export async function identifyDocuments(posts, records, ids) {
  const keys = await Promise.all(records.map(post => directoryKey(posts, post.slug)));
  let changed = false;
  const articles = records.map((post, index) => {
    const key = keys[index];
    if (!ids[key]) {
      ids[key] = randomUUID();
      changed = true;
    }
    return { ...post, documentId: ids[key] };
  });
  return { articles, changed };
}
