---
title: "比特币 Ordinals 协议与铭文"
status: "published"
publishedAt: "2023-12-31T12:00:00+08:00"
summary: "认识比特币生态中的铭文、BRC-20 的发行和铸造，附文档与工具清单。"
category: "区块链与 Web3"
tags: ["比特币", "Ordinals", "铭文", "BRC-20"]
---

![文章封面](./images/photo-7a4defde29df.webp)

> [文章来源参考](https://abcdelabs.github.io/ABCDE_The_Past_Present_and_Future_of_Bitcoin_cn.pdf)

## 比特币生态：

在这之前，很多对于⽐特币的印象，甚⾄和“⽣态”都扯不上关系，因为⽐特币的技术
特点和天然不⽀持图灵完备智能合约的限制，⽐特币能够勉强算上⽣态的只有闪电⽹
络与Stacks这种，且常年处于⻔庭冷落的状态。⼤家的焦点都集中在“智能合约平台”
上，⽆论是ETH，还是L2，或是⼀众Alt L1。
谁也没有想到，⼀个Ordinal协议，把铭⽂Inscription这个概念彻底带⽕，让整个BTC
⽣态燃了起来，⼀举反超所有智能合约平台，甚⾄讽刺的是，连绝⼤多数智能合约平
台也开始搞起了铭⽂。
**Ordinal的发展历程**
3⽉8⽇：@domodata 提出 brc20 实验，并部署 $ORDI
3⽉9⽇：$ORDI被 mint 完毕，mint⼀张价格5U左右
3⽉10⽇⾄3⽉23⽇：$ORDI场外交易，交易 0.03U 左右
3⽉23⽇：UniSat上线 BRC20交易市场，价格迅速拉升⾄ 0.3U，随即因为双花问
题，UniSat关闭交易市场
4⽉27⽇：UniSat再次上线 BRC20 交易市场，只针对部分⽤户开放，$ORDI价格迅
速拉升到 1U，并持续⾛⾼
5⽉5⽇：Opensea 宣布⽀持 Ordinals 和 BRC20，情绪彻底 fomo，价格来到 6U，
各种新的 BRC20被各个社区炒作，如 nals，xing，oshi，shib 等
5⽉8⽇： $ORDI 上线 gate.io，当天 BTC 链上⼿续费占矿⼯总收⼊的 43.7%，上
线 gate 后，价格从9U冲到20U
5⽉9⽇：$ORDI冲到最⾼点 28U，gate.io开始上线各种BRC20，如 BANK等，piza
等，lRC20，DRC20 等也陆续出现，分流 BRC20
5⽉9⽇-5⽉12⽇：随着⼤户的砸盘，以及整个市场的低迷，ordi的价格持续下降到
7.5U左右，市场情绪降低
5⽉12⽇：OKX宣布与UniSat达成官⽅合作，共建 BRC20 ⾏业标准，⼀剂强⼼针
后，$ORDI价格回暖，当天回调⾄12U左右
5⽉20⽇：@okx 和 @HuobiGlobal 上线$ORDI，价格从12U上升⾄15U，随之⽽来的
就是⻓达4个多⽉的持续下跌
9⽉11⽇：跌破3U，Ordinal⿊暗的⼀天
10⽉18⽇：UniSat发布 brc20-swap，ORDI开始回暖。⾄此，$ORDI开始上涨
11⽉3⽇：BRC20⽣态逐渐起势，价格逐渐涨⾄6.2U，当⽇ $sats 市值超过$ORDI
11⽉7⽇：Binance宣布上线$ORDI，从7.4U暴涨⾄13.5U，开始逆袭之路
11⽉10⽇⾄12⽉1⽇：在20U左右徘徊
12⽉2⽇：$ORDI从21.7U涨⾄32U，超过5⽉份达到历史新⾼
12⽉5⽇：$ORDI涨⾄69U，市值突破10亿美⾦

## 1.ordinal协议和BEC20

如果要⽤⼀句⼤⽩话解释清楚Ordinal是什么，那么我想最容易理解的便是 - Ordinal
就是⼀个把BTC当成⽹盘来⽤的铭刻协议。

⽽之所以可以把BTC当成⽹盘来⽤，正是因为2年前的那次Taproot[（什么是Taproot）](https://learnblockchain.cn/article/3050#:~:text=%E6%AF%94%E7%89%B9%E5%B8%81%20Taproot%EF%BC%9A%E6%80%BB%E7%BB%93%201%20Taproot%20%E6%98%AF%20Bitcoin%20Core%20%E8%B4%A1%E7%8C%AE%E8%80%85,%E5%8F%AF%E4%BB%A5%E5%B8%AE%E5%8A%A9%E5%8F%91%E9%80%81%E6%96%B9%E5%85%8D%E5%8E%BB%E9%A2%9D%E5%A4%96%E7%9A%84%E4%BA%A4%E6%98%93%E8%B4%B9%EF%BC%8C%E5%B9%B6%E5%B0%86%E8%BF%99%E4%B8%80%E8%B4%A3%E4%BB%BB%EF%BC%88%E9%A2%9D%E5%A4%96%E7%9A%84%E4%BA%A4%E6%98%93%E8%B4%B9%EF%BC%89%E8%BD%AC%E7%A7%BB%E5%88%B0%E7%9C%9F%E6%AD%A3%E9%9C%80%E8%A6%81%E4%BD%BF%E7%94%A8%E9%94%81%E5%AE%9A%E8%84%9A%E6%9C%AC%E4%B8%AD%E8%A7%84%E5%AE%9A%E6%9D%A1%E4%BB%B6%E7%9A%84%E6%8E%A5%E6%94%B6%E6%96%B9%E8%BA%AB%E4%B8%8A%E3%80%82%206%20%E4%BD%BF%E7%94%A8%20MAST%EF%BC%8C%E6%AF%94%E7%89%B9%E5%B8%81%E5%8F%AF%E7%94%A8%E9%BB%98%E5%85%8B%E5%B0%94%E6%A0%91%E6%8A%BD%E8%B1%A1%E8%AF%AD%E6%B3%95%E6%A0%91%E6%9D%A5%E9%94%81%E5%AE%9A%E3%80%82%20...%207%20Schnorr%20%E7%AD%BE%E5%90%8D%E5%8F%AF%E4%BB%A5%E5%B0%86%E5%A4%9A%E4%B8%AA%E7%AD%BE%E5%90%8D%E5%90%88%E5%B9%B6%E6%88%90%E5%8D%95%E4%B8%AA%E7%AD%BE%E5%90%8D%E3%80%82)，移除了之前单笔交易在隔离⻅证字段放置的数据ᰁ限制，直接拉满顶格到4M，让BTC被动的开始具备⼀个“不可篡改，永久存储”的⽹盘性质 - 是不是听着很像[Arweave](https://zhuanlan.zhihu.com/p/373102239)？

⽽Casey Rodarmor（Ordinal创始⼈），则是打开了潘多拉魔盒的那个⼈，估计在他
创建Ordinal之初，他都不会想到BTC的铭⽂⽣态会是今时今⽇这番景象。
Ordinal的本质其实很简单，它更像是⼀个NFT协议，只不过与ETH或是其他公链的
NFT元数据（MetaData）⼤多存储于IPFS或是中⼼化服务器不同，Ordinal的元数据
嵌⼊到了交易的⻅证字段（Witness Data），像是被“铭刻”到某个特定的聪上⼀样，
这也是铭⽂这个词的来源

这也是Ordinal⼀开始的叙事和打法 - BTC不可篡改，永久存储的“⽹盘性质”，元数
据可以⽀持⽂字，图⽚，视频等宽松的性质，除了4MB的⼤⼩限制（后⾯讲递归铭⽂
的时候这个限制也不再有了），似乎没有什么⽐BTC更适合做NFT平台了，这段时
间，⽕爆的是各种ETH NFT在BTC上的仿盘，⽐如BTC版的Punk， BTC版的Ape等
等，没⼈想到最终胜出的是开始名不⻅经传的BitcoinFrogs

然⽽有了新的玩法，市场是不会单单满⾜于NFT的，毕竟NFT的⾮同质化与流动性使
得他的交易顺滑度与市值等各个维度都与FT相差了⾄少⼀两个数ᰁ级。于是乎另⼀个
⼤神Domo出现了，他拿Ordinal这样⼀个偏NFT的协议作为基础，硬是模拟出了⼀套
类似ERC20这样的同质化代币玩法，命名为BRC-20。⽽实现的⽅式也很“巧妙”，既
然Oridinal对⽂件格式没有限制，那么JSON File也是可以的

于是乎，在Deploy，Mint，Transfer三个简易“操作码”的帮助下，BRC-20借助
Indexer，真的实现了类似ERC-20的铸造和转账功能

⽽Indexer的⻆⾊，则是⼀个暂时相对中⼼化的，提供⽐特币链上的所有 BRC20查找
的基础设置，根据deploy, mint, transfer 的情况来索引出每个⼈的持有的BRC20币的数量

{
“P”:“brc-20”,
“op”:”deploy”,
“tick”:”ordi”,
“max”:”21000000”,
“lim”:”1000”
}

{
“P”:“brc-20”,
“op”:”mint”,
“tick”:”ordi”,
“amt”:”1000”
}

{
“P”:“brc-20”,
“op”:”transfer”,
“tick”:”ordi”,
“amt”:”100”
}

BRC20⽣态⾥最值得⼀提的有三个名词：

- ORDI - 第⼀个BRC20铭⽂，当前整个铭⽂体系的⻰头，虽然从应⽤属性来看算是
⼀个Meme，然⽽First is First，没有$ORDI，也就不会有接下来成百上千的
BRC20，BTC⽣态后续出现的各种XRC20，以及延伸到其他各⼤公链的铭⽂体系
- SATS - 因为⻓达6个⽉的mint时间，⼩数点后⽆数个0，相对Ordi更加分散的筹码
结构，被UniSat赋能做BRC-20 Swap⼿续费的第⼀个“有⽤”的铭⽂等等系列属
性……$SATS作为BRC20的“⻰⼆”，市值⼀度超过⻰头$ORDI，甚⾄有着与$ORDI
争夺⻰⼀的态势，⽆论最终花落谁家，$ORDI与$SATS成为市场公认的铭⽂双⼦
星。
- Unisat - ⽬前BRC20⽣态⾥最为核⼼的基础设施，从最早的代打服务到钱包到
Indexer到Marketplace包括最新创新性的Module……可以说没有UniSat，今天的铭
⽂⽣态⼀定不会如此这般的繁荣。

## 3. 发行和铸造

为了方便我们构造铭文，最好是选择 [Unisat](https://unisat.io/) 等Ordinal钱包，它们提供了部署了BRC-20标准的工具。

![比特币 Ordinals 协议与铭文 · 图 1](./images/figure-01.png)

> 来源：https://unisat.io/

Unisat 是一个类似MetaMask的浏览器插件钱包，在创建钱包时，选择Taproot 格式的地址格式，然后从交易所提现或其他钱包转入到该地址。

进入[brc-20 铭刻界面](https://unisat.io/inscribe)：

![比特币 Ordinals 协议与铭文 · 图 2](./images/figure-02.png)

你可以选择铸造brc-20 或发行（Deploy）一个自己的brc-20 。

在发行（Deploy）brc-20 时，每个 brc-20 使用“Tick”名称来识别唯一性，部署时需设置“Tick”名称、“max”最大发行量、"lim"单个交易铸造量。因此部署时，brc-20代币的`tick`不能与已经部署过的brc-20相同。

![比特币 Ordinals 协议与铭文 · 图 3](./images/figure-03.png)

在铸造brc-20，则需要确保该brc-20 还没有达到最大发行量。在[Unisat](https://unisat.io/brc20)可以查阅铸币百分比：

当我们发行、铸造或转账时，交易中的铭文数据，并不会被比特币节点检查及执行，因此需要我们来确保铭文JSON数据是**有效的**，以转帐为例，有效的转帐功能，应该：

- 在铭文中所述的金额不能超过**可用余额（Available）**。
- **可用余额**定义为：[总余额] - [转移的余额（Transferable balance）]。如果一个地址没有转移过，**可用余额**和**总余额**是相等的。

例如：一个钱包持有的总余额为1000 "ordi"，而 。持有人然后签署了700 "ordi "的转移铭文。一旦铭文被确认，以下情况是真实的：总余额=1000，转移的余额=700， 因此可用余额=300。如果在下一个区块中，用户进行 500 "ordi "的转移铭文，这将是无效的。不过比特币节点不检查铭文，交易可以成功，但是在 brc-20 钱包服务中，则会当做一个失败的交易，不会更新状态。

很有趣的是Ordinal的创始⼈Casey并不认同BRC-20这种铭⽂的形式，认为这会让⽐
特币区块空间塞满“垃圾UTXO”，影响BTC的正常转账。然⽽终是敌不过矿⼯的扶持
和⽤户的热情，BRC20不以任何⼈意志为转移的开始全⾯铺开，也便有了后⾯各类
XRC20改进型协议的诞⽣

---

参考文献：

brc-20 文档：[https://domo-2.gitbook.io/brc-20-experiment/](https://domo-2.gitbook.io/brc-20-experiment/)

BRC-20 浏览器： [https://brc-20.io/](https://brc-20.io/)

BRC-20钱包：[https://unisat.io/](https://unisat.io/)

Ordinals 原生钱包：[https://ordinalswallet.com/](https://ordinalswallet.com/)

BRC-20交易市场: [https://ordswap.io/](https://ordswap.io/)

Mint 工具：[https://looksordinal.com/](https://looksordinal.com/)

Oriscan: [https://ordiscan.com/](https://ordiscan.com/)
