---
title: "智能合约安全 · 整数溢出"
status: "published"
publishedAt: "2023-04-01T12:00:00+08:00"
summary: "从整数的取值边界讲起，对照 BEC、SMT 和 FNT 三个案例讨论修复思路。"
category: "合约安全案例"
tags: ["合约安全", "Solidity", "整数溢出", "SafeMath"]
---

![文章封面](./images/photo-de00bbb4af61.webp)

2018年4月22日，黑客对BEC智能合约发起攻击，凭空取出57,896,044,618,658,100,000,000,000,000,000,000,000,000,000,000,000,000,000,000.792003956564819968BEC代币并进行抛售，导致BEC随即急剧贬值，价值几乎为0，该市场瞬间土崩瓦解

2018年4月25日，SMT项目方发现其交易存在异常，黑客使用漏洞创造65,133,050,195,990,400,000,000,000,000,000,000,000,000,000,000,000,000,000,000 + 50,659,039,041,325,800,000,000,000,000,000,000,000,000,000,000,000,000,000,000SMT币，火币pro随机暂停了所有币种的充值与提取服务

2018年12月27日，以太坊智能合约Fountain（FNT）出现整数溢出漏洞，黑客利用其函数创造了SMT币

## 原理简介

以太坊虚拟机 (EVM) 为整数指定固定大小的数据类型。这意味着一个整数变量，只能表示一定范围的数字。例如uint8 只能存储 [0,255] 范围内的数字。尝试将 256 存储到 uint8 将导致 0。如果不小心，用户输入未被检查，并且执行的计算结果超出了存储它们的数据类型的范围，那么 Solidity 中的变量可能会被利用。整数溢出漏洞有上溢和下溢两种情形。

### 上溢

整数上溢是指数字的增量超过其能存储的最大值。如对于 uint256 类型的变量，Solidity 可以处理多达 256 个比特位的数值 (最大值是 2256 - 1)，所以如果在最大数上增加 1 会导致 0。如下所示：

  0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF

+0x000000000000000000000000000000000001

---

= 	0x000000000000000000000000000000000000

下溢
同样，在相反的情况下，当数字是无符号的时，递减将会下溢该数字，从而得到可能的最大值。如下所示：

0x000000000000000000000000000000000000

-  0x000000000000000000000000000000000001

---

= 	0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF

## 安全隐患

当执行一个操作需要一个固定大小的变量来存储变量的数据类型范围之外的数字时，就会发生上溢或下溢。

例如，从一个存储值 为 0 的 uint8 (8 位无符号整数) 变量中减去 1 时，将得到数字 255，这是一个下溢。我们指定了一个低于 uint8 范围的数字，结果是给出了一个 uint8 可以存储的最大数字。同样的，从一个存储值 为 255 的 uint8 变量中增加 1 时，将得到数字 0，这是一个上溢。我们指定了一个高于 uint8 范围的数字，结果是给出了一个 uint8 可以存储的最小数字。虽然这两种情况都很危险，但在现实场景中下溢情况更有可能发生。

让我们来看下面这个合约例子：

```solidity
**// SPDX-License-Identifier: MIT
pragma solidity >=0.4.18;

// contract to test uint8 integer underflows and overflows
contract OverFlowUnderFlow {
    uint8 public a = 0;
    uint8 public b = 2**8-1;

    // a will end up at 2**8-1
    function underflow() public {
        a -= 1;
    }

    // b will end up at 0
    function overflow() public {
        b += 1;
    }
}**
```

我们利用 remix 工具来编译和部署这个合约，然后看看发生了什么。部署好合约后，a 的默认值是 0，b 的默认值是 255。当我们执行 overflow 函数后，b 的值变成了 0，执行 underflow 函数后，a 的值变成了 255。如下图所示：

![智能合约安全 · 整数溢出 · 图 1](./images/figure-01.png)

这个结果正如我们预料的那样。当执行 overflow 函数时发生了整数上溢，当执行 underflow 函数时发生了整数下溢。这个演示是在 Solidity 0.4.18 编译器版本上进行的。实际上，如果不指定编译器版本，Remix 将使用最新的 Solidity 编译器（也就是 0.8.7 版本）来编译合约。那么当我们执行 overflow 和 underflow 时编译器会报错且不会出现溢出的结果，也就是说，目前新的 Solidity 编译器版本已更新了这个漏洞。

解决方法
我们建议使用 OpenZeppelin 的 SafeMath 库来解决整数溢出问题。OppenZepplin 在构建和审计安全库方面做得很好，特别是他们的安全数学库是一个用来避免溢出漏洞的参考或库，且已称为一个标准。

### 下面是 SafeMath 合约安全库的源码：

```solidity
***// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

library SafeMath {
  function mul(uint256 a, uint256 b) internal pure returns (uint256) {
    if (a == 0) {
      return 0;
    }
    uint256 c = a * b;
    assert(c / a == b);
    return c;
  }

  function div(uint256 a, uint256 b) internal pure returns (uint256) {
    // assert(b > 0); // Solidity automatically throws when dividing by 0
    uint256 c = a / b;
    // assert(a == b * c + a % b); // There is no case in which this doesn't hold
    return c;
  }

  function sub(uint256 a, uint256 b) internal pure returns (uint256) {
    assert(b <= a);
    return a - b;
  }

  function add(uint256 a, uint256 b) internal pure returns (uint256) {
    uint256 c = a + b;
    assert(c >= a);
    return c;
  }
}***
```

下面是经我们修复后的合约例子：

```solidity
***// SPDX-License-Identifier: MIT
pragma solidity >=0.4.18;
import "./SafeMath.sol";

// contract to test uint8 integer underflows and overflows
// fixed by using SafeMath
contract OverFlowUnderFlowFixed {
    using SafeMath for uint;
    uint public a = 0;
    uint public b = 2**256-1;

    // will throw
    function underflow() public {
        a = a.sub(1);
    }

    // will throw
    function overflow() public {
        b = b.add(1);
    }
}***
```

同样的，我们还是利用 remix 工具来编译和部署这个合约，然后看看会发生什么。实际上，经过安全修复后的合约，当我们执行 overflow 函数和 underflow 函数时，Solidity 编译器会抛出错误但不会改变 a 和 b 的值。

## 案例一：BEC

BEC合约地址：0xC5d105E63711398aF9bbff092d4B6769C82F793D

在etherscan上的地址为：[https://etherscan.io/address/0xc5d105e63711398af9bbff092d4b6769c82f793d#code](https://etherscan.io/address/0xc5d105e63711398af9bbff092d4b6769c82f793d#code)

存在溢出漏洞的合约代码如下：

```solidity
functionbatchTransfer(address[] _receivers, uint256 _value) public whenNotPaused returns (bool) {
    uint cnt = _receivers.length;
    uint256 amount =uint256(cnt) * _value;//溢出点，这里存在整数溢出require(cnt > 0 && cnt <= 20);
    require(_value > 0 && balances[msg.sender] >= amount);

    balances[msg.sender] = balances[msg.sender].sub(amount);
for (uint i = 0; i < cnt; i++) {
        balances[_receivers[i]] = balances[_receivers[i]].add(_value);
Transfer(msg.sender, _receivers[i], _value);
    }
return true;
  }

```

可以看到batchTransfer函数中，有如下代码uint256 amount = uint256(cnt) * _value，没有使用safemath library，直接使用乘法运算符，产生整数溢出的地方就在合理。

其中变量cnt为转账的地址数量，可以通过外界的用户输入_receivers进行控制，_value为单地址转账金额，也可以直接进行控制。

外界可以控制_receivers和_value的数值，那么我们就可以控制amount变量的值，让其产生非预期的值，导致向上溢出。如cnt = _receivers.length = 2，_value = 2**255，这样amount = uint256(cnt) * _value = 2**255*2超过uint256表示的最大值，导致溢出，最终amount = 0。

紧接着下面有一句对amount进行条件检查的代码require(_value > 0 && balances[msg.sender] >= amount);其中balances[msg.sender]代表当前用户的余额，amount代表要转的总币数。代码意思为确保单用户转账金额大于0，并且当前用户拥有的代币余额大于等于本次转账的总币数才进行后续转账操作。因为amount溢出后可以为一个很小的数字或者0（这里变成0），很容易绕过balances[msg.sender] >= amount的检查代码。从而产生巨大_value数额（这里为2**255）的恶意转账。

实际攻击的恶意转账记录：[https://etherscan.io/tx/0xad89ff16fd1ebe3a0a7cf4ed282302c06626c1af33221ebe0d3a470aba4a660f](https://etherscan.io/tx/0xad89ff16fd1ebe3a0a7cf4ed282302c06626c1af33221ebe0d3a470aba4a660f)

从转账记录中可以看到分别给两个账户转了很大一笔代币。

![智能合约安全 · 整数溢出 · 图 2](./images/figure-02.jpg)

### 攻击模拟演示

部署成功后，可以在Remix IDE的console窗口看到我们在测试网的交易hash，以及我们的合约。为了真实模拟黑客攻击过程，下面进行演示。实战操作视频链接：[https://v.qq.com/x/page/w082246wiuo.html](https://v.qq.com/x/page/w082246wiuo.html)下面我们将BEC合约的代码在remix编辑器编译，部署，然后调用batchTransfer函数。

![智能合约安全 · 整数溢出 · 图 3](./images/figure-03.jpg)

转入两个需要转账的账户：["0x14723a09acff6d2a60dcdf7aa4aff308fddc160c","0x4b0897b0513fdc7c541b6d9d7e929c4e5364d2db"]

然后转入单用户转账金额57896044618658097711785492504343953926634992332820282019728792003956564819968（2**255）

最后转账后，转出账户：0xca35b7d915458ef540ade6068dfe2f44e8fa733c代币不变，转入的两个账户余额都变为很大的值。

![智能合约安全 · 整数溢出 · 图 4](./images/figure-04.jpg)

### 漏洞修复

在代码中可以看到，在语句balances[msg.sender] = balances[msg.sender].sub(amount)和balances[_receivers[i]] = balances[_receivers[i]].add(_value)中，调用Safemath库中的安全函数来完成加减操作，所以这里在进行乘法运算时也需要使用Safemath来运算，将代码uint256 amount = uint256(cnt) * _value改为uint256 amount = uint256(cnt).mul(_value);，如图所示，使用Safemath库之后，攻击的转账失败。

![智能合约安全 · 整数溢出 · 图 5](./images/figure-05.jpg)

### 案例二 SMT

BEC合约地址：0x55F93985431Fc9304077687a35A1BA103dC1e081

在etherscan上的地址为：[https://etherscan.io/address/0x55f93985431fc9304077687a35a1ba103dc1e081#code](https://etherscan.io/address/0x55f93985431fc9304077687a35a1ba103dc1e081#code)

存在溢出漏洞的合约代码如下：

```solidity
functiontransferProxy(address _from, address _to, uint256 _value, uint256 _feeSmt,
        uint8 _v,bytes32 _r, bytes32 _s) publictransferAllowed(_from) returns (bool){

if(balances[_from] < _feeSmt + _value)revert();//溢出点，这里存在整数溢出

        uint256 nonce = nonces[_from];
        bytes32 h =keccak256(_from,_to,_value,_feeSmt,nonce);
if(_from !=ecrecover(h,_v,_r,_s))revert();

if(balances[_to] + _value < balances[_to]
            || balances[msg.sender] + _feeSmt < balances[msg.sender])revert();
        balances[_to] += _value;
Transfer(_from, _to, _value);

        balances[msg.sender] += _feeSmt;
Transfer(_from, msg.sender, _feeSmt);

        balances[_from] -= _value + _feeSmt;
        nonces[_from] = nonce + 1;
return true;
    }

```

function transferProxy(address _from, address _to, uint256 _value, uint256 _feeSmt,uint8 _v,bytes32 _r, bytes32 _s) public transferAllowed(_from) returns (bool){

```solidity
if(balances[_from] < _feeSmt + _value)revert();//溢出点，这里存在整数溢出uint256 nonce = nonces[_from];
bytes32 h = keccak256(_from,_to,_value,_feeSmt,nonce);
if(_from != ecrecover(h,_v,_r,_s))revert();

if(balances[_to] + _value < balances[_to]
        || balances[msg.sender] + _feeSmt < balances[msg.sender])revert();
    balances[_to] += _value;
    Transfer(_from, _to, _value);

    balances[msg.sender] += _feeSmt;
    Transfer(_from, msg.sender, _feeSmt);

    balances[_from] -= _value + _feeSmt;
    nonces[_from] = nonce + 1;
return true;
}

```

从代码中可以看到这里的加、减、乘都没有使用安全处理，直接进行算数运算，而且_from, _to, _value, _feeSmt都可控，导致在if(balances[_from] < _feeSmt + _value) revert();这里， 将_value, _feeSmt构造为相加刚好溢出为0的值。

```
 8fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff _value
 +
 7000000000000000000000000000000000000000000000000000000000000001 _feeSmt
 =
10000000000000000000000000000000000000000000000000000000000000000

```

如上面的value和feeSmt相加然后去掉最高位，结果为0，小于balances[_frome]，使得if条件不成立，绕过判断。

通过攻击的交易信息中可以看到，黑客构造的内容：

![智能合约安全 · 整数溢出 · 图 6](./images/figure-06.jpg)

上图可以看出，_value和_feeSmt相加刚好溢出为0，绕过if条件判断，从而给to账户和msg.sender账户分别转入value和feeSmt的代币。

### 案例三 FNT

FNT合约地址：0x82Cf44bE0768A3600c4BDeA58607783A3A7c51AE

在etherscan上的地址为：[https://etherscan.io/address/0x82cf44be0768a3600c4bdea58607783a3a7c51ae#code](https://etherscan.io/address/0x82cf44be0768a3600c4bdea58607783a3a7c51ae#code)

此漏洞跟案例一的BEC漏洞，如出一辙。存在溢出漏洞的合约代码如下

```solidity
***functionbatchTransfers (address[] receivers, uint256[] amounts) public whenRunning returns (bool) {
		uint receiveLength = receivers.length;
		require(receiveLength == amounts.length);

		uint receiverCount = 0;
		uint256 totalAmount = 0;
		uint i;
		address r;
for (i = 0; i < receiveLength; i ++) {
			r = receivers[i];
if (r ==address(0) || r == owner)continue;
			receiverCount ++;
			totalAmount += amounts[i];////溢出点，这里存在整数溢出，计算需要转出的全部数额
		}
		require(totalAmount > 0);
		require(canPay(msg.sender, totalAmount));//这里判断msg.sender的余额大于totalAmount

		wallets[msg.sender] -= totalAmount;
		uint256 amount;
for (i = 0; i < receiveLength; i++) {
			r = receivers[i];
if (r ==address(0) || r == owner)continue;
			amount = amounts[i];
if (amount == 0)continue;
			wallets[r] = wallets[r].add(amount);
			emitTransfer(msg.sender, r, amount);//逐一转账
		}
return true;
	}***

```

从上述代码中可以看到变量receivers和amounts可控，首先计算需要转出的全部数额totalAmount，然后判断totalAmount大于0，并且msg.senders的余额大于totalAmount的数值，最后从receivers和amounts中一一转账。

这里的溢出点在计算转账总额的地方totalAmount += amounts[i];，当amount的元素相加产生溢出时，可以构造溢出时为一个很小的值比如1或者2，构造的amounts如下：

```
2                                                                              amount[1]
+
115792089237316195423570985008687907853269984665640564039457584007913129639935 amount[2]
=
1                                                                            totalAmount
```

所以通过上面的构造，我们成功绕过了判断，最后给两个账户分别转了2个代币和115792089237316195423570985008687907853269984665640564039457584007913129639935个（2*256-1）的代币。

通过攻击的交易信息可以看到结果跟我们分析的一致：
