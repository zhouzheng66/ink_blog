---
title: "联盟链第二讲 · 搭建 FISCO BCOS 环境"
status: "published"
publishedAt: "2023-04-01T12:00:00+08:00"
summary: "在 Linux 上搭建单群组四节点环境，通过进程与日志验证启动结果。"
category: "联盟链"
seriesOrder: 2
tags: ["联盟链", "FISCO-BCOS", "Linux", "节点部署"]
---

![文章封面](./images/photo-558bafee4805.webp)

> 文章来源为 4C 区块链竞赛官方学习平台《区块链培训指导》第二讲。原课程地址为 `http://datombcos.ibwedu.com:31890/training/#/my/courses/93f8d49e2080/theory/overview`。

## 1. 网络搭建基础

### 区块链

区块链技术是一种在对等网络环境下，通过透明和可信规则，构建不可伪造、难以篡改和可追溯的块链式数据结构，实现和管理可信数据的产生、存取和使用的模式。技术架构上，区块链是由分布式架构与分布式存储、块链式数据结构、点对点网络、共识算法、密码学算法、博弈论、智能合约等多种信息技术共同组成的整体解决方案。

### 节点

安装了区块链所需软件硬件，加入到区块链网络里得计算机，称为一个节点

根据对计算的参与程度和数据的存量，节点可分为共识节点和观察节点。共识节点会参与到整个共识过程，做为记账者打包区块、做为验证者验证区块以完成共识过程。观察节点不参与共识，同步数据，进行验证并保存，可以做为数据服务者提供服务。

### 配置要求

| 配置 | 最低配置 | 推荐配置 |
| --- | --- | --- |
| cpu | 1.5Ghz | 2.4Ghz |
| 内存 | 1GB | 8GB |
| 核心 | 1核心 | 8核 |
| 带宽 | 1MB | 10Mb |

### 操作系统

CentOS7.2+(我虚拟机上用的)

Ubuntu 16.04+

macOS 10.14+

inter

M1

麒麟V10

deppin

(windows不支持)

## 2. 搭建单群组联盟

### 搭建方式：

单机多节点

多机环境

企业级

部署方式：

- bulid_chain.sh脚本
- Docker容器build_chain.sh -d参数
- 使用国密算法

### 依赖环境

1. 安装依赖包 openssl,curl yum install -y openssl openssl-devel curl
2. 下载部署脚本bulid_chain.sh
    1. 创建操作目录 cd ~ && mkdir -p fisco && cd fisco
    2. 下载脚本（使用国内下载源）curl -#LO [https://osp-1257653870.cos.ap-guangzhou.myqcloud.com/FISCO-BCOS/FISCO-BCOS/releases/v2.9.1/build_chain.sh](https://osp-1257653870.cos.ap-guangzhou.myqcloud.com/FISCO-BCOS/FISCO-BcOS/releases/v2.9.1/build_chain.sh) && chmod u+x build_chain.sh

### 生成单群组4节点FISCO链

bash build_chain.sh -l 127.0.0.1:4 -p 30300,20200,8645 （端口号可以换，但是要记住）

其中：-l表示ip列表，以数组形式传递，1：4表示4个节点

-p是其实端口号，后后面三个端口号一次递增，分别对应是p2p_port channel_port,jsonrpc_port.

命令执行成功会输出All completed，如果执行出错，请检查nodes/bulid.log文件中的错误信息

可以看到在当前文件下生成了一个nodes的一个目录并且下面多了一下几个文件

![联盟链第二讲 · 搭建 FISCO BCOS 环境 · 图 1](./images/figure-01.png)

看一下127.0.0.1（各个节点的工作目录）

![联盟链第二讲 · 搭建 FISCO BCOS 环境 · 图 2](./images/figure-02.png)

donwnload.sh:下载控制台的脚本

donwnload_bin.sh:下载二进制脚本

还有启动所有节点和停止所有节点的文件

SDK：sdk证书

看下每个节点里面有什么

![联盟链第二讲 · 搭建 FISCO BCOS 环境 · 图 3](./images/figure-03.png)

conf：对应每个节点的配置信息和节点的证书
`start.sh` :启动节点脚本
`stop.sh` :停止节点的脚本

将来的日志文件也会放在里面 log

最后，我们输入bash start_all.sh 运行脚本，启动所有节点

## 3. 网络启动验证

### 方式一：检查进程

使用linux底层命令，通过管道，查看关于fisco-bcos相关的进程

**ps -ef | grep -v grep | grep fisco-bcos**

![联盟链第二讲 · 搭建 FISCO BCOS 环境 · 图 4](./images/figure-04.png)

### 方式二：查看相关的日志文件

我们上面说过，node里面有相关的日志文件，所有我们直接使用管道连接相关的日志文件查看

tail -f nodes/127.0.0.1/node1/log/log* | grep connected

![联盟链第二讲 · 搭建 FISCO BCOS 环境 · 图 5](./images/figure-05.png)

## 4. Q&A
