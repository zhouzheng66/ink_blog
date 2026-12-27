---
title: "Chai 断言库使用笔记"
status: "published"
publishedAt: "2023-09-03T12:00:00+08:00"
summary: "按断言方法整理示例，方便写 Mocha 测试时查找合适的比较方式。"
category: "工程工具"
tags: ["JavaScript", "测试", "Chai", "断言"]
---

![文章封面](./images/photo-84a47122f995.webp)

> 文章来源说明[学习Chai断言库 - 掘金 (juejin.cn)](https://juejin.cn/post/6844903712876412942)[https://www.chaijs.com/](https://www.chaijs.com/)

## Chai是什么？

`Chai`是一个可以在`node`和`浏览器`环境运行的`BDD`/`TDD`断言库，可以和任何JavaScript测试框架结合。

- BDD（Behavior Driven Development行为驱动开发）
    - 是一种敏捷软件开发的技术，它鼓励软件项目中的开发者、QA和非技术人员或商业参与者之间的协作(`做正确的事`)
- TDD（Test-Driven Development测试驱动开发）
    - 测试先于编写代码的思想用于指导软件开发(`正确的做事`)

## 安装

npm install chai

### 语言链

下面语言链仅为了提高断言的`可读性`

- to
- be
- been
- is
- that
- which
- and
- has
- have
- with
- at
- of
- same
- but
- does

### .not

否定所有断言

```

复制代码
// 这个函数没有异常expect(function () {}).to.not.throw();
// 这个对象没有b属性expect({a: 1}).to.not.have.property('b');
// 它是一个数组，里面里面不包含3expect([1, 2]).to.be.an('array').that.does.not.include(3);

```

你可以使用`.not`否定任何断言但一般不建议这样做。通常最好断言给出一个预期的值。

```

复制代码
expect(2).to.equal(2); // 推荐expect(2).to.not.equal(1); // 不推荐
```

### .deep

让`.equal`,`.include`,`.members`,`.keys`和,`.property`去判断值相等，而不是严格的相等(`===`)

```

复制代码
expect({a: 1}).to.deep.equal({a: 1});
expect({a: 1}).to.not.equal({a: 1});

expect([{a: 1}]).to.deep.include({a: 1});
expect([{a: 1}]).to.not.include({a: 1});

expect({x: {a: 1}}).to.deep.include({x: {a: 1}});
expect({x: {a: 1}}).to.not.include({x: {a: 1}});

expect([{a: 1}]).to.have.deep.members([{a: 1}]);
expect([{a: 1}]).to.not.have.members([{a: 1}]);

expect(new Set([{a: 1}])).to.have.deep.keys([{a: 1}]);
expect(new Set([{a: 1}])).to.not.have.keys([{a: 1}]);

expect({x: {a: 1}}).to.have.deep.property('x', {a: 1});
expect({x: {a: 1}}).to.not.have.property('x', {a: 1});

```

### .nested

在所有的`.property`和`.include`使用`.`和`[]`语法

```

复制代码
expect({a: {b: ['x', 'y']}}).to.have.nested.property('a.b[1]');
expect({a: {b: ['x', 'y']}}).to.nested.include({'a.b[1]': 'y'});

```

如果原属性名称包含`.`和`[]`，需要使用`\\`来转义

```

复制代码
expect({'.a': {'[b]': 'x'}}).to.have.nested.property('\\.a.\\[b\\]');
expect({'.a': {'[b]': 'x'}}).to.nested.include({'\\.a.\\[b\\]': 'x'});

```

`.nested`不能和`.own`结合使用

### .own

`.property`和`.include`中忽略继承的属性

```

复制代码
Object.prototype.b = 2;

expect({a: 1}).to.have.own.property('a');
expect({a: 1}).to.have.property('b').but.not.own.property('b');

expect({a: 1}).to.own.include({a: 1});
expect({a: 1}).to.include({b: 2}).but.not.own.include({b: 2});

```

`.own`不能和`.nested`结合使用

### .ordered

在`.members`断言中保持相同的顺序

```

复制代码
expect([1, 2]).to.have.ordered.members([1, 2])
  .but.not.have.ordered.members([2, 1]);

```

当`.include`和`.ordered`结合时，排序从数组头部开始

```

复制代码
expect([1, 2, 3]).to.include.ordered.members([1, 2])
  .but.not.include.ordered.members([2, 3]);

```

### .any

在`.keys`之前使用包含任意一个

```

复制代码
expect({ a: 1, b: 2 }).to.have.any.keys('b', 'd');

```

### .all

在`.keys`之前使用包含所有

```

复制代码
expect({ a: 1, b: 2 }).to.have.all.keys('a', 'b');

```

### .a(type[, msg])/.an(type[, msg])

- @param { String } type
- @param { String } msg *optional*

判断是什么类型

```

复制代码
expect('foo').to.be.a('string');
expect({ a: 1 }).to.be.an('object');
expect(null).to.be.a('null');
expect(undefined).to.be.an('undefined');
expect(new Error).to.be.an('error');
expect(Promise.resolve()).to.be.a('promise');
expect(new Float32Array).to.be.a('float32array');
expect(Symbol()).to.be.a('symbol');

// 支持对象自定义类型，通过设置`Symbol.toStringTag`var myObj = {
  [Symbol.toStringTag]: 'myCustomType'};

expect(myObj).to.be.a('myCustomType').but.not.an('object');

```

如果使用`.a`来断言类型一般放在前面。避免因为其它操作导致的异常。

```

复制代码
expect([1, 2, 3]).to.be.an('array').that.includes(2);
expect([]).to.be.an('array').that.is.empty;

```

`.a`也可以当作语言链来提高可读性

```

复制代码
expect({b: 2}).to.have.a.property('b');

```

### .include(val[, msg])

别名`.includes`,`.contain`和`.contains`

可以判断`字符串`,`数组中的成员`和`对象的属性`

```

复制代码
expect('foobar').to.include('oo');
expect([1, 2, 3]).to.include(2);
expect({a: 1, b: 2, c: 3}).to.include({a: 1, b: 2});

```

### .ok

判断目标为真值（`==`）

```

复制代码
// 推荐使用expect(1).to.equal(1);
// 不推荐使用expect(1).to.be.ok;

// 推荐使用expect(true).to.be.true;
// 不推荐使用expect(true).to.be.ok;

```

### .true

判断目标为`真`值（`===`）

```

复制代码
expect(true).to.be.true;

```

### .false

判断目标为`假`值（`===`）

```

复制代码
expect(false).to.be.false;

```

### .null

判断目标为`null`值（`===`）

```

复制代码
expect(null).to.be.null;

```

### .undefined

判断目标为`undefined`值（`===`）

```

复制代码
expect(1).to.not.be.undefined;

```

### .NaN

判断目标为非数字

```

复制代码
expect(NaN).to.be.NaN;
expect('foo').to.not.be.NaN;

```

### .exist

判断目标不是`null`或`undefined`

```

复制代码
expect(1).to.exist;

```

### .empty

判断`字符串`或`数组`的`length`为`0`,`map`或`set`的`size`为`0`,`非函数对象`的`自身没有属性`

```

复制代码
expect([]).to.be.empty;
expect('').to.be.empty;
expect(new Set()).to.be.empty;
expect(new Map()).to.be.empty;
expect({}).to.be.empty;

```

### .arguments/.Arguments

断言目标是一个`arguments`对象

```

复制代码
function test () {
  expect(arguments).to.be.arguments;
}

test();

```

### .equal(val[, msg])

- @param { Mixed } val
- @param { String } msg *optional*

别名`.equals`,`.eq`和`.equal`

断言目标严格相等(`===`)

```

复制代码
expect(1).to.equal(1);
expect('foo').to.equal('foo');

```

### .eql(obj[, msg])

- @param { Mixed } val
- @param { String } msg *optional*

断言目标深度值，相当于(`.deep.equal`)

```

复制代码
expect({a: 1}).to.eql({a: 1}).but.not.equal({a: 1});

```

### .above(n[, msg])

- @param { Number } n
- @param { String } msg *optional*

断言目标值大于(`n`),或者在链前面增加`.lengthOf`来判断目标的`length`

```

复制代码
expect(2).to.be.above(1);

expect('foo').to.have.lengthOf(3); // Recommendedexpect('foo').to.have.lengthOf.above(2); // Not recommendedexpect([1, 2, 3]).to.have.lengthOf(3); // Recommendedexpect([1, 2, 3]).to.have.lengthOf.above(2); // Not recommended
```

### .least(n[, msg])

- @param { Number } n
- @param { String } msg *optional*

断言目标值大于或等于(`n`),或者在链前面增加`.lengthOf`来判断目标的`length`

```

复制代码
expect(2).to.be.above(1);
expect(2).to.be.at.least(2);

expect('foo').to.have.lengthOf(3); // Recommendedexpect('foo').to.have.lengthOf.at.least(2); // Not recommendedexpect([1, 2, 3]).to.have.lengthOf(3); // Recommendedexpect([1, 2, 3]).to.have.lengthOf.at.least(2); // Not recommended
```

### .below

与`above`相反

```

复制代码
expect(1).to.be.below(2);

```

### .most

与`least`相反

```

复制代码
expect(1).to.be.most(2);
expect(2).to.be.most(2);

```

### .within(start, finish[, msg])

- @param { Number } start lower bound inclusive
- @param { Number } finish upper bound inclusive
- @param { String } msg *optional*

判断目标在范围区间，或者在链前面增加`.lengthOf`来判断目标的`length`

```

复制代码
expect(2).to.be.within(1, 3);
expect(2).to.be.within(2, 3);
expect(2).to.be.within(1, 2);
expect('foo').to.have.lengthOf.within(2, 4);

expect([1, 2, 3]).to.have.lengthOf.within(2, 4);

```

### .instanceof(constructor[, msg])/.instanceOf(constructor[, msg])

- @param { Constructor } constructor
- @param { String } msg *optional*

通过`constructor`判断是一个实例

```

复制代码
function Cat () { }

expect(new Cat()).to.be.an.instanceof(Cat);
expect([1, 2]).to.be.an.instanceof(Array);

```

由于`ES5`限制，当使用如`Babel`或`TypeScript`转换时`.instanceof`可能并不总是按预期工作。特别是，当子类化内置对象（如`Array`，`Error`和`Map`）时，它可能会产生意外的结果。具体参考详细文档[Babel](https://link.juejin.cn/?target=https%3A%2F%2Fbabeljs.io%2Fdocs%2Fen%2Fcaveats%2F%23classes) ,[TypeScript](https://link.juejin.cn/?target=https%3A%2F%2Fgithub.com%2FMicrosoft%2FTypeScript%2Fwiki%2FBreaking-Changes%23extending-built-ins-like-error-array-and-map-may-no-longer-work)

### .property(name[, val[, msg]])

- @param { String } name
- @param { Mixed } val (optional)
- @param { String } msg *optional*

断言目标有没有这个属性,`val`有值判断该属性的值是不是相等（`===`）

```

复制代码
expect({a: 1}).to.have.property('a');
expect({ a: 1 }).to.have.property('a', 1);
// 该目标有a属性并且值是一个number类型expect({ a: 1 }).to.have.property('a').that.is.a('number');

```

### .ownPropertyDescriptor(name[, descriptor[, msg]])

- @param { String } name
- @param { Object } descriptor *optional*
- @param { String } msg *optional*

别名`.haveOwnPropertyDescriptor`

断言目标属性是否存在，如果给定了`descriptor`则必须符合规则

```

复制代码
expect({ a: 1 }).to.have.ownPropertyDescriptor('a');
expect({ a: 1 }).to.have.ownPropertyDescriptor('a', {
  configurable: true,
  enumerable: true,
  writable: true,
  value: 1,
});
// .ownPropertyDescriptor将断言改为属性描述符对象expect({ a: 1 }).to.have.ownPropertyDescriptor('a')
  .that.has.property('enumerable', true);

```

### .lengthOf(n[, msg])

- @param { Number } n
- @param { String } msg *optional*

断言目标`length`

```

复制代码
expect([1, 2, 3]).to.have.lengthOf(3);
expect('foo').to.have.lengthOf(3);

```

### .match(re[, msg])/.matches(re[, msg])

- @param { RegExp } re
- @param { String } msg *optional*

断言目标正则匹配

```

复制代码
expect('foobar').to.match(/^foo/);

```

### .string(str[, msg])

- @param { String } str
- @param { String } msg *optional*

断言目标包含子串

```

复制代码
expect('foobar').to.have.string('bar');

```

### .keys(key1[, key2[, …]])/.key(key1[, key2[, …]])

- @param { String | Array | Object } keys
1. 断言目标为`object`,`array`,`map` 和`set`的`keys`
2. 默认会匹配所有的`keys`，如果只需要匹配一个可以在前面加上`.any`

```

复制代码
expect({a: 1, b: 2}).to.have.all.keys('a', 'b');
expect(['x', 'y']).to.have.all.keys(0, 1);

expect({a: 1, b: 2}).to.have.all.keys(['a', 'b']);
expect(['x', 'y']).to.have.all.keys([0, 1]);

expect({a: 1, b: 2}).to.have.all.keys({a: 4, b: 5}); // ignore 4 and 5expect(['x', 'y']).to.have.all.keys({0: 4, 1: 5}); // ignore 4 and 5// map和set会比较值(===)expect(new Set([{ a: 1 }])).to.have.all.deep.keys([{ a: 1 }]);

expect({ a: 1, b: 2 }).to.have.any.keys('a');

```

### .throw([errorLike], [errMsgMatcher], [msg])

- @param { Error | ErrorConstructor } errorLike
- @param { String | RegExp } errMsgMatcher error message
- @param { String } msg *optional*
- @see [developer.mozilla.org/en/JavaScri…](https://link.juejin.cn/?target=https%3A%2F%2Fdeveloper.mozilla.org%2Fen%2FJavaScript%2FReference%2FGlobal_Objects%2FError%23Error_types)

别名 `.throws`,`.Throw`

断言目标抛出异常

```

复制代码
var err = new TypeError('Illegal salmon!');
var badFn = function () { throw err; };

expect(badFn).to.throw();
expect(badFn).to.throw(TypeError);
expect(badFn).to.throw(err);
expect(badFn).to.throw('salmon');
expect(badFn).to.throw(/salmon/);
expect(badFn).to.throw(TypeError, 'salmon');
expect(badFn).to.throw(TypeError, /salmon/);
expect(badFn).to.throw(err, 'salmon');

```

### .respondTo(method[, msg])/.respondsTo(method[, msg])

- @param { String } method
- @param { String } msg *optional*

目标为非函数对象时，断言有没有方法

```

复制代码
function Cat () {}
Cat.prototype.meow = function () {};

expect(new Cat()).to.respondTo('meow');

```

目标是一个函数时，判断目标`prototype`有没有改方法

```

复制代码
function Cat () {}
Cat.prototype.meow = function () {};

expect(Cat).to.respondTo('meow');

```

### .itself

`.respondTo`添加`.itself`,判断它自身有没有该方法而不是从`prototype`判断

```

复制代码
function Cat() { }
Cat.prototype.meow = function () { };
Cat.hiss = function () { };

expect(Cat).itself.to.respondTo('hiss').but.not.respondTo('meow');

```

### .satisfy(matcher[, msg])

- @param { Function } matcher
- @param { String } msg *optional*

断言目标值在给定的函数中返回真值

```

复制代码
expect(1).to.satisfy(function(num) {
  return num > 0;
});

```

### .closeTo(expected, delta[, msg])/.approximately(expected, delta[, msg])

- @param { Number } expected
- @param { Number } delta
- @param { String } msg *optional*

断言目标值在`expected`的+/-`delta`范围内

```

复制代码
expect(1).to.satisfy(function(num) {
  return num > 0;
});

```

### .members(set[, msg])

- @param { Array } set
- @param { String } msg *optional*

```

复制代码
// 断言目标数组具有相同的数组成员expect([1, 2, 3]).to.have.members([2, 1, 3]);
expect([1, 2, 2]).to.have.members([2, 1, 2]);
// 成员比较使用===expect([{a: 1}]).to.have.deep.members([{a: 1}]);
// 使用.ordered需比对顺序（不是排序比对）expect([1, 2, 3]).to.have.ordered.members([1, 2, 3]);
// 包含部分成员expect([1, 2, 3]).to.include.members([1, 2]);
// 重复的元素将被忽略expect([1, 2, 3]).to.include.members([1, 2, 2, 2]);

```

### .oneOf(list[, msg])

- @param { Array.<*> } list
- @param { String } msg *optional*

断言目标属于`list`中的一个

```

复制代码
expect(1).to.be.oneOf([1, 2, 3]);

```

### .change(object[, prop[, msg]])/.changes(object[, prop[, msg]])

- @param { Object } object
- @param { String } prop name *optional*
- @param { String } msg *optional*

断言属性是不是发生改变

```

复制代码
var myObj = { dots: '' }
  , addDot = function () { myObj.dots += '.'; };

expect(addDot).to.change(myObj, 'dots');

```

### .increase(subject[, prop[, msg]])/increases

- @param { Object } object
- @param { String } prop name *optional*
- @param { String } msg *optional*

断言目标属性值增加了多少

```

复制代码
var myObj = {val: 1}
  , addTwo = function () { myObj.val += 2; };

expect(addTwo).to.increase(myObj, 'val').by(2);

```

### .decrease(subject[, prop[, msg]])/.decreases

- @param { Object } object
- @param { String } prop name *optional*
- @param { String } msg *optional*

断言目标属性值减少了多少

```

复制代码
var myObj = {val: 1}
  , subtractTwo = function () { myObj.val -= 2; };

expect(subtractTwo).to.decrease(myObj, 'val').by(2);

```

### .by(delta[, msg])

- @param { Number } delta
- @param { String } msg *optional*

跟随`.increase`时断言主语增加了多少

```

复制代码
var myObj = {val: 1}
  , addTwo = function () { myObj.val += 2; };

expect(addTwo).to.increase(myObj, 'val').by(2);

```

### .extensible

断言目标可扩展（可添加新属性）

```

复制代码
expect({a: 1}).to.be.extensible;

```

### .sealed

断言目标是密封的（不能添加新属性，已存在属性不能修改和删除）

```

复制代码
var sealedObject = Object.seal({});
var frozenObject = Object.freeze({});

expect(sealedObject).to.be.sealed;
expect(frozenObject).to.be.sealed;
expect(1).to.be.sealed;

```

### .frozen

断言目标是冻结的（不能添加新属性，已存在属性不能修改和删除）

```

复制代码
var frozenObject = Object.freeze({});

expect(frozenObject).to.be.frozen;
expect(1).to.be.frozen;

```

### .finite

断言目标是一个数字不是`Nan`和正负`无穷大`

```

复制代码
expect(1).to.be.finite;

```

## TDD

除语法糖外，`assert`和node.js的非常相似，`assert`是三种断言风格唯一不支持链式调用的

### assert(expression, message)

- @param { Mixed } 测试表达式为真
- @param { String } 显示错误消息

```

复制代码
assert('foo' !== 'bar', 'foo is not bar');
assert(Array.isArray([]), 'empty arrays are arrays');

```

### .isOk(object, [message])

- @param { Mixed } object to test
- @param { String } message

断言`object`为真

```

复制代码
assert.isOk('everything', 'everything is ok');
assert.isOk(false, 'this will fail');

```

### .isOk(object, [message])

- @param { Mixed } object to test
- @param { String } message

断言`object`为假

```

复制代码
assert.isNotOk('everything', 'this will fail');
assert.isNotOk(false, 'this will pass');

```

### .equal(actual, expected, [message])

- @param { Mixed } actual
- @param { Mixed } expected
- @param { String } message

断言`actual`==`expected`

```

复制代码
assert.equal(3, '3', '== coerces values to strings');

```

### .notEqual(actual, expected, [message])

- @param { Mixed } actual
- @param { Mixed } expected
- @param { String } message

断言`actual`!=`expected`

```

复制代码
assert.notEqual(3, 4, 'these numbers are not equal');

```

### .strictEqual(actual, expected, [message])

- @param { Mixed } actual
- @param { Mixed } expected
- @param { String } message

断言`actual`===`expected`

```

复制代码
assert.strictEqual(true, true, 'these booleans are strictly equal');

```

### .notStrictEqual(actual, expected, [message])

- @param { Mixed } actual
- @param { Mixed } expected
- @param { String } message

断言`actual`!==`expected`

```

复制代码
assert.notStrictEqual(3, '3', 'no coercion for strict equality');

```

### .deepEqual(actual, expected, [message])

- @param { Mixed } actual
- @param { Mixed } expected
- @param { String } message

断言`actual`对象与`expected`对象属性值相等

```

复制代码
assert.deepEqual({ tea: 'green' }, { tea: 'green' });

```

### .notDeepEqual(actual, expected, [message])

- @param { Mixed } actual
- @param { Mixed } expected
- @param { String } message

断言`actual`对象与`expected`对象属性值不相等

```

复制代码
assert.notDeepEqual({ tea: 'green' }, { tea: 'jasmine' });

```

### .isAbove(valueToCheck, valueToBeAbove, [message])

- @param { Mixed } valueToCheck
- @param { Mixed } valueToBeAbove
- @param { String } message

断言`valueToCheck`>`valueToBeAbove`

```

复制代码
assert.isAbove(5, 2, '5大于2');

```

### .isAtLeast(valueToCheck, valueToBeAbove, [message])

- @param { Mixed } valueToCheck
- @param { Mixed } valueToBeAbove
- @param { String } message

断言`valueToCheck`>=`valueToBeAbove`

```

复制代码
assert.isAtLeast(5, 2, '5大于等于2');
assert.isAtLeast(3, 3, '3大于等于3');

```

### .isBelow(valueToCheck, valueToBeAbove, [message])

- @param { Mixed } valueToCheck
- @param { Mixed } valueToBeAbove
- @param { String } message

断言`valueToCheck`<`valueToBeAbove`

```

复制代码
assert.isBelow(3, 6, '3 is strictly less than 6');

```

### .isAtMost(valueToCheck, valueToBeAbove, [message])

- @param { Mixed } valueToCheck
- @param { Mixed } valueToBeAbove
- @param { String } message

断言`valueToCheck`>=`valueToBeAbove`

```

复制代码
assert.isAtMost(3, 6, '3 is less than or equal to 6');
assert.isAtMost(4, 4, '4 is less than or equal to 4');

```

### .isTrue(value, [message])

- @param { Mixed } value
- @param { String } message

```

复制代码
var teaServed = true;
assert.isTrue(teaServed, 'the tea has been served');

```

### .isNotTrue(value, [message])

- @param { Mixed } value
- @param { String } message

```

复制代码
var tea = 'tasty chai';
assert.isNotTrue(tea, 'great, time for tea!');
assert.isTrue(teaServed, 'the tea has been served');
```

作者：hengkx　

链接：https://juejin.cn/post/6844903712876412942

来源：稀土掘金。著作权归作者所有。商业转载请联系作者获得授权，非商业转载请注明出处。
