---
title: "Ethernaut 17 · Recovery"
status: "published"
publishedAt: "2023-02-22T12:00:00+08:00"
summary: "用一道题回顾合约地址的计算方式。"
category: "Ethernaut"
seriesOrder: 17
tags: ["Ethernaut", "合约安全", "合约地址", "合约部署"]
---

![文章封面](./images/photo-4188a90d961d.webp)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Recovery {

  //generate tokens
  function generateToken(string memory _name, uint256 _initialSupply) public {
    new SimpleToken(_name, msg.sender, _initialSupply);

  }
}

contract SimpleToken {

  string public name;
  mapping (address => uint) public balances;

  // constructor
  constructor(string memory _name, address _creator, uint256 _initialSupply) {
    name = _name;
    balances[_creator] = _initialSupply;
  }

  // collect ether in return for tokens
  receive() external payable {
    balances[msg.sender] = msg.value * 10;
  }

  // allow transfers of tokens
  function transfer(address _to, uint _amount) public {
    require(balances[msg.sender] >= _amount);
    balances[msg.sender] = balances[msg.sender] - _amount;
    balances[_to] = _amount;
  }

  // clean up after ourselves
  function destroy(address payable _to) public {
    selfdestruct(_to);
  }
}
```

这个题这里需要我们找到新创建这个合约（SimpleToken）的地址，然后部署出来调用destory函数，转账到自己的账户，有两个方法，

法一，区块链浏览器直接查找，生成新实例后，先创建了自己(recover)然后这个又new 了一个SimpleToken，所以我们可以在区块链浏览器中查找这个实例地址

![Ethernaut 17 · Recovery · 图 1](./images/figure-01.png)

这就是查找出来的结果，有两个合约创建交易第一笔交易（最下面那个）是创建自身合约，第二个合约创建交易就是创建simple Token的交易，我们就找到了丢失的合约地址，然后通过这个地址在remix上部署合约，将我们自己的地址传入，调用destory（）就能通过这个题

![Ethernaut 17 · Recovery · 图 2](./images/figure-02.png)

法二：计算，
通过我们计算由位于 的现有合约创建*的新*
合约的地址。假设这是从这个地址创建的第一次合约，所以随机数（交易计数）应该是1。（因为0永远是创建自身合约）

合约地址是确定性计算的。摘自黄皮书：

新帐户的地址定义为仅包含发送方和帐户随机数的结构的 RLP 编码的 Keccak 哈希的最右侧 160 位。因此，我们定义了新帐户的结果地址

表示此函数的一种更简单的方法是：

```
address = rightmost_20_bytes(keccak(RLP(sender address, nonce)))
```

```solidity
contract a{
	function test() public returns(address){
		address lost = address (uint160(uint256(keccak256(abi.encodePacked(bytes1(0x01)
```

//先留以下，以后再看
