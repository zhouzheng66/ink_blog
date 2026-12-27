---
title: "Go 第 1 天 · 变量、导包与 iota"
status: "published"
publishedAt: "2023-07-04T12:00:00+08:00"
summary: "从 GOPATH 目录、导包方式讲到变量声明和 iota，记录初学时遇到的问题。"
category: "Go 开发"
seriesOrder: 2
tags: ["Go", "后端", "GOPATH", "iota"]
---

![文章封面](./images/photo-5908fa044d0c.webp)

## gopath中的各种文件夹

## gopath中各种文件夹的作用

- `bin`: 用于存放可执行文件的目录。
- `pkg`: 用于存放编译好的包的目录。
- `src`: 用于存放源代码文件的目录。

其中，`bin` 目录中的可执行文件可以在任何位置运行，而 `pkg` 目录中的文件是编译后的代码，可以被其他程序引用。`src` 目录中存放的是开发者编写的源代码文件，可以使用 `go get` 命令下载第三方库并存放在此目录中。

## 导包的两种方式

```go
// 方式一
import "fmt"
import "time"
// 方式二
import (
	"fmt"
	"time"
)
```

## 花括号的位置

函数的左花括号一定和函数名在同一行，否则编译错误

## 变量声明中的坑

：= 只支持再函数体中的变量声明

多变量声明的几种方式

```go
var  xx,yy int = 100,200
var kk,ll = 100,"hello"
var(
	vv int = 100
	jj bool = true
)
```

## const 和 iota(一个语法糖) 的相关知识点

const 常量（只读属性）

可以用const定义枚举类型

```go
package main

import "fmt"

// const定义枚举常量
const (
	// 	可以在const（）添加一个iota关键字，每行的iota都会累加1，第一行的iota默认为0
	BEIJING = iota // iota = 0
	SHANGHAI
	CHENGDU
)

func main() {
	const length int = 10
	fmt.Println("BEIJING = ", BEIJING)
	fmt.Println("SHANGHAI = ", SHANGHAI)
	fmt.Println("CHENGDU = ", CHENGDU)
}
```

## 多返回值

不想讲了很简单 和solidity没什么不同

## main 函数和init函数

```go
package lib2

import "fmt"

func init() {
	fmt.Println("lib2,init()...")
}
func Lib2Test() {
	fmt.Println("Lib2Test()...")
}
```

```go
package main

import (
	"golangStudy/5-init/lib1" // src的相对路径
	"golangStudy/5-init/lib2"
)

func main() {
	lib1.Lib1Test()
	lib2.Lib2Test()

}
/*
PS D:\learn\Go\src\golangStudy> go run .\5-init\main.go
lib1,init()...
lib2,init()...
Lib1Test()...
Lib2Test()...
*/
```

![Go 第 1 天 · 变量、导包与 iota · 图 1](./images/figure-01.png)

做这个测试的时候发现一个问题，就是包导入不进去（我的GOPATH和GOROOT都是配置好了的）

PS D:\learn\Go\src\golangStudy> go run .\5-init\main.go
5-init\main.go:4:2: package golangStudy/5-init/lib1 is not in GOROOT (D:\local\Go\src\golangStudy\5-init\lib1)
5-init\main.go:5:2: package golangStudy/5-init/lib2 is not in GOROOT (D:\local\Go\src\golangStudy\5-init\lib2)

控制台爆出这个错误，我很疑惑，在GOROOT中找不到为什么不在GOPATH中找呢？

看了半天，然后去搜索才发现，是因为GO版本升级一个环境配置的问题

![Go 第 1 天 · 变量、导包与 iota · 图 2](./images/figure-02.png)

升级后，可以设置通过一个环境变量GO111MODULE来激活modules： GO111MODULE=off，go命令行将不会支持module功能，寻找依赖包的方式将会沿用旧版本那种通过vendor目录或者GOPATH模式来查找。 **GO111MODULE=on，go命令行会使用modules，而一点也不会去GOPATH目录下查找**。

## import别名和别名导包方式

在某种极端的情况下，我不想使用lib1里面的接口（方法），但是我想使用lib里面的init方法，但是在go语言中，包在导入之后没有进行调用会编译报错，这个时候就要用到匿名到导入方式

```go
package main

import (
	_ "golangStudy/5-init/lib1" //匿名别名
	mylib2 "golangStudy/5-init/lib2"
)

func main() {
	// lib1.Lib1Test()
	mylib2.Lib2Test()

}
```

或者使用一个. 作为别名，相当于将整个包导入到当前包中，就可以直接方法名()调用而不是通过对象.方法名()来调用
