---
title: "GMX 的交易与激励机制"
status: "published"
publishedAt: "2025-01-06T12:00:00+08:00"
summary: "从 GLP 和 esGMX 认识 GMX 的流动性来源、交易与激励设计。"
category: "DeFi 与交易"
tags: ["DeFi", "代币经济", "GMX", "流动性"]
---

![文章封面](./images/photo-ff2a548c7a46.webp)

[GMX | Decentralized Perpetual Exchange](https://gmx.io/#/)

## 简介

区块链及其在金融、加密货币领域的应用推动了[去中心化金融(DeFi)](https://academy.binance.com/zh/articles/the-complete-beginners-guide-to-decentralized-finance-defi)的发展。DeFi自2020年开始获得主流大众认可，当年则誉为“DeFi盛夏”。如今，GMX证明了以去中心化方式在永续和现货交易平台开展交易的可行性。用户可以体验到类似于中心化交易平台的功能，但却是通过个人加密货币钱包完成交易。

## 什么是GMX?

GMX是去中心化现货和永续合约交易平台。通过该平台，用户可直接从[加密货币钱包](https://academy.binance.com/zh/articles/crypto-wallet-types-explained)直接交易BTC、ETH等热门加密货币。GMX用户可以交易现货，并以高达50倍的杠杆交易永续合约，操作方式与中心化交易平台类似。但是，与用中心化交易平台的区别在于，用户用加密货币钱包来托管自己的资产。

GMX旨在通过低廉的交易手续费和不受价格影响的交易来提升用户的交易体验。交易通过该平台的原生多资产资金池GLP进行，以供流动性供应商赚取手续费。此外，GMX采用[Chainlink预言机](https://academy.binance.com/zh/articles/what-is-chainlink-link)进行动态定价，以聚合其他高成交量交易平台的价格。

GMX最早发布于Arbitrum One区块链上，该网络于2021年9月上线。Arbitrum是以太坊[Layer-2](https://academy.binance.com/zh/articles/blockchain-layer-1-vs-layer-2-scaling-solutions)汇总，该解决方案旨在提升以太坊智能合约的速度和可扩展性。随后在2022年1月，GMX继续部署到Avalanche上，该网络也是与以太坊虚拟机兼容的高速区块链。

## GMX如何运作？

GMX平台的交易由多资产资金池GLP促成。该资金池的组成币种分别是50-55%[稳定币](https://academy.binance.com/zh/articles/what-are-stablecoins)、25% ETH、20% BTC以及5-10%其他竞争币，例如Chainlink和Uniswap。

用户铸造GMX流动性供应商代币(GLP)，将会提高流动性。用户铸造GLP，即可获得该特定区块链中产生的所有手续费的70%作为回报。与某些[流动性资金池](https://academy.binance.com/zh/articles/what-are-liquidity-pools-in-defi)不同，GLP不会遭受[无常损失](https://academy.binance.com/zh/articles/impermanent-loss-explained)。

人人都可成为该流动性资金池的供应商，并获得手续费回报。如果用户想要交易永续掉期合约或现货，用该资金池提供的资产即可进行交易。此外，GLP资金池即为交易者的交易对手；GLP代币持有者提供用于杠杆交易的流动性，因此，交易者亏损时，资金池则获利，反之亦然。

用任何指数资产即可铸造GLP代币，销毁GLP代币即可赎回指数资产。与GMX代币不同，GLP代币自动质押，不得划转。Arbitrum和Avalanche的GLP价格、奖励和指数构成有所不同。

## 什么是GMX代币？

GMX代币属于效用和[治理](https://academy.binance.com/zh/articles/what-are-governance-tokens)代币。持有者可用该币对提案进行投票，帮助决定交易平台的未来方向。

代币持有者[质押](https://academy.binance.com/zh/articles/what-is-staking)所持GMX，还能获得协议为用户准备的其他三种奖励。首先，协议产生的所有手续费的30%发放给GMX质押者。这些费用从做市费、交易手续费和杠杆交易中收取，以ETH或AVAX进行支付。

其次，质押者获得托管GMX(esGMX)代币。这些esGMX代币也可质押或锁定赚取奖励。如选择锁定，该币种可在12个月后兑换回GMX。因此，esGMX发放为锁仓质押形式，可以预防通货膨胀并防止人们立即抛售GMX。

最后，质押者可以获得乘数积分来提升收益和长期持有者奖励，这样就不会导致代币通货膨胀。上述双重激励机制可刺激用户投入GMX，进一步推动该平台的去中心化所有权。

GMX代币的最大供应量为1325万枚，其中[流通量为820万枚](https://app.gmx.io/#/earn)。目前有83%的流通代币处于质押状态。

## GMX有何独特之处？

## 交易系统

交易者通过GMX平台简单的交易界面即可开立杠杆仓位，该界面与传统交易平台类似。此外，自托管且去信任化的GMX平台可供所有人直接从自己的私人钱包中交易加密货币。

GMX的双交易平台模式支持现货交易和永续掉期合约的杠杆交易。由于GLP资金池的资产利用率高，用户的充值不仅不闲置，还能产生额外收益，因此资本效率得以提高。

GMX能做到不受价格影响即可开平交易仓位。该机制有助于交易者获得优于其他订单簿交易平台的开仓价格，还免除了滑动价差烦恼。GMX还采用Chainlink预言机和其他价格馈源的聚合来消除价格波动，以此保护仓位免受临时强平困扰。

## 生态系统

GMX强调社区的重要性，并试图培养用户的DeFi思维，鼓励参与社区和工具构建。

社区构建的工具包括Telegram持仓机器人，gmx.house排行榜、gmxstats.com页面、Dune Analytics资讯看板，以及便于交易者、质押者和流动性供应商使用的计算器。GMX的合作项目仍在扩充，将充分利用GMX的可组合模块构建DeFi功能。

社区还负责有关GMX生态系统的沟通。例如，社区负责发布每周时事通讯《Blueberry Pulse》，聚焦GMX生态系统的发展。Blueberry Podcast播客则以音频格式发布。

## 如何使用GMX

## 交易

1. GMX的交易界面显示在价格图表旁边。如需开启杠杆交易，点击“做多”或“做空”，设置个人偏好。GMX还提供简单且手续费低廉的现货交易。点击[“兑换”选项卡](https://app.gmx.io/#/trade)打开界面，即可在GLP资金池中兑换各种代币。
2. 首先显示的是用户提供的抵押品代币，下方所显示的则是用户要交易的资产。杠杆滑块显示用户从GLP资金池可借的金额范围。此处提供限价单、止盈单和止损单。
3. 未平仓位将显示在“持仓”项下。点击“编辑”，即可充值或提现抵押品。开平杠杆交易的手续费为仓位大小的0.1%。交易者还需按小时支付由利用率决定的借款费。欲了解详细说明，敬请访问该平台的[交易帮助页面](https://gmxio.gitbook.io/gmx/trading)。

## 质押

如需质押GMX代币赚取奖励，用户需先关联钱包，并按下“质押”按钮。

在钱包中确认链上交易后，即可开始赚取GMX协议所有手续费的30%，以及esGMX代币和乘数积分激励机制。

GMX用户界面的“奖励总额”项下将清晰显示三种奖励的增长。点击“复投”按钮，即可质押获得的奖励，复投收益。
