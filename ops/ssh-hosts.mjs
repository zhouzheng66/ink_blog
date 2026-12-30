import { constants } from 'node:fs';
import { open, opendir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, matchesGlob, parse, resolve, sep } from 'node:path';

// 仅枚举明确写出的别名。匹配到输入的别名后，由 OpenSSH 解析连接参数。
const alias = /^[a-z0-9][a-z0-9._-]{0,511}$/i;
const keyFile = /^(?:id_(?:rsa|ecdsa|ed25519|dsa|xmss)(?:[_.-].*)?|identity|known_hosts.*|authorized_keys.*|.*\.(?:pub|pem|key|p12|ppk))$/i;
const maxFile = 512 * 1024;
const pathKey = path => sep === '\\' ? path?.toLowerCase() : path;

function tokens(value) {
  const words = [];
  let word = '', quote = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '\\' && sep === '\\' && !/[\s"']/.test(value[i + 1])) word += ch;
    else if (ch === '\\' && i + 1 < value.length) word += value[++i];
    else if (quote) {
      if (ch === quote) quote = '';
      else word += ch;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#' && !word) break;
    else if (/\s/.test(ch)) {
      if (word) words.push(word);
      word = '';
    } else word += ch;
  }
  if (word) words.push(word);
  return quote ? [] : words;
}

function localPath(path, root) {
  if (path.startsWith('~/') || path.startsWith('~' + sep)) return resolve(homedir(), path.slice(2));
  if (path.startsWith('~') || path.includes('%') || path.includes('$')) return null;
  return resolve(root, path);
}

// 与 ssh_config 一样按路径段匹配，不进行 shell 展开或递归遍历整棵目录树。
async function expand(pattern, budget) {
  if (!/[*?\[]/.test(pattern)) return [pattern];
  const { root } = parse(pattern);
  let paths = [root];
  const parts = pattern.slice(root.length).split(sep).filter(Boolean);
  if (parts.length > 64) return [];
  for (const part of parts) {
    if (!/[*?\[]/.test(part)) {
      paths = paths.map(path => join(path, part));
      continue;
    }
    if (part.length > 255 || /[{}()]/.test(part)) return [];
    const next = [];
    for (const base of paths) {
      if (budget.directories-- <= 0 || budget.entries <= 0) break;
      const directory = await opendir(base).catch(() => null);
      if (!directory) continue;
      for await (const { name } of directory) {
        if (budget.entries-- <= 0) break;
        if (matchesGlob(name, part)) next.push(join(base, name));
      }
    }
    paths = next.sort().slice(0, budget.files);
  }
  return paths;
}

async function readConfig(file, budget) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxFile || info.size > budget.bytes) return '';
    budget.bytes -= info.size;
    // Include * 可能包含任意文件。遇到密钥文件头或二进制头立即停止。
    const buffer = Buffer.alloc(info.size);
    const header = await handle.read(buffer, 0, Math.min(16, info.size), 0);
    if (/^-----BEGIN |^PuTTY-User-Key-|\0/.test(buffer.toString('utf8', 0, header.bytesRead))) return '';
    let offset = header.bytesRead;
    while (offset < info.size) {
      const { bytesRead } = await handle.read(buffer, offset, info.size - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    return buffer.toString('utf8', 0, offset);
  } finally {
    await handle.close();
  }
}

export async function listSshHosts(configPath = join(homedir(), '.ssh', 'config')) {
  const root = dirname(resolve(configPath));
  const hosts = new Map(), visited = new Set(), identities = new Set();
  const budget = { files: 256, directories: 128, entries: 8192, bytes: 2 * 1024 * 1024 };

  async function visit(path, depth) {
    if (depth > 16 || hosts.size >= 4096 || budget.files-- <= 0 || keyFile.test(basename(path)) || identities.has(pathKey(path))) return;
    let content;
    try {
      const file = await realpath(path);
      if (visited.has(pathKey(file)) || keyFile.test(basename(file)) || identities.has(pathKey(file))) return;
      visited.add(pathKey(file));
      content = await readConfig(file, budget);
    } catch (error) {
      if (depth === 0 && error.code !== 'ENOENT') throw Error('无法读取本机 SSH 配置，请检查文件权限。');
      return;
    }

    const directives = [];
    for (const line of content.split(/\r?\n/)) {
      const match = /^\s*(Host|Include|IdentityFile)(?:\s*=\s*|\s+)(.*)$/i.exec(line);
      if (!match) continue;
      const name = match[1].toLowerCase(), values = tokens(match[2]);
      if (name === 'identityfile') {
        if (values[0]) {
          identities.add(pathKey(localPath(values[0], homedir())));
          identities.add(pathKey(localPath(values[0], root)));
        }
      } else directives.push({ name, values });
    }
    for (const { name, values } of directives) {
      for (const value of values) {
        if (hosts.size >= 4096) return;
        if (name === 'host') {
          if (alias.test(value) && !hosts.has(value.toLowerCase())) hosts.set(value.toLowerCase(), value);
        } else if (depth < 16 && budget.files > 0 && value.length <= 4096) {
          // 用户配置中的相对 Include 始终从 ~/.ssh 解析，包括嵌套引用。
          const pattern = localPath(value, root);
          if (pattern) for (const file of await expand(pattern, budget)) await visit(file, depth + 1);
        }
      }
    }
  }
  await visit(resolve(configPath), 0);
  return [...hosts.values()];
}
