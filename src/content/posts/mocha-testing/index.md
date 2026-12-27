---
title: "测试框架 Mocha"
status: "published"
publishedAt: "2023-08-23T12:00:00+08:00"
summary: "用 describe 和 it 组织测试，通过钩子函数与异步示例理解各阶段的执行顺序。"
category: "工程工具"
tags: ["JavaScript", "测试", "Mocha", "Node.js"]
---

![文章封面](./images/photo-72f2e745a8e4.webp)

> [测试框架-Mocha | 登链社区 | 区块链技术社区 (learnblockchain.cn)](https://learnblockchain.cn/article/5110)

mocha是一款运行在nodejs上的测试框架，支持同步和异步测试，同时还支持TDD，BDD等多种测试风格。

```jsx
import { expect } from "chai";
import { ethers } from "hardhat";

describe("Adoption", function() {

    async function getInitAdopt() {
        const Adoption= await ethers.getContractFactory("Adoption");
        const adoption = await Adoption.deploy();
        return { adoption };
    }

    describe("adopt", () =>{
       it("Is there a petid equal to 9",async () => {
           const {adoption} = await getInitAdopt();
           adoption.adopt(9).then((data) => {
                expect(data).to.equal(9);
           });

       });
    });

    describe("getAdopters" ,  () => {

        it("Owner of petId 9 should be record", async () => {
            const {adoption} = await getInitAdopt();
            adoption.adopters(9).then((data) => {
                expect(data).to.equal(adoption.address);
            });
        });
    });

});
```

## 核心函数：describe和it

describe->函数我们称为测试套件，它的核心功能是来描述测试的流程

**基本语法：**

```jsx
javascriptCopy code
describe('描述', function() {
  // 测试用例和逻辑
});

```

**参数：**

- **`'描述'`**：一个描述性的字符串，用于说明正在测试的功能、模块或场景。
- **`function()`**：一个回调函数，在这个函数内编写包含测试用例的逻辑。

it->函数我们称为一个测试单元，它的功能是来执行具体的测试用例

通常情况下，**`describe`** 函数内会包含一个或多个 **`it`** 函数，用于编写实际的测试用例。每个 **`it`** 函数描述一个具体的测试案例，通过添加断言来验证测试的期望结果。

## 钩子函数

```jsx
describe('检查：函数执行', function () {
  before(function() {
    console.log('😁before钩子触发');
  });
  describe('测试：正常流', function() {
    it('类型返回： [object JSON]', function (done) {
      setTimeout(() => {
        assert.equal(函数(JSON), '[object JSON]');
        done();
      }, 1000);
    });
    it('类型返回： [object Number]', function() {
      assert.equal(函数(1), '[object Number]');
    });
  });
  describe('测试：异常流', function() {
    it('类型返回： [object Undefined]', function() {
      assert.equal(函数(undefined), '[object Undefined]');
    });
  });
  after(function() {
    console.log('😭after钩子触发');
  });
});
```

before: 在执行测试套件之前触发该钩子

after：在测试套件执行结束后触发该钩子

beforeEach：在每个测试单元执行之前触发该钩子

afterEach：在每个测试单元执行结束后触发该钩子

## 支持异步

```jsx
it('类型返回： [object JSON]',function (done) {
  setTimeout(() => {
    assert.equal(getTag(JSON), '[object JSON]');
done();
  }, 1000);
});

```

mocha支持两种方式的异步代码，一种是回调函数直接返回一个Promise，一种是支持在回调函数中传参数done，手动调用done函数来结束用例
