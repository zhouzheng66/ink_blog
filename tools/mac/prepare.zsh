#!/bin/zsh -f
# 只在首次启动时释放随包项目。已存在的目录永远不解包、不修复、不覆盖。
set -eu
umask 077
export LC_ALL=en_US.UTF-8

fail() { print -ru2 -- "$1"; exit 1; }
resources=${0:A:h}
marker=MACOS-SOURCE.txt
archive="$resources/Project.tar.xz"
[[ ! -L "$resources/$marker" && -f "$resources/$marker" && -s "$resources/$marker" ]] ||
  fail '应用缺少有效的版本标记，请重新下载完整应用。'

check_project() {
  local dir=$1 item
  [[ ! -L "$dir" && -d "$dir" ]] || fail "项目路径已被文件或链接占用：$target"
  [[ ! -L "$dir/$marker" && -f "$dir/$marker" ]] ||
    fail "项目缺少有效的版本标记，请先备份并检查目录：$target"
  # 按父目录在前的顺序检查，避免沿链接进入其他目录。
  for item in . runtime runtime/bin tools tools/client-update public \
      src src/config src/content src/content/posts; do
    [[ ! -L "$dir/$item" && -d "$dir/$item" && -r "$dir/$item" && -x "$dir/$item" ]] ||
      fail "项目目录缺失、不可访问或是链接：$item。请先备份并检查 $target"
  done
  # 上次可能停在两次重命名之间。先检查引导器和用户区，由引导器恢复程序区。
  for item in runtime/bin/node runtime/node-LICENSE.txt tools/client-update/launch.mjs \
      tools/client-update/release.pub src/config/site.ts src/config/profile.json; do
    [[ ! -L "$dir/$item" && -f "$dir/$item" && -r "$dir/$item" && -s "$dir/$item" ]] ||
      fail "项目文件损坏、缺失或是链接：$item。请先备份并检查 $target"
  done
  # 已完成首次安装后，程序版本由更新器管理。相同发行公钥的新版入口可以继续使用旧项目。
  if [[ -f "$resources/release.pub" ]]; then
    /usr/bin/cmp -s "$resources/release.pub" "$dir/tools/client-update/release.pub" ||
      fail "项目更新公钥与应用不符，未覆盖原目录。请先备份并检查：$target"
  else
    /usr/bin/cmp -s "$resources/$marker" "$dir/$marker" ||
      fail "项目版本与应用不符，未覆盖原目录。请先备份并检查：$target"
  fi
  [[ -x "$dir/runtime/bin/node" ]] || fail "项目内的 Node.js 不可执行，请检查权限：$target"
  for item in . src/config src/content src/content/posts node_modules .ink .astro node_modules/.vite; do
    [[ ! -L "$dir/$item" ]] || fail "项目写入位置不能是链接：$target/$item"
    [[ ! -e "$dir/$item" || ( -d "$dir/$item" && -w "$dir/$item" && -x "$dir/$item" ) ]] ||
      fail "无法写入项目目录，请检查权限：$target/$item"
  done
}

(( $# == 1 )) || fail '请指定一个项目绝对路径。'
target=${1%/}
[[ "$target" == /* && "$target/" != *//* && "$target/" != */./* && "$target/" != */../* ]] ||
  fail '项目路径必须是完整的绝对路径，不能含有 . 或 .. 路径段。'
# 仅展开 macOS 自带的临时目录别名，其他路径逐层检查，包含悬空链接。
case "$target" in /tmp/*|/var/*) target="/private$target" ;; esac
cd /
for part in ${(s:/:)target:h}; do
  [[ ! -L "./$part" ]] || fail "项目上级目录不能是链接：$PWD/$part"
  if [[ ! -d "./$part" ]]; then
    /bin/mkdir "./$part" 2>/dev/null || [[ ! -L "./$part" && -d "./$part" ]] ||
      fail "无法创建项目上级目录，请检查路径和权限：$PWD/$part"
  fi
  cd -P -- "./$part" || fail "无法访问项目上级目录：$PWD/$part"
done

name=${target:t}
if [[ -L "./$name" || -e "./$name" ]]; then
  check_project "./$name"
  exit 0
fi
[[ ! -L "$archive" && -f "$archive" && -s "$archive" ]] || fail '应用缺少项目归档，请重新下载完整应用。'
temp=$(/usr/bin/mktemp -d ./.ink-prepare.XXXXXXXX) || fail "无法创建临时目录，请检查写入权限：$PWD"
trap '/bin/rm -rf "$temp"' EXIT
work="$temp/$name"
/bin/mkdir "$work" || fail '无法创建临时项目，请检查磁盘空间和写入权限。'
# 磁盘不足时 tar 可能逐条输出错误，避免阻塞等待脚本结束的应用管道。
/usr/bin/tar -xf "$archive" -C "$work" 2>/dev/null || fail '解包项目失败，请检查磁盘空间和应用完整性。'
check_project "$work"
legacy="$PWD/Project-1.0.0"
if [[ "$name" == Desktop && ( -e "$legacy" || -L "$legacy" ) ]]; then
  (cd "$work" && ./runtime/bin/node --input-type=module -e \
    'import { importLegacy } from "./tools/client-update/migrate.mjs"; await importLegacy(process.argv[1], process.cwd())' "$legacy")
  check_project "$work"
fi
# 将同名子目录移入父目录。并发启动时，即使另一份已就位，也不会嵌套或覆盖。
/bin/mv -n "$work" . || fail "无法移动项目到目标目录：$target"
check_project "./$name"
