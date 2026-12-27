---
title: "ERC-1155 多代币标准"
status: "published"
publishedAt: "2024-01-04T12:00:00+08:00"
summary: "以游戏装备为例，理解为什么要在一个合约里管理多种资产。"
category: "合约开发"
tags: ["以太坊", "ERC", "ERC-1155", "NFT"]
---

![文章封面](./images/photo-038e9e2cb4be.webp)

> [40. ERC1155 | WTF Academy](https://www.wtf.academy/solidity-application/ERC1155)

不论是**`ERC20`**还是**`ERC721`**标准，每个合约都对应一个独立的代币。假设我们要在以太坊上打造一个类似《魔兽世界》的大型游戏，这需要我们对每个装备都部署一个合约。上千种装备就要部署和管理上千个合约，这非常麻烦。因此，[**以太坊EIP1155**](https://eips.ethereum.org/EIPS/eip-1155)提出了一个多代币标准**`ERC1155`**，允许一个合约包含多个同质化和非同质化代币。**`ERC1155`**在GameFi应用最多，Decentraland、Sandbox等知名链游都使用它。

简单来说，**`ERC1155`**与之前介绍的非同质化代币标准[**ERC721**](https://github.com/AmazingAng/WTFSolidity/tree/main/34_ERC721)类似：在**`ERC721`**中，每个代币都有一个**`tokenId`**作为唯一标识，每个**`tokenId`**只对应一个代币；而在**`ERC1155`**中，每一种代币都有一个**`id`**作为唯一标识，每个**`id`**对应一种代币。这样，代币种类就可以非同质的在同一个合约里管理了，并且每种代币都有一个网址**`uri`**来存储它的元数据，类似**`ERC721`**的**`tokenURI`**。下面是**`ERC1155`**的元数据接口合约**`IERC1155MetadataURI`**：

```solidity
/**
 * @dev ERC1155的可选接口，加入了uri()函数查询元数据
 */
interface IERC1155MetadataURI is IERC1155 {
    /**
     * @dev 返回第`id`种类代币的URI
     */
    function uri(uint256 id) external view returns (string memory);
```

那么怎么区分`ERC1155`中的某类代币是同质化还是非同质化代币呢？其实很简单：如果某个`id`对应的代币总量为`1`，那么它就是非同质化代币，类似`ERC721`；如果某个`id`对应的代币总量大于`1`，那么他就是同质化代币，因为这些代币都分享同一个`id`，类似`ERC20`。

## interface
