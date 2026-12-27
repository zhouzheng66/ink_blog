export const ssh = ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=10'];
export const copyArgs = ['-r', '-e', ['ssh', ...ssh].join(' ')];

// SSH 标准输入仅供 sudo 验证。未提供密码时使用非交互 sudo，不修改账户组或 sudoers。
export const privilege = `IFS= read -r ink_secret || ink_secret=''
ink_admin() {
  if [ "$(id -u)" = 0 ]; then "$@"
  elif ! command -v sudo >/dev/null; then echo 'sudo: unavailable' >&2; return 1
  elif [ -n "$ink_secret" ]; then printf '%s\\n' "$ink_secret" | sudo -k -S -p '' -- "$@"
  else sudo -n -- "$@"; fi
}
ink_docker() {
  if docker info >/dev/null 2>&1; then docker "$@"
  else ink_admin docker "$@"; fi
}
`;
export const compose = 'ink_docker compose -f .ink-runtime/compose.json';
export function serverCommand(dir, payload) {
  return privilege + 'cd ' + dir + ' && if test -f .ink-runtime/compose.json; then ' +
    compose + ' exec -T backend node .ink-runtime/ops/server.mjs ' + payload +
    '; else node ops/server.mjs ' + payload + '; fi';
}
