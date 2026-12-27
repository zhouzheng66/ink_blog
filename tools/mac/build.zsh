#!/bin/zsh -f
set -eu
cd "${0:A:h:h:h}"
app="$PWD/博客创作台.app/Contents"
mkdir -p "$app/MacOS" "$app/Resources" .ink
images=$(mktemp -d .ink/bundle-images.XXXXXXXX)
trap 'rm -rf -- "$images"' EXIT
node tools/mac/bundle-images.mjs "$images"
swiftc -swift-version 6 -target arm64-apple-macos13.0 tools/mac/*.swift -o "$app/MacOS/Ink"
cp tools/mac/Info.plist "$app/"
swift tools/mac/icon/generate.swift
iconutil -c icns .ink/Ink.iconset -o "$app/Resources/Ink.icns"
mkdir -p "$app/Resources/images"
cp "$images"/*.tar{,.json} "$app/Resources/images/"
codesign --force --sign - "$app/.."
codesign --verify --strict "$app/.."
