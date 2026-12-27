#!/bin/zsh -f
# Finder 的 PATH 通常没有用户安装的 Node。服务就绪时无需再次寻找运行时。
set -eu
cd -- "${0:A:h:h:h}"

fail() { print -ru2 -- "$1"; exit 1; }
project=$(/usr/bin/stat -f '%d:%i' .)
local_get() {
  /usr/bin/curl -qfs --noproxy '*' --max-time 2 "http://127.0.0.1:$1"
}
studio_ready() {
  local health running
  health=$(local_get '4322/api/health') || return 1
  [[ $(/usr/bin/plutil -extract ok raw -o - - <<<"$health" 2>/dev/null) == true ]] || return 1
  running=$(/usr/bin/plutil -extract project raw -o - - <<<"$health" 2>/dev/null) || running=''
  [[ "$running" == "$project" ]] || fail '另一个项目或旧版创作台仍在运行。请先保存文章并停止原来的本地服务，再打开此目录中的应用。'
}

find_node() {
  local base="$HOME/.local/share/fnm/node-versions" candidate
  for candidate in "$base/v22.22.0/installation/bin/node" \
    /opt/homebrew/bin/node /usr/local/bin/node "$base"/v*/installation/bin/node(NOn) \
    "$HOME"/.nvm/versions/node/v*/bin/node(NOn) "${commands[node]:-}"; do
    [[ -x "$candidate" ]] || continue
    if "$candidate" -e 'const [major,minor] = process.versions.node.split(".").map(Number)
      process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)' 2>/dev/null; then
      print -r -- "$candidate"
      return
    fi
  done
  fail '未找到 Node.js 22.12 或更新版本，请检查本机的 Node.js 安装。'
}

start_blog() {
  [[ -f tools/start.mjs ]] || fail '请将「打开博客」留在博客项目根目录中。'
  [[ -d node_modules/astro ]] || fail '缺少 Astro 依赖，请先完成博客的本地安装。'
  local runtime
  runtime=$(find_node)
  export PATH="${runtime:h}:$PATH"
  mkdir -p .ink
  # 单独的进程组和日志文件让启动器退出后，服务仍然可用。
  "$runtime" --input-type=module <<'NODE'
import { spawn } from 'node:child_process'
import { openSync } from 'node:fs'
const log = openSync('.ink/launcher.log', 'a', 0o600)
const server = spawn(process.execPath, ['tools/start.mjs'], {
  detached: true, stdio: ['ignore', log, log]
})
server.unref()
console.log(server.pid)
NODE
}

server_pid=''
if ! studio_ready; then
  server_pid=$(start_blog)
fi

deadline=$((SECONDS + 45))
until studio_ready && local_get '4321/' >/dev/null; do
  if [[ -n "$server_pid" ]] && ! kill -0 "$server_pid" 2>/dev/null; then
    fail '博客进程已退出。请查看项目内的 .ink/launcher.log，并检查端口 4321 和 4322 是否被占用。'
  fi
  (( SECONDS < deadline )) || fail '本地博客启动超时。请稍后再试，或查看项目内的 .ink/launcher.log。'
  sleep 0.3
done
