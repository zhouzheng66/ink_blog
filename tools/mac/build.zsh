#!/bin/zsh -f
set -eu
cd "${0:A:h:h:h}"
app="$PWD/博客创作台.app/Contents"
mkdir -p "$app/MacOS" "$app/Resources" .ink
swiftc -swift-version 6 -target arm64-apple-macos13.0 tools/mac/*.swift -o "$app/MacOS/Ink"
cp tools/mac/Info.plist "$app/"
swift tools/mac/icon/generate.swift
iconutil -c icns .ink/Ink.iconset -o "$app/Resources/Ink.icns"
codesign --force --sign - "$app/.."
codesign --verify --strict "$app/.."
