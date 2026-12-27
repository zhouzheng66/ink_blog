---
title: "实训第 3 天 · Docker 存储与网络"
status: "published"
publishedAt: "2023-07-21T12:00:00+08:00"
summary: "认识镜像的分层存储与容器之间的通信，记录自定义桥接网络的用法。"
category: "系统与网络"
tags: ["实训", "Docker", "镜像", "网络"]
---

![文章封面](./images/photo-72edc119aa5b.webp)

## docker镜像的存贮

使用docker inspect [镜像名或容器名] 来查看详细信息

看到Data：{

“lowerDir”：

“upperDir”:

……

}

## docker的network

Docker的network可以实现容器之间的通信，可以通过以下命令创建自定义的bridge网络：

```
docker network create [network_name]

```

然后可以使用以下命令启动一个容器并加入到自定义网络中：

```
docker run --network [network_name] [image_name]

```

这样就可以在同一个网络中的容器之间进行通信了。
