---
title: "Ethernaut 18 · Magic Number"
status: "published"
publishedAt: "2022-02-22T12:00:00+08:00"
summary: "用一段短小的字节码理解 EVM 操作码。"
category: "Ethernaut"
seriesOrder: 18
tags: ["Ethernaut", "合约安全", "EVM", "字节码"]
---

![文章封面](./images/photo-2291adfb4424.webp)

![Ethernaut 18 · Magic Number · 图 1](./images/figure-01.png)

要解决这一关，您只需要向 Ethernaut 提供一个 ，一个以正确数字响应的合约。`SolverwhatIsTheMeaningOfLife()`

容易吧？ 井。。。有一个问题。

求解器的代码需要非常小。真的是太小了。就像怪胎一样，真的非常小：最多 10 个操作码。

提示：也许是时候暂时离开 Solidity 编译器的舒适性了，并手动构建这个编译器O_o。 没错：原始 EVM 字节码。

祝你好运！

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract MagicNum {

  address public solver;

  constructor() {}

  function setSolver(address _solver) public {
    solver = _solver;
  }

  /*
    ____________/\\\_______/\\\\\\\\\_____
     __________/\\\\\_____/\\\///////\\\___
      ________/\\\/\\\____\///______\//\\\__
       ______/\\\/\/\\\______________/\\\/___
        ____/\\\/__\/\\\___________/\\\//_____
         __/\\\\\\\\\\\\\\\\_____/\\\//________
          _\///////////\\\//____/\\\/___________
           ___________\/\\\_____/\\\\\\\\\\\\\\\_
            ___________\///_____\///////////////__
  */
}
```

这是一个有关操作码的问题，需要我们用10个操作码将42存入并且返回

![Ethernaut 18 · Magic Number · 图 2](./images/figure-02.png)
