import { readFile } from 'node:fs/promises';
import { checkPending } from './pending-runtime.mjs';
import { compose, privilege } from './transport.mjs';

export function inspectServer(dir, origins) {
  return `set -e
${privilege}
if test -L ${dir}; then echo occupied; exit; fi
if test -e ${dir}; then
  test -d ${dir} && test -w ${dir} && test -r ${dir} || { echo occupied; exit; }
  cd ${dir}
  if test -f state/publishing.lock/upgrade; then echo upgrading; exit; fi
  if test -f .ink-runtime/compose.json; then
    if test "$(cat .ink-runtime/gateway 2>/dev/null)" != nginx-v1; then
      ${checkPending(dir, origins)}
    fi
    test "$(cat .ink-runtime/origins)" = '${origins.join(',')}' || { echo mismatch; exit; }
  elif test -n "$(ls -A)"; then echo occupied; exit; fi
fi
if ! command -v rsync >/dev/null; then echo rsync
elif ! command -v docker >/dev/null || ! ink_docker compose version >/dev/null 2>&1; then echo docker
elif ! ink_docker info >/dev/null 2>&1; then echo docker
elif test -f ${dir}/.ink-runtime/compose.json; then
  services=$(${compose} ps --status running --services)
  if test "$(echo "$services" | sort | xargs)" = backend; then echo ready
  else echo stopped; fi
else echo fresh $(id -u):$(id -g); fi`;
}

export async function installDependencies(run) {
  const script = await readFile(new URL('./bootstrap.sh', import.meta.url), 'utf8');
  const quoted = "'" + script.replaceAll("'", "'\\''") + "'";
  await run(privilege + 'ink_admin sh -c ' + quoted, 900000);
}

export function createStaging(dir) {
  // 已有目录不能被提权接管。仅在默认目录不存在且普通用户无权创建时使用 sudo。
  const fallback = dir === '/srv/blog'
    ? ' || ink_admin install -d -m 0755 -o "$(id -u)" -g "$(id -g)" /srv/blog' : '';
  return privilege + `set -e
if test ! -e ${dir}; then mkdir -p ${dir} 2>/dev/null${fallback}; fi
test ! -L ${dir} && cd ${dir} && test -z "$(ls -A)" && mktemp -d .install-XXXXXXXX`;
}
