---
title: "Hardhat 使用教程"
status: "published"
publishedAt: "2023-08-20T12:00:00+08:00"
summary: "从初始化项目、编写合约测试到使用多个账户部署，走一遍 Hardhat 的开发流程。"
category: "合约开发"
tags: ["智能合约", "Hardhat", "Solidity", "测试"]
---

![文章封面](./images/photo-d39b26cd0135.webp)

> [[译] Hardhat 入门教程 | 登链社区 | 区块链技术社区 (learnblockchain.cn)](https://learnblockchain.cn/article/1356)

> [hardhat官网](https://hardhat.org/)

## 前置条件

- 编写 [JavaScript](https://developer.mozilla.org/en-US/docs/Learn/Getting_started_with_the_web/JavaScript_basics)
- 打开 [terminal](https://en.wikipedia.org/wiki/Terminal_emulator)
- 使用 [git](https://git-scm.com/doc)
- 了解 [smart contracts](https://ethereum.org/learn/#smart-contracts) 基础知识
- 设置 [Metamask](https://metamask.io/)钱包

## 创建一个工程并且初始化npm和hardhat

打开一个终端并且运行以下命令

mkdir hardhat-tutorial
cd hardhat-tutorial
npm init --yes
npm install --save-dev hardhat

在安装好hardhat的目录下运行以下命令：

npx hardhat

```bash
PS D:\Code\hardhat-tutorial> npx hardhat
888    888                      888 888               888
888    888                      888 888               888
888    888                      888 888               888
8888888888  8888b.  888d888 .d88888 88888b.   8888b.  888888
888    888     "88b 888P"  d88" 888 888 "88b     "88b 888
888    888 .d888888 888    888  888 888  888 .d888888 888
888    888 888  888 888    Y88b 888 888  888 888  888 Y88b.
888    888 "Y888888 888     "Y88888 888  888 "Y888888  "Y888

Welcome to Hardhat v2.17.1

√ What do you want to do? · Create an empty hardhat.config.js
Config file created

Give Hardhat a star on Github if you're enjoying it!

     https://github.com/NomicFoundation/hardhat
```

## 介绍以下hardhat框架

**Hardhat**是围绕**task(任务)**和**plugins(插件)**的概念设计的。 **Hardhat **的大部分功能来自插件，作为开发人员，你[可以自由选择](https://hardhat.org/plugins/)你要使用的插件。

### Tasks(任务)

每次你从CLI运行**Hardhat**时，你都在运行任务。 例如 `npx hardhat compile`正在运行`compile`任务。 要查看项目中当前可用的任务，运行`npx hardhat`。 通过运行`npx hardhat help [task]`，可以探索任何任务。

> 提示：你可以创建自己的任务。 请查看创建任务指南。

### Plugins(插件)

**Hardhat** 不限制选择哪种工具，但是它确实内置了一些插件，所有这些也都可以覆盖。 大多数时候，使用给定工具的方法是将其集成到**Hardhat**中作为插件。

在本教程中，我们将使用Ethers.js和Waffle插件。 通过他们与以太坊进行交互并测试合约。 稍后将解释它们的用法。 要安装它们，请在项目目录中运行：

```bash
npm install --save-dev @nomiclabs/hardhat-ethers ethers @nomiclabs/hardhat-waffle ethereum-waffle chai
```

## 编写合约

创建一个contracts目录来存放我们的合约

编写一个简单的token

```solidity
// Solidity files have to start with this pragma.
// It will be used by the Solidity compiler to validate its version.
pragma solidity ^0.7.0;

// This is the main building block for smart contracts.
contract Token {
    // Some string type variables to identify the token.
    string public name = "My Hardhat Token";
    string public symbol = "MBT";

    // 固定发行量
    uint256 public totalSupply = 1000000;

    // An address type variable is used to store ethereum accounts.
    address public owner;

    // A mapping is a key/value map. Here we store each account balance.
    mapping(address => uint256) balances;

    /**
     * 合约构造函数
     *
     * The `constructor` is executed only once when the contract is created.
     * The `public` modifier makes a function callable from outside the contract.
     */
    constructor() public {
        // The totalSupply is assigned to transaction sender, which is the account
        // that is deploying the contract.
        balances[msg.sender] = totalSupply;
        owner = msg.sender;
    }

    /**
     * 代币转账.
     *
     * The `external` modifier makes a function *only* callable from outside
     * the contract.
     */
    function transfer(address to, uint256 amount) external {
        // Check if the transaction sender has enough tokens.
        // If `require`'s first argument evaluates to `false` then the
        // transaction will revert.
        require(balances[msg.sender] >= amount, "Not enough tokens");

        // Transfer the amount.
        balances[msg.sender] -= amount;
        balances[to] += amount;
    }

    /**
     * 读取某账号的代币余额
     *
     * The `view` modifier indicates that it doesn't modify the contract's
     * state, which allows us to call it without executing a transaction.
     */
    function balanceOf(address account) external view returns (uint256) {
        return balances[account];
    }
}
```

要编译合约，请在终端中运行 `npx hardhat compile` 。 `compile`任务是内置任务之一。

显示编译成功后，我们就可以使用合约了

### 编写测试用例

在项目根目录中创建一个名为`test`的新目录，并创建一个名为`Token.js`的新文件。

让我们从下面的代码开始。 接下来，我们将对其进行解释，但现在将其粘贴到`Token.js`中：

```jsx
const { expect } = require("chai");

describe("Token contract", function() {
  it("Deployment should assign the total supply of tokens to the owner", async function() {
    const [owner] = await ethers.getSigners();

    const Token = await ethers.getContractFactory("Token");

    const hardhatToken = await Token.deploy();
    await hardhatToken.deployed();

    const ownerBalance = await hardhatToken.balanceOf(owner.getAddress());
    expect(await hardhatToken.totalSupply()).to.equal(ownerBalance);
  });
});
```

在终端上运行`npx hardhat test`

运行成功后会看到

```bash
Compiled 1 Solidity file successfully

  Token contract
    ✔ Deployment should assign the total supply of tokens to the owner (1580ms)

  1 passing (2s)
```

这意味着测试通过了。 现在我们逐行解释一下：

```jsx
const [owner] =await ethers.getSigners();
```

ethers.js中的`Signer` 代表以太坊账户对象。 它用于将交易发送到合约和其他帐户。 在这里，我们获得了所连接节点中的帐户列表，在本例中节点为**Hardhat Network**，并且仅保留第一个帐户。

`ethers`变量在全局作用域下都可用。 如果你希望代码更明确，则可以在顶部添加以下这一行：

```jsx
const { ethers } = require("hardhat");
```

> 提示：要了解有关Signer的更多信息，可以查看Signers文档。

```jsx
constToken =await ethers.getContractFactory("Token");
```

ethers.js中的`ContractFactory`是用于部署新智能合约的抽象，因此此处的`Token`是用来实例代币合约的工厂。

```jsx
const hardhatToken =awaitToken.deploy();
```

在`ContractFactory`上调用`deploy()`将启动部署，并返回解析为`Contract`的`Promise`。 该对象包含了智能合约所有函数的方法。

```jsx
await hardhatToken.deployed();

```

当你调用`deploy()`时，将发送交易，但是直到该交易打包出块后，合约才真正部署。 调用`deployed()`将返回一个`Promise`，因此该代码将阻塞直到部署完成。

```jsx
const ownerBalance =await hardhatToken.balanceOf(owner.getAddress());

```

部署合约后，我们可以在`hardhatToken` 上调用合约方法，通过调用`balanceOf()`来获取所有者帐户的余额。

请记住，部署合约的帐户获得了全部代币，在使用 `hardhat-ethers` 插件时，默认情况下， `ContractFactory`和`Contract`实例连接到第一个签名者。 这意味着`owner`变量中的帐户执行了部署，而`balanceOf()`应该返回全部发行量。

```jsx
expect(await hardhatToken.totalSupply()).to.equal(ownerBalance);

```

在这里，再次使用`Contract`实例调用Solidity代码中合约函数。 `totalSupply()`返回代币的发行量，我们检查它是否等于`ownerBalance`。

判断相等，我们使用[Chai](https://www.chaijs.com/)，这是一个断言库。 这些断言函数称为“匹配器”，在此实际上使用的“匹配器”来自[Waffle](https://getwaffle.io/)。 这就是为什么我们使用`hardhat-waffle`插件，它让在以太坊上断言值变得更容易。 请查看Waffle文档中的[此部分](https://ethereum-waffle.readthedocs.io/en/latest/matchers.html)，了解以太坊特定匹配器的完整列表。

### 使用不同的账号

如果你需要从默认帐户以外的其他帐户(或ethers.js 中的 `Signer`)发送交易来测试代码，则可以在ethers.js的`Contract`中使用`connect()`方法来将其连接到其他帐户，像这样：

```jsx
const { expect } = require("chai");

describe("Transactions", function () {

  it("Should transfer tokens between accounts", async function() {
    const [owner, addr1, addr2] = await ethers.getSigners();

    const Token = await ethers.getContractFactory("Token");

    const hardhatToken = await Token.deploy();
    await hardhatToken.deployed();

    // Transfer 50 tokens from owner to addr1
    await hardhatToken.transfer(await addr1.getAddress(), 50);
    expect(await hardhatToken.balanceOf(await addr1.getAddress())).to.equal(50);

    // Transfer 50 tokens from addr1 to addr2
    await hardhatToken.connect(addr1).transfer(await addr2.getAddress(), 50);
    expect(await hardhatToken.balanceOf(await addr2.getAddress())).to.equal(50);
  });
})
```

### 完整覆盖测试

我们已经介绍了测试合约所需的基础知识，以下是代币的完整测试用例，其中包含有关Mocha以及如何构组织测试的许多信息。 我们建议你通读。

代码太长放仓库

```bash
PS D:\Code\hardhat-tutorial> npx hardhat test

  Token contract
    Deployment
      ✔ Should set the right owner
      ✔ Should assign the total supply of tokens to the owner
    Transactions
      ✔ Should transfer tokens between accounts (47ms)
      ✔ Should fail if sender doesn’t have enough tokens (75ms)
      ✔ Should update balances after transfers (61ms)

  5 passing (2s)
```

运行成功将显示以上内容

请记住，当你运行`npx hardhat test`时，如果合约在上次运行测试后发生了修改，则会对其进行重新编译。

## 用hardhat Network进行调试

**Hardhat**内置了**Hardhat Network ，这是一个专为开发而设计的以太坊网络。 它允许你部署合约，运行测试和调试代码。 这是Hardhat**所连接的默认网络，因此你无需进行任何设置即可工作。 你只需运行测试就好。

### solidity中使用console.log

在**Hardhat Network**上运行合约和测试时，你可以在Solidity代码中调用`console.log()`打印日志信息和合约变量。 你必须先从合约代码中导入**Hardhat **的`console.log`再使用它。

```solidity
pragma solidity ^0.6.0;

import "hardhat/console.sol";

contract Token {
  //...
}
```

就像在JavaScript中使用一样，将一些`console.log`添加到`transfer()`函数中：

```solidity
function transfer(address to, uint256 amount) external {
    console.log("Sender balance is %s tokens", balances[msg.sender]);
    console.log("Trying to send %s tokens to %s", amount, to);

    require(balances[msg.sender] >= amount, "Not enough tokens");

    balances[msg.sender] -= amount;
    balances[to] += amount;
}
```

## 部署到测试网络

准备好与其他人分享dApp后，你可能要做的就是将其部署到真实的以太坊网络中。 这样，其他人可以访问不在本地系统上运行的实例。

具有真实价值的以太坊网络被称为“主网”，然后还有一些不具有真实价值但能够很好地模拟主网的网络，它可以被其他人共享阶段的环境。 这些被称为“测试网”，以太坊有多个测试网：*Ropsten*，*Kovan*，*Rinkeby*和*Goerli*。 我们建议你将合约部署到*Ropsten*测试网。

在应用软件层，部署到测试网与部署到主网相同。 唯一的区别是你连接到哪个网络。 让我们研究一下使用ethers.js部署合约的代码是什么样的。

主要概念是`Signer`，`ContractFactory`和`Contract`，我们在[测试](https://hardhat.dev/tutorial/testing-contracts.html)部分中对此进行了解释。 与测试相比，并没有什么新的内容，因为当在测试合约时，实际上是在向开发网络进行部署。 因此代码非常相似或相同。

让我们在项目根目录的目录下创建一个新的目录`scripts`，并将以下内容粘贴到 `deploy.js`文件中：

```jsx
async function main() {

  const [deployer] = await ethers.getSigners();

  console.log(
    "Deploying contracts with the account:",
    await deployer.getAddress()
  );

  console.log("Account balance:", (await deployer.getBalance()).toString());

  const Token = await ethers.getContractFactory("Token");
  const token = await Token.deploy();

  await token.deployed();

  console.log("Token address:", token.address);
}

main()
  .then(() => process.exit(0))
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
```

为了在运行任何任务时指示**Hardhat**连接到特定的以太坊网络，可以使用`--network`参数。 像这样：`npx hardhat run scripts/deploy.js --network <network-name>`

### 部署到线上网络

要部署到诸如主网或任何测试网之类的线上网络，你需要在`hardhat.config.js` 文件中添加一个`network`条目。 在此示例中，我们将使用Ropsten，但你可以类似地添加其他网络：

```jsx
usePlugin("@nomiclabs/hardhat-waffle");

// Go to https://infura.io/ and create a new project
// Replace this with your Infura project ID
const INFURA_PROJECT_ID = "YOUR INFURA PROJECT ID";

// Replace this private key with your Ropsten account private key
// To export your private key from Metamask, open Metamask and
// go to Account Details > Export Private Key
// Be aware of NEVER putting real Ether into testing accounts
const ROPSTEN_PRIVATE_KEY = "YOUR ROPSTEN PRIVATE KEY";

module.exports = {
  networks: {
    ropsten: {
      url: `https://ropsten.infura.io/v3/${INFURA_PROJECT_ID}`,
      accounts: [`0x${ROPSTEN_PRIVATE_KEY}`]
    }
  }
};
```

我们这里使用[Infura](https://infura.io/)，但是你将url指向其他任何以太坊节点或网关都是可以。请你从[Infura](https://infura.io/) 网站复制 Project ID，替换`INFURA_PROJECT_ID`。

要在Ropsten上进行部署，你需要将ropsten-ETH发送到将要进行部署的地址中。 你可以从水龙头获得一些用于测试网的ETH，水龙头服务免费分发测试使用的ETH。 [这是Ropsten的一个水龙头](https://faucet.metamask.io/)，你必须在进行交易之前将Metamask的网络更改为Ropsten。

最后运行：

```bash
npx hardhat run scripts/deploy.js --network ropsten
```

如果一切顺利，你应该看到已部署的合约地址。

## hardhat和前端

如果要快速开始使用dApp或使用前端查看整个项目，可以使用我们的[hackathon模板库](https://github.com/nomiclabs/hardhat-hackathon-boilerplate)。

代码：[https://github.com/nomiclabs/hardhat-hackathon-boilerplate](https://github.com/nomiclabs/hardhat-hackathon-boilerplate)

### 前端模板哪些内容有：

- 本中使用的Solidity合约（在项目仓库的根目录中，你会发现本文的`Token`合约已经放在里面）
- 使用ethers.js和Waffle的测试用例
- 使用ethers.js与合约进行交互的最小前端

### 前端应用

在 `frontend/` 下你会发现一个简单的前端应用，它允许用户执行以下两项操作：

- 查看已连接钱包的账户余额
- 代币转账

这是一个单独的npm项目，是使用 `create-react-app`创建的，这意味着它使用了webpack和babel。

### 前端目录结构

`src`: 包含了所有代码

`src/components` : 包含了 react 组件

`src/components/Dapp.js` 是唯一具有业务逻辑的文件。 如果用作模板使用，请在此处用自己的代码替换它，其他组件仅渲染HTML，没有逻辑。

`src/contracts` ：具有合约的ABI和地址，这些由部署脚本自动生成。

### 如何使用

首先克隆代码库，然后部署合约：

```bash
cd hardhat-hackathon-boilerplate/
npm install
npx hardhat node
```

在这里，我们仅需要安装npm项目的依赖项，然后运行`npx hardhat node`启动一个可以供MetaMask连接的**Hardhat Network**。 在同一目录下的另一个终端中运行：

```bash
npx hardhat --network localhost run scripts/deploy.js
```

这会将合约部署到**Hardhat Network**。 完成此运行后：

```
cd hardhat-hackathon-boilerplate/frontend/
npm install
npm run start
```

启动react Web应用后，在浏览器中打开`http://localhost:3000/`，你应该看到以下内容：

![Hardhat 使用教程 · 图 1](./images/figure-01.png)

在MetaMask中将你的网络设置为`localhost:8545`，然后单击“Connect Wallet”按钮。 然后，你应该看到以下内容：

![Hardhat 使用教程 · 图 2](./images/figure-02.png)

前端代码正在检测到当前钱包余额为“ 0”，因此你将无法使用转账功能。运行：

```
npx hardhat --network localhost faucet <your address>

```

运行的是自定义**Hardhat**任务（faucet），该任务使用部署帐户的余额向你的地址发送100 MBT和1 ETH。 之后你就可以将代币发送到另一个地址。

你可以在[`/tasks/faucet.js`](https://github.com/nomiclabs/hardhat-hackathon-boilerplate/blob/master/tasks/faucet.js)中查看任务的代码， 它需要在`hardhat.config.js`引入。

```
$ npx hardhat --network localhost faucet 0x0987a41e73e69f60c5071ce3c8f7e730f9a60f90
Transferred 1 ETH and 100 tokens to 0x0987a41e73e69f60c5071ce3c8f7e730f9a60f90

```

在运行`npx hardhat node`的终端中，你还应该看到：

```
eth_sendTransaction
  Contract call:       Token#transfer
  Transaction:         0x460526d98b86f7886cd0f218d6618c96d27de7c745462ff8141973253e89b7d4
  From:                0xc783df8a850f42e7f7e57013759c285caa701eb6
  To:                  0x7c2c195cd6d34b8f845992d380aadb2730bb9c6f
  Value:               0 ETH
  Gas used:            37098 of 185490
  Block #8:            0x6b6cd29029b31f30158bfbd12faf2c4ac4263068fd12b6130f5655e70d1bc257

  console.log:
    Transferring from 0xc783df8a850f42e7f7e57013759c285caa701eb6 to 0x0987a41e73e69f60c5071ce3c8f7e730f9a60f90 100 tokens

```

上面显示了合约中`transfer()`函数的`console.log`输出，这是运行水龙头任务后Web应用的界面：

![Hardhat 使用教程 · 图 3](./images/figure-03.png)

试着去阅读这份代码。 里面有很多注释解释了代码所做的事情，它清楚地表明哪些代码是以太坊模板，哪些是实际的dApp逻辑。 让我们在项目中重用它非常方便。

## 9. 最后

恭喜你完成了本教程！

以下是在开发旅程中可能会有用的一些链接：

- [Hardhat模板工程](https://github.com/nomiclabs/hardhat-hackathon-boilerplate)
- [Hardhat's 文档](https://hardhat.org/getting-started/)
- [Telegram Hardhat Support Group](https://t.me/HardhatSupport)
- [Ethers.js 文档](https://docs.ethers.io/ethers.js/html/) 及 [ethers.js文档中文版](https://learnblockchain.cn/docs/ethers.js/)
- [Waffle 文档](https://getwaffle.io/)
- [Mocha 文档](https://mochajs.org/)
- [Chai 文档](https://www.chaijs.com/)

原文链接：[https://hardhat.org/tutorial/](https://hardhat.org/tutorial/)
