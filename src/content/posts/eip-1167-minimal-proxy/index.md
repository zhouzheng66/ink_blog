---
title: "EIP-1167 最小代理"
status: "published"
publishedAt: "2024-02-13T12:00:00+08:00"
summary: "从克隆合约读到字节码，理解部署时为什么需要初始化代码。"
category: "合约开发"
tags: ["EVM", "合约代理", "字节码", "EIP-1167"]
---

![文章封面](./images/photo-2fd02ab053e1.webp)

> [深入了解智能合约的最小代理“EIP-1167” | 登链社区 | 区块链技术社区 (learnblockchain.cn)](https://learnblockchain.cn/article/3400)

> [ERC-1167: Minimal Proxy Contract (ethereum.org)](https://eips.ethereum.org/EIPS/eip-1167)

> [EIP-1167: 代理合约 | 登链社区 | 区块链技术社区 (learnblockchain.cn)](https://learnblockchain.cn/article/2663)

最小代理标准早在2018年就正式发布了，这个标准的主要思想是尽可能便宜地部署基础合约的副本。让我进一步展开:

最好的例子是一个多重签名钱包。让我们假设用户创建了一个非常简单的多重签名钱包，它可以接收资金、发送资金和设置n个所有者的数量。当然，为了发送资金，用户需要达到一定的法定人数(n≥m)。一旦智能合约准备好了，有两种主要的方法可以让它准备好投入生产。第一个是部署合约，使所有用户直接交互，这意味着所有的资金将存储在该合约，为了跟踪谁拥有什么，需要创建一个映射（地址 => uint) 公共余额+ 一些修饰符。这种方法的问题在于，用户将所有内容集中在一个地方，最重要的是，用户打开了额外攻击向量的可能性。换句话说，用户使合约更加复杂了。我们不想这样做，我们想把安全作为我们的首要任务。想到的第二种方法是让用户部署合约，为了做到这一点，用户需要编译合约，将字节码放在前端，并让用户部署合约。这种方法的问题是效率非常低，而且gas价格昂贵。想象一下，如果合约变得太大太复杂，部署成本将非常高，再加上我们正在用大量存储轰炸链。解决这个问题的方法是实现最小代理标准。

最小代理所做的是创建一个廉价的克隆(我们称它为廉价，因为它的部署成本非常低)，它具有与实现合约完全相同的逻辑，但具有自己的存储状态。这是通过低级别的委托调用实现的。

![EIP-1167 最小代理 · 图 1](./images/figure-01.png)

合约将会非常简单，这里的目的是理解标准。

为此我们需要以下合约:

- 实现：这是我们的逻辑所在的地方，我们将其称为Implementation.sol。
- CloneFactory：这将是我们的工厂，我们将有一个clone() 函数，用户将触发该函数，工厂将输出代理的地址。工厂的名称将是CloneFactory.sol。
- 代理：与代理无关，代理将是CloneFactory.sol 中的clone() 函数的输出。可以有尽可能多的不同代理，这就是整个目的，以创建许多Implementation.sol的克隆。

这是它看起来的样子:

![EIP-1167 最小代理 · 图 2](./images/figure-02.png)

## 一个简单的示例

需要记住的一个非常重要的方面是，克隆不知道构造函数，因此我们使用initialize()函数“替换构造函数”，而不是使用构造函数来分配重要变量。我们只需要确保initialize()函数只被调用一次，这样人们就不能篡改合约，类似于构造函数的工作原理。为了做到这一点，我们通常使用openZeppelin的Initializabl。对于本例，我们不打算使用任何第三方合约，只是为了更清楚地说明。

让我们从Implementation.sol开始。合约唯一要做的就是拥有一个带有setter函数和修饰符的uint公共变量，限制只有所有者才能更改变量的访问权限。

```solidity
// SPDX-License-Identifier: UNLICENSED

pragma solidity >= 0.8.0 < 0.9.0;

contract Implementation {
    uint public x;
    bool public isBase;
    address public owner;

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can call this function");
        _;
    }

    constructor() {
        isBase = true;
    }
    /**
     *
     * @param _owner 初始化地址
     * @dev 初始化合约
     */
    function initialize(address _owner) external {
        require(isBase == false,"this is base contract,cannot be initialize");
        require(owner == address(0),"contract is already initialized");
        owner = _owner;
    }
    function setX(uint _newX) external onlyOwner {
        x = _newX;
    }

}
interface Implementations {
    function initialize(address _owner) external;
}
contract CloneFactory {
    address public implementation;
    mapping(address => address[]) public allClones;

    event Newclone(address _newClone, address _owner);

    constructor(address _implementation) {
        implementation = _implementation;
    }
    /**
     * @dev Deploy and returns the address of a clone that mimics tht behaviour of "implementation"
     * @param _implementation 实现地址
     * @return instance 克隆地址
     * 这个方法使用的汇编，永远不会revert
     */
    function clone (address _implementation) internal returns (address instance){
        assembly {
            let ptr := mload(0x40)
            mstore(ptr, 0x3d602d80600a3d3981f3363d3d373d3d3d363d73000000000000000000000000)
            mstore(add(ptr,0x14),shl(0x60,_implementation))
            mstore(add(ptr,0x28),0x5af43d82803e903d91602b57fd5bf30000000000000000000000000000000000)
            instance := create(0,ptr,0x37)

    }
    require(instance !=  address(0),"erc1167: create failed");
    }
    function _clone() external {
        address identicalChild = clone(implementation);
        allClones[msg.sender].push(identicalChild);
        Implementations(identicalChild).initialize(msg.sender);
        emit Newclone(identicalChild, msg.sender);
    }
    function returnClones(address _owner) external view returns (address[] memory) {
        return allClones[_owner];
    }

}
```

让我们来分析一下:

interface Implementation→initialize()是我们在Implementation.sol中需要的唯一函数。一旦创建了克隆合约，我们将立即调用它。

address public implementation→implementation .sol的地址。

mapping(address => address[]) public allClone →这只是一个跟踪所有已部署克隆的映射，第一个地址是 msg.sender 或克隆的所有者。

clon(address implementation)→这个函数来自Open Zeppelin。在较高的层次上，我们提供实现地址(implementation .sol)，它返回该地址的一个实例，换句话说，它返回一个完全相同的implementation .sol的克隆。

clone()→这是用户将要调用的函数。一旦有人调用这个函数，第一件事就是创建一个新的克隆并将它保存在地址 sameChild 下。这个地址将持有与Implementation.sol相同的逻辑，但有自己的存储状态。正如我们在clone()的第三行中看到的，我们正在调用initialize函数:

```tsx
import { ethers } from "hardhat";
import { Contract } from "ethers";
import { expect } from "chai";

describe("eip1167", async () => {
  let implementation, instance, factory: Contract;
  beforeEach(async () => {
    const contract = await ethers.getContractFactory("Implementation");
    implementation = await contract.deploy();
    console.log("implementation address:", await implementation.getAddress());
    const factoryContract = await ethers.getContractFactory("CloneFactory");
    factory = await factoryContract.deploy(await implementation.getAddress());
    console.log("factory address:", await factory.getAddress());
  });
  it("test clone", async () => {
    let [deploy, add1] = await ethers.getSigners();
    expect(await factory._clone()).to.be.emit;
    const cloneAddress = await factory.returnClones(deploy.address);
    console.log("clone address:", cloneAddress[0]);
    const cloneContract = await ethers.getContractAt(
      "Implementation",
      cloneAddress[0]
    );
    expect(await cloneContract.getAddress()).to.be.equal(cloneAddress[0]);

    await expect(cloneContract.initialize(deploy.address)).to.be.revertedWith(
      "contract is already initialized"
    );
    await expect(cloneContract.connect(add1).setX(100)).to.be.revertedWith(
      "Only owner can call this function"
    );
    await cloneContract.setX(100);
    expect(await cloneContract.x()).to.equal(100);
  });
});
```

## 让我们看一下汇编代码中那一串神奇数字的由来

EIP-1167标准的字节码如下：

363d3d373d3d3d363d73bebebebebebebebebebebebebebebebebebebebe5af43d82803e903d91602b57fd5bf3

其中`bebebebebebebebebebebebebebebebebebebebe`是目标合约的地址。

```solidity
0000    36  CALLDATASIZE		cSize
0001    3D  RETURNDATASIZE		cSize 0
0002    3D  RETURNDATASIZE		cSize 0 0
0003    37  CALLDATACOPY
0004    3D  RETURNDATASIZE		0
0005    3D  RETURNDATASIZE		0 0
0006    3D  RETURNDATASIZE		0 0 0
0007    36  CALLDATASIZE		0 0 0 cSize
0008    3D  RETURNDATASIZE		0 0 0 cSize 0
0009    73  PUSH20 0xbebebebebebebebebebebebebebebebebebebebe	0 0 0 cSize 0 addr
001E    5A  GAS					0 0 0 cSize 0 addr gas
001F    F4  DELEGATECALL		0 success
0020    3D  RETURNDATASIZE		0 success rSize
0021    82  DUP3				0 success rSize 0
0022    80  DUP1				0 success rSize 0 0
0023    3E  RETURNDATACOPY		0 success
0024    90  SWAP1				success 0
0025    3D  RETURNDATASIZE		success 0 rSize
0026    91  SWAP2				rSize 0 success
0027    60  PUSH1 0x2b			rSize 0 success 0x2b
0029    57  *JUMPI
002A    FD  *REVERT
002B    5B  JUMPDEST			rSize 0
002C    F3  *RETURN
=>
function proxy(address addr) {
	assembly{
		let cSize := calldatasize()
		calldatacopy(0,0,cSize) // 此时MEM[0:0+cSize] = input data,即把函数选择器连同参数一起存放在内存0x00位置处
		let gas := gas()
		let success := delegatecall(gas, addr, 0, cSize, 0, 0) //此时调用了addr地址处的代码，方法参数为我方合约内存MEM[0:0+cSize]
		returndatacopy(0,0,returndatasize()) //拷贝返回值到内存中MEM[0:rSize]
		if (success) {
			return(0, rSize) //将存放在内存中的返回值返回回去
		}
		revert(0, rSize)
	}
}
```

注意：为了尽可能减少gas成本，上述字节码依赖于EIP-211规范，即`returndatasize`在调用帧内的任何调用之前返回0。 `returndatasize`比`dup`*少用1 gas。

可以将`returndatasize`换成更好理解的`push1 0x00`,如下字节码实现相同功能，但更好理解

```solidity
calldatasize	 cSize
push1 0x00		cSize 0x00
push1 0x00		cSize 0x00 0x00
calldatacopy
push1 0x00		0x00
push1 0x00		0x00 0x00
calldatasize	0x00 0x00 cSize
push1 0x00		0x00 0x00 cSize 0x00
push20 addr		0x00 0x00 cSize 0x00 addr
gas				0x00 0x00 cSize 0x00 addr gas
delegatecall 	success
returndatasize	success rSize
push1 0x00		success rSize 0x00
push1 0x00		success rSize 0x00 0x00
returndatacopy	success
dup1			success success
push1 0xxx		success success 0xxx
jump1			success
push1 0x00		success 0x00
push1 0x00		success 0x00 0x00
revert
jumpdest		success
returndatasize	success rSize
push1 0x00		success rSize 0x00
return
```

### 缺点

虽然通过`delegatecall`的方式将外部对代理合约的调用全部转接到远程合约上，省去了部署一次合约的开销，但是它存在以下问题：

- 代理合约只拷贝了远程合约的runtime code，由于涉及初始化部分的代码在init code中，故代理合约无法拷贝远程合约的构造函数内的内容，需要一个额外的initialize 函数来初始化代理合约的状态值。
- `delegatecall`只能调用public 或者 external的方法，对于其internal 和 private 方法无法调用。所以代理合约相当于只拷贝了远程合约的公开的方法。

### 实际的应用

在该实际应用中，有两个比较典型的特征：

- `guard.initialize(this);`代理合约需调用initialize函数来初始化
- create函数中，存放在内存的代码段包含了初始化代码

```solidity
function createGuard(bytes32 implementation) private returns (Guard) {
    address impl = registry.implementations(implementation);
    require(impl != address(0x00));

    if (address(guard) != address(0x00)) {
        guard.cleanup();
    }

    guard = Guard(createClone(impl));
    guard.initialize(this);
    return guard;
}
function createClone(address target) internal returns (address result) {
    bytes20 targetBytes = bytes20(target);
    assembly {
        let clone := mload(0x40)
        mstore(clone, 0x3d602d80600a3d3981f3363d3d373d3d3d363d73000000000000000000000000)//32 bytes
        mstore(add(clone, 0x14), targetBytes) //20bytes
        mstore(add(clone, 0x28), 0x5af43d82803e903d91602b57fd5bf30000000000000000000000000000000000)//32 bytes
        result := create(0, clone, 0x37)
    }
}
//内存MEM[0x40:0x40+0x37]存放的值：
//3d602d80600a3d3981f3363d3d373d3d3d363d73bebebebebebebebebebebebebebebebebebebebe5af43d82803e903d91602b57fd5bf3
```

```solidity
mstore(clone, 0x3d602d80600a3d3981f3)
=>初始化代码，作用是把runtime code拷贝到内存中
0000    3D  RETURNDATASIZE	0
0001    60  PUSH1 0x2d		0 0x2d
0003    80  DUP1			0 0x2d 0x2d
0004    60  PUSH1 0x0a		0 0x2d 0x2d 0x0a
0006    3D  RETURNDATASIZE	0 0x2d 0x2d 0x0a 0
0007    39  CODECOPY		0 0x2d //把从第0x0a个byte到0x2d个byte值拷贝到内存0x00
0008    81  DUP2			0 0x2d 0
0009    F3  *RETURN			0
=>逻辑代码（runtimecode）
与上文一致
```

问题是：为什么该代码段需要一个初始化代码，实际问题是create opcode 到底是如何工作的？

![EIP-1167 最小代理 · 图 3](./images/figure-03.png)

create简单说是先计算出新合约的地址，然后执行init code逻辑（init code 需要将runtime code拷贝到内存中）然后返回。
