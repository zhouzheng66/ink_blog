---
title: "ERC-1967 代理存储槽"
status: "published"
publishedAt: "2024-01-20T12:00:00+08:00"
summary: "从代理的存储布局与选择器冲突入手，理解可升级合约需要处理的问题。"
category: "合约开发"
tags: ["以太坊", "合约代理", "存储布局", "ERC-1967"]
---

![文章封面](./images/photo-25f1f72a370a.webp)

> [文章来源说明](https://eips.ethereum.org/EIPS/eip-1967)

该片文章可作为学习uups可升级合约的先导片

## 抽象

委托**代理合约**被广泛用于可升级性和节省 gas。这些代理依赖于使用 调用的逻辑约定（也称为实现**约定**或主副本）。这允许代理在将代码委托给逻辑协定时保持持久状态（存储和平衡）。`delegatecall`

为了避免代理和逻辑合约之间的存储使用冲突，逻辑合约的地址通常保存在特定的存储槽中（例如在 OpenZeppelin 合约中），保证编译器永远不会分配。该 EIP 提出了一组标准插槽来存储代理信息。这允许区块浏览器等客户端正确地提取此信息并将其显示给最终用户，并允许逻辑合约选择性地对其进行操作。`0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc`

## 赋予动机

委派代理被广泛使用，作为支持升级和降低部署 gas 成本的一种手段。这些代理的示例可以在 OpenZeppelin Contracts、Gnosis、AragonOS、Melonport、Limechain、WindingTree、Decentraland 等中找到。

但是，由于缺乏用于获取代理逻辑地址的通用接口，因此无法构建基于此信息执行操作的通用工具。

一个典型的例子是区块浏览器。在这里，最终用户希望与底层逻辑合约进行交互，而不是与代理本身进行交互。通过一种从代理检索逻辑合约地址的通用方法，区块浏览器可以显示逻辑合约的 ABI，而不是代理的 ABI。资源管理器在可分辨槽中检查合约的存储，以确定它是否确实是代理，在这种情况下，它会同时显示有关代理和逻辑合约的信息。举个例子，这是在Etherscan上显示的方式：`0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`

![ERC-1967 代理存储槽 · 图 1](./images/figure-01.png)

另一个例子是逻辑合约，它明确地根据它们被代理的事实采取行动。这允许他们潜在地触发代码更新作为其逻辑的一部分。通用存储槽允许这些用例，而与所使用的特定代理实现无关。

## erc1967

普通的代理合约有两个缺点：

1. 每个代理、逻辑合约都要包含一个implement address。这是为了插槽位置一致，delegatecall的时候修改可以同步到代理合约。
2. selector clash。同一个合约里，如果selector clash了，编译会报错，但是如果代理合约和逻辑合约的selector clash了，就会造成一些意想不到的错误。

ERC1967解决了第一个问题，正常的Proxy合约如下所示：

```solidity
contract Proxy {
    address **public** implementation;

    constructor(address implementation_){
        implementation **=** implementation_;
    }
}
```

ERC1976定义了特殊的slot来存储逻辑合约地址，这个slot是constant类型的，不占据storage存储空间。

```solidity
bytes32 internal constant _IMPLEMENTATION_SLOT **=** 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
*// 设置implementation合约的function如下*
**function** _setImplementation(address newImplementation) **private** {
    require(Address.isContract(newImplementation), "ERC1967: new implementation is not a contract");
    StorageSlot.getAddressSlot(_IMPLEMENTATION_SLOT).value **=** newImplementation;
}
```

### Transparent合约

因为设置逻辑合约地址的function只有owner才能调用，如果这个function和逻辑合约的function不能冲突，一个自然的想法是所有非owner的地址调用都转发到逻辑合约去处理，这样就避免了冲突。

```solidity
    modifier ifAdmin() {
        **if** (msg.sender **==** _getAdmin()) {
            _;
        } **else** {
            _fallback();
        }
    }

    *// 所有admin才可以真正调用_changeAdmin*
    **function** changeAdmin(address newAdmin) external virtual ifAdmin {
        _changeAdmin(newAdmin);
    }
```

### UUPS

另一个避免selector clash的方案是把所有function都放置到逻辑合约内部，这样大大降低了代理合约的功能性，但是逻辑合约多了一些控制function。
