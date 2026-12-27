---
title: "ethers.js v6 的 utils 去哪了？"
status: "published"
publishedAt: "2023-09-21T12:00:00+08:00"
summary: "升级后遇到方法找不到的问题，改完又报 invalid BytesLike value，最后追到了数据格式。"
category: "合约开发"
tags: ["以太坊", "JavaScript", "ethers.js", "数据编码"]
---

![文章封面](./images/photo-50551ef23da9.webp)

> 文章来源说明 [https://docs.ethers.org/v6/api](https://docs.ethers.org/v6/api)

今天遇到个问题，弄了好久，

```solidity
ethers.keccak256('0x1')
```

1. 为什么不用ether.utils.kecccak256();
2. 报错TypeError: invalid BytesLike value (argument="data", value="0x1", code=INVALID_ARGUMENT, version=6.7.1)

看该方法的v6官方文档

**keccak256**(*data: [BytesLike](https://docs.ethers.org/v6/api/utils/#BytesLike)*)⇒ *DataHexstring*

Compute the cryptographic KECCAK256 hash of data.

The data **must** be a data representation, to compute the hash of UTF-8 data use the [**id**](https://docs.ethers.org/v6/api/hashing/#id) function.

keccak256("0x")
*// '0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470'*keccak256("0x1337")
*// '0x2636a8beb2c41b8ccafa9a55a5a5e333892a83b491df3a67d2768946a9f9c6dc'*keccak256(new Uint8Array([ 0x13, 0x37 ]))
*// '0x2636a8beb2c41b8ccafa9a55a5a5e333892a83b491df3a67d2768946a9f9c6dc'*// Strings are assumed to be DataHexString, otherwise it will
// throw. To hash UTF-8 data, see the note above.
keccak256("Hello World")
*// Error("invalid BytesLike value", {//   code: "INVALID_ARGUMENT"//   argument: "data"//   value: "Hello World"// })*

而V5是

*ethers*.*utils*.**keccak256**( *aBytesLike* ) ⇒ *string< [DataHexString](https://docs.ethers.org/v5/api/utils/bytes/#DataHexString)< 32 > >*

[source](https://github.com/ethers-io/ethers.js/blob/master/packages/keccak256/src.ts/index.ts#L7)

Returns the [KECCAK256](https://en.wikipedia.org/wiki/SHA-3) digest *aBytesLike*.

而V4

***utils* . keccak256 ( hexStringOrArrayish )   *=>*   *hex***

Compute the keccak256 cryptographic hash of a value, returned as a hex string. (Note: often Ethereum documentation refers to this, **incorrectly**, as SHA3)

V5和V6接受的参数都是BytesLike 而V4接受的参数为**hexStringOrArrayish**

我们看下ByteLike

**BytesLike**⇒ [*DataHexString](https://docs.ethers.org/v6/api/utils/#DataHexString) | Uint8Array*

An object that can be used to represent binary data.

再看下DataHexString

A [**HexString**](https://docs.ethers.org/v6/api/utils/#HexString) whose length is even, which ensures it is a valid representation of binary data.是一个长度为偶数的HexString

我认为此处的设计是为了增加与智能合约中的数据类型的匹配性
