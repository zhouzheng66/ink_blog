---
title: "联盟链第四讲 · WeBASE 的搭建与使用"
status: "published"
publishedAt: "2023-04-10T12:00:00+08:00"
summary: "记录 WeBASE 的部署过程，以及如何从端口报错一路查到服务日志和 Java 版本。"
category: "联盟链"
seriesOrder: 4
tags: ["联盟链", "FISCO-BCOS", "WeBASE", "Java"]
---

![文章封面](./images/photo-7a266cb1e68b.webp)

> [WeBASE 技术文档](https://webasedoc.readthedocs.io/zh_CN/latest/)

## 1.什么是WeBASE

微众银行开源的自研区块链中间件平台——WeBASE(WeBank Blockchain Application Software Extension)是区块链应用和FISCO BCOS节点之间搭建的中间件平台。WeBASE屏蔽了区块链底层的复杂度，降低区块链使用的门槛，大幅提高区块链应用的开发效率，包含节点前置、节点管理、交易链路，数据导出，Web管理平台等子系统。用户可以根据业务所需，选择子系统进行部署，可以进一步体验丰富交互的体验、可视化智能合约开发环境IDE。

### 整体架构

![联盟链第四讲 · WeBASE 的搭建与使用 · 图 1](./images/figure-01.png)

### 子系统

![联盟链第四讲 · WeBASE 的搭建与使用 · 图 2](./images/figure-02.png)

[节点前置接口说明](https://webasedoc.readthedocs.io/zh_CN/latest/docs/WeBASE-Front/interface.html)

## 2.WeBASE快速部署

dos2unix相关依赖项，配置当前用户的环境变量

| 环境 | 版本 |
| --- | --- |
| Java | Oracle JDK8-14 |
| MySQL | MySQL-5.6及以上 |
| Python | Python3.6及一以上 |
| PyMySQL |  |

[linux 安装配置各种环境](https://webasedoc.readthedocs.io/zh_CN/latest/docs/WeBASE-Front/appendix.html#java)   [Linux安装MySQL(超详细)](https://blog.csdn.net/Aykl119/article/details/122223582)

[Linux系统安装Python3环境（超详细）](https://zhuanlan.zhihu.com/p/469420901)

[pymysql · PyPI](https://pypi.org/project/pymysql/)

查询版本命令

`java -version`

`mysql —version`

`python3 —version`

`pip3 list | grep PyMySQL`

### 拉取部署脚本

获取部署安装包:
`wget https://osp-1257653870.cos.ap-guangzhou.myqcloud.com/WeBASE/releases/download/v1.5.4/webase-deploy.zip`
解压安装包;
`unzip webase-deploy.zip`
进入目录:
`cd webase-deploy`

### common.properties配置文件

**第一部分：**

节点管理子系统mysql数据库配置

`mysql.user=DB_USER`

`mysql.password=DB_PASSWORD`

签名服务子系统mysql数据库配置

`sign.mysql.user=DB_USER`

`sign.mysql.password=DB_PASSWORD`

**第二部分：**

是否使用已有的链(yes/no)

if.exist.fisco=yes

使用已有的链配置

使用已有链时需配置，start_all.sh脚本所在路径

路径下要存在sdk目录

### 一键部署

毋—键部署
部署并启动所有服务
python3 `deploy.py` installAll
停止一键部署的所有服务python3 `deploy.py` stopAll启动一键部署的所有服务python3 `deploy.py` startAll
#各子服务启停
启动FISCO-BCOS节点:
python3 `deploy.py` startNode
停止FISCO-BCOS节点:
python3 `deploy.py` stopNode
启动WeBASE-Web:
python3 `deploy.py` startWeb
停止WeBASE-Web:
python3 `deploy.py` stopWeb
启动WeBASE-Node-Manager: python3 `deploy.py` startManager停止WeBASE-Node-Manager: python3 `deploy.py` stopManager启动WeBASE-Sign:
python3 `deploy.py` startSign
停止WeBASE-Sign:
python3 `deploy.py` stopSign
启动WeBASE-Front:
python3 `deploy.py` startFront
停止WeBASE-Front
python3 `deploy.py` stopFront

## 实操环节

先进入到我们的fisco文件夹

![联盟链第四讲 · WeBASE 的搭建与使用 · 图 3](./images/figure-03.png)

下载webase依赖

`wget https://osp-1257653870.cos.ap-guangzhou.myqcloud.com/WeBASE/releases/download/v1.5.4/webase-deploy.zip`

![联盟链第四讲 · WeBASE 的搭建与使用 · 图 4](./images/figure-04.png)

（因为是国内下载源，下载速度非常快）

解压当前文件 然后进入

`unzip webase-deploy.zip`

![联盟链第四讲 · WeBASE 的搭建与使用 · 图 5](./images/figure-05.png)

编辑配置文件

将数据库和签名服务都配置成自己数据库的用户名和密码

![联盟链第四讲 · WeBASE 的搭建与使用 · 图 6](./images/figure-07.png)

下滑找到使用自己的fisco，将no改成yes，将下面的fisco.dir改成自己的路径，然后保存退出

执行`python3 deploy.py installAll`（注意，执行这一步前要先将链启动起来，第二节说的执行start_all.sh脚本）

这个时候会下载一些依赖包，耐心等待就好

![联盟链第四讲 · WeBASE 的搭建与使用 · 图 7](./images/figure-08.png)

![联盟链第四讲 · WeBASE 的搭建与使用 · 图 8](./images/figure-09.png)

## 操作使用WeBASE基础

`http://localhost:5000`

初始用户名 admin

## 报错

WeBASE-Front start fail. Please check through the log file (default path:./webase-front/log/).

然后我们进入日志文件查看

vim /log/info.log

erver com.webank.webase.front.Application Port 5002 ................................[Failed]. Please check message through the log file (default path:./log/).

网络端口出问题了，排查网络端口

`netstat -ant | gerp 5002`

发现5002的端口并没有被占用

然后去webase—front的日志文件查看

发现是java版本的问题，不支持最新的17和20

应该是nginx插件现在还不支持
