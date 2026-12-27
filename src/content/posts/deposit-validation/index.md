---
title: "智能合约安全 · 假充值漏洞"
status: "published"
publishedAt: "2023-08-04T12:00:00+08:00"
summary: "结合案例比较断言的差异，讨论如何判断一笔充值是否真正完成。"
category: "合约安全案例"
tags: ["合约安全", "Solidity", "假充值", "代币转账"]
---

![文章封面](./images/photo-867bc946606a.webp)

假充值漏洞在以往的传统编程语言中很少出现，但在区块链的世界里就存在这种漏洞，以以太坊智能合约为基础的ERC20代币合约中存在大量的假充值漏洞，随后假充值漏洞就逐渐引起多数人的关注。

在过去的区块链安全事件统计中，共发生过数10起假充值漏洞的攻击事件，基本上都是针对数字货币交易所及其钱包企业。假充值漏洞包括USDT（Omni）假充值漏洞，ERC20假充值漏洞，EOS假充值漏洞，XRP假充值漏洞以及门罗币转账锁定漏洞，累计造成数千万美元的损失。当时，在ERC20Token假充值漏洞被安全团队披露后，据不完全统计，发现在以太坊公链的代币合约中有近4000份以太坊代币合约存在假充值风险。

## 原理简介

因为在以太坊在transfer函数中使用if else判断方式，返回状态结果True和False，并为出现异常。

以太坊智能合约中存在三种错误处理方式

assert（） ：如果条件不满足，则抛出异常，消耗掉剩余的Gas，用于处理内部错误

require（） ：如果条件不满足，则抛出异常，返回剩余的Gas，用于处理输入或者外部组件中的错误

revert（）：中止执行并恢复状态更改，返回Gas,并将包含的错误的详细信息返回至调用者，

以太坊代币交易回执中，status字段是0x1（ture）还是0x0（false）取决于交易事务执行过程中是否抛出了异常（比如使用了require/assert/revert/throw等机制）。当用户调用代币合约的transfer（）函数进行转账时，如果transfer函数正常运行未抛出异常，该交易的status即为0x1

攻击者可以利用在该缺陷的代币合约中心化交易所，钱包等服务平台发起充值操作，如果交易所仅仅判断如TxReceipt Statues是success(即上面提到的status为0x1（ture）的情况)就以为充币成功，那么就可能存在假充值漏洞

## 案例分析

### 1

让我们看下面一段代码：

```solidity
function transfer(address _to,uint256 _value)returns (bool success){
	if(banlances[msg.sender] >= _value && value > 0){
		banlances[msg.sender] -= _value;
		banlances[_to] += _value;
		Transfer(msg.sender,_to,_value);
		return ture;
	}else{
		return false;
	}
}
```

前面提到的三种错误处理方式，其中require和assesrt都可以用于条件检查，如果条件不满足，则抛出异常。所以将原if else语句替换成require，如果条件不满足则直接抛出异常

## [假充值实例即解析](https://learnblockchain.cn/article/3338)
