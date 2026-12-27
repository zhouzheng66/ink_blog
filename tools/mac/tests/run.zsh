#!/bin/zsh -f
set -eu
cd "${0:A:h:h:h:h}"
testapp=$(mktemp -d "$PWD/.InkTest.XXXXXX")
trap 'rm -rf "$testapp"' EXIT
mkdir -p "$testapp/Contents/MacOS"
cp tools/mac/Info.plist "$testapp/Contents/"
swiftc -swift-version 6 -D SMOKE tools/mac/*.swift tools/mac/tests/Smoke.swift -o "$testapp/Contents/MacOS/Ink"
"$testapp/Contents/MacOS/Ink"
