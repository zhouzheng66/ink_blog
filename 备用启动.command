#!/bin/zsh -f
# 双击此文件即可启动。完成后可以关闭窗口，站点会继续运行。
set -eu
cd -- "${0:A:h}"
/bin/zsh -f tools/launcher/open.zsh
/usr/bin/open 'http://127.0.0.1:4321/'
print '本地博客已打开，可以关闭此窗口。'
