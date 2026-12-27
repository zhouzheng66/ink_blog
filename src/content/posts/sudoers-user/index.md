---
title: "Linux 用户不在 sudoers 中怎么办？"
status: "published"
publishedAt: "2023-04-20T12:00:00+08:00"
summary: "记录一次 Linux 用户权限报错及其处理过程。"
category: "系统与网络"
tags: ["Linux", "用户权限", "sudo"]
---

![文章封面](./images/photo-8004255ca593.webp)

这个消息的意思是你的用户名没有权限使用 sudo 命令。sudo 命令可以让你临时获得超级用户的权限，执行一些需要管理权限的操作。要使用 sudo 命令，你需要把你的用户名添加到 sudoers 文件中。sudoers 文件是一个列出了哪些用户组可以使用 sudo 的文件。

要修改 sudoers 文件，你需要使用 visudo 命令。visudo 命令可以锁定 sudoers 文件，防止同时有两个人修改它。你也需要用 root 用户登录，或者用一个已经在 sudoers 文件中的用户来执行 visudo 命令。

1. 用 root 用户登录，或者用一个已经在 sudoers 文件中的用户来执行 visudo 命令。
2. 在终端输入 **`visudo`**，回车。这会打开 sudoers 文件的编辑界面。
3. 在文件中找到一行类似于 **`root ALL=(ALL) ALL`** 的内容，这表示 root 用户可以在任何主机上以任何用户身份执行任何命令。
4. 在这一行下面，添加一行类似于 **`username ALL=(ALL) ALL`** 的内容，其中 username 是你的用户名。这表示你的用户名也可以在任何主机上以任何用户身份执行任何命令。
5. 按 Ctrl+O 保存文件，按 Ctrl+X 退出编辑界面。
6. 重新登录或者重启终端，就可以使用 sudo 命令了。

希望这能帮到你！
