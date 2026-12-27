# 使用博客独立的 ACME 账户、证书、续期任务和验证目录，不调用 Nginx 安装插件。
prepare_certificate() {
  for base in /var/lib /etc; do
    check_parents "$base"
    ensure_dir "$base/zhou-blog"
    ensure_dir "$base/zhou-blog/$id"
  done
  ensure_dir "$state/acme"
  ensure_dir "$certs"
  ensure_dir "$state/work"
  ensure_dir "$logs"
  check_parents "$units"
  certbot_bin=$(command -v certbot)
  nginx_bin=$(command -v nginx)
  service="[Unit]
Description=Renew $name certificate for Zhou Blog
After=network-online.target
ConditionPathExists=$site
[Service]
Type=oneshot
ExecStart=$certbot_bin renew --quiet --non-interactive --no-directory-hooks --config-dir $certs --work-dir $state/work --logs-dir $logs --cert-name $name --deploy-hook \"$nginx_bin -t && $nginx_bin -s reload\""
  timer="[Unit]
Description=Check $name certificate for Zhou Blog
[Timer]
OnCalendar=*-*-* 03,15:00:00
RandomizedDelaySec=1h
Persistent=true
[Install]
WantedBy=timers.target"
  for kind in service timer; do
    file="$units/$unit.$kind"
    data=$service
    if test "$kind" = timer; then data=$timer; fi
    if test -e "$file" || test -L "$file"; then
      test ! -L "$file" && test -f "$file" && test "$(cat "$file")" = "$data" ||
        fail '已有同名续期任务，已停止自动配置'
    elif systemctl cat "$unit.$kind" >/dev/null 2>&1; then
      fail '发现其他同名续期任务，已停止自动配置'
    fi
  done
}

issue_certificate() {
  live=$certs/live/$name
  renewed=no
  if test -s "$live/privkey.pem" && test -s "$live/fullchain.pem" &&
     openssl x509 -checkend 2592000 -noout -in "$live/fullchain.pem" >/dev/null 2>&1; then
    echo '复用已有的博客证书'
    return 0
  fi
  echo '正在通过 HTTP 验证域名并申请或复用 Let’s Encrypt 证书'
  certbot certonly --webroot -w "$state/acme" -d "$name" --cert-name "$name" \
    --config-dir "$certs" --work-dir "$state/work" --logs-dir "$logs" \
    --non-interactive --no-directory-hooks --agree-tos --register-unsafely-without-email \
    --keep-until-expiring >/dev/null 2>&1 ||
    fail 'HTTPS 证书签发失败。请核对域名 A 和 AAAA 解析、80 端口与签发限制，详情见博客专用 Certbot 日志'
  test -s "$certs/live/$name/fullchain.pem" && test -s "$certs/live/$name/privkey.pem" ||
    fail 'Certbot 未返回有效的证书文件'
  renewed=yes
}

enable_renewal() {
  if test ! -e "$units/$unit.service"; then
    (set -C; printf '%s\n' "$service" > "$units/$unit.service")
  fi
  if test ! -e "$units/$unit.timer"; then
    (set -C; printf '%s\n' "$timer" > "$units/$unit.timer")
  fi
  if systemctl is-enabled --quiet "$unit.timer" && systemctl is-active --quiet "$unit.timer"; then
    echo '自动续期任务已启用'
    return 0
  fi
  systemctl daemon-reload
  systemctl enable --now "$unit.timer" >/dev/null 2>&1 &&
    systemctl is-active --quiet "$unit.timer" || fail '无法启用博客 HTTPS 证书自动续期'
  echo '已启用博客独立的 HTTPS 证书自动续期任务'
}
