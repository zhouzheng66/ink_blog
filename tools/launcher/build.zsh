#!/bin/zsh -f
# 在项目根目录生成可双击的 macOS 应用，应用随项目移动，启动时从相对路径定位服务。
set -eu
cd -- "${0:A:h:h:h}"
app='打开博客.app'
/usr/bin/osacompile -o "$app" tools/launcher/open.applescript
info="$app/Contents/Info.plist"
/usr/bin/plutil -replace LSUIElement -bool true "$info"
/usr/bin/plutil -replace CFBundleIdentifier -string 'local.zhou.journal.launcher' "$info"

# 去掉 AppleScript 模板自带的无关权限说明，改用同站点一致的图标。
for key in $(/usr/bin/plutil -p "$info" | /usr/bin/awk -F'"' '/UsageDescription"/ {print $2}'); do
  /usr/bin/plutil -remove "$key" "$info"
done
work=$(mktemp -d tools/launcher/build.XXXXXX)
trap 'rm -r -- "$work"' EXIT
mkdir "$work/mark.iconset"
{
  print '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">'
  print '<rect x="96" y="96" width="832" height="832" rx="184" fill="#FBF9F1"/>'
  /usr/bin/sed 's/<svg /<svg x="196" y="196" width="632" height="632" /' public/mark.svg
  print '</svg>'
} > "$work/mark.svg"
for size in 16 32 128 256 512; do
  out="$work/mark.iconset/icon_${size}x${size}"
  /usr/bin/sips -s format png -Z "$size" "$work/mark.svg" --out "$out.png" >/dev/null
  /usr/bin/sips -s format png -Z "$((size * 2))" "$work/mark.svg" --out "${out}@2x.png" >/dev/null
done
/usr/bin/iconutil -c icns "$work/mark.iconset" -o "$app/Contents/Resources/applet.icns"
if /usr/bin/plutil -extract CFBundleIconName raw -o - "$info" &>/dev/null; then
  /usr/bin/plutil -remove CFBundleIconName "$info"
fi
if [[ -f "$app/Contents/Resources/Assets.car" ]]; then
  mv "$app/Contents/Resources/Assets.car" "$work/"
fi
/usr/bin/codesign --force --sign - "$app"
/usr/bin/codesign --verify --strict "$app"
