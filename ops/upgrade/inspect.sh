# 此脚本与 apply.sh 一起通过 SSH 执行，不要求宿主机安装 Node。
dir=$1 origin=$2 origins=$3 project=$4 image=$5
runtime=.ink-runtime
wall=.ink/pixel-wall
lock=state/publishing.lock
export LC_ALL=C

compose() { ink_docker compose -f .ink-runtime/compose.json "$@"; }
blocked() { echo "$1"; exit 0; }
plain_dir() { test -d "$1" && test ! -L "$1"; }
plain_tree() {
  plain_dir "$1" || return 1
  special=$(find "$1" ! -type d ! -type f -print) && test -z "$special"
}

# 仅探测当前服务器的 Nginx，保留主机名、TLS 证书校验与原来的路由。
request() {
  host=$(printf '%s' "$origin" | cut -d/ -f3)
  curl -qfsS --max-time 8 --noproxy '*' --connect-to "$host::127.0.0.1:" "$origin$1"
}
healthy() {
  # 发布程序与读者服务使用不同的入口，分别验证两者能正常读取已部署的站点。
  compose exec -T backend node .ink-runtime/ops/server.mjs "$probe" >/dev/null || return 1
  reply=$(request /pixel-wall/health) && test "$reply" = '{"wall":true}' || return 1
  if test -e current || test -L current; then
    test -L current && test -f current/index.html || return 1
    expected=$(sha256sum < current/index.html) || return 1
    actual=$(request / | sha256sum) && test "$actual" = "$expected" || return 1
  fi
}

# 校验记录的程序内容，配置文件不在清单里。禁止清单引用运行目录外的文件。
verify_program() (
  cd "$1" || exit 1
  test -s runtime.sha256 && test -f version || exit 1
  if grep -Evq '^[0-9a-f]{64}  ([a-zA-Z0-9_-]+/)+[a-zA-Z0-9_-]+\.mjs$' runtime.sha256; then exit 1; fi
  sha256sum -c runtime.sha256 >/dev/null 2>&1
)
hash_file() {
  sum=$(sha256sum < "$1") && printf '%s' "$sum" | cut -d' ' -f1
}
tree_hash() (
  cd "$1" || exit 1
  files=$(find . -type f -exec sha256sum {} +) || exit 1
  printf '%s\n' "$files" | sort | sha256sum | cut -d' ' -f1
)

inspect() {
  test ! -L "$dir" && cd "$dir" && test -w . || blocked missing
  plain_dir "$runtime" && test -f "$runtime/compose.json" || blocked missing
  plain_tree "$runtime" || blocked unsafe
  test "$(cat "$runtime/gateway" 2>/dev/null)" = nginx-v1 || blocked legacy
  test "$(cat "$runtime/origins")" = "$origins" || blocked mismatch
  test -f "$runtime/ops/server.mjs" && test -f "$runtime/tools/wall/server.mjs" || blocked unsafe
  plain_dir .ink && plain_tree "$wall" && test -f "$wall/wall.sqlite" || blocked unsafe
  for folder in state .ink-upgrades; do
    test ! -L "$folder" && { test ! -e "$folder" || test -d "$folder"; } || blocked unsafe
  done
  if test "$#" = 0 && { test -e "$lock" || test -L "$lock"; }; then blocked busy; fi
  for tool in docker curl sha256sum; do command -v "$tool" >/dev/null || blocked tools; done

  version=legacy build=-
  if test -e "$runtime/version" || test -e "$runtime/runtime.sha256"; then
    verify_program "$runtime" || blocked unsafe
    version=$(cat "$runtime/version") || blocked unsafe
    printf '%s\n' "$version" | grep -Eq '^[0-9]{1,8}\.[0-9]{1,8}\.[0-9]{1,8}$' || blocked unsafe
    build=$(hash_file "$runtime/runtime.sha256") || blocked unsafe
  fi

  test "$(compose config --services)" = backend || blocked incompatible
  test "$(compose config --images)" = "$image" || blocked incompatible
  id=$(compose ps -q --status running backend) || blocked stopped
  printf '%s\n' "$id" | grep -Eq '^[0-9a-f]{64}$' || blocked stopped
  # 仅复用当前容器的同一个本地镜像，不在升级中移动标签或拉取新镜像。
  image_id=$(ink_docker image inspect --format '{{.Id}}' "$image") || blocked incompatible
  info=$(ink_docker inspect --format '{{.Image}} {{.Config.Image}} {{.State.Health.Status}} {{index .Config.Labels "com.docker.compose.project"}} {{range .Mounts}}{{if eq .Destination "/blog"}}{{.Source}}{{end}}{{end}} {{.Config.User}}' "$id") || blocked stopped
  test "$info" = "$image_id $image healthy $project $dir $(id -u):$(id -g)" || blocked incompatible
  healthy || blocked unhealthy

  # 复核时还要比对无版本号的旧程序、Compose 和用户附加配置，内容不离开服务器。
  files=$(tree_hash "$runtime") || blocked unsafe
  snapshot=$(printf '%s\n' "$files" "$id" "$image_id" | sha256sum | cut -d' ' -f1)
  printf 'ready %s %s %s\n' "$version" "$build" "$snapshot"
}
