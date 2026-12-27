---
title: "Ethernaut 15 · Naught Coin"
status: "published"
publishedAt: "2021-07-02T12:00:00+08:00"
summary: "回到 ERC-20 标准，比较授权和转账的语义。"
category: "Ethernaut"
seriesOrder: 15
tags: ["Ethernaut", "合约安全", "ERC-20", "代币授权"]
---

![文章封面](./images/photo-4b0e68d7d1b2.webp)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import 'openzeppelin-contracts-08/token/ERC20/ERC20.sol';

 contract NaughtCoin is ERC20 {

  // string public constant name = 'NaughtCoin';
  // string public constant symbol = '0x0';
  // uint public constant decimals = 18;
  uint public timeLock = block.timestamp + 10 * 365 days;
  uint256 public INITIAL_SUPPLY;
  address public player;

  constructor(address _player)
  ERC20('NaughtCoin', '0x0') {
    player = _player;
    INITIAL_SUPPLY = 1000000 * (10**uint256(decimals()));
    // _totalSupply = INITIAL_SUPPLY;
    // _balances[player] = INITIAL_SUPPLY;
    _mint(player, INITIAL_SUPPLY);
    emit Transfer(address(0), player, INITIAL_SUPPLY);
  }

  function transfer(address _to, uint256 _value) override public lockTokens returns(bool) {
    super.transfer(_to, _value);
  }

  // Prevent the initial owner from transferring tokens until the timelock has passed
  modifier lockTokens() {
    if (msg.sender == player) {
      require(block.timestamp > timeLock);
      _;
    } else {
     _;
    }
  }
}
```

这个题考察我们对ERC20的了解，[ERC 20 - OpenZeppelin Docs](https://docs.openzeppelin.com/contracts/4.x/api/token/erc20)

ERC20里面有两个转账函数 transfer 和 transferForm这个题重写了transfer 需要我们等到10年后才能转账所以我们直接使用transferFrom进行转账就好，

`transferFrom(address from, address to, uint256 amount) → bool`external

Moves tokens from to using the allowance mechanism. is then deducted from the caller’s allowance.`amountfromtoamount`

Returns a boolean value indicating whether the operation succeeded.

Emits a [`transfer`](https://docs.openzeppelin.com/contracts/4.x/api/token/erc20#IERC20-transfer-address-uint256-) event.

`Transfer(address indexed from, address indexed to, uint256 value)`event

Emitted when tokens are moved from one account () to another ().`valuefromto`

Note that may be zero.`value`

`Approval(address indexed owner, address indexed spender, uint256 value)`event

Emitted when the allowance of a for an is set by a call to [`approve`](https://docs.openzeppelin.com/contracts/4.x/api/token/erc20#IERC20-approve-address-uint256-). is the new allowance.`spenderownervalue`

根据以上信息，transferFrom使用限额机制，要设定一个限额，所以，我们先调用approval给我们自己的账号设定一个限额这个额度因该为amount，然后再调用fransferFrom函数向我们的账户转账

操作过程如下

![Ethernaut 15 · Naught Coin · 图 1](./images/figure-01.png)

直接成功
