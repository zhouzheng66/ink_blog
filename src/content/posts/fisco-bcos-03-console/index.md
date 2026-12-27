---
title: "联盟链第三讲 · BCOS 控制台"
status: "published"
publishedAt: "2023-04-02T12:00:00+08:00"
summary: "通过控制台部署和调用合约，比较 get 与 set 执行前后区块的变化。"
category: "联盟链"
seriesOrder: 3
tags: ["联盟链", "FISCO-BCOS", "智能合约", "合约部署"]
---

![文章封面](./images/photo-8b9026eeeed5.webp)

## BCOS控制台概述

是FISCO BCOS 2.0重要的交互式客户端工具，它通过java SDK与区块链节点建立连接，实现对区块链节点数据的读写访问请求 例如：

- 查询区块链状态
- 管理区块链节点
- 部署并调用智能合约

此外，控制台还提供一个合约的编译工具，用户可以方便快捷的将Solidity合约文件编译为Java合约文件

### 环境准备

安装条件

- 搭建FISCO BCOS区块链（这个我们在上一篇文章中做的）
- 安装java（推荐使用java 14）

版本信息

- 控制台2.6+基于java SDK实现
- 控制台1.X系列基于Web3SDK实现

安装包下载

[下载网址](https://gitee.com/FISCO-BCOS/console/raw/master-2.0/tools/download_console.sh)

 ~/fisco/nodes/127.0.0.1y/download_console.sh(直接运行脚本文件)

---

接下来让我们看下我们下载的东西

打开console文件夹

![联盟链第三讲 · BCOS 控制台 · 图 1](./images/figure-01.png)

apps # 控制台jia包目录

— console.jar

lib # 相关依赖的jar包目录

conf

config-example.toml # 配置文件
group-generate-config.toml # 创建群组的配置文件`log4j.properties` # 日志配置文件

contracts 合约所在的目录 会有几个示例合约

`start.sh` 控制台启动脚本

get_account.sh # 账户生成脚本

get_gm_account # 账户生成脚本 国密版

`so12java.sh` solidity合约文件编译成java合约文件开发工具脚本

## 控制台的配置和运行

### 配置文件

在使用时，控制台通过channel_port与底层区块链进行交互，需要首先设置配置文件console/conf/config.toml

1. 先把config-example.toml文件复制成正式的配置文件 `cp -n config-example.toml config.topm`  下面为上面的信息

```toml
[cryptoMaterial]

certPath = "conf"
[network]
peers=["127.0.0.1:20200", "127.0.0.1:20201"]
[account]
keyStoreDir = "account"         # The directory to load/store the account file, default is "account"
# accountFilePath = ""          # The account file path (default load from the path specified by the keyStoreDir)
accountFileFormat = "pem"       # The storage format of account file (Default is "pem", "p12" as an option)
[threadPool]
maxBlockingQueueSize = "102400"
```

cryptoMaterial 加密材料，指定证书路径
network 网络信息，对等节点的连接地址和端口号
account 账户信息，指定加载/存储账户文件路径

1. 把前面的SDK文件考培到当前文件目录下 `cp -r ~/fisco/nodes/127.0.0.1/sdk/* ./`
2. 启动控制台 `cd ../ && bash start.sh`

![联盟链第三讲 · BCOS 控制台 · 图 2](./images/figure-02.png)

## 控制台命令列表及使用

输入help获取命令列表

### 控制台命令列表

- addObserver Add an observer node
- addPeers Add more connected peers to the node p2p network
- addSealer Add a sealer node
- call Call a contract by a function and parameters
- callByCNS Call a contract by a function and parameters by CNS
- chargeGas Charge specified gas for the given account
- create Create table by sql
- deductGas Deduct specified gas from the given account
- delete Remove records by sql
- deploy Deploy a contract on blockchain
- deployByCNS Deploy a contract on blockchain by CNS
- desc Description table information
- erasePeers Remove connected peers of the node p2p network
- quit([quit, q, exit]) Quit console
- freezeAccount Freeze the account
- freezeContract Freeze the contract
- generateGroup Generate a group for the specified node
- generateGroupFromFile Generate group according to the specified file
- getAccountStatus GetAccountStatus of the account
- getAvailableConnections Get the connection information of the nodes connected with the sdk
- getBatchReceiptsByBlockHashAndRange Get batched transaction receipts according to block hash and the transaction range
- getBatchReceiptsByBlockNumberAndRange Get batched transaction receipts according to block number and the transaction range
- getBlockByHash Query information about a block by hash
- getBlockByNumber Query information about a block by number
- getBlockHashByNumber Query block hash by block number
- getBlockHeaderByHash Query information about a block header by hash
- getBlockHeaderByNumber Query information about a block header by block number
- getBlockNumber Query the number of most recent block
- getCode Query code at a given address
- getConsensusStatus Query consensus status
- getContractStatus Get the status of the contract
- getCryptoType Get the current crypto type
- getCurrentAccount Get the current account info
- getDeployLog Query the log of deployed contracts
- getGroupConnections Get the node information of the group connected to the SDK
- getGroupList Query group list
- getGroupPeers Query nodeId list for sealer and observer nodes
- getNodeIDList Query nodeId list for all connected nodes
- getNodeInfo Query the specified node information.
- getNodeVersion Query the current node version
- getObserverList Query nodeId list for observer nodes.
- getPbftView Query the pbft view of node
- getPeers Query peers currently connected to the client
- getPendingTransactions Query pending transactions
- getPendingTxSize Query pending transactions size
- getSealerList Query nodeId list for sealer nodes
- getSyncStatus Query sync status
- getSystemConfigByKey Query a system config value by key
- getTotalTransactionCount Query total transaction count
- getTransactionByBlockHashAndIndex Query information about a transaction by block hash and transaction index position
- getTransactionByBlockNumberAndIndex Query information about a transaction by block number and transaction index position
- getTransactionByHash Query information about a transaction requested by transaction hash
- getTransactionByHashWithProof Query the transaction and transaction proof by transaction hash
- getTransactionReceipt Query the receipt of a transaction by transaction hash
- getTransactionReceiptByHashWithProof Query the receipt and transaction receipt proof by transaction hash
- grantCNSManager Grant permission for CNS by address
- grantCharger Grant the charge permission for the given account
- grantCommitteeMember Grant the account committee member
- grantContractStatusManager Grant contract authorization to the user
- grantContractWritePermission Grant the account the contract write permission.
- grantDeployAndCreateManager Grant permission for deploy contract and create user table by address
- grantNodeManager Grant permission for node configuration by address
- grantOperator Grant the account operator
- grantSysConfigManager Grant permission for system configuration by address
- grantUserTableManager Grant permission for user table by table name and address
- insert Insert records by sql
- listAbi List functions and events info of the contract.
- listAccount List the current saved account list
- listCNSManager Query permission information for CNS
- listChargers List the accounts that have the permission to charge/deduct gas
- listCommitteeMembers List all committee members
- listContractStatusManager List the authorization of the contract
- listContractWritePermission Query the account list which have write permission of the contract.
- listDeployAndCreateManager Query permission information for deploy contract and create user table
- listDeployContractAddress List the contractAddress for the specified contract
- listNodeManager Query permission information for node configuration
- listOperators List all operators
- listSysConfigManager Query permission information for system configuration
- listUserTableManager Query permission for user table information
- loadAccount Load account for the transaction signature
- newAccount Create account
- queryCNS Query CNS information by contract name and contract version
- queryCommitteeMemberWeight Query the committee member weight
- queryGroupStatus Query the status of the specified group of the specified node
- queryPeers Query the configured connected node list of the p2p network
- queryRemainGas Query remain gas for the given account
- queryThreshold Query the threshold
- queryVotesOfMember Query votes of a committee member.
- queryVotesOfThreshold Query votes of updateThreshold operation
- recoverGroup Recover the specified group of the specified node
- registerCNS RegisterCNS information for the given contract
- removeGroup Remove the specified group of the specified node
- removeNode Remove a node
- revokeCNSManager Revoke permission for CNS by address
- revokeCharger Revoke the charge permission from the given account
- revokeCommitteeMember Revoke the account from committee member
- revokeContractStatusManager Revoke contract authorization to the user
- revokeContractWritePermission Revoke the account the contract write permission
- revokeDeployAndCreateManager Revoke permission for deploy contract and create user table by address
- revokeNodeManager Revoke permission for node configuration by address
- revokeOperator Revoke the operator
- revokeSysConfigManager Revoke permission for system configuration by address
- revokeUserTableManager Revoke permission for user table by table name and address
- switch([s]) Switch to a specific group by group ID
- select Select records by sql
- setSystemConfigByKey Set a system config value by key
- startGroup Start the specified group of the specified node
- stopGroup Stop the specified group of the specified node
- unfreezeAccount Unfreeze the account
- unfreezeContract Unfreeze the contract
- update Update records by sql
- updateCommitteeMemberWeight Update the committee member weight
- updateThreshold Update the threshold

### 合约相关命令

- 利用CNS部署和调用合约（推荐）
    - 部署合约：deployByCNS
    - 调用合约：callByCNS
    - 查询CNS部署合约信息：queryCNS
- 普通部署和调用合约
    - 部署合约：depoly
    - 调用合约：call
- 其他命令
    - 查询区块高度：getBlockNumber
    - 查询共识节点列表：getSealerList
    - 查询交易回执信息：getTransactionTReceipt
    - 切换群组：switch

### 账户管理 *Account

newAccount 创建新账户

listAccount 账户列表

## 在控制台中编译部署智能合约

### 部署合约

前文提到我们加载控制台后会在contracts目录下给我们创建几个示例合约，我们先部署这HelloWorld实例合约来试一下

```solidity
pragma solidity>=0.4.24 <0.6.11;

contract HelloWorld {
    string name;

    constructor() public {
        name = "Hello, World!";
    }

    function get() public view returns (string memory) {
        return name;
    }

    function set(string memory n) public {
        name = n;
    }
}
```

![联盟链第三讲 · BCOS 控制台 · 图 3](./images/figure-03.png)

会生成交易hash，合约当前地址，显示当前账户

### 调用合约

![联盟链第三讲 · BCOS 控制台 · 图 4](./images/figure-04.png)

说一下这个区块的产生 是部署合约的时候产生的，调用合约并没有产生新的区块，因为我们使用get查询区块链上的信息，没有产生交易，所以没有新的区块产生，接下来我们使用set试着修改链上的数据

![联盟链第三讲 · BCOS 控制台 · 图 5](./images/figure-05.png)

可以看到产生了新的区块
