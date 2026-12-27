---
title: "Ethernaut 14 · Gatekeeper Two"
status: "published"
publishedAt: "2023-02-01T12:00:00+08:00"
summary: "从合约部署过程区分构造阶段与运行阶段。"
category: "Ethernaut"
seriesOrder: 14
tags: ["Ethernaut", "合约安全", "构造函数", "合约部署"]
---

![文章封面](./images/photo-e034f3c716cf.webp)

**在初始化代码执行期间，地址上的 EXTCODESIZE 应返回零，这是帐户代码的长度，而 CODESIZE 应返回初始化代码的长度**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract GatekeeperTwo {

  address public entrant;

  modifier gateOne() {
    require(msg.sender != tx.origin);
    _;
  }

  modifier gateTwo() {
    uint x;
    assembly { x := extcodesize(caller()) }
    require(x == 0);
    _;
  }

  modifier gateThree(bytes8 _gateKey) {
    require(uint64(bytes8(keccak256(abi.encodePacked(msg.sender)))) ^ uint64(_gateKey) == type(uint64).max);
    _;
  }

  function enter(bytes8 _gateKey) public gateOne gateTwo gateThree(_gateKey) returns (bool) {
    entrant = tx.origin;
    return true;
  }
}
```

这个题也是需要我们解决三个修饰器来注册一个地址，一个一个来看

第一个 modifier gateOne() {
    require(msg.sender != tx.origin);
    _;
  }需要我们编写一个合约来攻击
第二个modifier gateTwo() {
    uint x;
    assembly { x := extcodesize(caller()) }
    require(x == 0);
    _;
  }根据黄皮书的内容，智能合约的创建流程

1. 首先，*创建合约的交易*被发送到以太坊网络。此事务包含输入变量，特别是：
- **发送者**：这是想要创建新合约的*即时*合约或外部钱包的地址。
- 原始[**交易者（o）：**](https://medium.com/@nicolezhu/ethernaut-lvl-4-walkthrough-how-to-abuse-tx-origin-msg-sender-ef37d6751c8)这是创建合约的*原始外部钱包*（用户）。请注意，如果用户使用工厂合约创建更多合约！`o != s`
- **可用气体 （g）：**这是用户指定的分配给合同创建的总气体。
- **天然气价格（p）：**这是单位气体的市场价格，它将交易成本转换为以太币。
- **禀赋（v）：这是（**在魏）被转移以播种这份新合同。默认值为零。`value`
- **初始化 EVM 代码 （i）：**这是新合约函数和初始化变量中的所有内容，采用字节码格式。`constructor`

2. 其次，仅基于交易的输入数据，（预先）计算出新合约的指定地址。在此阶段，输入状态值被修改，但新合约的状态仍为空。

3. 第三，初始化代码在 EVM 中启动并创建实际合约。

4.在此过程中，状态变量被改变，数据存储，并消耗和扣除气体。

5. 合约完成初始化后，它将自己的代码与其（预先）计算的地址相关联。

6. 最后，将剩余的gas和一条成功/失败消息异步返回给发送方。`s`

> 提示：请注意，直到第 5 步，新合约的地址以前不存在任何代码！

所以，要将我们的攻击合约写在构造器里面

第三个 modifier gateThree(bytes8 _gateKey) {
    require(uint64(bytes8(keccak256(abi.encodePacked(msg.sender)))) ^ uint64(_gateKey) == type(uint64).max);
    _;
  }设uint（_gateKey) = X

uint64(bytes8(keccak256(abi.encodePacked(msg.sender)))) ^ X == type(uint64).max

那么 X= uint64(bytes8(keccak256(abi.encodePacked(msg.sender)))) ^ type(uint64).max

所以我们可以这么写

bytes8 key = bytes8(keccak256(abi.encodePacked(msg.sender))) ^ type(uint64).max

以下是我的攻击代码

```
contract Hack{

    constructor(){
        GatekeeperTwo gateTwo = GatekeeperTwo(0xE4A1EAb2F3963f3A56472960192D6400b3A169Dd);
         bytes8 key = bytes8(keccak256(abi.encodePacked(this))) ^ bytes8(type(uint64).max) ;
        address(gateTwo).call(abi.encodeWithSignature("enter(bytes8)",key));
    }
}
```

![Ethernaut 14 · Gatekeeper Two · 图 1](./images/figure-01.png)
