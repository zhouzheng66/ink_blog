import { z } from 'zod';

export const slugRule = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const date = z.preprocess(
  (v) => (v instanceof Date ? v.toISOString() : v),
  z.string().datetime({ offset: true, message: '请使用含时区的完整日期，如 2026-01-01T10:00:00+08:00' }),
);
export const articleSchema = z
  .object({
    title: z.string().trim().min(1, '请填写文章标题'),
    status: z.enum(['draft', 'published']).default('draft'),
    summary: z.string().trim().default(''),
    category: z.string().trim().optional(),
    seriesOrder: z.number().int().positive().optional(),
    tags: z
      .array(z.string().trim())
      .default([])
      .transform((tags) => [...new Set(tags.filter(Boolean))]),
    publishedAt: date.optional(),
    updatedAt: date.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'published' && !data.publishedAt)
      ctx.addIssue({ code: 'custom', path: ['publishedAt'], message: '公开文章需要发布时间' });
    if (data.publishedAt && data.updatedAt && Date.parse(data.updatedAt) < Date.parse(data.publishedAt))
      ctx.addIssue({ code: 'custom', path: ['updatedAt'], message: '更新不能早于发布' });
  });

export function visibleAt(data, timestamp) {
  return data.status === 'published' && Date.parse(data.publishedAt) <= timestamp;
}
