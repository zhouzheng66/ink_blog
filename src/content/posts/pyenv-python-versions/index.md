---
title: "用 pyenv 管理 Python 版本"
status: "published"
publishedAt: "2024-03-31T12:00:00+08:00"
summary: "从 Mac 上多套 Python 的路径冲突说起，最后通过 pip 的实际路径验证配置。"
category: "工程工具"
tags: ["Python", "开发工具", "pyenv", "版本管理"]
---

![文章封面](./images/photo-3749284337ea.webp)

## pyenv

今天我在安装python的时候遇到了大家都应该会遇到的问题— 环境变量冲突，之所以会发生这个问题是我在以前安装python的时候运用了很多不同的工具，例如homebrew或者mac自带的开发者工具，这导致我在想切换python版本的时候发生了很过困难，所以我就想着配置一个python版本的管理工具，pyenv

[pyenv/pyenv: Simple Python version management (github.com)](https://github.com/pyenv/pyenv)

要更新 Python 版本，你可以使用以下方法之一：

### 2. 使用 pyenv 更新 Python：

如果你是通过 pyenv 安装的 Python，则可以使用 pyenv 来安装新的 Python 版本并设置为默认版本。

1. 首先，使用 pyenv 来安装所需的 Python 版本。例如，要安装 Python 3.10.0：

```bash

pyenv install 3.10.0

```

1. 安装完成后，设置新安装的 Python 版本为全局默认版本：

```bash

pyenv global 3.10.0

```

这将把 Python 3.10.0 设置为全局默认版本

如果你要更换使用的Python版本，只需要更改全局设置即可。比如你想将Python版本切换回3.8.0，只需要运行以下命令：

```bash
pyenv global 3.8.0

```

这样，Python 3.8.0就会被设置为全局默认版本。

## Q

但是这依然会遇到问题，当你配置好你的pyenv后，但是没有删除以前的配置或者python包，系统会优先解析$path参数里面的python工具，所以别忘记使用pip -V 或者pip3 -V查看当前的python的位置，如果不是pyenv里面的，记得去修改环境变量或者直接删除不正确路径下的python包
