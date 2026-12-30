#!/bin/zsh -f
set -euo pipefail
fail() { print -ru2 -- "$1"; exit 1; }
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == macOS ]] || fail '成品测试仅允许在 macOS GitHub Actions 中运行。'
[[ $# == 1 && $1 == /* && -d $1 ]] || fail '请指定发布包输出目录的绝对路径。'
cd "${0:A:h:h:h:h}"
out=$1
version=$(node -p "require('./package.json').version")
project="$HOME/Library/Application Support/InkBlog/Desktop"
[[ ! -e $project && ! -L $project ]] || fail '测试项目目录已存在，拒绝覆盖。'
work=$(mktemp -d "${RUNNER_TEMP:?}/ink-macos.XXXXXXXX")
node="$project/runtime/bin/node"
clean=(/usr/bin/env -i HOME="$HOME" USER="$USER" LOGNAME="$USER" TMPDIR="${TMPDIR:-/tmp}"
       LANG=en_US.UTF-8 PATH=/usr/bin:/bin:/usr/sbin:/sbin INK_MAC_STANDALONE=1 ASTRO_TELEMETRY_DISABLED=1 ASTRO_DISABLE_UPDATE_CHECK=true)
app_pid='' server_pid='' task_pid='' edition=''
alive() { [[ -n $1 ]] && kill -0 "$1" 2>/dev/null; }
listeners() { /usr/sbin/lsof -nP -t -iTCP:14321,14322,14334,14335 -sTCP:LISTEN || true; }
request() { /usr/bin/curl -qfs --noproxy '*' --max-time 3 "http://127.0.0.1:$1"; }

# 失败时仅清理亲自启动的进程。正常验收要求 Node 自行收到 EOF 后退出。
cleanup() {
  local code=$?
  if (( code != 0 )); then
    tail -n 45 "$work/$edition.log" "$project/.ink/launcher.log" 2>/dev/null || true
    local id
    for id in "$task_pid" "$app_pid" "$server_pid"; do
      if alive "$id"; then kill -TERM "$id" 2>/dev/null || true; fi
    done
  fi
}
trap cleanup EXIT
trap 'exit 1' INT TERM

bounded() {
  local deadline=$((SECONDS + 180)) code=0
  "$@" <&0 &
  task_pid=$!
  while alive "$task_pid"; do
    (( SECONDS < deadline )) || fail "$edition 验收命令超过 180 秒。"
    sleep 0.3
  done
  wait "$task_pid" || code=$?
  task_pid=''
  return "$code"
}

await_startup() {
  local deadline=$((SECONDS + 120)) health reported parent identity
  while (( SECONDS < deadline )); do
    alive "$app_pid" || fail "$edition 客户端意外退出。"
    if health=$(request '14322/api/health'); then
      reported=$(plutil -extract launcherPid raw -o - - <<<"$health")
      [[ $reported == <1-> ]] || fail '服务未报告有效进程号。'
      parent=$(ps -p "$reported" -o ppid= | tr -d ' ')
      identity=$(plutil -extract project raw -o - - <<<"$health")
      [[ $parent == "$app_pid" && $identity == "$(stat -f '%d:%i' "$project")" ]] ||
        fail '创作台进程或项目目录与本次启动不符。'
      server_pid=$reported
      if grep -q 'INK_LAUNCHER_READY' "$project/.ink/launcher.log" && request '14321/' >/dev/null; then
        [[ -f "$project/MACOS-SOURCE.txt" && -x $node && -d "$project/node_modules" ]] ||
          fail '已解包项目缺少内置运行文件。'
        print -- "$edition 已启动，客户端 $app_pid，服务 $server_pid"
        return 0
      fi
    fi
    sleep 0.5
  done
  fail "$edition 客户端启动超时。"
}

stop_app() {
  local id deadline=$((SECONDS + 25))
  alive "$server_pid" || fail "$edition 本地服务提前退出。"
  # 保留 Node 启动的构建工具进程号，确认客户端退出后没有遗留 esbuild 等子进程。
  local -a tracked=("$app_pid" "$server_pid" $(pgrep -P "$server_pid" || true))
  kill -TERM "$app_pid"
  for id in "${tracked[@]}"; do
    while alive "$id"; do
      (( SECONDS < deadline )) || fail "$edition 退出后仍有进程 $id。"
      sleep 0.3
    done
  done
  wait "$app_pid" 2>/dev/null || true
  app_pid='' server_pid=''
  [[ -z $(listeners) ]] || fail "$edition 退出后仍有端口被占用。"
  print -- "$edition 服务和端口均已释放。"
}

for edition in Lite Full; do
  folder="$work/成品 测试 $edition"
  app="$folder/博客创作台.app"
  images="$app/Contents/Resources/images"
  ditto -x -k "$out/Ink-Blog-v${version}-macOS-arm64-Bundled-$edition.zip" "$folder"
  entries=("$folder"/*(DN))
  [[ ${#entries} == 1 && $entries[1] == "$app" && -x "$app/Contents/MacOS/Ink" ]] ||
    fail "$edition ZIP 顶层应仅有博客创作台.app。"
  codesign --verify --deep --strict --verbose=2 "$app"
  [[ -z $(listeners) ]] || fail '测试端口已被占用。'
  "${clean[@]}" "$app/Contents/MacOS/Ink" >"$work/$edition.log" 2>&1 &
  app_pid=$!
  await_startup

  if [[ $edition == Full ]]; then
    cmp "$work/about.md" "$project/src/content/pages/about.md" || fail '切换到完整版覆盖了用户内容。'
  else
    [[ ! -e $images ]] || fail '轻量版不应附带部署镜像。'
  fi
  bounded "${clean[@]}" "$node" tools/mac/tests/verify.mjs "$project"

  pushd -q "$project"
  if [[ $edition == Lite ]]; then
    bounded "${clean[@]}" "$node" --input-type=module <<'NODE'
import { resolve } from 'node:path';
import { createPublisher } from './tools/release/index.mjs';
const { nextCount, skipped, warnings, files } = await createPublisher({
  root: resolve('.ink/verify'), origin: 'https://ink.local.test',
}).check();
console.log({ nextCount, skipped, warnings, files });
if (nextCount !== 0 || skipped !== 0 || warnings.length) throw Error('空站构建检查未通过。');
NODE
  else
    bounded "${clean[@]}" INK_BUNDLED_IMAGES="$images" "$node" --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { localArchive } from './ops/images/archive.mjs';
import { archiveName } from './ops/images/catalog.mjs';
const request = async () => { throw Error('未使用内置镜像，禁止联网下载。'); };
for (const image of ['node:24-alpine', 'nginx:alpine']) {
  for (const arch of ['amd64', 'arm64']) {
    const result = await localArchive('.ink', image, arch, console.log, { request });
    assert.equal(result.path, join(process.env.INK_BUNDLED_IMAGES, archiveName(image, arch)));
  }
}
NODE
  fi
  popd -q
  stop_app
  if [[ $edition == Lite ]]; then
    print -r -- "<!-- 跨版本内容保留测试 ${work:t} -->" >> "$project/src/content/pages/about.md"
    cp "$project/src/content/pages/about.md" "$work/about.md"
  fi
done
