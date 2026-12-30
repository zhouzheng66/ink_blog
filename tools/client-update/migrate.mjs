// 首次安装支持更新的 Mac 独立版时，只在未启用的解包目录中接续用户文件。
// 旧版项目原位保留。中断时 prepare.zsh 会丢弃本次解包临时目录。
import { cp, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { directory, info } from './files.mjs';
import { snapshot } from './backup.mjs';

export async function importLegacy(source, project) {
  for (const path of [source, join(source, 'src'), project, join(project, 'src')]) await directory(path);
  if (await info(join(source, '.ink'))) await directory(join(source, '.ink'));
  if (!(await info(join(source, 'MACOS-SOURCE.txt')))?.isFile() ||
      !(await info(join(project, 'INK-NEW-PROJECT.json')))?.isFile() || await info(join(project, '.ink')))
    throw Error('项目标记不完整，已保留原目录。');
  // 即使误指已有目录，也不能用旧版覆盖它的文章、相册或其他资料。
  const content = join(project, 'src/content');
  await directory(content);
  await directory(join(content, 'posts'));
  if ((await readdir(join(content, 'posts'))).length ||
      (await readdir(content)).some(name => !['posts', 'pages'].includes(name)))
    throw Error('目标中已有用户内容，已停止接续。');
  const backup = join(project, '.legacy');
  await snapshot(source, backup);
  // 在已校验的空白解包目录中暂存随包示例，避免把已删除的示例重新带入。
  await rename(content, join(backup, 'seed-content'));
  for (const path of ['src/content', 'src/config', 'public', '.ink']) {
    if (!await info(join(backup, path))) continue;
    await cp(join(backup, path), join(project, path), { recursive: true });
  }
  await rm(join(project, 'INK-NEW-PROJECT.json'));
  await rm(backup, { recursive: true });
}
