---
title: "Ethernaut 12 · Privacy"
status: "published"
publishedAt: "2023-01-23T12:00:00+08:00"
summary: "结合一道题理解存储布局、数据打包和类型转换。"
category: "Ethernaut"
seriesOrder: 12
tags: ["Ethernaut", "合约安全", "存储布局", "类型转换"]
---

![文章封面](./images/photo-4538b6834bc2.webp)

- 理解 storage 的原理
- 理解 parameter parsing 的原理
- 理解 casting 的原理

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Privacy {

  bool public locked = true;
  uint256 public ID = block.timestamp;
  uint8 private flattening = 10;
  uint8 private denomination = 255;
  uint16 private awkwardness = uint16(block.timestamp);
  bytes32[3] private data;

  constructor(bytes32[3] memory _data) {
    data = _data;
  }

  function unlock(bytes16 _key) public {
    require(_key == bytes16(data[2]));
    locked = false;
  }

  /*
    A bunch of super advanced solidity algorithms...

      ,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`
      .,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,
      *.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^         ,---/V\
      `*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.    ~|__(o.o)
      ^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'^`*.,*'  UU  UU
  */
}
```

//该题关键就是获取data [2]的值，根据数据在槽上存储的原理，小于32btyes的存储在一个操上，所以，因为槽和数组下标都是从0开始，所以我们所需要的数据在槽号为5中，通过web3进行查询

然后，将bytes32转换为bytes16 取前面16为为key的值传入。

![Ethernaut 12 · Privacy · 图 1](./images/figure-02.png)

![Ethernaut 12 · Privacy · 图 2](./images/figure-03.png)
