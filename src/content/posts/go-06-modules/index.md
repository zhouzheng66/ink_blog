---
title: "Go 第 6 天 · 依赖管理"
status: "published"
publishedAt: "2023-07-11T12:00:00+08:00"
summary: "从 GOPATH 的局限讲到 Go Modules、常用命令和依赖版本管理。"
category: "Go 开发"
seriesOrder: 7
tags: ["Go", "后端", "Go Modules", "依赖管理"]
---

![文章封面](./images/photo-2d66b193210a.webp)

## gopath弊端

无版本控制 无法同步一致第三方版本号 无法指定当前项目引用的第三方版本号

## gomodules工作模式

### go mod命令

go mod init 生成go.mod文件

go mod download 下载go.mod文件中指明的所以依赖

go mod tity 整理现有的依赖

go mod graph 查看现有的依赖结构

go mod edit 编辑go.mod文件

go mod vendor 导出项目所有依赖到vendor目录

go mod verify 校验一个模块是否被篡改过

go mod why 查看为什么需要依赖某模块

### go mod 环境变量

通过go env 查看

除了 **`GO111MODULE`** 环境变量之外，Go 模块还与其他一些环境变量相关。以下是一些与 Go 模块相关的常用环境变量：

1. **`GO111MODULE`**：控制是否启用 Go 模块。可选值为 **`off`**、**`on`** 和 **`auto`**。
2. **`GOARCH`**：目标体系结构（例如，amd64、arm、ppc64 等）。设置该环境变量可以指定生成的二进制文件的体系结构。
3. **`GOOS`**：目标操作系统（例如，windows、linux、darwin 等）。设置该环境变量可以指定生成的二进制文件的操作系统。
4. **`GOBIN`**：指定安装可执行文件的目标目录。当使用 **`go install`** 命令时，编译的二进制文件将被复制到 **`GOBIN`** 目录下。
5. **`GOMODCACHE`**：指定 Go 模块缓存目录的路径。默认情况下，Go 模块会在 **`$GOPATH/pkg/mod`** 或 **`~/.cache/go-build`** 目录下缓存下载的依赖模块。
6. **`GOPROXY`**：指定代理服务器地址。当 Go 模块需要下载依赖模块时，会从 **`GOPROXY`** 指定的代理服务器下载。

    对于国内用户，可以使用以下几个常用的 Go 模块代理镜像来加速模块的下载和更新：

    1. goproxy.io：[**https://goproxy.io/**](https://goproxy.io/)
    goproxy.io 是由七牛云提供的开源代理服务。可以通过设置环境变量 **`GOPROXY=https://goproxy.io`** 来使用该镜像。
    2. goproxy.cn：[**https://goproxy.cn/**](https://goproxy.cn/)
    goproxy.cn 是由知晓云提供的开源代理服务。可以通过设置环境变量 **`GOPROXY=https://goproxy.cn`** 来使用该镜像。
    3. Tencent Cloud：[**https://mirrors.cloud.tencent.com/help/go.html**](https://mirrors.cloud.tencent.com/help/go.html)
    腾讯云提供了 Go 模块代理的镜像服务。可以通过设置环境变量 **`GOPROXY=https://mirrors.cloud.tencent.com/go`** 来使用该镜像。
7. **`GOSUMDB`**：指定校验和数据库地址。Go 模块在下载依赖模块时，会使用 **`GOSUMDB`** 指定的校验和数据库进行校验。

这些环境变量可以根据具体的需求进行设置和配置，以满足你的项目要求。在使用 Go 模块时，你可能会经常与这些环境变量进行交互，以确保正确的编译和依赖管理。

### GO111MOUDULE

**`GO111MODULE`** 是 Go 语言中的一个环境变量，用于控制 Go 模块的行为。Go 模块是 Go 1.11 版本引入的一种包管理和版本管理的机制，它提供了更方便、更可靠的依赖管理方式。

**`GO111MODULE`** 环境变量有三个可选值：

1. **`off`**：禁用 Go 模块。当 **`GO111MODULE=off`** 时，Go 将使用旧的 GOPATH 模式进行包管理。这意味着你需要将项目放置在 GOPATH 下的指定目录中，并使用 **`go get`** 命令安装包。
2. **`on`**：启用 Go 模块。当 **`GO111MODULE=on`** 时，Go 将使用 Go 模块模式进行包管理。你可以在任意目录下创建独立的 Go 模块，并使用 **`go mod`** 命令管理依赖关系。Go 模块将自动下载和管理所需的包，保证项目的版本控制和依赖管理。
3. **`auto`**：自动判断是否启用 Go 模块。当 **`GO111MODULE=auto`** 时，Go 将根据当前目录下是否存在 **`go.mod`** 文件来决定是否启用 Go 模块。如果存在 **`go.mod`** 文件，则启用 Go 模块；如果不存在，则使用旧的 GOPATH 模式。

如果未设置 **`GO111MODULE`** 环境变量，默认情况下，Go 1.13 及以后的版本会启用 Go 模块，Go 1.12 及之前的版本不启用。

使用 Go 模块进行包管理可以带来许多优势，如更简单的依赖管理、更准确的版本控制、更快速的构建等。因此，建议在使用 Go 1.11 及以上版本时启用 Go 模块，并充分利用它提供的功能来管理你的项目依赖和版本。

可以通过 `go env -w GO111MODULE=on` 来设置

## 修改版本依赖关系

在使用gomodules时，有时候我们需要修改某个依赖的版本，可以在go.mod文件中手动修改对应依赖的版本号，并执行**`go mod tidy`**命令，这样就可以更新依赖的版本关系了。
