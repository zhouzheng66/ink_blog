---
title: "CREATE 与 CREATE2 如何确定合约地址？"
status: "published"
publishedAt: "2023-04-02T12:00:00+08:00"
summary: "先推算合约地址，再把结果与实际部署事件对照，比较两种创建方式的区别。"
category: "合约开发"
tags: ["以太坊", "EVM", "CREATE2", "合约部署"]
---

![文章封面](./images/photo-7263c37f90a0.webp)

address是20位的16进制数（20字节），一共是160位

## CREATE

### 原理

如果利用外部账户或者使用 CREATE 操作码的合约账户创建一个合约，那么很容易就能确定被创建合约的地址。每个账户都有一个与之关联的 nonce：对外部账户而言，每发送一个交易，nonce 就会随之 +1；对合约账户而言，每创建一个合约，nonce 就会随之 +1。新合约的地址由创建合约交易的发送者账户地址及其 nonce 值计算得到，其具体公式如下：

`keccak256(rlp.encode(address, nonce))[12:]` (取后面的12到31位)

address是deploying address

Token token = new Token()时，背后使用的操作码就是create

#### 实操

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Recovery {
    SimpleToken public  sim;
    address public  target;

  //generate tokens
  function generateToken() public {
    sim = new SimpleToken();
    target = sim.getAddress();

  }
  function getDepolyAddress() public view returns(address){
      return target;
  }
}

contract SimpleToken {
    constructor() public {

    }
    function getAddress() public  returns(address){
        return address(this);
    }

    fallback() external {}

}

contract create{
    address public target;
    function getAddress(address _address,bytes1 _bytes1) public returns(address){
         target = address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xd6),bytes1(0x94),_address,_bytes1)))));
        return target;
    }
}
```

这是我写的一个测试代码，可以看到，Recovery 合约创建创建了一个SimpleToken合约，我们先部署Recover合约，然后调用generateToken方法创建一个SimpleToken合约

![CREATE 与 CREATE2 如何确定合约地址？ · 图 1](./images/figure-01.png)

![CREATE 与 CREATE2 如何确定合约地址？ · 图 2](./images/figure-02.png)

部署的Recover合约地址为：0x9ee8315100dAF66927bD175aCBf54970010d3531

部署出的simpleToken合约地址为0xc9b1b479B8aDBF6039cC8386769AF9Bfe0fDb21b

然后我们通过create合约计算一下这个地址，部署并调用Address方法，传入的参数为Recover合约的地址和nonce（这里为0x01，因为这个这个Recover合约创建的第一个合约），可以看到计算出的合约地址和上面相同。

![CREATE 与 CREATE2 如何确定合约地址？ · 图 3](./images/figure-03.png)

我们在尝试下用js代码写

```jsx
const Web3  = require("web3");
const web3 = new Web3("HTTP://127.0.0.1:7545");
const rlp = require("rlp")
const keccak = require("keccak")

var nonce = 0x01
var sender = "0x9ee8315100dAF66927bD175aCBf54970010d3531"

var rlp_encode = rlp.encode([sender,nonce])
var address_long = keccak("keccak256").update(rlp_encode).digest("hex")
var address = address_long.substring(24)
console.log(address);
```

运行结果为：

![CREATE 与 CREATE2 如何确定合约地址？ · 图 4](./images/figure-04.png)

和我们预测的也相同

有个问题，外部账户创建的合约地址我始终有这个方法计算不出来？

## CREATE2

### 原理

不同于原来的 CREATE 操作码，在合约地址的计算方法上，CREATE2 不再依赖于账户的 nonce，而是对以下参数进行哈希计算，得出新的地址：

- 合约创建者的地址（`address`)
- 作为参数的混淆值（`salt`）
- 合约创建代码 (`init_code`)

具体的计算公式如下：

`keccak256(0xff ++ address ++ salt ++ keccak256(init_code))[12:]`

address 是deploy address

init_code是被部署合约的字节码

一个需要注意的重要细节是，计算合约地址所需的最后一个参数并非合约代码，而是其创建代码。该代码是用来创建合约的，合约创建完成后将返回运行时字节码。

这意味着，如果我们控制了合约的创建代码并使其保持不变，然后控制合约构造函数返回的运行时字节码，那么我们很容易就能做到在同一个地址上，反复部署完全不同的合约。事实上 `CREATE2` 这种让合约在部署后可以被重新更改的特性存在着潜在的安全问题.

create2(v,p,n,s)

v: 以wei为单位发送的ether,发送给要创建的合约.

p,n: 要创建的合约字节码的开始和结束内存地址.

s: salt,随机数.

### 实操

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8;

contract Factory{
     event Deployed(address addr,uint256 salt);
     // 得到将要部署的合约的bytecode
     function getBytecode(address _owner,uint _foo) public pure returns(bytes memory){
         bytes memory bytecode= type(TestContract).creationCode;
         return abi.encodePacked(bytecode,abi.encode(_owner,_foo));
     }
     // 2.计算合约的地址
     // keccak256(0xff + sender.Address + salt + keccak256(getBytecode))
     // 得到最后20bytes
     function getAddress(bytes memory bytecode,uint _salt) public view returns(address){
         bytes32 hash = keccak256(
             abi.encodePacked(
                 bytes1(0xff),
                 address(this),
                 _salt,
                 keccak256(bytecode)
             )
         );
         return address(uint160(uint256(hash)));
     }
     // 3 部署合约
     function deploy(bytes memory bytecode,uint _salt) public payable{
         address addr;
         /*
          how to call create
          create2(v,p,n,s)
          v amount of eth to send
          p pointer to start of code in memory
          n size of code
          s salt
         */
         assembly {
          addr := create2(
              // weisent with current call
             callvalue(),
             add(bytecode,0x20),
             mload(bytecode),
             _salt
          )
         }
         emit Deployed(addr,_salt);
     }
}
contract TestContract{
    address public owner;
    uint public foo;

    constructor(address _owner,uint _foo) payable{
        owner =_owner;
        foo= _foo;
    }
    function getBalance() public view returns(uint){
        return address(this).balance;
    }
}
```

在remix部署，先调用getBytecode得到bytecode，然后通过bytecode与_salt随机得到地址

![CREATE 与 CREATE2 如何确定合约地址？ · 图 5](./images/figure-05.png)

最后调用deploy方法，触发Deploy事件，可以看到两者的地址一致

![CREATE 与 CREATE2 如何确定合约地址？ · 图 6](./images/figure-06.png)

### 使用create2解决Capture the flag

解决如下[挑战](https://capturetheether.com/challenges/accounts/fuzzy-identity/?ref=hackernoon.com)
