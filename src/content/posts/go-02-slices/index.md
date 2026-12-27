---
title: "Go 第 2 天 · 指针、切片与方法"
status: "published"
publishedAt: "2023-07-06T12:00:00+08:00"
summary: "梳理 defer 的执行顺序、数组和切片的区别，以及 map 与方法的使用。"
category: "Go 开发"
seriesOrder: 3
tags: ["Go", "后端", "指针", "切片"]
---

![文章封面](./images/photo-180277794620.webp)

## golang指针速通

在函数中改变传入参数的值的时候，会将值拷贝过去

```go
 pakcage main
import "fmt"
func changeValue(p int){
	p = 10
}
func main(){
	var a int = 1
	changeValue(a)
	fmt.Println("a = ",a) // a = 1
```

```go
pakcage main
import "fmt"
func changeValue(p *int){
	*p = 10
}
func main(){
	var a int = 1
	changeValue(&a)
	fmt.Println("a = ",a) // a = 10
```

golang语言支持二级指针的写法

## defer语句调用顺序

defer的执行顺序： 在程序最后执行，并且是一个压栈的过程，在程序结束后（程序生命周期完全结束后）再依次出栈，很简单，常用于在打开一个流之后下一行直接defer关闭

defer和return谁先执行

```go
package main

import "fmt"

func deferFunc() int {
	fmt.Println("deferFun called...")
	return 0
}
func returnFunc() int {
	fmt.Println("returnFun called...")
	return 0
}
func returnAndDefer() int {
	defer deferFunc()
	return returnFunc()

}

func main() {
	returnAndDefer()
}
```

很明显，应该是return先调用然后再调用defer，

## 数组和动态数组 slice

声明数组的方式

```go
var myArray1 [10]int
myArray2 := [10]int{1,2,3,4}
myArray3 := [4]int{11,22,33,44}
```

数组的长度是固定的，固定长度的数组再传参的时候，是严格匹配数组类型的，作为形参也是值拷贝

```go
myArray := []int{1,2,3}
func printArr(myArray []int)//引用传递
```

切片的长度和容量不同，长度表示左右指针指点的距离，容量表示左指针至底层数组末尾的距离

动态数组slice的容量开辟

Go语言片的容量通过在片长度超过当前容量时将片的当前容量加倍来增加。

数组开辟的是一段连续的空间 切片本身不是连续的空间，但它引用的底层数组是连续的空间。切片提供了一种灵活的方式来操作和管理底层数组的片段。

## 切片的截取

```go
s := []int{1,2,3}
s1 := s[0:2] // [1,2]
```

截取时要注意，截取出来的数组和原数组底层指向的地址是一样的

如果想拷贝一个副本 可以使用go 语言提供的copy函数

```go
s2 := make([]int,3)
copy(s2,s)// [1,2,3]
```

## map

是无序的，而且和slice类似，在超过最大容量时会自动开辟空间 作为参数传递的时候是一个引用传递

```go
func main() {
	var myMap1 map[string]string         // 表示key是string value是string的一个map
	myMap1 = make(map[string]string, 10) // 分配数据空间
	myMap1["one"] = "java"
	myMap1["two"] = "go"
	myMap1["three"] = "python"
	fmt.Println(myMap1)
}
```

第二种声明方式

```go
myMap2 := map[string]string{
	"one": "php",
	"two": "c++",
	"three": "python",//注意，最后一行也需要有，
}
```

删除： delete(myMap1,”one”)

## struct的使用（面向对象的特征：封装 继承 多态）

在 Go 语言中，struct（结构体）是一种用户自定义的复合数据类型，它允许将不同类型的字段组合在一起，形成一个新的结构体类型。结构体提供了一种组织数据的方式，可以更好地表示现实世界中的实体或概念。

定义一个结构体类型可以使用 **`type`** 关键字和 **`struct`** 关键字，然后在结构体中声明字段和它们的类型。例如：

```go
// 如果类名首字母大写，其他包也能够访问
type Person struct {
	// 如果说类的属性首字母大写，表示该属性对外是能够访问的，否则的话只能够类的内部访问
    Name  string
    Age   int
    Email string
}
```

上面的代码定义了一个名为 **`Person`** 的结构体类型，它有三个字段：**`Name`**、**`Age`** 和 **`Email`**，分别是字符串类型、整数类型和字符串类型。

结构体可以用于创建结构体的实例，也称为结构体变量。可以使用结构体字面量来初始化结构体的字段：

```go

person := Person{
    Name:  "John Doe",
    Age:   25,
    Email: "john@example.com",
}

```

通过点运算符（**`.`**）可以访问结构体变量的字段：

```go

fmt.Println(person.Name)  // 输出："John Doe"
fmt.Println(person.Age)   // 输出：25
fmt.Println(person.Email) // 输出："john@example.com"
```

结构体可以作为函数的参数和返回值，可以嵌套在其他结构体中，还可以通过指针来操作结构体。

此外，Go 语言还支持为结构体定义方法（Methods），这些方法可以在结构体类型上定义特定的行为和操作。

结构体在 Go 语言中被广泛应用，用于建模和组织数据，以及定义面向对象的行为。它们提供了一种灵活的方式来管理复杂的数据结构，并且与其他语言的类或对象概念有一些相似之处。

在 Go 语言中，可以在结构体类型上定义方法，以实现特定的行为和操作。方法是与结构体类型关联的函数，可以通过结构体变量来调用。

方法的定义格式如下：

```go
func (receiverType) methodName(parameters) {
    // 方法的实现
}

```

其中，**`receiverType`** 是接收者类型，可以是结构体类型或结构体指针类型。方法名（**`methodName`**）是方法的名称，可以根据需要自定义。参数（**`parameters`**）是方法的输入参数。

下面是一个示例，演示如何在结构体中定义方法：

```go

type Rectangle struct {
    Width  float64
    Height float64
}

// 定义一个名为 "Area" 的方法，计算矩形的面积
func (r Rectangle) Area() float64 {
    return r.Width * r.Height
}

```

## go语言的封装规则

在 Go 语言中，封装是一种面向对象编程的概念，它提供了对数据和方法的访问控制，以实现信息隐藏和代码组织的目的。

Go 语言中的封装通过标识符的大小写来实现访问控制，具体规则如下：

1. 首字母大写的标识符是公有的（public），可以被其他包访问。
2. 首字母小写的标识符是私有的（private），只能在当前包内部访问。

这种访问控制规则用于结构体、变量、常量、函数、方法等标识符。

示例：

```go
package main

import "fmt"

type person struct {
	name string // 私有字段
	age  int    // 私有字段
}

func (p person) SayHello() {
	fmt.Println("Hello, my name is", p.name) // 可以在结构体方法中访问私有字段
}

func main() {
	p := person{name: "John", age: 25}
	p.SayHello()          // 可以调用公有方法
	fmt.Println(p.name)   // 无法直接访问私有字段
	fmt.Println(p.age)    // 无法直接访问私有字段
}

```

在上面的示例中，**`person`** 结构体类型的 **`name`** 和 **`age`** 字段是私有的，只能在 **`person`** 结构体的方法内部访问。**`SayHello`** 方法是公有的，可以在其他包中使用。

总结起来，Go 语言通过标识符的大小写来实现封装和访问控制，首字母大写的标识符是公有的，首字母小写的标识符是私有的。这种访问控制机制可以帮助开发人员隐藏内部实现细节，并提供更清晰的接口。

## Golang中面向对象继承

Go 语言中没有传统的类继承的概念，但通过结构体的嵌套和接口的组合，可以实现类似的效果。这种方式被称为组合和接口嵌套。

组合是一种将一个结构体嵌入到另一个结构体中的方式，从而实现代码复用和扩展。被嵌入的结构体可以访问包含它的结构体的字段和方法。这种方式可以看作是一种包含关系，而不是继承关系。

下面是一个示例，演示了如何使用组合来实现代码复用和扩展：

```go
package main

import "fmt"

type Animal struct {
	Name string
}

func (a Animal) Speak() {
	fmt.Println("I am an animal.")
}

type Dog struct {
	Animal // 包含 Animal 结构体
	Breed  string
}

func (d Dog) Speak() {
	fmt.Println("Woof!")
}

func main() {
	d := Dog{
		Animal: Animal{Name: "Max"},
		Breed:  "Labrador",
	}

	fmt.Println(d.Name) // 访问 Animal 结构体的字段
	d.Speak()           // 调用 Dog 结构体的方法
}

```

在上面的示例中，**`Animal`** 结构体表示动物，具有 **`Speak`** 方法。**`Dog`** 结构体通过嵌入 **`Animal`** 结构体，从而继承了 **`Animal`** 的字段和方法，并且可以对其进行扩展。**`Dog`** 结构体还定义了自己的 **`Speak`** 方法，覆盖了 **`Animal`** 结构体的 **`Speak`** 方法。

另一种实现面向对象特性的方式是通过接口嵌套来组合接口。通过接口嵌套，一个接口可以包含其他接口的方法集合，从而形成更大的接口。

下面是一个示例，演示了接口的嵌套和组合：

```go
package main

import "fmt"

type Eater interface {
	Eat()
}

type Swimmer interface {
	Swim()
}

type Animal struct{}

func (a Animal) Eat() {
	fmt.Println("Animal is eating.")
}

type Fish struct {
	Animal
}

func (f Fish) Swim() {
	fmt.Println("Fish is swimming.")
}

type Shark struct {
	Fish
}

func main() {
	s := Shark{}
	s.Eat()  // 调用 Animal 的 Eat 方法
	s.Swim() // 调用 Fish 的 Swim 方法
}

```

在上面的示例中，**`Eater`** 和 **`Swimmer`** 是两个接口。**`Animal`** 结构体实现了 **`Eater`** 接口的 **`Eat`** 方法。**`Fish`** 结构体通过嵌入 **`Animal`** 结构体，并实现了 **`Swimmer`** 接口的 **`Swim`** 方法。**`Shark`** 结构体通过嵌套 **`Fish`** 结构体，间接继承了 **`Animal`** 结构体和 **`Fish`** 结构体的方法。

虽然 Go 语言没有传统的类继承，但通过组合和接口嵌套，可以实现类似继承的效果，实现代码复用和扩展。这种方式强调了组合和接口的灵活性，使得代码更加简洁和可扩展。

## Golang中的多态

多态是面向对象编程中的一个重要概念，它允许使用相同的接口来处理不同的对象，使得代码更灵活、可扩展和可重用。

在 Go 语言中，多态是通过接口实现的。接口定义了一组方法的契约，而不关心具体类型。一个类型只要实现了接口中定义的所有方法，即可被视为实现了该接口。这使得不同类型的对象可以被统一地当作接口类型使用。interface 本质是一个指针

通过将对象视为接口类型，可以在运行时根据对象的实际类型来调用对应的方法，实现不同的行为。这种方式使代码更加灵活和可扩展，因为我们可以编写通用的代码，而不需要关心具体的对象类型。

使用多态的好处之一是可以实现代码的解耦。通过面向接口编程，可以将代码与具体的实现分离，减少代码之间的依赖性，使得代码更容易维护和测试。

总结起来，Go 语言中的多态是通过接口实现的，允许使用相同的接口来处理不同的对象。多态性提高了代码的灵活性、可扩展性和可重用性，使得我们能够以一种更通用、更抽象的方式来编写代码。

```go
package main

import "fmt"

type Animal interface {
	Sound() string
}

type Dog struct{}

func (d Dog) Sound() string {
	return "Woof!"
}

type Cat struct{}

func (c Cat) Sound() string {
	return "Meow!"
}

func PrintSound(a Animal) {
	fmt.Println(a.Sound())
}

func main() {
	dog := Dog{}
	cat := Cat{}

	PrintSound(dog) // 多态调用，接受不同的实际类型
	PrintSound(cat) // 多态调用，接受不
```
