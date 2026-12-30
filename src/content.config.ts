import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import { articleSchema } from './lib/schema.mjs';
import { projectSchema } from './lib/projects.mjs';

export const collections = {
  posts: defineCollection({
    loader: glob({
      base: './src/content/posts',
      pattern: '*/index.md',
      generateId: ({ entry }) => entry.split('/')[0],
    }),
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
