# 直到校验通过才提交。SSH 断开后继续在本机完成切换或回滚，结果写在备份旁。
stage=$6 target_version=$7 target_build=$8 baseline=$9
backup=.ink-upgrades/${stage#.upgrade-}
candidate=$backup/candidate
phase=prepare
locked=no
created=no
restart=no
tried=no
result=aborted

start_backend() {
  compose up -d --force-recreate --pull never --wait --wait-timeout 90 backend
}

restore_copy() {
  # 通常保留独立备份。空间不足时直接移回原件，让旧站优先恢复。
  if cp -a "$backup/$1" "$backup/restore-$1"; then
    mv "$backup/restore-$1" "$2"
  else
    mv "$backup/$1" "$2"
  fi
}

rollback() {
  if test "$tried" = yes; then
    compose stop backend || return 1
    if test -e "$wall" || test -L "$wall"; then mv "$wall" "$backup/failed-wall" || return 1; fi
    restore_copy pixel-wall "$wall" || return 1
  fi
  if test -d "$backup/runtime"; then
    if test -e "$runtime" || test -L "$runtime"; then mv "$runtime" "$backup/failed-runtime" || return 1; fi
    restore_copy runtime "$runtime" || return 1
  fi
  start_backend && healthy
}

# SSH 只收到固定的阶段和结果，不回传文件、配置或容器输出。
notify() { printf '%s\n' "$*" >&3 || :; }
finish() {
  trap - EXIT
  trap '' INT TERM
  set +e
  if test "$restart" = yes; then
    notify rollback
    if rollback; then result=rolled-back; else result=rollback-failed; fi
  fi
  if test "$locked" = yes; then
    rm -f "$lock/upgrade" && rmdir "$lock" || result=unlock-failed
  fi
  rm -rf -- "$stage"
  if test "$created" = yes; then
    printf '%s %s\n' "$result" "$phase" > "$backup/result.tmp" && mv "$backup/result.tmp" "$backup/result"
  fi
  notify "$result $phase"
  exit 0
}

test ! -L "$dir" && cd "$dir" && plain_dir "$stage" || exit 1
trap '' HUP PIPE
exec 3>&1 >/dev/null 2>&1
trap finish EXIT
trap 'exit 1' INT TERM
umask 077
phase=busy
test ! -L state
mkdir -p state
mkdir "$lock"
locked=yes
phase=changed
status=$(inspect locked)
case "$status" in "ready "*' '"$baseline") ;; *) exit 1 ;; esac

phase=checksum
plain_tree "$stage"
test "$(cat "$stage/version")" = "$target_version"
test "$(hash_file "$stage/runtime.sha256")" = "$target_build"
verify_program "$stage"

phase=prepare
mkdir -p .ink-upgrades
mkdir "$backup"
created=yes
# 复制包括自定义配置在内的部署目录，只覆盖本次清单内的程序。
cp -a "$runtime" "$candidate"
while read -r sum file; do
  mkdir -p "$candidate/$(dirname "$file")"
  cp "$stage/$file" "$candidate/$file"
done < "$stage/runtime.sha256"
cp "$stage/runtime.sha256" "$stage/version" "$candidate/"
verify_program "$candidate"

phase=stop
notify stop
: > "$lock/upgrade"
restart=yes
compose stop backend
phase=backup
notify backup
# 停止写入后再复制整个目录，同时保存 SQLite 日志及附属文件。
cp -a "$wall" "$backup/pixel-wall"
original=$(tree_hash "$wall")
saved=$(tree_hash "$backup/pixel-wall")
test -n "$original" && test "$original" = "$saved" || exit 1
phase=switch
mv "$runtime" "$backup/runtime"
mv "$candidate" "$runtime"
phase=start
notify start
tried=yes
start_backend
phase=health
notify health
healthy
restart=no
result=success
