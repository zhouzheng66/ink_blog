import { isAlbumFile } from '../../../src/lib/album.mjs';
import { slugRule } from '../../../src/lib/schema.mjs';

const image = /\.(?:png|apng|jpe?g|webp|avif|gif|svg)$/i;
const resource = /\.(?:ico|woff2?|ttf|otf|pdf|mp[34]|webm)$/i;
const recordId = /^[a-z0-9-]{1,100}$/i;
const windowsDevice = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

function portable(part) {
  return part && !part.startsWith('.') && !/[. ]$/.test(part)
    && !/[\\:*?"<>|\x00-\x1f]/u.test(part) && !windowsDevice.test(part);
}

// 目录迁移和备份清单使用同一套相对路径规则。可选项在扫描时还需用户单独选择。
export function backupKind(path) {
  if (typeof path !== 'string' || path.length > 4096) return null;
  const parts = path.split('/');
  if (!parts.every((part, i) => (i === 0 && part === '.ink') || portable(part))) return null;
  if (path === 'src/config/profile.json') return 'profile';
  if (path === 'src/content/pages/about.md') return 'about';
  const [first, second, third, fourth, ...rest] = parts;
  if (first === 'src' && second === 'content' && third === 'album' && !rest.length &&
      (fourth === 'index.json' || isAlbumFile(fourth))) return 'album';
  if (first === 'src' && second === 'content' && third === 'posts' &&
      fourth && fourth.length <= 100 && slugRule.test(fourth)) {
    if (rest.length === 1 && rest[0] === 'index.md') return 'post';
    // 旧文章允许在自己的目录内用相对路径引用图片，不限于 images/。
    if (rest.length && image.test(path)) return 'image';
  }
  if (first === 'public' && (image.test(path) || resource.test(path))) return 'asset';
  if (first === '.ink' && third && recordId.test(third)) {
    if (second === 'history' && fourth && recordId.test(fourth) && versionFile(rest)) return 'history';
    if (second === 'trash' && fourth && versionFile([fourth, ...rest])) return 'trash';
  }
  return null;
}

function versionFile(parts) {
  if (parts.length === 1 && ['index.md', 'entry.json'].includes(parts[0])) return true;
  return parts.length > 1 && parts[0] === 'images' && image.test(parts.at(-1));
}
