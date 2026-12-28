import { stripVTControlCharacters } from 'node:util';

const maxRows = 200;
const maxWidth = 500;
const maxPending = 8192;
const hidden = '[已隐藏]';
const credentials = /(?:\b(?:authorization|proxy-authorization|cookie|set-cookie|password|passwd|passphrase|token|secret|auth|api[-_]?key)|(?<![\w-])[\w-]+[-_](?:token|secret|password|key)|密码|密钥)["']?\s*[:=]/i;
const command = /^(?:\++ |\$ |(?:ssh|rsync)\s+(?!error\b)|(?:sudo|curl|echo|printf|export|ink_admin|ink_docker|sh -c|bash -c)\s|IFS=|set -[eux]|[\w-]+=)/;
const progress = /^(?:[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]\s*)?(?:[a-f0-9]{6,64}\s+)?(?:Downloading|Extracting|Pushing)\s+(?:\[|[\d.]+[kMGT]?B\/)/i;

function cleaner({ host = '', origin = '', dir, username, password }, secrets) {
  const names = [...host.split('@'), username, URL.parse(origin)?.hostname, dir].filter(Boolean);
  const literals = [password, ...secrets].filter(Boolean).flatMap(s => [
    s, stripVTControlCharacters(s).replace(/[\p{Cc}\p{Cf}]/gu, '').trim(), encodeURIComponent(s.toWellFormed()),
  ]).filter(Boolean);
  const addresses = names.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const target = addresses && new RegExp('(?<![a-z0-9_])(?:' + addresses + ')(?![a-z0-9_])', 'gi');

  return (raw, stream) => {
    let line = stripVTControlCharacters(raw).replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
    if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(line)) stream.privateKey = true;
    if (stream.privateKey) {
      if (/-----END [A-Z0-9 ]*PRIVATE KEY-----/.test(line)) stream.privateKey = false;
      return '';
    }
    if (!line || progress.test(line) || command.test(line)) return '';
    if (/^(?:(?:fresh|pending) \d+:\d+|stopped|ready|mismatch|occupied|legacy|created|unchanged|docker|rsync|\.install-[a-z0-9]{8})$/i.test(line)) return '';
    if (/^\[\+\] (?:Pulling|Running|Building) \d+\/\d+/.test(line)) return '';
    if (/Command failed:|\b(?:ssh|rsync) -[a-zA-Z]\b|\bink_secret\b/.test(line)) return '';
    if (credentials.test(line)) return '[已隐藏含凭据的日志]';
    for (const secret of literals) line = line.replaceAll(secret, hidden);
    line = line
      .replace(/(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/[^\s]+/gi, '[网址]')
      .replace(/\b(?:Bearer|Basic)\s+\S+|\b(?:sk-|gh[pousr]_|github_pat_)[a-z0-9_-]+/gi, hidden)
      .replace(/(?<![a-z\d.-])(?:[a-z\d-]{1,63}\.){2,}[a-z]{2,63}\b/gi, '[域名]')
      .replace(/[a-zA-Z0-9_+\/-]{40,}={0,2}/g, hidden)
      .replace(/(?<!\S)[^\s@]+@[^\s@]+/g, '[账户]')
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b|(?:[a-f\d]{0,4}:){3,7}[a-f\d]{0,4}/gi, '[地址]')
      .replace(/\b[a-z]:[\\/].*/gi, '[路径]')
      .replace(/\/(?:Users|home|root|private\/var|tmp)\/[^\s]+/g, '[路径]');
    if (target) line = line.replace(target, hidden);
    return line.length > maxWidth ? line.slice(0, maxWidth - 1) + '…' : line;
  };
}

// 先完整组行再脱敏。标准输出和错误流各自缓冲，避免交错输出拆开敏感字段。
export function createDeploymentLog(config = {}, secrets = [], onLine = () => {}) {
  const clean = cleaner(config, secrets);
  const lines = [];
  const streams = { stdout: { pending: '' }, stderr: { pending: '' } };
  function publish(stream) {
    const line = stream.overflow ? '[已略过超长日志]' : clean(stream.pending, stream);
    stream.pending = '';
    stream.overflow = false;
    if (!line || lines.at(-1) === line) return;
    lines.push(line);
    if (lines.length > maxRows) lines.shift();
    onLine(line);
  }
  function append(text, name = 'stdout') {
    const stream = name === 'stderr' ? streams.stderr : streams.stdout;
    const parts = String(text).split(/[\r\n]/);
    for (const [index, part] of parts.entries()) {
      if (index) publish(stream);
      if (stream.pending.length + part.length > maxPending) stream.overflow = true;
      if (!stream.overflow) stream.pending += part;
    }
  }
  function flush() {
    for (const stream of Object.values(streams)) publish(stream);
  }
  function redact(text) {
    const stream = {};
    const message = String(text);
    if (/Command failed:\s*(?:\S*\/)?(?:ssh|rsync)\s/.test(message)) return '远程命令执行失败';
    return message.split(/[\r\n]/)
      .map(line => line.length > maxPending ? '[已略过超长日志]' : clean(line, stream))
      .filter(Boolean).slice(-maxRows).join('\n');
  }
  return { append, flush, lines, redact };
}
