import { digest } from '../../tools/release/files.mjs';
import { publicOrigins } from '../remote-config.mjs';
import { privilege } from '../transport.mjs';

// 只用项目标签定位容器，不读取宿主机上的其他容器、环境变量或整个 Compose 配置。
export function backendSelector(config) {
  const project = 'ink-' + digest(config.dir).slice(0, 12);
  return `container=$(ink_docker ps -aq --no-trunc --filter label=com.docker.compose.project=${project} --filter label=com.docker.compose.service=backend) || exit 1
case "$container" in *[!0-9a-f]*|'') exit 1 ;; esac
test "\${#container}" = 64 || exit 1
test "$(ink_docker inspect --format '{{range .Mounts}}{{if eq .Destination "/blog"}}{{.Source}}{{end}}{{end}}' "$container")" = '${config.dir}' || exit 1`;
}

export const sources = {
  system: '系统版本、可用空间和内存',
  packages: '软件包管理器错误',
  backend: '博客容器状态及近期日志',
  docker: 'Docker 服务状态及近期错误',
  nginx: 'Nginx 服务状态和配置校验结果',
  certificate: '本博客证书签发错误',
};

export function diagnosticSources(step, config) {
  const list = ['system'];
  if (['nginxCheck', 'nginxInstall', 'nginxApply', 'web'].includes(step)) list.unshift('nginx');
  if (['install', 'nginxInstall', 'recheck'].includes(step)) list.unshift('packages');
  if (['compose', 'resume', 'recheck', 'install', 'imageLoad', 'imagePlatform', 'nginxApply', 'web'].includes(step))
    list.push('docker');
  if (['compose', 'resume', 'nginxApply', 'web'].includes(step)) list.unshift('backend');
  if (config.origin.startsWith('https:') && ['nginxApply', 'web'].includes(step)) list.push('certificate');
  return list;
}

function command(source, config) {
  const names = publicOrigins(config).map(url => new URL(url).hostname);
  const id = digest(JSON.stringify([config.dir, names])).slice(0, 16);
  switch (source) {
    case 'system':
      return `grep -E '^(ID|VERSION_ID)=' /etc/os-release | tr '=' ' '
df -Pk / | awk 'NR==2 {print "disk-free-KiB", $4}'
awk '/MemAvailable/ {print "memory-free-KiB", $2}' /proc/meminfo
uname -m`;
    case 'packages':
      return `if command -v dpkg >/dev/null; then
  dpkg --audit 2>/dev/null | head -n 12
  ink_admin tail -n 60 /var/log/apt/term.log 2>/dev/null | grep -Ei 'error|fail|unable|unmet|missing|not found|conflict' | tail -n 10
else
  ink_admin tail -n 60 /var/log/dnf.log 2>/dev/null | grep -Ei 'error|fail|missing|conflict' | tail -n 10
fi`;
    case 'docker':
      return `systemctl show docker --property=ActiveState,SubState,Result | tr '=' ' '
ink_admin journalctl -u docker.service --since '-15 min' --no-pager -p err -n 12 -o cat 2>/dev/null`;
    case 'backend':
      return backendSelector(config) + `
ink_docker inspect --format 'state {{.State.Status}} exit {{.State.ExitCode}} oom {{.State.OOMKilled}} {{if .State.Health}}health {{.State.Health.Status}}{{end}}' "$container"
ink_docker logs --since 15m --tail 24 "$container" 2>&1`;
    case 'nginx':
      // 只返回校验结论，避免其他网站配置及请求进入模型。
      return `systemctl show nginx --property=ActiveState,SubState,Result | tr '=' ' '
if ink_admin nginx -t >/dev/null 2>&1; then echo 'nginx syntax OK'; else echo 'nginx syntax check failed'; fi
ink_admin journalctl -u nginx.service --since '-15 min' --no-pager -p err -n 15 -o cat 2>/dev/null |
  grep -F 'zzzz-zhou-blog-${id}.conf'`;
    case 'certificate':
      return `ink_admin tail -n 100 /var/lib/zhou-blog/${id}/logs/letsencrypt.log 2>/dev/null |
  grep -Ei 'error|fail|unauthorized|timeout|invalid|denied|not found|NXDOMAIN|rate limit' | tail -n 12`;
    default: throw Error('无效的诊断来源');
  }
}

// 日志是外部数据。额外过滤带凭据的行、请求、路径和标识，限制发往模型的信息量。
export function evidence(text, log) {
  const safe = log.redact(String(text).slice(0, 32768)).split('\n').filter(line =>
    line && !/cookie|pass(word|wd|phrase)?\b|secret|credential|authorization|token|private.key|access.key|api.key|signature|bearer|密钥|密码|口令|-----|\b(GET|POST|PUT|HEAD|DELETE)\s+\//i.test(line)
  ).map(line => line
    .replace(/(?:[\w.-]+@)[\w.:-]+/g, '[账户]')
    .replace(/(?:[\w-]+\.)+[a-z]{2,}\b/gi, '[名称]')
    .replace(/(?:^|[\s'"(=])\/[^\s'"]+/g, ' [路径]')
    .replace(/\b[\da-f]{10,}\b|[\w+/=-]{28,}/gi, '[标识]')
    .replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 220));
  return [...new Set(safe)].slice(-10).join('\n').slice(-1600);
}

export async function diagnose(source, config, run, log) {
  const body = command(source, config);
  try {
    const output = await run(privilege + '# ink-diagnose:' + source + '\nexport LC_ALL=C\n(\n' +
      body + '\n) 2>/dev/null | head -c 32768', 15000, true);
    return evidence(output, log) || '无可用信息';
  } catch (error) {
    if (error.fingerprint || /指纹|登录失败|配置已变化|主机身份/.test(error.message)) throw error;
    return '读取失败或权限不足';
  }
}
