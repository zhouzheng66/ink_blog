mode=$6
snapshot=$7
http=$8
final=$9
written=
reload_attempted=no
temp=
cleanup() {
  code=$?
  trap - EXIT INT TERM HUP
  if test -n "$temp"; then rm -f -- "$temp"; fi
  if test "$code" != 0 && test -n "$written"; then withdraw "$written"; fi
  exit "$code"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP

# 锁内复查服务器配置，避免覆盖用户在安装或上传期间进行的修改。
before=$(nginx -T 2>/dev/null) || fail '现有 Nginx 配置检查失败'
test "$(printf %s "$before" | hash)" = "$snapshot" || fail 'Nginx 配置在检测后发生变化，请重新部署'
unset before
if test "$mode" = reuse; then
  matches "$expected" || fail '已有 Nginx 站点与预期内容不一致，已停止部署'
elif test -e "$site" || test -L "$site"; then
  fail 'Nginx 同名配置已存在，已停止部署'
fi

load_site() {
  validate || fail 'Nginx 配置校验失败，未加载新配置'
  reload_attempted=yes
  reload || fail 'Nginx 启动或平滑重载失败'
}
write_site() {
  temp=$(mktemp "$dir/.zhou-blog-XXXXXXXX")
  printf %s "$1" | base64 -d > "$temp"
  chmod 0644 "$temp"
  next=$(hash < "$temp")
  if test -z "$written"; then
    # 使用硬链接原子创建，若有人先写了同名文件，绝不覆盖。
    ln -T "$temp" "$site" || fail 'Nginx 同名配置已存在'
    written=$next
    rm -- "$temp"
  else
    matches "$written" || fail 'Nginx 配置已被其他操作修改'
    mv -T "$temp" "$site"
    written=$next
  fi
  temp=
  load_site
}

if test "$scheme" = https; then prepare_certificate; fi
if test "$mode" = create; then
  echo '正在验证并加载独立的 Nginx 站点'
  write_site "$http"
  health http 80 || fail 'Nginx 的本机 HTTP 验证失败，请核对监听地址及后端连接权限'
elif test "$scheme" = http; then
  if ! health http 80; then load_site; fi
else
  if ! health https 443; then load_site; fi
fi
if test "$scheme" = https; then
  issue_certificate
  if test "$mode" = create; then write_site "$final"
  elif test "$renewed" = yes; then load_site; fi
  health https 443 || fail 'Nginx 的本机 HTTPS 验证失败，请核对证书和监听地址'
  enable_renewal
elif test "$mode" = reuse; then
  health http 80 || fail 'Nginx 的本机 HTTP 验证失败'
fi
matches "$expected" || fail 'Nginx 站点验证期间发生变更'
echo '服务器本机访问验证通过'
if test -n "$written"; then echo created; else echo unchanged; fi
