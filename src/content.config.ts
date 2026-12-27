import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import { articleSchema } from './lib/schema.mjs';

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
      projects: z
        .array(z.object({ name: z.string(), description: z.string(), href: z.string().optional() }))
        .default([]),
    }),
  }),
};
