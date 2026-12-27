---
title: "以太坊签名中的 r、s、v"
status: "published"
publishedAt: "2023-10-07T12:00:00+08:00"
summary: "用一段消息串起签名与验证，认识签名结果的三个组成部分。"
category: "区块链与 Web3"
tags: ["以太坊", "智能合约", "数字签名", "密码学"]
---

![文章封面](./images/photo-a9a65312c723.webp)

## 一、签名

实施签名需要两个部分：待签名的数据+实施签名的账户。签名过程可以使用web3.eth.sign()来实现，具体代码为：

```solidity
let msg = web3.sha3('today is 20171026')
let signature = web3.eth.sign(address, msg)
```

这里我们使用address账户对信息'today is 20171026'进行了签名。返回值signature为

```solidity
0x125a275046b65a96f11fdb7cd1072054e67526a76f54b1622fde4e4592d6fe2d5bf664ace77da52c6f94f08a56077e5d7a80048f70c38a92169205df3c9c43ea1b
```

该返回值总共132字节（去掉前面的'0x'的话是130字节）。因为以太坊采用的ECDSA签名算法，根据[ECDSA: (v, r, s), what is v?](https://link.zhihu.com/?target=https%3A//bitcoin.stackexchange.com/questions/38351/ecdsa-v-r-s-what-is-v)的介绍， 返回值可以分为三个部分：r, s, v。其中前0~66个字节为r， 66~130之间的字节为s， 130~132的字节为v。代码实现如下：

```solidity
let r = signature.slice(0, 66)
let s = '0x' + signature.slice(66, 130)
let v = '0x' + signature.slice(130, 132)
v = web3.toDecimal(v)
```

接下来我们可以将它打印出来，在接下来验证签名的部分会用到。该部分完整的代码如下：

## 二、验证

签名完成了，我们如何验证某些签名后的数据是哪个账户签名的呢？在web3.js 发布1.0版本以前，验证签名只能通过智能合约的ecrecover函数来实现。新版的web3.js提供了web3.eth.accounts.recover函数用于验证签名。这里我们仍然使用传统的智能合约ecrecover方式。

ecrecover接收数据的哈希值以及r/s/v等参数作为输入，返回实施该签名的账户地址。因此我们只需要通过合约拿到实施签名的地址，和我们真正的地址进行对比，如果地址一致，就说明验证通过了。

智能合约代码如下：

```solidity
pragma solidity ^0.4.15;

contract Auth {
    function verify( bytes32 hash, uint8 v, bytes32 r, bytes32 s) constant returns(address retAddr) {
      bytes memory prefix = "\x19Ethereum Signed Message:\n32";
      bytes32 prefixedHash = sha3(prefix, hash);
      return ecrecover(prefixedHash, v, r, s);
    }
}
```

将该智能合约部署到私有链上，拿到合约的地址以及abi，用于接下来和合约进行交互的代码。

```solidity
const contract=web3.eth.contract(abi).at('0x2e2A4cD2869862492C744307310847466c008257');
console.log(contract.verify(msg, v, r, s));
console.log(address)
```

本地执行结果为：

```solidity
liangpeili@liang-desktop$ node sign.js
0xe0803904cbfce8e07745e1b404de43ce6f1e43bc
0xe0803904cbfce8e07745e1b404de43ce6f1e43bc
```

可以看到实施签名的地址和验证后返回的地址一致，签名通过验证。

```solidity
本部分完整代码如下：
```

```solidity
const Web3 = require('web3');
const abi = require('./Auth-abi.json');

const ethereumUri = 'http://localhost:8545';
const web3 = new Web3(new Web3.providers.HttpProvider(ethereumUri));

const address = web3.eth.accounts[0];

web3.personal.unlockAccount(address, 'password')

let msg = web3.sha3('today is 20171026')
let signature = web3.eth.sign(address, msg)

let r = signature.slice(0, 66)
let s = '0x' + signature.slice(66, 130)
let v = '0x' + signature.slice(130, 132)
v = web3.toDecimal(v)

// console.log('r', r)
// console.log('s', s)
// console.log('v', v)
// console.log(msg)

const contract=web3.eth.contract(abi).at('0x2e2A4cD2869862492C744307310847466c008257');

console.log(contract.verify(msg, v, r, s));
console.log(address)
```

可以看到，在以太坊中完成对数据的签名和验证还是比较简单的。并且账户不仅可以对交易进行签名，还可以对任意数据进行签名并验证。
