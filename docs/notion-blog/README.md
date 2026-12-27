# 跟着 ZZ 学区块链

[查找全部 119 条笔记](index.html) · [回到 Notion 原库](https://www.notion.so/a06bc22a36514cd88581424c76507bd9) · 2026 年 12 月 26 日整理

如果只选一篇介绍这个博客，我会选 [《eth 杭州》](https://www.notion.so/26000bdf3d174ce0989fef4ad7c8b36c)。你在去青旅的路上想做一款宠物游戏，到现场遇见队友，改做链上「抢车位」。两天开发后，团队拿到 L2 赛道第二名。文章最有意思的地方在领奖之后。**如果每次操作都要等交易确认，玩家还愿意玩吗？如果所有人都为了赚币而来，谁会为了游戏本身留下来？**

这两个问题把笔记里的三种写法连在了一起。闯关时，你问合约为什么会出现意料之外的行为。写源码笔记时，你开始用实验验证自己的判断。到杭州参赛和写 Web3 与 AI 时，你又把问题推到使用者身上，追问技术究竟改善了哪一步体验。

## 建议从这四篇读起

1. [ERC-721](https://www.notion.so/37938fabdfa745ebb6c3367ad4df8074) 写一个游戏道具如何被识别、归谁所有、能授权给谁。
2. [ERC-6551](https://www.notion.so/0404f86428db44a499d39cfadf1b1209) 把问题往前推一步。假如 NFT 自己也有账户，它能持有哪些资产，谁能操作它？
3. [eth 杭州](https://www.notion.so/26000bdf3d174ce0989fef4ad7c8b36c) 把上面的设想带到抢车位项目里。这里能读到做产品时具体的取舍，以及赛后对交互延迟和经济模型的反思。
4. [Web3 如何与 AI 融合](https://www.notion.so/275225eca0b7801382eed764ddaa68c7) 把同样的判断用到其他项目上。读完三个案例，再看结尾提出的风险定价和数据隐私两个具体方向。若要重发，建议补齐项目公告、事件日期和数据出处。

## 把散在不同分类里的文章接起来

### 从一道题到一篇安全复盘

按标题中的关卡号重排后，**Ethernaut 第 1 至 21 关均标为已发布，第 22 关 Dex 还是草稿**。原表中的英文拼写有几种，索引里统一成 Ethernaut。重读时可以选一个问题，把短题解和长文并排看。

| 想回答的问题 | 先看练习 | 再看专题 |
| --- | --- | --- |
| 一个余额变化为什么值得单独分析？ | [05 Token](https://www.notion.so/247d2057ac80411686cdd9f0f1e55955) | [整数溢出漏洞](https://www.notion.so/673d838c1ea0467c93fe83de0a03e391) 用 BEC、SMT、FNT 三个案例展开 |
| 怎样从现象写到修复？ | [10 Re-entrancy](https://www.notion.so/ce6ba841d37f43f985dd30915760aeef) | [重入漏洞](https://www.notion.so/4a5863f9bf1d4a2e9ff41740303265fa) 补上转账差异、示例分析和修复建议 |
| 调用别人的代码时，状态归谁管理？ | [06 Delegation](https://www.notion.so/2bb656fc7b6a4d4aa7f52896ae855c66) 和 [16 Preservation](https://www.notion.so/876c782d45c0461ab1f4b8cb58cdc82c) | [代码执行漏洞](https://www.notion.so/cab96b5c47034a3b8ebfbc1ea2e1140d) 的多签钱包案例，再读 [ERC-1967](https://www.notion.so/2fe3a18f737144039966ecf624f3e401) 的存储布局 |
| 服务为什么会停在某一步？ | [20 Denial](https://www.notion.so/fde044d7fb2e445f8484bfd7bc92b952) | [拒绝服务漏洞](https://www.notion.so/e2f77c753edf41cd94dd9669b274b128) 对照传统服务与合约，还附了一个讨论调用失败的子页 |
| 地址是怎样确定的？ | [17 Recovery](https://www.notion.so/b52c194d1da4486c912ab405a2e4fb58) | [RLP 编码](https://www.notion.so/7c0eebffeabd4a77909246b8cc80651d) 和 [CREATE / CREATE2](https://www.notion.so/c0e684eb5e774f96a39b90423b437161) 把推算结果与部署记录对照 |

### 从部署实验到代理升级

[操作码](https://www.notion.so/1604b6353ba34a0e9e156aa56eefb035) → [EIP-1167 最小代理](https://www.notion.so/e352dda0eb884326996df653e8f5b33b) → [ERC-1967 代理存储槽](https://www.notion.so/2fe3a18f737144039966ecf624f3e401) → [升级模式与代理](https://www.notion.so/afbbf767fcaf4697b45912e748bad77e) → [升级库详解（草稿）](https://www.notion.so/83c255b6ff8a49bcad7060f903168ada)

最小代理那篇末尾追问，部署时为什么需要初始化代码？带着这个问题回读 CREATE，再来看代理的存储位置和升级逻辑，几篇规范就有了共同的例子。最后一篇已经写到初始化、授权和克隆库，停在「uups执行的全流程」这个标题。**最值得续写的是把前一篇的 old / new 两版逻辑贯穿一次升级，对照升级前后的调用结果和保留的状态。**

### 从写测试到排查报错

[Hardhat](https://www.notion.so/13e0a282198e4bbf927db58e10aeb8ae) → [Mocha](https://www.notion.so/895c90ff9f2244d6999a4fcdc825a61d) → [Chai](https://www.notion.so/cc95cf186c1c47489e55313514c02f3f) → [ethers.js v6 的 utils 去哪了？](https://www.notion.so/fa19ad6690564361b2baa1cc492083a3) → [合约超限的解决](https://www.notion.so/340c5e1665eb43b1a77198cb5d9803fc)

前三篇可以当手册查。后两篇适合展示排查思路。一个问题从找不到方法追到输入数据格式，另一个从 Hardhat 报错引出拆分、库和代理。建议给后一篇补一张同一合约采用不同编译配置时的体积对照表，核实文中对优化器参数的两种说法。

### 从 Go 并发到链上交互

[DAY 1](https://www.notion.so/bd1a8112d9ac482fb165daa0503e3b90) → [DAY 2](https://www.notion.so/60148717c3584bfda07af0c6e53b56ab) → [DAY 3](https://www.notion.so/ea1678961379480a8524e9470f46f980) → [DAY 4](https://www.notion.so/14b71559bb7f4b41ba91419658f742c9) → [DAY 5](https://www.notion.so/d9a54f686b264e8180bff5f52a63d906) → [DAY 6](https://www.notion.so/f0feb25642754053b85ea6a48cacc28b) → [用 Go 与智能合约交互](https://www.notion.so/20b445dd78dc4fe4888e99837c40cec2)

DAY 4 末尾留下了一个好问题，主函数怎样拿到另一个协程的结果？DAY 5 恰好用 channel 接上。最后一篇记录了在没有合约源码的情况下构造调用数据和交易的过程。文末一笔带过的 nonce 报错，值得补成一次完整排查。[DAY 7 的 Gin 草稿](https://www.notion.so/509048d455cb40f39afceb36bcabca5f) 另走 Web 后端方向。

### 找回联盟链六讲

[① FISCO BCOS 简介](https://www.notion.so/86d0e7fd30ad4292812e02c352d2d278) → [② 四节点搭建](https://www.notion.so/c463f38731174de399fbc397b4da7170) → [③ 控制台](https://www.notion.so/6e6d7e5a58a144b0b37491194fa020dc) → [④ WeBASE](https://www.notion.so/d4f42dcd874346e287bd0086ee185f56) → [⑤ WeIdentity](https://www.notion.so/9794aebac20a457d80c5a15cf523af9e) → [⑥ IDE 与投票合约](https://www.notion.so/7beaa2296b36461cab4d4c4845f86540)

前三讲归在「以太坊」，第四讲归在「一些分享」，后两讲是未分类草稿。第二讲用进程和日志验证节点，第三讲通过 get 和 set 前后区块的变化解释读写，第四讲从 5002 端口查到 Java 版本。第五讲已有凭证签发和澳门电子证书图例。第六讲补一组投票前后的查询结果，就能接回第三讲的读写实验。

### 从协议机制到项目判断

- **读协议**　[什么是 DeFi](https://www.notion.so/173225eca0b78053ac1bfbec3cb98faa) → [es 与 ve 代币](https://www.notion.so/173225eca0b7805cbb95f23be59b3336) → [GMX](https://www.notion.so/173225eca0b780d1b77fd2a3d95d6011)。从 esGMX 这一共同例子看激励如何设计。第一篇保留了币安学院相关声明，适合作为背景阅读。GMX 一篇建议注明文中 GLP 对应的版本。
- **读实现**　[Foundry](https://www.notion.so/c9be24d0082f454fb2178697aefe6909) → [Uniswap V2](https://www.notion.so/80dd2b0263fd47dbbe26f1f4a5f1e497) → [Router02 参考链接](https://www.notion.so/7a0b11c9a3ca47dfbefef8923e7d5c1a)。中间一篇已写到交易池和工厂，核心概念与预言机处各留了一个 TODO，路由只写了开头。末篇目前只收藏了一条外链。
- **读案例**　[ERC-3156](https://www.notion.so/6628a8f563fd41a481b87f98120673ed) → [闪电贷安全事件](https://www.notion.so/d4fa595e8d0e411f984a5204a6947c76)。把接口说明与 DFX、dForce 两段事件记录对照，区分标准约定和具体协议的设计判断。

## 下次整理，先做这几件事

| 优先级 | 原文与发现 | 建议动作 |
| --- | --- | --- |
| 先核对发布状态 | [Solidity 基础语法](https://www.notion.so/a9af867f0d18470c9833d3bf7c5749e1)、[预编译合约](https://www.notion.so/44ade3cb0c504b67a1f1db4ac1664682) 仍是模板。[DataFeed](https://www.notion.so/a19575444efb4bfa93296d114d1c450e) 只有来源提示。[实训 DAY 4](https://www.notion.so/6a708bdaa97d4ccf8f25b8770066316e)、[实训 DAY 5](https://www.notion.so/118f8a973f3644ee8fd18fb46ae47bef) 只有标题。[Python 常见库](https://www.notion.so/213225eca0b7801a902cd0a17b3cf100) 的三个子页和两个末节只有标题。 | 这 6 条都标为 Published。先决定哪些补写，哪些转回草稿。图解 [Chainlink](https://www.notion.so/b4f5d83acf104c9d949533c1fd14ae86) 有实际请求流程图，另作保留。 |
| 再处理同名 | 两份 zk proof 的正文与表格字段一致。[杭州文章引用的版本](https://www.notion.so/3d727de1420b4f5a9cbfc60c5f32504b) 有明确来路，[另一份](https://www.notion.so/2dbec5031b7749c2add50da2078843e2) 需核对其他引用。 | 优先保留已有内链的版本。两篇《实训 DAY 3》分别是 [Docker 存储与网络](https://www.notion.so/1131e7b2533340429a381bd6d5be683f) 和 [网络代理](https://www.notion.so/2a10d3eeb0b24b5282b436c240616f33)，应加副标题、分别保留。 |
| 修正容易误导的标记 | 14 条 Post 的日期同为 2021/07/02。[Web3 与 AI](https://www.notion.so/275225eca0b7801382eed764ddaa68c7) 涉及 2025 年事件。[Recovery](https://www.notion.so/b52c194d1da4486c912ab405a2e4fb58) 和 [Magic Number](https://www.notion.so/59a91386fcb04575927961d5acfac765) 的正文编号与标题不符。 | 以原始记录或版本历史为准，区分首发与更新。暂不据日期推断开博时间。 |
| 收尾已有稿件 | [升级库详解](https://www.notion.so/83c255b6ff8a49bcad7060f903168ada)、[Gin](https://www.notion.so/509048d455cb40f39afceb36bcabca5f)、[WeBASE IDE](https://www.notion.so/7beaa2296b36461cab4d4c4845f86540)、[RabbitMQ](https://www.notion.so/292225eca0b780a0b095cb7370f10acd) 都已有主体。 | 分别补一次升级过程、请求与响应、投票结果、消息路由实例。配上实验版本和实际输出。 |

工程类短文也值得单独保留。[pyenv](https://www.notion.so/83b5697a4da74125b719cb7ad6c6190d) 记录 Mac 上多个 Python 路径冲突，[Git 分支](https://www.notion.so/c5532c7ecd7c455aabd382abf3eff385) 和 [Git 进阶](https://www.notion.so/498e1b035e4e4773ab0fa28700cfb4b0) 讨论协作，[Python 抓取](https://www.notion.so/ef8718c9b0e04561b880fa5750cc2670)、[XPath](https://www.notion.so/bd42eb3bab674cbba81953af0bda3794)、[Selenium](https://www.notion.so/cb07c572c2d04f9d999007c35d7d2717) 可以串成一组。[OpenClaw 使用教程](https://www.notion.so/317225eca0b7810b9d8bf608a0f407f2) 则从安装写到 Telegram、Notion、技能与记忆管理。它们在索引中都有独立入口。

---

**范围与口径**　[原表](https://www.notion.so/a06bc22a36514cd88581424c76507bd9) 共 139 条。剔除 8 个子菜单、6 个菜单、5 个单页和 1 条公告后，剩下 **119 条 Post**，其中 95 条标为已发布、22 条草稿、2 条隐藏。数字保留同文和示例，子页不重复计数。发布状态取自 Notion 字段，未逐条核验公网可见性。

[本地索引](index.html) 按正文重编为 10 个内容专题和 1 组站点示例。索引中统一了部分标题、拼写和关卡号，保留原页链接。整理依据是导出文本与重点图解，未逐张复核所有图片、运行代码或核验外部案例。原库没有改动。索引含草稿和隐藏页链接，供个人查阅。
