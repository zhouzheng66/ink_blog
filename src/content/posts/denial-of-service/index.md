---
title: "智能合约安全 · 拒绝服务"
status: "published"
publishedAt: "2023-07-31T12:00:00+08:00"
summary: "对照传统服务和以太坊合约，看看一次调用失败为什么会影响服务的可用性。"
category: "合约安全案例"
tags: ["合约安全", "Solidity", "拒绝服务", "外部调用"]
---

![文章封面](./images/photo-418719509c08.webp)

> [雾慢科技](https://mp.weixin.qq.com/s/SPc96mQs3VO_OdDLKL1Vow)

就是攻击者想办法让机器停止提供服务。在传统安全行业已经屡见不鲜。在以太坊中的拒绝服务攻击可以通过消耗GAS，调用恶意合约等手段实践，并造成合约中的以太币永久无法提出或者某合约永远无法使用。

## 1.原理简介

### 传统Dos攻击（Denial of service）

传统的DOS（Denial of Service，拒绝服务）攻击是一种旨在使目标系统或网络资源不可用的恶意行为。这种攻击通常通过超载目标系统的资源，如带宽、处理能力、存储空间或其他关键资源，来达到使服务不可用的目的。

以下是几种常见的传统DOS攻击方法：

1. SYN Flood攻击：
在TCP/IP协议中，建立连接时需要进行三次握手。SYN Flood攻击利用了这一特性，发送大量伪造的TCP连接请求（SYN包），使目标系统在等待确认时耗尽资源，导致正常用户无法建立连接。
2. UDP Flood攻击：
UDP Flood攻击是向目标系统发送大量伪造的UDP数据包，由于UDP协议不需要建立连接，目标系统无法验证请求的源头，因此会尝试处理所有收到的数据包，从而耗尽资源。
3. ICMP Flood攻击：
ICMP Flood攻击利用Internet控制消息协议（ICMP）发送大量伪造的ICMP回显请求（ping请求）到目标系统，使其响应超载。
4. Smurf攻击：
Smurf攻击是一种利用网络广播地址（如子网广播）的ICMP Flood攻击。攻击者发送大量ICMP回显请求到广播地址，网络中的所有主机都会收到请求并响应，导致目标主机的网络资源被耗尽。
5. Ping of Death攻击：
Ping of Death攻击是向目标系统发送超大的ICMP数据包，超过了目标系统正常处理的范围，导致其崩溃或重启。
6. Slowloris攻击：
Slowloris攻击是一种利用HTTP协议的漏洞，攻击者向目标服务器发送部分HTTP请求，并保持连接处于打开状态，然后缓慢地发送数据，从而耗尽服务器的连接资源，导致其他用户无法连接。
7. NTP Amplification攻击：
NTP（Network Time Protocol）放大攻击利用了支持NTP协议的服务器，攻击者向这些服务器发送伪造的请求，请求的源IP地址为目标系统的IP地址。由于NTP服务器会将响应发送给请求的源IP地址，导致目标系统受到大量响应数据包，从而超载网络带宽。

防范DOS攻击的方法包括使用防火墙、入侵检测系统（IDS）、负载均衡器、流量过滤器等来监测和过滤恶意流量，同时确保系统和网络资源的扩展性和稳定性，以应对潜在的攻击。

### 以太坊中的dos

在以太坊中，DOS（Denial of Service，拒绝服务）攻击是指对以太坊网络或智能合约进行恶意操作，导致网络资源不可用或智能合约无法正常执行的行为。

以下是一些可能在以太坊中发生的DOS攻击类型：

1. Gas Exhaustion攻击：
以太坊智能合约执行需要支付一定数量的Gas费用，这是为了防止无限循环或资源耗尽等恶意操作。Gas Exhaustion攻击是指攻击者通过构造复杂、高耗Gas的智能合约或交易，将大量Gas耗尽，导致其他正常交易无法得到执行，从而拒绝服务其他用户。
2. 合约阻塞攻击（Contract Blocking）：
攻击者部署一个具有无限循环或极其昂贵操作的智能合约，并发送交易调用该合约。由于以太坊是单线程执行，这个恶意合约将占用全部的计算资源和执行时间，导致其他交易无法得到执行，从而拒绝服务其他用户。
3. 交易拥塞攻击（Transaction Spam）：
攻击者发送大量无效、无意义或低价值的交易到以太坊网络，占用大量交易处理能力和带宽，从而拥塞网络，使得其他交易无法及时执行。
4. 节点资源耗尽攻击（Node Resource Exhaustion）：
攻击者可以通过向节点发送大量复杂的查询请求、连接大量节点或进行其他资源密集型操作来耗尽节点的计算资源和网络带宽，导致节点无法继续正常参与网络，从而影响整个以太坊网络的稳定运行。

## 一个例子

king

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.13;

contract KingOfEther {
    address public king;
    uint public balance;

    function claimThrone() external payable {
        require(msg.value > balance, "Need to pay more to become the king");
		//退钱给旧王
        (bool sent, ) = king.call{value: balance}("");
        require(sent, "Failed to send Ether");
		//产生新王
        balance = msg.value;
        king = msg.sender;
    }
}
```

### 漏洞分析

在该合约中，退钱的逻辑和产生新王的逻辑在一个方法中完成，可以看到退钱函数中有一个断言，  `require(sent, "Failed to send Ether");` 验证了sent这个参数，这个参数又是call的返回值，就是说一旦退钱函数失败，就会卡在这个断言中。什么时候call函数会失败？

### 什么时候call函数会失败？

在以太坊智能合约中，**`call`**函数可能会失败的情况有几种，主要包括以下几点：

1. 调用目标合约失败：当使用**`call`**函数调用另一个合约时，目标合约的执行过程中可能会发生错误，导致调用失败。这些错误可能包括：
    - 目标合约中的函数调用失败，例如，目标合约中包含了**`require`**或**`assert`**断言，导致函数执行中止。
    - 目标合约消耗了过多的Gas，超过了当前调用的Gas限制。
2. 重入攻击：如果目标合约是一个可攻击的合约，并且它允许在调用期间重新进入（re-entrancy），则调用者可能会受到攻击。攻击者可能会在目标合约的调用过程中重新调用**`call`**函数，从而导致意外或未经授权的操作。
3. 目标地址不存在或不是合约地址：如果调用的目标地址不存在或不是一个有效的合约地址，**`call`**函数会失败。
4. Gas不足：如果调用者没有提供足够的Gas来执行目标合约，**`call`**函数会失败。这可能发生在目标合约执行过程中需要大量Gas的情况下。
5. 没有实现fallback函数：如果目标合约没有实现**`fallback`**函数，**`call`**函数会失败。**`fallback`**函数是在合约接收以太币的情况下默认被调用的函数。

### 攻击实例

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.13;

contract Attack {
    KingOfEther kingOfEther;

    constructor(KingOfEther _kingOfEther) {
        kingOfEther = KingOfEther(_kingOfEther);
    }

    function attack() public payable {
        kingOfEther.claimThrone{value: msg.value}();
    }
}
```

这是一个简单的攻击合约，当这个Attack这个合约成为king之后，由于该合约没有payable和fallback()所以以太坊不能向这个合约转账，就会使得上面的断言失败。

## 如何预防以太坊中的拒绝服务攻击

防范以太坊中的DOS攻击需要综合多种措施，包括但不限于：

1. 限制智能合约的复杂性和执行时间，确保合约不会无限循环或执行昂贵操作，避免Gas Exhaustion攻击。
2. 加强对智能合约的审计，确保没有存在漏洞或可滥用的功能。
3. 使用合理的Gas价格和Gas限制，防止大量低价值交易对网络造成负担。
4. 提高以太坊网络的扩展性和吞吐量，以减轻网络拥塞的影响。
5. 在智能合约中避免使用不安全的外部调用，防止合约阻塞攻击。
6. 监控网络活动，及时发现和应对潜在的DOS攻击行为。
7. 在节点上实施适当的防火墙和流量过滤，限制异常请求和连接。
