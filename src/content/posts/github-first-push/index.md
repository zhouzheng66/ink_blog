---
title: "向 GitHub 提交代码"
status: "published"
publishedAt: "2023-07-31T12:00:00+08:00"
summary: "整理 GitHub 连接配置与代码拉取、提交、推送的基本流程。"
category: "工程工具"
tags: ["Git", "GitHub", "SSH", "开发工具"]
---

![文章封面](./images/photo-a24f274d41c6.webp)

## 如何生成ssh key

[【科普】SSH都不懂，还搞什么网络](https://zhuanlan.zhihu.com/p/323322650)

`ssh-keygen -t rsa` 生成ssh

## 在github上添加ssh key

找到本地的ssh公钥目录 `cd ~/.ssh`

查看公钥 `cat id_rsa.pub`

将其拷贝到github账号上

## git push & pull

使用 `git clone 路径` 就能将git仓库里的项目克隆到本地

使用 `git remote -v` 查看当前的远程仓库地址

使用`git remote USERNAME USERADDRESS` 添加远程仓库地址

推送有以下步骤：

1. 使用`git add .`
2. `git commit -m “message”`
3. 使用`git pull` 同步远程仓库
4. `git push BRANCH REMOTE`
