import { defineCollection, z } from 'astro:content';
import { glob, type Loader } from 'astro/loaders';
import { existsSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { articleSchema } from './lib/schema.mjs';
import { projectSchema } from './lib/projects.mjs';

const base = './src/content/posts';
const articles = glob({
  base, pattern: '*/index.md',
  generateId: ({ entry }) => entry.split('/')[0],
});

// Astro 5 在目录没有匹配项时会提前返回，跳过文件监听。
// 空稿架只监听首篇文章，出现后再把后续增删改交给标准加载器。
const articleLoader: Loader = {
  name: articles.name,
  async load(context) {
    const { watcher, store } = context;
    const dir = fileURLToPath(new URL(base, context.config.root));
    // 上次删除最后一篇后立即退出，Astro 延迟写入的索引可能仍有记录。
    // 必须按磁盘判断是否为空，否则旧缓存会阻止注册首稿监听。
    const populated = existsSync(dir) && readdirSync(dir).some(name =>
      !name.startsWith('.') && existsSync(join(dir, name, 'index.md')));
    if (populated) return articles.load(context);
    if (store.entries().length) store.clear();
    if (!watcher) return;
    const first = async (path: string) => {
      const file = relative(dir, path).split(sep).join('/');
      if (!/^[^.\/][^/]*\/index\.md$/.test(file)) return;
      watcher.off('add', first);
      watcher.off('change', first);
      try {
        await articles.load(context);
        // 首篇的创建与带图片的保存可能紧挨着发生，补读加载期间的变动。
        await articles.load({ ...context, watcher: undefined });
      } catch (error) {
        context.logger.error(String(error));
        if (!store.entries().length) listen();
      }
    };
    function listen() {
      watcher?.on('add', first);
      watcher?.on('change', first);
    }
    listen();
    watcher.add(dir);
  },
};

export const collections = {
  posts: defineCollection({
    loader: articleLoader,
    schema: articleSchema,
  }),
  pages: defineCollection({
    loader: glob({ base: './src/content/pages', pattern: 'about.md' }),
    schema: z.object({
      title: z.string(),
      // 首页首项的开发手记和关于页的前三项都按可见顺序计算。
      projects: z.array(projectSchema).default([]).transform(items => items.filter(item => !item.hidden)),
    }),
  }),
};
