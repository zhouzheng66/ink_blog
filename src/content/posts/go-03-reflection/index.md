---
title: "Go 第 3 天 · 接口、断言与反射"
status: "published"
publishedAt: "2023-07-07T12:00:00+08:00"
summary: "结合代码示例理解空接口、类型断言、反射与结构体标签。"
category: "Go 开发"
seriesOrder: 4
tags: ["Go", "后端", "接口", "反射"]
---

![文章封面](./images/photo-746757062f14.webp)

## interface空接口类型与类型断言机制

通用万能类型 inte、rface{} int,string,float62,float32….都实现了interface

```go
package main

import "fmt"

// interface{} 万能接口类型
func myFunc(arg interface{}) {
	fmt.Println("myFunc called...")
	fmt.Println(arg)
}

type Book struct {
	author string
}

func main() {
	book := Book{"Golang"}
	myFunc(book)
}
```

interface{}该如何区引用的底层数据类型到底是什么？

给interface{}提供了”类型断言”的机制

```go
package main

import "fmt"

// interface{} 万能接口类型
func myFunc(arg interface{}) {
	fmt.Println("myFunc called...")
	fmt.Println(arg)
	value, ok := arg.(string)
	if !ok {
		fmt.Println("arg is not string")
	} else {
		fmt.Println("arg is string type,value = ", value)

		fmt.Printf("value type is %T \n", value)
	}
}

type Book struct {
	author string
}

func main() {
	book := Book{"Golang"}
	myFunc(book)
	myFunc("Golang")
}
```

## 反射

内置pair的说明

![Go 第 3 天 · 接口、断言与反射 · 图 1](./images/figure-01.jpeg)

```go
package main

import "fmt"

func main() {

	var a string
	// pair<statictype:string,value:"acdle">
	a = "acdle"

	// pair<type:string,value:"acdle"
	var allType interface{}
	allType = a

	str, _ := allType.(string)
	fmt.Println(str)
}
```

```go
package main

import "fmt"

type Reader interface {
	ReadBook()
}
type Writer interface {
	WriteBook()
}

// 具体类型
type Book struct {
}

func (this *Book) ReadBook() {
	fmt.Println("Read a Book")
}
func (this *Book) WriteBook() {
	fmt.Println("Write a Book")
}

func main() {
	// b : pair<type:Book value:book{}地址>
	b := &Book{}
	// r: pair<type:,value:>
	var r Reader

	r = b
	r.ReadBook()
	var w Writer
	// r: pair<type:Book,value:Book{}地址>
	w = r.(Writer) //此处的断言为什么会成功，因为w r 具体的type是一致的
	w.WriteBook()
}
```

在 Go 语言中，反射（Reflection）是一种在运行时检查程序结构（如类型、变量、函数等）并动态操作它们的能力。Go 语言提供了 **`reflect`** 包来支持反射机制。

通过反射，我们可以在运行时动态地获取一个值的类型信息，并可以进行类型判断、字段访问、方法调用等操作。

反射的基本概念包括两个重要的类型：**`Type`** 和 **`Value`**。

reflect包

ValueOf()

TypeOf()

基本类型的反射

```go
package main

import (
	"fmt"
	"reflect"
)

func reflectNum(arg interface{}) {
	fmt.Println("type:", reflect.TypeOf(arg))
	fmt.Println("value:", reflect.ValueOf(arg))
}
func main() {
	var num float64 = 1.234
	reflectNum(num)
}
```

```go
package main

import (
	"fmt"
	"reflect"
)

type Person struct {
	Name string
	Age  int
}

func main() {
	p := Person{Name: "John", Age: 30}

	v := reflect.ValueOf(&p).Elem() // 获取可寻址的值

	nameField := v.FieldByName("Name")
	fmt.Println("Name:", nameField.Interface())

	nameField.SetString("Jane")
	fmt.Println("Updated Name:", p.Name)

	method := v.MethodByName("SayHello")
	method.Call(nil)
}

func (p Person) SayHello() {
	fmt.Println("Hello, my name is", p.Name)
}
```

```go
package main

import (
	"fmt"
	"reflect"
)

type User struct {
	Id   int
	Name string
	Age  int
}

func (this User) Call() {
	fmt.Println("user is called...")
	fmt.Printf("%v\n", this)
}
func main() {
	user := User{1, "Alice", 18}
	DoFiledAndMethod(user)

}
func DoFiledAndMethod(input interface{}) {
	// 获取input的type
	inputType := reflect.TypeOf(input)
	fmt.Println("inputType is", inputType)

	// 获取input的value
	inputValue := reflect.ValueOf(input)
	fmt.Println("input value is ", inputValue)

	// 通过type获取里面的字段
	// 1. 获取interface的reflect.Type, 通过Type得到NumField，进行遍历
	// 2. 得到每个field数据类型
	// 3. 通过field有一个interface（）方法得到对应的value
	for i := 0; i < inputType.NumField(); i++ {
		field := inputType.Field(i)
		value := inputValue.Field(i).Interface()

		fmt.Printf("%s,%v = %v \n", field.Name, field.Type, value)

	}
	// 通过type获取里面的方法，调用
	for i := 0; i < inputType.NumMethod(); i++ {
		m := inputType.Method(i)
		fmt.Printf("%s : %v\n", m.Name, m.Type)
	}
}
```

这里遇到过一个问题

就是写结构体的方法的时候 如果这里传入一个指针，上面的第二个for循环中的inputType.NumMethod()方法获取到的是0。初步的解释为只有传入结构体才会被认为是结构体中的方法

```go
func (this *User) Call() {
	fmt.Println("user is called...")
	fmt.Printf("%v\n", this)
}
```

## 结构体标签

通过在结构体字段后加上反引号 之中写键值对的形式来定义结构体标签 多个标签之间用空格隔开

```go
package main

import (
	"fmt"
	"reflect"
)

type resume struct {
	Name string `info:"name" doc:"我的名字"`
	Sex  string `info:"sex"`
}

func findTag(str interface{}) {
	t := reflect.TypeOf(str).Elem()
	for i := 0; i < t.NumField(); i++ {
		tagstring := t.Field(i).Tag.Get("info")
		fmt.Println("info", tagstring)
	}
}

func main() {
	var re resume
	findTag(&re)
}
```

接下来让我们看一下结构体标签和json的引用

结构体编码成json和json解码成结构体的过程

```go
package main

import (
	"encoding/json"
	"fmt"
)

type Movie struct {
	Title  string   `json:"title"`
	Year   int      `json:"year"`
	Price  int      `json:"rmb"`
	Actors []string `json:"actors"`
}

func main() {
	movie := Movie{"喜剧之王", 2000, 10, []string{"xingye", "zhangbozhi"}}
	// 编码的过程，结构体转化为json
	jsonStr, err := json.Marshal(movie)
	if err != nil {
		fmt.Println("json marshal error", err)
		return
	}
	fmt.Printf("jsonStr = %s\n", jsonStr)

	// 解码的过程
	// jsonStr = {"title":"喜剧之王","year":2000,"rmb":10,"actors":["xingye","zhangbozhi"]}
	my_movie := Movie{}
	err = json.Unmarshal(jsonStr, &my_movie)
	if err != nil {
		fmt.Println("json unmarshal is err", err)
		return
	}
	fmt.Printf("%v\n", my_movie)
}
```
