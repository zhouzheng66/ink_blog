// 仅在 git archive 生成的无稿件暂存区运行。绝不清空或覆盖已有项目。
import { mkdir, writeFile } from 'node:fs/promises';
import { buildDemo } from './demo.mjs';

const create = (path, text) => writeFile(path, text, { flag: 'wx' });
await mkdir('src/content');
await mkdir('src/content/posts');
await mkdir('src/content/pages');
await create('src/content/pages/about.md', '---\ntitle: 关于我\nprojects: []\n---\n');
await create('src/config/profile.json', JSON.stringify({
  author: '新作者', name: '我的博客', gender: 'male', bio: '欢迎来到我的博客。', now: '',
}, null, 2) + '\n');
await buildDemo();
await create('INK-NEW-PROJECT.json', '{"version":1}\n');
