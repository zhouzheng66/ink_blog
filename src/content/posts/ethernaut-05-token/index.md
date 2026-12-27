---
title: "Ethernaut 05 · Token"
status: "published"
publishedAt: "2022-11-20T12:00:00+08:00"
summary: "从代币余额变化理解整数边界。"
category: "Ethernaut"
seriesOrder: 5
tags: ["Ethernaut", "合约安全", "整数溢出", "代币转账"]
---

![文章封面](./images/photo-8cb39cf3e2fc.webp)

这个题有个很明显的特征，用的是0.6.0的版本，却没用SafeMath库，可以明显的利用整数溢出漏洞，并且这个题代码很简单只有transfer这个函数可以给合约转账，分析这个合约的转账逻辑

```solidity
//传入两个参数，分别是要转给的地址，和要转账的价值
function transfer(address _to, uint _value) public returns (bool) {
		//一个判断，转账的value是一定要大于该账户的余额的
    require(balances[msg.sender] - _value >= 0);
		//将发出消息的账户减少value
    balances[msg.sender] -= _value;
		//将要发到的账户怎加value
    balances[_to] += _value;
    return true;
  }
```

逻辑就是这样，很明显，我们开始有20个token，我们可以像一个地址转账一个大于20的token，根据整数溢出漏洞，我们就可以得到一个很大的token。

![Ethernaut 05 · Token · 图 1](./images/figure-01.png)

我们这里是创建一个合约账户因为我们的账户里面只有20个token，所以我们直接向这个合约账户里里面转一个大于21token，根据整数溢出漏洞就能获得一个很大的token

![Ethernaut 05 · Token · 图 2](./images/figure-02.png)
