import { posix } from 'node:path';

// nginx -T 中可能含有其他站点的凭据。只返回选择目录和保护现有站点所需的结论。
function invalid() {
  throw Error('无法可靠解析 Nginx 生效配置，已停止自动配置。');
}

// 引号内的分号、大括号、注释符及变量引用不改变指令边界。
function parse(text, file) {
  const stack = [[]];
  let args = [], word = '', quoted = '', started = false;
  function endWord() {
    if (started) args.push(word);
    word = '';
    started = false;
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') {
      if (++i >= text.length) invalid();
      word += /["'\\\s#;{}]/.test(text[i]) ? text[i] : '\\' + text[i];
      started = true;
    } else if (quoted) {
      if (ch === quoted) quoted = '';
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quoted = ch;
      started = true;
    } else if (ch === '#' && !started) {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (/\s/.test(ch)) endWord();
    else if (ch === '{' && word.endsWith('$')) {
      const end = text.indexOf('}', i);
      if (end < 0) invalid();
      word += text.slice(i, end + 1);
      i = end;
    } else if (ch === '}' && !started) {
      if (args.length || stack.length === 1) invalid();
      stack.pop();
    } else if (ch === ';' || ch === '{') {
      endWord();
      if (!args.length) invalid();
      const [name, ...values] = args;
      const children = [];
      stack.at(-1).push({ file, name, values, children });
      if (ch === '{') stack.push(children);
      args = [];
    } else {
      word += ch;
      started = true;
    }
  }
  if (quoted || started || args.length || stack.length !== 1) invalid();
  return stack[0];
}

function configFiles(dump) {
  const parts = dump.split(/^# configuration file (\/[^\r\n]+):\r?$/m);
  if (parts.length === 1) return new Map([['/etc/nginx/nginx.conf', dump]]);
  const files = new Map();
  for (let i = 1; i < parts.length; i += 2) {
    const file = posix.normalize(parts[i]);
    if (files.has(file)) invalid();
    files.set(file, parts[i + 1]);
  }
  return files;
}

// 按原配置中的 include 顺序展开。只接受 http 直属通配入口，不写入 server 或 stream 块。
function inventory(dump, managedPath) {
  const files = configFiles(dump);
  const main = files.keys().next().value;
  const base = posix.dirname(main);
  const directories = [], servers = [], cache = new Map();
  let visits = 0;
  function load(file, context, depth) {
    if (file === managedPath) return;
    if (depth > 64 || ++visits > 10000) invalid();
    if (!cache.has(file)) cache.set(file, parse(files.get(file), file));
    walk(cache.get(file), context, depth);
  }
  function walk(nodes, context, depth) {
    for (const { file, name, values, children } of nodes) {
      if (name === 'include') {
        const pattern = values[0];
        if (!pattern) invalid();
        if (context === 'http' && /^\/(?:[\w.-]+\/)+\*(?:\.conf)?$/.test(pattern)
            && posix.normalize(pattern) === pattern) directories.push(posix.dirname(pattern));
        const path = posix.resolve(base, pattern);
        if (files.has(path)) load(path, context, depth + 1);
        else if (/[*?\[]/.test(path)) {
          for (const child of files.keys()) {
            if (posix.matchesGlob(child, path)) load(child, context, depth + 1);
          }
        } else invalid();
      } else if (context === 'main' && name === 'http') walk(children, 'http', depth);
      else if (context === 'http' && name === 'server') {
        const server = { file, names: [], listens: [] };
        servers.push(server);
        walk(children, server, depth);
      } else if (context.listens && name === 'listen') context.listens.push(values);
      else if (context.names && name === 'server_name') context.names.push(...values);
    }
  }
  load(main, 'main', 0);
  return { directories, servers };
}

function covers(candidate, name) {
  const rule = candidate.toLowerCase();
  if (rule.startsWith('~')) {
    // PCRE 与 JS 正则语义不同。仅用锚定的字面前后缀排除不相关站点，无法排除时保护原站点。
    if (rule.includes('|')) return true;
    const prefix = /^~\^([a-z\d_-]+)(?![a-z\d_?*{-])/.exec(rule)?.[1];
    const suffix = /((?:\\\.[a-z\d_-]+)+)\$$/.exec(rule)?.[1];
    return (!prefix || name.startsWith(prefix)) && (!suffix || name.endsWith(suffix.replaceAll('\\', '')));
  }
  if (rule.startsWith('.')) return name === rule.slice(1) || name.endsWith(rule);
  if (rule.startsWith('*.')) return name.endsWith(rule.slice(1));
  if (rule.endsWith('.*')) return name.startsWith(rule.slice(0, -1));
  return rule === name || rule === '*' || rule.includes('$');
}

function defaults(servers) {
  const selected = new Map();
  for (const { file, names, listens } of servers) {
    for (const [address, ...options] of listens.length ? listens : [['80']]) {
      if (address.startsWith('unix:') || options.includes('quic')) continue;
      const [host, port = '80'] = /^\d+$/.test(address) ? ['*', address] : address.split(/:(?=\d+$)/);
      if (port !== '80' && port !== '443') continue;
      const socket = (host === '0.0.0.0' ? '*' : host) + ':' + port;
      const explicit = options.includes('default_server') || options.includes('default');
      if (explicit || !selected.has(socket)) {
        selected.set(socket, { explicit, site: JSON.stringify([file, names]) });
      }
    }
  }
  return selected;
}

export function inspectNginx(dump, { names, managedPath }) {
  const { directories, servers } = inventory(dump, managedPath);
  const directory = directories.find(dir => dir === posix.dirname(managedPath || '')) || directories.at(-1);
  if (!directory || directories.filter(path => path === directory).length !== 1) {
    throw Error('未找到安全的 Nginx 站点目录，请检查 http 块中独立的绝对路径 include 规则。');
  }
  const existing = servers.flatMap(server => server.names);
  const conflicts = names.filter(name => existing.some(rule => covers(rule, name.toLowerCase())));
  const selected = defaults(servers);
  const hasPort = port => [...selected.keys()].some(socket => socket.endsWith(':' + port));
  return {
    directory, conflicts, hasHttp: hasPort(80), hasHttps: hasPort(443),
    hasHttpDefault: Boolean(selected.get('*:80')?.explicit),
    hasHttpsDefault: Boolean(selected.get('*:443')?.explicit),
  };
}

// 相同端口上的 SSL 和 PROXY 协议会影响整个监听套接字，不能仅靠 server_name 隔离。
export function assertCompatibleListeners(dump, tls, managedPath) {
  const { servers } = inventory(dump, managedPath);
  for (const { listens } of servers) {
    for (const [address, ...options] of listens) {
      if (address.startsWith('unix:') || options.includes('quic')) continue;
      const port = /^\d+$/.test(address) ? address : /:(\d+)$/.exec(address)?.[1] || '80';
      if (port !== '80' && !(tls && port === '443')) continue;
      if (options.includes('proxy_protocol') || options.includes('ipv6only=off') ||
          options.includes('ssl') !== (port === '443')) {
        throw Error('现有 Nginx 监听协议与博客不兼容，已停止自动配置。');
      }
    }
  }
}

export function assertDefaultsUnchanged(before, after) {
  const original = defaults(inventory(before).servers);
  const candidate = defaults(inventory(after).servers);
  for (const [socket, { site }] of original) {
    if (candidate.get(socket)?.site !== site) {
      throw Error('新配置将改变已有 Nginx 默认站点，已停止加载。');
    }
  }
}
