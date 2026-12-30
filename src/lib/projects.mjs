import { z } from 'zod';

function projectLink(href) {
  if (!href) return true;
  // 浏览器会把反斜杠当作斜杠，并自动忽略某些控制字符。
  if (/[\s\\\x00-\x1f\x7f]/u.test(href)) return false;
  if (href.startsWith('/')) return !href.startsWith('//');
  return /^https?:\/\/[^/]/i.test(href) && URL.canParse(href);
}

function requiredText(label, limit) {
  const message = '请填写作品' + label;
  return z.string({ required_error: message, invalid_type_error: message })
    .trim().min(1, message).max(limit, '作品' + label + '不能超过 ' + limit + ' 字');
}

export const projectSchema = z.object({
  name: requiredText('名称', 80),
  description: requiredText('简介', 300),
  href: z.string({ invalid_type_error: '请填写有效的作品链接' })
    .trim().max(2048, '作品链接不能超过 2048 个字符')
    .refine(projectLink, '作品链接请使用 http://、https:// 或以 / 开头的站内路径').optional(),
  hidden: z.boolean({ invalid_type_error: '作品的隐藏设置无效' }).optional(),
});
