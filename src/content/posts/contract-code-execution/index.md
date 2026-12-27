---
title: "智能合约安全 · 代码执行漏洞"
status: "published"
publishedAt: "2023-08-04T12:00:00+08:00"
summary: "从 Parity 多签钱包事件回看合约之间的调用边界。"
category: "合约安全案例"
tags: ["合约安全", "Solidity", "委托调用", "多签钱包"]
---

![文章封面](./images/photo-eb143526a8fb.webp)

2018年5月11日中午，ATN技术人员收到异常检测报告监控报告，显示ATNToken供应量出现异常，相关人员迅速介入后发现Token合约因存在漏洞而收到攻击。分析报告中指出。黑客利用call注入攻击漏洞修改合约拥有者，将自己的地址设为owner，获得提权，然后给自己发行1100万代币，从而造成ATN代币增发。

## 1. 基础知识

Solidity是一种用于编写智能合约的高级语言，用Solidity编写智能合约可别编译成字节码在以太坊虚拟机上运行，同时，一个合约可以调用/继承另外一个合约。

我们需要知道几个函数：call(),delegatecall(),callcode(),下面我们主要从两个漏洞点来讲解Solidity的代码执行漏洞，这两个漏洞点分别是delegatecall函数和call函数调用不当时出现的漏洞

上述三种函数在调用过程中，Solidity中的一些内置变量msg会随着调用的发起而改变，而msg中保存 了许多关于调用方的一些信息，例如交易的金额数量，调用函数字符的序列以及调用发起人的地址信息等。

再来看看这三个函数的介绍和区别：

- call(): 最常用的方式，call的外部调用上下文时被调用者合约，也就是指执行环境为被调用者的运行环境，**调用后内置变量msg的值会修改为调用者。**
- delegatecall()：delegatecall的外部调用上下文时调用者合约，**调用后内置的msg的值不会修改为调用者**
- callcode（）：call的外部调用上下文时调用者合约。调用后内置变量msg的值**会修改为调用者**

下面我们来运行下这三种方法

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.4.11;
contract A{
  address public temp1;
  uint256 public temp2;

  function init() public {
    temp1 =0;
    temp2 = 0;
  }

  function one_call(address addr) public {
    addr.call(bytes4(keccak256("test()")));
    // addr.delegatecall(bytes4(keccak256("test()")));
    // addr.callcode(bytes4(keccak256("test()")));
  }
  function two_call(address addr) public {
    addr.delegatecall(bytes4(keccak256("test()")));
  }
  function three_call(address addr) public {

     addr.callcode(bytes4(keccak256("test()")));
  }

}

contract B{
  address public temp1;
  uint256 public temp2;
  function test() public {
    temp1 = msg.sender;
    temp2 = 100;
  }
}
```

在remix上进行部署。

A的地址为：0x5802016Bc9976C6f63D6170157adAeA1924586c1

B的地址为：0x9C9fF5DE0968dF850905E74bAA6a17FED1Ba042a

我们的钱包地址：0x5B38Da6a701c568545dCfcB03FcB875f56beddC4

初始A，B合约的temp1和temp2都为0

首先我们使用onecall：传入B的合约地址，观察变量发现合约A中的变量值还是0，但是被调用者B合约中的temp1 = address（A） temp2 = 100；

![智能合约安全 · 代码执行漏洞 · 图 1](./images/figure-01.png)

然后使用第二种调用方式dekegatecall传入B的合约地址，发现A中的temp1变为0x5B38Da6a701c568545dCfcB03FcB875f56beddC4，temp2变为 即合约执行环境为A，而合约执行后并不会修改msg中的地址不会修改为调用者，而是保持msg.sender不变

![智能合约安全 · 代码执行漏洞 · 图 2](./images/figure-02.png)

## 2. delegatecall调用注入攻击

### Parity MultiSig钱包事件

[源码太长，放在了我的gitEE上面](https://gitee.com/zhou-zheng20040102/chain-sec)

让我们分析一下漏洞：首先来看下Wallet合约的部分代码：

```solidity
// gets called when no other function matches
  function() payable {
    // just being sent some cash?
    if (msg.value > 0)
      Deposit(msg.sender, msg.value);
    else if (msg.data.length > 0)
      _walletLibrary.delegatecall(msg.data);
  }

...
// FIELDS
  address constant _walletLibrary = 0xcafecafecafecafecafecafecafecafecafecafe;
```

通过上面的代码我们可以看到，向这个合约转账一个value = 0 msg.data.length > 0的交易，就可以执行_walletLibrary分支，并传入了我们发送的msg.data

我们再来看下WallteLibrary合约的initWallte（）函数：

```solidity
function initWallet(address[] _owners, uint _required, uint _daylimit)  {
    initDaylimit(_daylimit);
    initMultiowned(_owners, _required);
  }
...
function initMultiowned(address[] _owners, uint _required) {
    m_numOwners = _owners.length + 1;
    m_owners[1] = uint(msg.sender);
    m_ownerIndex[uint(msg.sender)] = 1;
    for (uint i = 0; i < _owners.length; ++i)
    {
      m_owners[2 + i] = uint(_owners[i]);
      m_ownerIndex[uint(_owners[i])] = 2 + i;
    }
    m_required = _required;
  }
```

综上所述，黑客利用Wallet合约中的delegatecall调用WalletLibrary合约的initWallet（）函数，由于delagatecall的特性，最终将初始化整个钱包，将合约拥有者修改为仅黑客一人，最后进行转账操作。黑客攻击流程如图所示：

黑客向钱包转账，并带上msg.date以调用初始化函数contract Wallet ⇒通过delegatecall调用initWallet()函数⇒initWallet()函数调用initMultiowned()函数⇒成功修改合约拥有者为黑客一人

## 3. call调用注入攻击

我们先看call相关漏洞所涉及的基础知识。call方法是实现对某个合约或者本地合约的某个方法进行调用，调用方式如下：

call(方法选择器，arg1,arg2,…)

call(bytes)

按照注入位置，call方法注入漏洞可以分为以下三个场景：

参数可控列表：

`<address>`.call(bytes4 selection,arg1,arg2,…)

方法选择器可控：

`<address>`.call(bytes3selection,arg1,arg2,…)

bytes可控：

`<address>`.call(bytesdata)

`<address>`.call(msg.data)

举一个简单的例子：

```solidity
contract B{
  function info(bytes data){
      this.call(data);
  }
  function secret() public{
    require(this == msg.sender);
    //sercrt operations
  }
}
```

在该合约中有两个方法，info和secert。info方法中有call调用，并且call中的data可以任意构造，虽然secret方法只有所有者可以调用，但是攻击者可以构造data调用secert方法，从而做一些有害的工作。
