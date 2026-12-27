import { digest } from '../tools/release/files.mjs';
import { privilege } from './transport.mjs';

// 旧版可能已上传运行文件，但首次拉取镜像失败。只允许处理无站点数据、无容器和无卷的安装。
function unusedRuntime(dir, origins, staging = '') {
  const project = 'ink-' + digest(dir).slice(0, 12);
  const filter = 'label=com.docker.compose.project=' + project;
  const entries = staging ? '.ink-runtime\n' + staging : '.ink-runtime';
  return `unused_runtime() {
  export LC_ALL=C
  test ! -L ${dir} || return 1
  test "$(ls -A | sort)" = '${entries}' || return 1
  test -d .ink-runtime && test ! -L .ink-runtime || return 1
  test ! -e .ink-runtime/gateway && test ! -L .ink-runtime/gateway || return 1
  for file in compose.json origins Caddyfile; do
    test -f ".ink-runtime/$file" && test ! -L ".ink-runtime/$file" || return 1
  done
  test "$(cat .ink-runtime/origins)" = '${origins.join(',')}' || return 1
  grep -Fqx '  "name": "${project}",' .ink-runtime/compose.json || return 1
  grep -Fqx '      "image": "caddy:2-alpine",' .ink-runtime/compose.json || return 1
  grep -Fq 'reverse_proxy backend:4335' .ink-runtime/Caddyfile || return 1
  command -v rsync >/dev/null && ink_docker compose version >/dev/null 2>&1 || return 1
  containers=$(ink_docker ps -aq --filter ${filter}) && test -z "$containers" || return 1
  volumes=$(ink_docker volume ls -q --filter ${filter}) && test -z "$volumes" || return 1
}`;
}

export function checkPending(dir, origins) {
  return `${unusedRuntime(dir, origins)}
if unused_runtime; then echo pending $(id -u):$(id -g)
else echo legacy; fi
exit`;
}

export function stagePending(dir, origins) {
  return privilege + `set -e
cd ${dir}
${unusedRuntime(dir, origins)}
unused_runtime && mktemp -d .install-XXXXXXXX`;
}

export function activatePending(dir, origins, staging) {
  if (!/^\.install-[a-zA-Z0-9]{8}$/.test(staging)) throw Error('暂存目录无效');
  return privilege + `set -e
cd ${dir}
${unusedRuntime(dir, origins, staging)}
unused_runtime || { echo '检测到已有网站或目录发生变化，已停止切换' >&2; exit 1; }
test -d ${staging} && test ! -L ${staging} || exit 1
backup=.ink-runtime.caddy-backup
test ! -e "$backup" && test ! -L "$backup" || exit 1
mv -T .ink-runtime "$backup"
if ! mv -T ${staging} .ink-runtime; then
  if test ! -e .ink-runtime; then mv -T "$backup" .ink-runtime; fi
  exit 1
fi
echo '已将未启动的旧版运行文件保留在 .ink-runtime.caddy-backup'`;
}
