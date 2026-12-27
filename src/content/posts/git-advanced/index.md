---
title: "Git 进阶笔记"
status: "published"
publishedAt: "2023-08-01T12:00:00+08:00"
summary: "整理别名、差异比较、临时保存以及 merge 和 rebase 的常用操作。"
category: "工程工具"
tags: ["Git", "开发工具", "分支管理", "合并冲突"]
---

![文章封面](./images/photo-8d6ff2bacc1f.webp)

## 用户名和邮箱

`git config —-global user.name”struggle-fish”`

`git config —global user.email”XXXXXX.com”`

— global表示全局配置

配置好每次用户提交的时候就可以看到是哪个用户提交了哪些东西

## alias配置

配置命令简写

`git config —gobal alias.st status` 配置st为status的简写

`git config —gobal alias.pom “push origin master”`

`git config -l` 查看所有配置

## 其他配置

`git config —global core.editor “vim”` 配置编辑器命令

`git config —global core.quotepath false` 显示中文文件名

`git config —global core.ui true` 开启颜色

## diff

在本地更改了代码，可以使用diff查看

`git diff [commit id1] [commit id2]` 查看两个commit id之间做的修改

但是使用 git add . 将修改添加到暂存区之后 要使用 `git diff —staged` 查看暂存区与版本库之间的差异

`git diff BRANCH` 查看两个分支之间的差异

## checkout

1. 切换分支
2. 新建并且切换分支
3. 撤销文件

    将文件还原到最初的文件 `git checkout FILENAME` 在添加到缓存区之前可以使用这条命令撤销

## stash

如果你当前的分支正在开发，但是此时，线上出现了一个紧急的bug需要你去修改，但是修改完之后马上要上线，而且修改完之后马上要上线，但是你现在正在开发的代码不能上线，这个时候就要用stash解决

`git stash` 将当前分支的修改暂存 然后就可以切换分支

`git stash list` 查看当前的stash列表

`git stash apply` 将当前分支还原，但是stash记录依然存在

`git stash drop` 将记录删除

`git stash pop` 即还原又删除

`git stash clear` 将所有记录删除

## merge & rebase

想将一个分支开发好的功能合并到另一个分支上

1. 切换到所在的分支
2. `git merge BRANCHNAME`  将另一个分支的功能合并过来
3. 如果出现冲突（conflict）要去文件里面删除，选择留下哪一个
4. 然后执行提交代码步骤

merge 和rebase 的区别merage比较暴力，将分支合并比作为将书放在书架上，merge

在Git中，分支合并是将一个分支的更改合并到另一个分支中，以保持代码的同步。有两种常用的分支合并方式：merge（合并）和 rebase（变基）。

1. 合并（Merge）：
合并是将两个分支的更改集合合并成一个新的提交，形成一个新的提交历史。合并操作会在目标分支上创建一个新的提交，该提交包含两个分支的所有更改。合并的优势在于保留了原始分支的提交历史，易于查看和回溯历史记录。但是，合并会生成一个新的合并提交，导致提交历史可能变得较为复杂。
2. 变基（Rebase）：
变基是将一个分支上的更改移到另一个分支的最新位置上，然后将这些更改作为新的提交逐一应用。变基操作会将目标分支的提交作为基础，然后将源分支上的更改逐个应用到目标分支上。变基的结果是目标分支上的提交历史线性地展示，看起来更加干净整洁。但是，由于改写了提交历史，变基可能会导致冲突和代码重复。

哪种合并方式更好取决于项目的需求和开发流程。合并通常适用于公共分支或长期存在的分支，而变基适用于临时分支或个人开发分支，以保持代码提交的干净和整洁。请注意，在对公共分支执行变基操作时要谨慎，因为它可能会导致其他开发者的代码历史混乱，最好仅对私有分支使用变基。

## 解决冲突

当两个不同的人做了同一个地方的修改，后push的那个人会出现冲突

可以使用`git  diff` 查看冲突

此时会跳转为merge状态 还是去产生冲突的文件里面修改

在重复添加，提交
