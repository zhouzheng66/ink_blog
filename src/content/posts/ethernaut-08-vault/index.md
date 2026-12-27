---
title: "Ethernaut 08 · Vault"
status: "published"
publishedAt: "2022-12-03T12:00:00+08:00"
summary: "区分变量的访问权限与链上数据的可见性。"
category: "Ethernaut"
seriesOrder: 8
tags: ["Ethernaut", "合约安全", "链上隐私", "存储布局"]
---

![文章封面](./images/photo-eacffba23d67.webp)

这道题的目的是将locked的值从true改成false，那么方法unlock就可以做到。这个方法需要传入一个参数，这个参数等于password才可以修改locked。那么我们就需要知道password的值。但是password类型为private，不可以直接查看。但是区块链上的数据都是公开透明的，我们可以查。

我们使用web3js来查找。这里需要我们懂得智能合约上状态变量的存储是以插槽的形式的，这里[链接](https://www.levi104.com/2022/12/18/03.solidity%E8%BF%9B%E9%98%B6/04.%E6%8F%92%E6%A7%BD&%E6%9F%A5%E8%AF%A2%E9%93%BE%E4%B8%8A%E6%95%B0%E6%8D%AE/)看我以前的文章有介绍原理。那么在这道题，bool类型的变量locked是在`slot 0`，bytes32类型的变量password是在`slot 1`。那么我们查找slot 1的数据即是password。

![Ethernaut 08 · Vault · 图 1](./images/figure-02.png)
