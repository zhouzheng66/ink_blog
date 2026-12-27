---
title: "实训第 7 天 · HTTP、DNS 与负载均衡"
status: "published"
publishedAt: "2023-07-28T12:00:00+08:00"
summary: "从 Postman 和 Fiddler 的使用讲到域名解析与负载均衡实验。"
category: "系统与网络"
tags: ["实训", "网络", "HTTP", "DNS", "负载均衡"]
---

![文章封面](./images/photo-1c4ed3774ae4.webp)

## postman介绍

是一个构建和使用API的工具

- 发送请求
- 进行认证
- 导出请求
- 创建集合
- 使用变量
-

## fiddler介绍

## DNS 和 负载均衡

作业：配置负载均衡

SLB配置截图，web界面截图，日志截图，DNS解析截图

数据抓包截图

DNS是什么？

Domain Name System 域名系统

初衷是解决ip地址查找的问题，作用是根据域名信息找到对应的IP

DNS是一个典型的分布式，分层系统，在互联网服务中起到至关重要的作用

DNS协议可以使用UDP或者TCP进行传输，使用端口为53，但大多数都用UDP进行传输

- 根域名服务器
- 顶级域名服务器
- 权限域名服务器
- 本地域名服务器

DNS的工作原理如下：

1. **域名查询：** 当用户在浏览器中输入一个域名，例如 example.com，计算机系统会首先查询本地的DNS缓存，看是否已经存储了该域名对应的IP地址。
2. **递归查询：** 如果本地缓存没有相应的记录，计算机系统将向本地配置的DNS服务器发送查询请求。本地DNS服务器通常由互联网服务提供商（ISP）提供。如果本地DNS服务器也不知道域名对应的IP地址，它会向根域名服务器发起递归查询。
3. **迭代查询：** 根域名服务器是位于互联网顶层的一组服务器，它们知道所有顶级域名服务器（例如.com、.org、.net等）的地址。根域名服务器将返回顶级域名服务器的地址给本地DNS服务器，让本地DNS服务器继续查询。
4. **顶级域名查询：** 本地DNS服务器会向顶级域名服务器发送查询请求，询问域名的权威域名服务器是谁。顶级域名服务器是负责管理特定顶级域名（例如.com）的服务器。
5. **权威域名查询：** 一旦本地DNS服务器获得了权威域名服务器的地址，它将向权威域名服务器发送查询请求，请求解析该域名的IP地址。
6. **解析和缓存：** 权威域名服务器将返回域名对应的IP地址给本地DNS服务器。本地DNS服务器将IP地址返回给用户的计算机，并将解析结果存储在本地缓存中，以便下次查询时更快地响应。

DNS查询方式

1. **A记录（Address Record）：** A记录用于将域名映射到IPv4地址。它将域名解析为一个IPv4地址，这样计算机可以使用这个IP地址来找到目标服务器。例如：example.com IN A 192.168.1.10。
2. **AAAA记录（IPv6 Address Record）：** AAAA记录类似于A记录，但用于将域名映射到IPv6地址。它将域名解析为一个IPv6地址，以便计算机可以使用这个IP地址来找到目标服务器。例如：example.com IN AAAA 2001:0db8:85a3:0000:0000:8a2e:0370:7334。
3. **CNAME记录（Canonical Name Record）：** CNAME记录用于创建一个域名的别名，将一个域名指向另一个域名。这通常用于重定向一个域名到另一个域名，或者创建子域名的别名。例如：[**www.example.com**](https://www.example.com/) IN CNAME example.com。
4. **MX记录（Mail Exchange Record）：** MX记录用于指定接收域的电子邮件服务器。它告诉邮件服务器将邮件传递到哪个域名的哪个邮件服务器。例如：example.com IN MX 10 mail.example.com。
5. **TXT记录（Text Record）：** TXT记录用于存储任意文本信息，通常用于验证域名的所有权或提供其他人可读的信息。例如：example.com IN TXT "This is a text record".
6. **NS记录（Name Server Record）：** NS记录用于指定域名的权威DNS服务器。它告诉其他DNS服务器哪些服务器负责解析该域名的IP地址。例如：example.com IN NS ns1.example.com。
7. **SOA记录（Start of Authority Record）：** SOA记录指定了管理该域名的主DNS服务器和域名管理员的联系信息。它是每个域的起始记录。例如：example.com IN SOA ns1.example.com admin.example.com (serial_number refresh_time retry_time expire_time minimum_ttl).

### DNS host文件

windows ：/ C:/Windows/System32/drivers/etc/hosts

Linux : /etc/hosts

```bash
# Hosts file example
# This is a comment

127.0.0.1       localhost
192.168.1.10    example.com
```

### DNS工具

- dig
- nslookup
- gdig

## 负载均衡

负载均衡（Load Balancing）是一种分布式系统架构中常用的技术，用于将网络流量和工作负载在多个服务器之间均匀地分配，以提高系统性能、可靠性和可扩展性。负载均衡的主要目的是确保所有服务器都能够充分利用并平均分摊处理请求，从而避免某些服务器过载而导致性能下降，同时提高系统的整体吞吐量和响应时间。

可以很好的解决可用性，可靠性，扩展性等系统问题

负载均衡只能横向扩展系统

### 算法

轮询

随机

最少连接

散列：按照特定的特征分配到固定的服务器上

……

### 负载均衡分类

- DNS负载均衡：A记录

### 实验

DNS实现负载均衡
