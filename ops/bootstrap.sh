#!/bin/sh
# 通过 SSH 在管理员权限下运行。仅在用户选择一键部署后调用。
set -eu
fail() { echo "$1" >&2; exit 1; }
cd /
. /etc/os-release
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l
echo "检测到系统 $ID，正在检查依赖"

apt_install() {
  echo "正在安装 $*"
  apt-get -o DPkg::Lock::Timeout=120 install --no-remove --no-install-recommends -y "$@"
}
apt_has() {
  apt-cache policy "$1" | grep -Eq 'Candidate: [0-9]'
}
apt_docker() {
  if ! apt_has docker-compose-plugin; then
    apt_install ca-certificates curl
    key=/etc/apt/keyrings/ink-docker.asc
    repo=/etc/apt/sources.list.d/ink-docker.list
    install -d -m 0755 /etc/apt/keyrings
    url="https://download.docker.com/linux/$ID"
    suite=${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}
    test -n "$suite" || fail '无法识别系统发行代号'
    tmp=$(mktemp)
    trap 'rm -f "$tmp"' EXIT
    curl -fsSL --retry 2 "$url/gpg" -o "$tmp"
    install -m 0644 "$tmp" "$key"
    echo "deb [arch=$(dpkg --print-architecture) signed-by=$key] $url $suite stable" > "$repo"
    apt-get update
  fi
  if command -v docker >/dev/null; then
    apt_install docker-compose-plugin
  else
    apt_install docker-ce docker-ce-cli containerd.io docker-compose-plugin
  fi
}
rpm_docker() {
  if ! test -s /etc/yum.repos.d/docker-ce.repo; then
    command -v curl >/dev/null || dnf -y install curl
    tmp=$(mktemp)
    trap 'rm -f "$tmp"' EXIT
    curl -fsSL --retry 2 "https://download.docker.com/linux/$ID/docker-ce.repo" -o "$tmp"
    install -m 0644 "$tmp" /etc/yum.repos.d/docker-ce.repo
  fi
  if command -v docker >/dev/null; then
    dnf -y install docker-compose-plugin
  else
    dnf -y install docker-ce docker-ce-cli containerd.io docker-compose-plugin
  fi
}

if ! command -v rsync >/dev/null || ! docker compose version >/dev/null 2>&1; then
  case "$ID" in
    debian|ubuntu)
      export LC_ALL=C
      echo "正在刷新软件包索引"
      apt-get update
      command -v rsync >/dev/null || apt_install rsync
      if ! docker compose version >/dev/null 2>&1; then
        if apt_has docker-compose-v2; then
          if command -v docker >/dev/null; then apt_install docker-compose-v2
          else apt_install docker.io docker-compose-v2; fi
        else
          apt_docker
        fi
      fi ;;
    centos|rhel|fedora)
      echo "正在通过 dnf 检查和安装依赖"
      command -v rsync >/dev/null || dnf -y install rsync
      docker compose version >/dev/null 2>&1 || rpm_docker ;;
    *) fail '当前系统暂不支持自动安装，请预装 rsync、Docker 和 Compose v2' ;;
  esac
fi
if ! docker info >/dev/null 2>&1; then
  echo "正在启动 Docker 并启用开机启动"
  systemctl enable --now docker
fi
docker info >/dev/null
docker compose version
rsync --version >/dev/null
