import assert from 'node:assert/strict';
import { lstat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { studioCheck } from '../../testing/studio.mjs';

if (!process.argv[2]) throw Error('请指定已启动的 macOS 发布包解压目录。');
assert.equal(process.env.INK_MAC_STANDALONE, '1', '请使用 Mac 独立版端口');
const root = await realpath(process.argv[2]);
assert.notEqual(root, await realpath('.'), '请使用独立解压目录');
assert.notEqual(root, await realpath(new URL('../../../', import.meta.url)), '不可使用项目源码目录');
const marker = await lstat(join(root, 'MACOS-SOURCE.txt'));
assert.ok(marker.isFile(), '测试目录缺少 macOS 发布标记文件');

const probe = studioCheck(root, 'macOS');
try {
  await probe.check();
} finally {
  await probe.cleanup();
}
const { posts } = await probe.api('list');
assert.equal(posts.length, 87);
assert.ok(posts.every(post => post.visible));
console.log('macOS 发布包验证通过，87 篇文章、保存、读回、图片转换、预览、像素墙和测试稿清理均正常。');
