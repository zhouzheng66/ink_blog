---
title: "Ethernaut 02 · Fallout"
status: "published"
publishedAt: "2022-11-02T12:00:00+08:00"
summary: "从构造函数的写法说起，记录直接复制示例时遇到的编译报错。"
category: "Ethernaut"
seriesOrder: 2
tags: ["Ethernaut", "合约安全", "构造函数", "Solidity"]
---

![文章封面](./images/photo-b6b7a9ff7349.webp)

这个题很神奇，仔细观察，Fal1out（）函数直接就将owner改成了msg.sender

可能是函数名打错了，像一个构造器，但是名字打错了就不是构造器了。可能就是想告诉我们0.8.0之后，构造器是用constructor，不存在打错字的情况

### 但是有个问题，就是代码直接复制过来报错

![Ethernaut 02 · Fallout · 图 1](./images/figure-01.png)

查了半天，有人说是可以直接在自己的remix路径中加入SafeMath.sol，但是通过查资料和我的理解是——路径问题！！！我直接将路径改成import "[https://github.com/OpenZeppelin/openzeppelin-contracts/blob/release-v3.0.0/contracts/math/SafeMath.sol](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/release-v3.0.0/contracts/math/SafeMath.sol)"直接编译通过

![Ethernaut 02 · Fallout · 图 2](./images/figure-02.png)
