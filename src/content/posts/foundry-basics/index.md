---
title: "Foundry 入门与常用命令"
status: "published"
publishedAt: "2023-09-14T12:00:00+08:00"
summary: "整理 Foundry 的项目初始化、测试命令、依赖重映射以及与 Hardhat 的兼容配置。"
category: "合约开发"
tags: ["智能合约", "Foundry", "Solidity", "测试"]
---

![文章封面](./images/photo-0d95d2af9535.webp)

> [介绍 - Foundry 中文文档 (learnblockchain.cn)](https://learnblockchain.cn/docs/foundry/i18n/zh/index.html)

## 安装

见官网

## 常用命令

创建新项目 $ forge init hello_foundry

使用模板 $ forge init --template [https://github.com/foundry-rs/forge-template](https://github.com/foundry-rs/forge-template) hello_template

默认模板

$ cd hello_foundry
$ tree . -d -L 1
.
├── lib
├── script
├── src
└── test

4 directories

运行测试

forge test

此时会产生两个新目录 out和cache

`out` 目录包含您的合约工件(artifact，例如 ABI，而 `cache` 目录被 `forge` 使用来（记录），以便仅仅去重新编译那些必要编译的内容。

构建 forge bulid

## 依赖

添加依赖 forge install

会下载在lib文件夹中

### 重新映射依赖

Forge 可以重新映射(remap)依赖关系，使它们更容易导入。 Forge 将自动尝试为您推断出一些重新映射：

```bash

$ forge remappings
ds-test/=lib/forge-std/lib/ds-test/src/
forge-std/=lib/forge-std/src/
solmate/=lib/solmate/src/
weird-erc20/=lib/weird-erc20/src/

```

这些重新映射意味着：

- 要从 `forge-std` 导入，我们会这样写：`import "forge-std/Contract.sol";`
- 要从 `ds-test` 导入，我们会这样写：`import "ds-test/Contract.sol";`
- 要从 `solmate` 导入，我们会这样写：`import "solmate/Contract.sol";`
- 要从 `weird-erc20` 导入，我们会这样写：`import "weird-erc20/Contract.sol";`

您可以通过在项目的根目录中创建一个 `remappings.txt` 文件来自定义这些重新映射。

更新依赖 forge update lib/**

删除依赖 forge remove `<deps>`

### 与hardhat兼容

Forge 还支持基于 Hardhat 的项目，其中依赖项是 npm 包（存储在 `node_modules` 中）并且其合约存储在 `contracts` 中而不是 `src` 中。

要启用 Hardhat 兼容模式，请传递 `--hh` 标志。
