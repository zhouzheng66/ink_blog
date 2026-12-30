#!/bin/zsh -f
# 在独立的 CI 账户运行带测试入口的同一套 AppKit、WebKit 代码。
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == macOS && $# == 1 ]] || exit 1
cd "${0:A:h:h:h:h}"
work=$(mktemp -d "$RUNNER_TEMP/InkSmoke.XXXXXXXX")
app="$work/博客创作台.app"
version=$(node -p "require('./package.json').version")
ditto -x -k "$1/Ink-Blog-v${version}-macOS-arm64-Bundled-Lite.zip" "$work"
swiftc -swift-version 6 -target arm64-apple-macos13.5 -D SMOKE tools/mac/*.swift \
  tools/mac/tests/Smoke.swift -o "$app/Contents/MacOS/Ink"
codesign --force --sign - "$app"
if ! PATH=/usr/bin:/bin:/usr/sbin:/sbin "$app/Contents/MacOS/Ink"; then
  tail -n 45 "$HOME/Library/Application Support/InkBlog/Desktop/.ink/launcher.log" || true
  exit 1
fi
