---
title: "Uniswap V2 源码阅读笔记"
status: "published"
publishedAt: "2023-12-01T12:00:00+08:00"
summary: "用 Foundry 搭建实验环境，从交易池的流动性操作读到工厂合约。"
category: "DeFi 与交易"
tags: ["DeFi", "源码阅读", "Foundry", "Uniswap"]
---

![文章封面](./images/photo-830d32720f5f.webp)

## 我们先搭建一下测试框架 foundry

可以查看我的blog中的

也可以直接查看官方文档[foundry](https://learnblockchain.cn/docs/foundry/i18n/zh/getting-started/installation.html)

## 简单介绍一下

Uniswap主要分为两个部分 Uniswap core 和Uniswap periphery 外围合约是为了能更好的调用核心合约。我们主要调用的是UniswapV2Router02.sol

## 讲一下核心概念

// TODO

## UniswapV2Pair

核心合约之一，交易对，在V2中一个交易对创建一个池子

### 我们先来实现新建流动性

```jsx
function mint() public {
        (uint112 _reserve0, uint112 _reserve1, ) = getReserves();
        uint256 balance0 = IERC20(token0).balanceOf(address(this));
        uint256 balance1 = IERC20(token1).balanceOf(address(this));
        uint256 amount0 = balance0 - _reserve0;
        uint256 amount1 = balance1 - _reserve1;
        uint256 liquidity;
        if (totalSupply == 0) {
            liquidity = Math.sqrt(amount0 * amount1) - MINIMUM_LIQUIDITY;
            _mint(address(0), MINIMUM_LIQUIDITY);
        } else {
            liquidity = Math.min(
                (totalSupply * amount0) / reserve0,
                (totalSupply * amount1) / reserve1
            );
        }

        if (liquidity <= 0) revert InsufficientLiquidityMinted();

        _mint(msg.sender, liquidity);
    }

    function getReserves()
        public
        view
        returns (uint112 _reserve0, uint112 _reserve1, uint32)
    {
        return (reserve0, reserve1, 0);
    }

    function _update(uint256 balance0, uint256 banalce1) internal {
        reserve0 = uint112(balance0);
        reserve1 = uint112(banalce1);
        emit Sync(reserve0, reserve1);
    }
```

详细解释下这几行代码，核心在于mint方法（至于为什么不叫addLiquirty因为这是一个比较底层的方法），关键在于这两行if (totalSupply == 0) {
            liquidity = Math.sqrt(amount0 * amount1) - MINIMUM_LIQUIDITY;
            _mint(address(0), MINIMUM_LIQUIDITY);
        } else {
            liquidity = Math.min(
                (totalSupply * amount0) / reserve0,
                (totalSupply * amount1) / reserve1
            );
        }

流动性是按照比例增加的，如果初始流动性为0，那么就给最开始添加最小流动性

### 再来实现删除流动性

```jsx
function burn(
        address to
    ) public returns (uint256 amount0, uint256 amount1) {
        uint256 balance0 = IERC20(token0).balanceOf(address(this));
        uint256 balance1 = IERC20(token1).balanceOf(address(this));

        uint256 liquidity = balanceOf[address(this)];

        amount0 = (liquidity * balance0) / totalSupply;
        amount1 = (liquidity * balance1) / totalSupply;

        _burn(address(this), liquidity);
        // IERC20(token0).transfer(to, amount0);
        _safeTransfer(token0, to, amount0);
        _safeTransfer(token1, to, amount1);

        balance0 = IERC20(token0).balanceOf(address(this));
        balance1 = IERC20(token1).balanceOf(address(this));
        _update(balance0, balance1);
        emit Burn(msg.sender, amount0, amount1);
    }
function _safeTransfer(
        address token_,
        address to_,
        uint256 amount_
    ) private {
        (bool success, bytes memory data) = token_.call(
            abi.encodeWithSignature("transfer(address,uint256)", to_, amount_)
        );
        if (!success || (data.length != 0 && !abi.decode(data, (bool)))) {
            revert TransferFailed();
        }
    }
```

这段代码的主要目标是删除流动性。这是通过调用`burn`函数来实现的，该函数将流动性标记转换为对应的代币。这个过程中，`_safeTransfer`函数用于安全地将代币转移到指定的地址。流动性的删除是按比例进行的，即根据流动性标记在总供应中的比例来确定可以赎回的代币数量。

### 实现两种token的兑换

```jsx
function swap(
        uint256 amount0Out,
        uint256 amount1Out,
        address to
    ) external payable {
        if (amount0Out == 0 && amount1Out == 0)
            revert InsufficientOutputAmount();
        (uint112 _reserve0, uint112 _reserve1, ) = getReserves();
        if (amount0Out > _reserve0 || amount1Out > _reserve1)
            revert InsufficientLiquidity();

        uint256 balance0 = IERC20(token0).balanceOf(address(this));
        uint256 balance1 = IERC20(token1).balanceOf(address(this));

        if (balance0 * balance1 < uint256(amount0Out) * uint256(amount1Out))
            revert Invildlidk();

        if (amount0Out > 0) _safeTransfer(token0, to, amount0Out);
        if (amount1Out > 0) _safeTransfer(token1, to, amount1Out);

        emit Swap(msg.sender, amount0Out, amount1Out, to);
    }
```

这也是UniswapV2的核心函数 实现了两种代币的互换，关键的理解在于

if (balance0 * balance1 < uint256(amount0Out) * uint256(amount1Out))
            revert Invildlidk();

这行代码，

### 加一个防止重入攻击的重入锁

```jsx
uint unlocked = 1;
modifier lock() {
        require(unlocked == 1, "UniswapV2: LOCKED");
        unlocked = 0;
        _;
        unlocked = 1;
    }
```

这个不用多说，我博客中已经写过重入攻击的危害

直到现在，我们的Pair合约已经完成的差不多了

## 添加一个价格预言机

什么是预言机？[https://zhuanlan.zhihu.com/p/470629683](https://zhuanlan.zhihu.com/p/470629683)

实现有三部分 首先加一个浮点数的乘法的库

```jsx
// SPDX-License-Identifier: AGPL-3.0-only
pragma solidity ^0.8.19;

library UQ112x112 {
    uint224 constant Q112 = 2 ** 112;

    function encode(uint112 y) internal pure returns (uint224 z) {
        z = uint224(y) * Q112;
    }

    function uqdiv(uint224 x, uint112 y) internal pure returns (uint224 z) {
        z = x / uint224(y);
    }
}
```

然后加两个参数和跟新_updata方法

```jsx
uint32 private blockTimestampLast;

    uint256 public price0CumulativeLast;
    uint256 public price1CumulativeLast;
function _update(
        uint256 balance0,
        uint256 balance1,
        uint112 reserve0_,
        uint112 reserve1_
    ) internal {
        if (balance0 > type(uint112).max || balance1 > type(uint112).max) {
            revert BalanceOverflow();
        }
        unchecked {
            uint32 timeElapsed = uint32(block.timestamp) - blockTimestampLast;
            if (timeElapsed > 0 && reserve0_ > 0 && reserve1_ > 0) {
                price0CumulativeLast +=
                    uint256(UQ112x112.encode(reserve1_).uqdiv(reserve0_)) *
                    timeElapsed;
                price1CumulativeLast +=
                    uint256(UQ112x112.encode(reserve0_).uqdiv(reserve1_)) *
                    timeElapsed;
            }
        }
        reserve0 = uint112(balance0);
        reserve1 = uint112(balance1);
        blockTimestampLast = uint32(block.timestamp);
        emit Sync(reserve0, reserve1);
    }
```

就实现了价格预言机

// TODO

到现在我们的pair合约就算完成了（但是没有收取手续费）

## 实现工厂合约UniswapV2Factory.sol

功能主要是用来管理以经注册过的pair合约

## 创建池子

```jsx
// SPDX-License-Identifier: AGPL-3.0-only

import "./MyUniswapv2Pair.sol";
import "./interfaces/IUniswapv2Pair.sol";

contract MyUniswapV2Factory {
    error IdenticalAddress();
    error PairExists();
    error ZeroAddress();

    event PairCreated(
        address indexed token0,
        address indexed token1,
        address pair,
        uint256
    );
    mapping(address => mapping(address => address)) public pairs;
    address[] public allPairs;

    function createPair(
        address tokenA,
        address tokenB
    ) external returns (address pair) {
        if (tokenA == tokenB) revert IdenticalAddress();
        (address token0, address token1) = tokenA < tokenB
            ? (tokenA, tokenB)
            : (tokenB, tokenA);
        if (token0 == address(0)) revert ZeroAddress();

        if (pairs[token0][token1] != address(0)) revert PairExists();
        bytes memory bytecode = type(MyUniswapv2Pair).creationCode;
        bytes32 salt = keccak256(abi.encodePacked(token0, token1));
        assembly {
            pair := create2(0, add(bytecode, 32), mload(bytecode), salt)
        }
        IUniswapv2Pair(pair).initialize(token0, token1);
        pairs[token0][token1] = pair;
        pairs[token1][token0] = pair;

        allPairs.push(pair);

        emit PairCreated(token0, token1, pair, allPairs.length);
    }
}
```

我们用create2（[EIP1014定义的Create2](https://eips.ethereum.org/EIPS/eip-1014)）来计算出pair合约地址，然后将地址加入到交易池数组中

## 写路由合约(Uniswapv2Router2.sol)

大多数用户的入口
