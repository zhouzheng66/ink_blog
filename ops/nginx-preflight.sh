#!/bin/sh
# 只读检查。标准输出含现有站点配置，只供本机解析，禁止转发到日志或模型。
set -eu
export LC_ALL=C
fail() { echo "$1" >&2; exit 1; }
case "${1:-}" in http|https) scheme=$1 ;; *) fail '访问协议无效' ;; esac

proc=/proc
root=
nginx_installed=no
certbot_installed=no
curl_installed=no
ipv6=no
nginx_bin=$(command -v nginx) && nginx_installed=yes
command -v certbot >/dev/null && certbot_installed=yes
command -v curl >/dev/null && curl_installed=yes

if [ "$nginx_installed" = no ]; then
  for base in "$root/etc/nginx" "$root/usr/local/nginx/conf" "$root/usr/local/etc/nginx"; do
    if [ -e "$base" ] || [ -L "$base" ]; then
      fail '发现旧 Nginx 配置目录但未找到对应程序，已停止自动安装'
    fi
  done
fi

# 只接管单一、与 PATH 中程序相同、使用默认配置入口的宿主机 Nginx。
master=
workers=no
test -r "$proc/1/comm" || fail '无法核对宿主机进程，已停止自动配置'
for task in "$proc"/[0-9]*; do
  if ! IFS= read -r name 2>/dev/null < "$task/comm"; then
    [ ! -d "$task" ] && continue
    fail '无法读取进程信息，已停止自动配置'
  fi
  case "$name" in nginx*|openresty*) ;; *) continue ;; esac
  title=$(tr '\000' ' ' 2>/dev/null < "$task/cmdline") || fail '无法核对 Nginx 进程参数'
  case "$title" in
    'nginx: master process '*) ;;
    'nginx: worker process'*|'nginx: cache '*|'nginx: privileged agent'*) workers=yes; continue ;;
    *) fail '存在无法识别的 Nginx 进程，请先核对运行方式' ;;
  esac
  [ -z "$master" ] || fail '存在多个 Nginx 主进程，已停止自动配置'
  [ "$nginx_installed" = yes ] && [ "$task/exe" -ef "$nginx_bin" ] ||
    fail '运行中的 Nginx 与本机安装路径不一致'
  # 同时识别 -c、-p 及合并选项（如 -qc）。不执行进程命令行。
  printf '%s\n' "$title" | awk '{ for (i = 1; i <= NF; i++) if ($i ~ /^-.*[cp]/) exit 1 }' ||
    fail '运行中的 Nginx 使用自定义配置入口或前缀，已停止自动配置'
  master=$task
done
[ "$workers" = no ] || [ -n "$master" ] || fail '找不到运行中 Nginx 的主进程，已停止自动配置'

# 直接读取 Linux 的 TCP 监听表，无需额外安装 ss。每个相关监听套接字都必须由该主进程持有。
set -- "$proc/net/tcp"
if [ -e "$proc/net/tcp6" ]; then
  set -- "$@" "$proc/net/tcp6"
  if IFS= read -r line 2>/dev/null < "$proc/net/if_inet6" && [ -n "$line" ]; then ipv6=yes; fi
fi
listeners=$(awk -v scheme="$scheme" '
  FNR == 1 { if ($2 != "local_address") exit 1; headers++; next }
  NF < 10 { exit 1 }
  $4 == "0A" {
    split($2, addr, ":")
    if (addr[2] == "0050" || (scheme == "https" && addr[2] == "01BB")) {
      if ($10 !~ /^[1-9][0-9]*$/) exit 1
      print $10
    }
  }
  END { if (headers != ARGC - 1) exit 1 }
' "$@" 2>/dev/null) || fail '无法核对服务器监听端口，已停止自动配置'

if [ -n "$listeners" ]; then
  [ -n "$master" ] || fail '网站端口已被其他服务占用，已停止自动配置'
  sockets=' '
  for fd in "$master"/fd/*; do
    link=$(readlink "$fd" 2>/dev/null) || continue
    case "$link" in socket:*) sockets="$sockets$link " ;; esac
  done
  for inode in $listeners; do
    case "$sockets" in
      *" socket:[$inode] "*) ;;
      *) fail '网站端口存在其他监听服务，已停止自动配置' ;;
    esac
  done
fi

if [ "$nginx_installed" = yes ]; then
  dump=$(nginx -T 2>/dev/null) || fail '现有 Nginx 配置检查失败，请在服务器上核对 nginx -t'
  case "$dump" in '# configuration file /'*) ;; *) fail '未能读取 Nginx 配置入口' ;; esac
fi
printf '%s %s %s %s\n' "$nginx_installed" "$certbot_installed" "$curl_installed" "$ipv6"
if [ "$nginx_installed" = yes ]; then printf '%s\n' "$dump"; fi
