---
title: "Ethernaut 09 · King"
status: "published"
publishedAt: "2023-01-01T12:00:00+08:00"
summary: "一次转账失败后，游戏流程还能继续吗？"
category: "Ethernaut"
seriesOrder: 9
tags: ["Ethernaut", "合约安全", "拒绝服务", "外部调用"]
---

![文章封面](./images/photo-8969db087de4.webp)

如果transfer执行失败会进行回退，而call和send函数则不是，而是返回一个false，因此这就是为什么需要检查call和send的返回值的原因。

以下是原函数的回退函数，我们需要做的就是我们成为国王后，限制这个合约向我们的账户进行转账，这样函数就会卡在transfer（）不会继续向后执行

```solidity
receive() external payable {
require(msg.value >= prize || msg.sender == owner);
payable(king).transfer(msg.value);
king = msg.sender;
prize = msg.value;
}
```

因此直接写个合约，在里面fallback抛出异常即可。

这样别人就不能调用transfor函数，就不能称为新的国王
