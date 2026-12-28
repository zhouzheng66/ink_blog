#!/bin/zsh -f
# 在全新的工作目录中构建，不从作者正在使用的博客目录复制稿件和缓存。
set -euo pipefail
cd "${0:A:h:h:h}"
[[ $# == 1 && "$1" == /* && ! -e "$1" && $(uname -m) == arm64 ]] ||
  { print -u2 '请在 Apple 芯片 Mac 上指定一个尚不存在的绝对路径。'; exit 1; }
work="$1"
stage="$work/project"
out="$work/out"
app="$work/博客创作台.app"
resources="$app/Contents/Resources"
mkdir -p "$out" "$stage/runtime/bin" "$app/Contents/MacOS" "$resources"
export COPYFILE_DISABLE=1
prefix=Ink-Blog-v1.0.0-macOS-arm64-Bundled
release=https://github.com/zhouzheng66/ink_blog/releases/download/v1.0.0
fetch_checked() {
  curl -fsSL --retry 3 --proto '=https' --proto-redir '=https' "$1" -o "$work/$2"
  (cd "$work" && print -r -- "$3  $2" | shasum -a 256 -c -)
}

# 发行包使用同一份官方运行时和锁文件。npm 仅在制作发行包时使用。
node_dist=node-v24.24.0-darwin-arm64
fetch_checked "https://nodejs.org/dist/v24.24.0/$node_dist.tar.xz" node.tar.xz \
  b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960
tar -xf "$work/node.tar.xz" -C "$work"
export PATH="$work/$node_dist/bin:$PATH"
cp "$work/$node_dist/bin/node" "$stage/runtime/bin/node"
cp "$work/$node_dist/LICENSE" "$stage/runtime/node-LICENSE.txt"
codesign --verify --strict -R='anchor apple generic and certificate leaf[subject.OU] = "HX7739G8FX"' "$stage/runtime/bin/node"
git archive HEAD -- src public ops package.json package-lock.json astro.config.mjs tsconfig.json \
  tools/{ai,build.mjs,content.mjs,release,start.mjs,studio,ui,wall} README.md docs/mac.md .gitignore |
  tar -xf - -C "$stage"
git rev-parse HEAD > "$stage/MACOS-SOURCE.txt"
cp "$stage/MACOS-SOURCE.txt" tools/mac/prepare.zsh "$resources/"
(
  cd "$stage"
  npm ci --omit=dev --no-fund --no-audit
  ./runtime/bin/node --input-type=module <<'NODE'
import { readPosts } from './tools/content.mjs';
import pkg from './package.json' with { type: 'json' };
const posts = await readPosts();
if (pkg.version !== '1.0.0' || posts.length !== 87 || posts.some(p => !p.visible)) throw Error('请检查版本及随包文章');
NODE
  [[ ! -e .git && ! -e .ink && ! -e .astro ]]
  # 用系统 tar 延迟到首次打开时释放依赖，保留库文件的执行权限与相对链接。
  /usr/bin/tar -cJf "$resources/Project.tar.xz" .
)

swiftc -swift-version 6 -target arm64-apple-macos13.5 -O tools/mac/*.swift -o "$app/Contents/MacOS/Ink"
cp 博客创作台.app/Contents/Resources/Ink.icns "$resources/"
info="$app/Contents/Info.plist"
cp tools/mac/Info.plist "$info"
plutil -insert InkBundled -bool true "$info"
plutil -replace LSMinimumSystemVersion -string 13.5 "$info"
plutil -replace CFBundleShortVersionString -string 1.0.0 "$info"
plutil -replace CFBundleIdentifier -string local.zhou.blogstudio.bundled "$info"

build_zip() {
  codesign --force --sign - "$app"
  codesign --verify --deep --strict "$app"
  ditto -c -k --norsrc --keepParent "$app" "$out/$prefix-$1.zip"
  ls -lh "$out/$prefix-$1.zip"
}
build_zip Lite
# 完整版复用本次发行已校验的四个镜像，对应 Windows 完整版。
fetch_checked "$release/Ink-Blog-v1.0.0-macOS-arm64-Full.zip" previous.zip \
  42b535128b558305aa27a2aa8c11050816e074979a5ba2be1c30d9a0ea9ed57e
ditto -x -k "$work/previous.zip" "$work/previous"
cp -R "$work/previous/Ink-Blog-v1.0.0/博客创作台.app/Contents/Resources/images" "$resources/"
build_zip Full
