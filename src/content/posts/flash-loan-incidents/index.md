---
title: "闪电贷安全事件复盘"
status: "published"
publishedAt: "2023-09-03T12:00:00+08:00"
summary: "对照 DFX 与 dForce 两个案例，记录事件原因与防范思路。"
category: "合约安全案例"
tags: ["合约安全", "DeFi", "闪电贷", "事件复盘"]
---

![文章封面](./images/photo-7349d13fd043.webp)

## 闪电贷的攻击类型

1. 利用闪电贷大量的资金去操作价格，一些项目中价格获取逻辑存在问题
2. 一些项目在抵押或其他过程中会产生瞬时奖励，利用闪电贷获得大量奖励
3. 项目中存在其他的逻辑漏洞，利用闪电贷大的资金量放大套利空间

## 攻击事件的复现和原因

### DFX攻击事件：

2022-11-10 DFX-Finance遭到攻击，损失将近400万美元。

攻击合约:
[https://etherscan.io/address/0x6cfa86a352339e766ff1ca119c8c40824f41f22d](https://etherscan.io/address/0x6cfa86a352339e766ff1ca119c8c40824f41f22d)

交易hash：

[https://etherscan.io/tx/0x390def749b71f516d8bf4329a4cb07bb3568a3627c25e607556621182a17f1f9](https://etherscan.io/tx/0x390def749b71f516d8bf4329a4cb07bb3568a3627c25e607556621182a17f1f9)

Numen详细分析链接
[https://mp.weixin.qq.com/s/4nLDcPsPRsZGB1c](https://mp.weixin.qq.com/s/4nLDcPsPRsZGB1c_SH1_qg) SH1_qg

原因是黑客借了两种币，黑客直接又将这两种币抵押回去（比借的要多一点，因为要支付falshFee），通过了合约的还款验证，然后这两种币就变成了抵押资产，最后在直接提取自己的抵押资产，达到攻击的目的

主要是DFX提供闪电贷服务的同时提供了质押挖矿的功能，挖矿质押时又将用户质押的嗲比转移到了借贷的合约，导致借贷前后余额判断验证通过

### 防范措施：

1. 质押挖矿功能要和借贷功能做分离，不要将用户质押的代币转移到借贷合约或者记录变量做运算
2. 借贷时添加特殊重入锁，借贷时不允许质押。

### dForce事件

Feb-09-2023 Optimistic和Arbitrum链上dForce遭到闪电贷攻击，共损失2364枚USD和72万枚USX，价值约540万美元。

攻击合约地址

[https://arbiscan.io/address/0xe0d551017c0111ac11108641771897aa33b2817c](https://arbiscan.io/address/0xe0d551017c0111ac111086417718)

交易哈希:
[https://arbiscan.io/tx/0x5db5c2400ab56db697b3cc9aa02a05deab658e1438ce2f8692ca009cc45171dd](https://arbiscan.io/tx/0x5db5c2400ab56db697b3cc9aa02a05deab658e1438ce2f8692ca009cc45171dd)

[https://mp.weixin.qq.com/s/Cm2NS63ZdTJa5eFRgsWt9Q](https://mp.weixin.qq.com/s/Cm2NS63ZdTJa5eFRgsWt9Q)

1. 首先黑客先通过各个闪电贷平台进行了9次借贷共6.8万枚WETH，并通过添加流动性获得6.5万枚wstETHCRV
2. 黑客将1900枚wstETHCRV抵押后进行借贷，获取了1900枚wstWTHCRV-gauge，并获得208万枚USX，随后在Vyper_contract_remove_liquidity移除流动性操作中调用raw_call(msg.sender)攻击合约，并通过攻击合约回调vMUSX.liquidateBorrow进行两次清算。
3. 移除流动性时，会先将ETH发送给调用者，这时调用了黑客合约的回调函数进行清算，因为黑客在清算时代币总量并未过更新，调用get_virtual_price的价格获取异常，黑客获利后离场

### 漏洞原因

由于移除流动性时，没有先对LP Token进行销毁，攻击者回调清算时正好使用了get_virtual_price计算价格，由于计算价格时对LP Token总额并未减小，也就是Token——supply增大，导致最终价格变小，攻击者利用未更新的LP总量进行价格计算，最终清算获取大量资金

### 防范措施

1.获取价格应该采用多数据源形式对比减少误差

1. 移除流动性时应当先销毁LP，再进行其他调用
