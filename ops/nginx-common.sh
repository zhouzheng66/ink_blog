# apply 和 rollback 共用。脚本由本机经 SSH 交给 root sh -c，不读取上传目录内的可执行文件。
set -eu
cd /
umask 022
fail() { echo "$1" >&2; exit 1; }
id=$1
name=$2
scheme=$3
site=$4
expected=$5
dir=${site%/*}
state=/var/lib/zhou-blog/$id
certs=/etc/zhou-blog/$id/letsencrypt
logs=$state/logs
unit=zhou-blog-$id
units=/etc/systemd/system
export LC_ALL=C

# 不接受可由部署账户替换的站点目录或证书存放路径。
trusted_dir() {
  test -d "$1" && test ! -L "$1" && test "$(stat -c %u "$1")" = 0 &&
    test $((0$(stat -c %a "$1") & 022)) -eq 0 || fail 'Nginx 配置或证书目录的所有者或权限不安全'
}
ensure_dir() {
  if test ! -e "$1"; then mkdir "$1"; fi
  trusted_dir "$1"
}
check_parents() {
  current=$1
  while test -n "$current"; do
    trusted_dir "$current"
    current=${current%/*}
  done
}
check_parents "$dir"
command -v flock >/dev/null || fail '缺少 flock，无法安全锁定 Nginx 配置'
exec 9>/run/zhou-blog-nginx.lock
flock -w 15 9 || fail '另一个 Nginx 部署正在进行，请稍后重试'
hash() { sha256sum | cut -d ' ' -f1; }
matches() {
  test ! -L "$site" && test -f "$site" && test "$(hash < "$site")" = "$1"
}

validate() {
  diagnostics=$(nginx -t 2>&1) || return 1
  case "$diagnostics" in
    *'conflicting server name'*|*'protocol options redefined'*) return 1 ;;
  esac
}
reload() {
  if systemctl is-active --quiet nginx 2>/dev/null; then
    systemctl reload nginx >/dev/null 2>&1
  elif grep -sqx nginx /proc/[0-9]*/comm; then
    nginx -s reload >/dev/null 2>&1
  else
    systemctl enable --now nginx >/dev/null 2>&1
  fi
}
health() {
  attempts=0
  while test "$attempts" -lt 8; do
    result=$(curl -qfsS --noproxy '*' --max-time 4 --resolve "$name:$2:127.0.0.1" \
      "$1://$name/pixel-wall/health" 2>/dev/null) || result=''
    if test "$result" = '{"wall":true}'; then return 0; fi
    attempts=$((attempts + 1))
    sleep 1
  done
  return 1
}

# 只删除内容仍与本次写入一致的文件。保留签发成功的专用证书供下次重试。
withdraw() {
  matches "$1" || fail 'Nginx 配置已被其他操作改动，已停止自动回滚'
  rm -- "$site"
  if test "${reload_attempted:-yes}" = yes; then
    validate && reload || fail 'Nginx 站点文件已撤回，但重载失败，请检查服务器'
  fi
  echo '已撤回本次新增的 Nginx 站点'
}
