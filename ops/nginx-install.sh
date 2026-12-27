#!/bin/sh
# 仅补齐反向代理和 webroot 签发工具。由调用方先检查监听端口和现有站点。
set -eu
fail() { echo "$1" >&2; exit 1; }
case "${1:-}" in http|https) ;; *) fail '访问协议无效' ;; esac
case "${2:-}" in need-cert|reuse) ;; *) fail '证书模式无效' ;; esac

need_cert=no
if [ "$1" = https ] && [ "$2" = need-cert ]; then need_cert=yes; fi
set --
if command -v nginx >/dev/null; then
  echo '检测到已有 Nginx，沿用本机安装'
else
  set -- "$@" nginx
fi
if [ "$need_cert" = yes ] && ! command -v certbot >/dev/null; then
  set -- "$@" certbot
fi
command -v curl >/dev/null || set -- "$@" curl
if [ "$#" -eq 0 ]; then exit 0; fi

cd /
. /etc/os-release
export LC_ALL=C
echo "正在补装 $*"
case "$ID" in
  debian|ubuntu)
    export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l
    apt-get update
    # --no-upgrade 仅约束点名的软件包，另行预检依赖升级和遗留的未完成安装。
    set -- -o DPkg::Lock::Timeout=120 install --no-remove --no-upgrade --no-install-recommends "$@"
    plan=$(apt-get -s "$@")
    printf '%s\n' "$plan" | grep -Eq '^0 upgraded, [0-9]+ newly installed, 0 to remove( |\.)' ||
      fail '安装依赖可能升级或移除已有软件包，请核对后手动安装'
    case "$plan" in
      *'not fully installed or removed'*) fail '系统有尚未完成的软件包操作，请处理后重试' ;;
    esac
    apt-get -y "$@" ;;
  centos|rhel|fedora)
    # 仅允许安装新包，避免替换或升级现有站点所用的依赖。
    installed=$(rpm -qa --qf '%{NAME},')
    test -n "$installed" || fail '无法确认已安装的软件包，已停止安装'
    dnf -y --setopt=install_weak_deps=False --setopt=obsoletes=False \
      --exclude="${installed%,}" install "$@" ;;
  *) fail '当前系统暂不支持自动安装，请先安装缺少的工具' ;;
esac

command -v nginx >/dev/null || fail 'Nginx 安装后仍不可用，请检查安装路径'
command -v curl >/dev/null || fail 'curl 安装后仍不可用，请检查安装路径'
if [ "$need_cert" = yes ]; then
  command -v certbot >/dev/null || fail 'Certbot 安装后仍不可用，请检查安装路径'
fi
