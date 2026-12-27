---
title: "Go 第 5 天 · channel 通信"
status: "published"
publishedAt: "2023-07-10T12:00:00+08:00"
summary: "比较有缓冲和无缓冲通道，再看通道的关闭、遍历和 select。"
category: "Go 开发"
seriesOrder: 6
tags: ["Go", "并发", "channel", "select"]
---

![文章封面](./images/photo-7d86f037b86b.webp)

## channel通信机制

在 Go 语言中，Channel（通道）是一种用于在 Goroutine 之间进行通信和同步的机制。Channel 提供了一种安全、高效的方式来传递数据，并协调不同 Goroutine 的执行顺序。

Channel 的特点和用法如下：

1. 安全性：Channel 提供了同步机制，保证了数据的安全访问。多个 Goroutine 可以通过 Channel 进行数据交换，但同一时间只有一个 Goroutine 可以发送或接收数据，避免了数据竞争和并发访问的问题。
2. 有缓冲和无缓冲：Channel 可以是有缓冲的或无缓冲的。无缓冲的 Channel 在发送和接收操作时会发生阻塞，直到发送方和接收方都准备好。有缓冲的 Channel 允许一定数量的数据在发送方和接收方之间缓冲，发送方只有当缓冲区未满时才会阻塞，接收方只有当缓冲区非空时才会阻塞。
3. 发送和接收操作：通过 **`<-`** 操作符可以向 Channel 发送数据或从 Channel 接收数据。发送操作将数据发送到 Channel，接收操作从 Channel 接收数据。发送和接收操作都是阻塞的，直到发送方和接收方都准备好。
4. 同步和通信：Channel 可以用于同步 Goroutine 的执行，使得一个 Goroutine 在另一个 Goroutine 完成操作之前等待。同时，Channel 也是 Goroutine 之间通信的桥梁，可以传递数据和信号。

以下是一个简单的示例代码，展示了如何使用 Channel 进行 Goroutine 的通信和同步：

```go
package main

import "fmt"

func main() {
    ch := make(chan int) // 创建一个整型的无缓冲 Channel

    go func() {
        ch <- 42 // 发送数据到 Channel
    }()

    value := <-ch // 从 Channel 接收数据
    fmt.Println(value) // 输出接收到的数据
}

```

在上述示例中，我们创建了一个无缓冲的整型 Channel，并在一个 Goroutine 中向 Channel 发送了数据。在主 Goroutine 中，通过 **`<-`** 操作符从 Channel 中接收数据，并将其打印出来。这样就实现了 Goroutine 之间的通信和同步。

Channel 是 Go 语言并发编程中非常重要的概念，它简化了 Goroutine 之间的协作和数据共享。通过 Channel，可以实现安全、高效的并发编程，以提高程序的性能和可靠性

```go
package main

import "fmt"

func main() {
	// 定义一个channel
	c := make(chan int)
	go func() {

		defer fmt.Println("goroutain 结束")

		fmt.Println("goroutain 正在运行....")

		c <- 666 // 666 发送给C
	}()
	num := <-c // 从C中接受数据并赋值非num、
	fmt.Println("num = ", num)
	fmt.Println("main goroutain 结束....")

}
```

## channel无缓冲和有缓冲

Channel 在 Go 语言中可以是无缓冲的（unbuffered）或有缓冲的（buffered）。它们在数据传输和 Goroutine 之间的同步机制上有一些关键区别。

无缓冲的 Channel：

- 无缓冲的 Channel 在创建时不指定缓冲区大小，也称为同步 Channel。
- 发送操作（**`ch <- data`**）和接收操作（**`data <- ch`**）都是阻塞的。
- 当发送方发送数据时，它会被阻塞，直到接收方准备好接收数据。反之亦然。
- 无缓冲 Channel 强制发送和接收操作的同步，保证发送方和接收方的配对对齐。
- 无缓冲 Channel 的主要作用是进行 Goroutine 之间的同步和信号传递，确保两个 Goroutine 在特定操作之前达到同步点。

有缓冲的 Channel：

- 有缓冲的 Channel 在创建时指定了缓冲区大小，也称为异步 Channel。
- 缓冲区允许在发送数据时不阻塞，只有当缓冲区已满时才会阻塞发送方。
- 接收操作则在缓冲区非空时立即进行，否则会被阻塞，直到有数据可接收。
- 有缓冲 Channel 允许发送方和接收方在一定程度上解耦，发送方可以快速发送数据并继续执行，而无需等待接收方的即时响应。
- 有缓冲 Channel 的主要作用是平衡发送和接收操作之间的速度差异，提供了一定的异步性和容量。

在选择使用无缓冲 Channel 还是有缓冲 Channel 时，需要考虑以下因素：

- 是否需要 Goroutine 之间的同步和阻塞。
- 是否需要控制发送和接收操作之间的速度。
- 是否关心发送和接收操作的顺序。

无缓冲 Channel 适用于强制同步和阻塞的场景，例如两个 Goroutine 之间的数据交换和任务协同。有缓冲 Channel 适用于解耦发送和接收操作，提供一定的异步性和容量。

需要注意的是，无缓冲 Channel 和有缓冲 Channel 在使用时要遵循正确的同步和关闭操作，以避免出现死锁或泄漏资源的情况。

## channel关闭的特点

Channel 在 Go 语言中可以通过调用 close() 函数来关闭，关闭后的 Channel 不能再进行发送和接收操作。Channel 的关闭可以用于向接收方传递信号，告知数据流结束，或触发其他相关操作。关闭 Channel 的特点如下：

1. 关闭状态：Channel 在创建时是打开的，可以使用 make() 函数创建无缓冲 Channel 或 make() 函数的第二个参数指定缓冲区大小来创建有缓冲 Channel。关闭 Channel 后，可以通过对已关闭的 Channel 进行接收操作，返回 Channel 元素类型的零值，如 int 类型的 0 或 string 类型的 ""。
2. 关闭操作：可以通过调用 close() 函数来关闭 Channel，例如 **`close(ch)`**。关闭后的 Channel 不能再进行发送操作，但可以继续接收操作，直到 Channel 中没有数据时，再次接收操作将返回零值。
3. 关闭检查：可以使用多重返回值检查 Channel 是否已关闭，例如 **`value, ok := <-ch`**。如果 Channel 已关闭且其中没有数据，将返回零值和 false，否则返回数据值和 true。
4. 关闭通知：可以在发送方通过判断 Channel 是否已关闭来通知接收方，例如 **`if _, ok := <-ch; !ok { fmt.Println("Channel 已关闭") }`**。在接收方中，可以使用 for 循环和 range 关键字遍历 Channel，当 Channel 关闭时自动退出循环。

需要注意的是，关闭 Channel 前必须确保所有发送操作都已经完成，否则可能会导致 panic 异常。同时，在使用 for 循环和 range 关键字遍历 Channel 时，也需要确保 Channel 已经关闭，否则可能会发生死锁和资源泄漏的情况。

```go
package main

import "fmt"

func main() {
	c := make(chan int)
	go func() {
		for i := 0; i < 5; i++ {
			c <- i
		}
		// 关闭channel
		close(c)
	}()

	// // 关闭channel
	// close(c)
	for {
		// ok如果为true表示channel没有关闭，如果为false表示channel关闭
		if date, ok := <-c; ok {
			fmt.Println(date)
		} else {
			break
		}
	}
	fmt.Println("Main Finish")
}
```

这里我开始写错了，在将关闭这个channel写在了这个goroutain外面，导致了一个panic错误

```
[Running] go run "d:\learn\Go\src\golangStudy\12_channel\test2_channel.go"
Main Finish
panic: send on closed channel

goroutine 6 [running]:
main.main.func1()
	d:/learn/Go/src/golangStudy/12_channel/test2_channel.go:9 +0x32
created by main.main
	d:/learn/Go/src/golangStudy/12_channel/test2_channel.go:7 +0x6a
exit status 2
```

主进程和go程并发进行，在还没有发送完毕的情况下就关闭了channel，导致了该错误

## channel和range

在 Go 语言中，**`range`** 关键字可以用于迭代接收 Channel 中的值。**`range`** 和 Channel 结合使用，可以方便地遍历和接收 Channel 中的数据，以实现更简洁和可读性强的代码。

使用 **`range`** 迭代 Channel 时，有以下几个关键点需要了解：

1. 遍历 Channel：
**`range`** 关键字可以应用于 Channel，用于遍历 Channel 中的数据。在遍历过程中，**`range`** 会持续接收 Channel 中的值，直到 Channel 被关闭。
2. 阻塞和结束：
当 Channel 中还有值可接收时，**`range`** 语句会一直阻塞等待新的值。当 Channel 被关闭且其中的值全部被接收完毕后，**`range`** 语句会自动结束循环。
3. 顺序保证：
使用 **`range`** 迭代 Channel 时，会按照 Channel 中值的发送顺序进行迭代。每次迭代都会接收到一个新的值，保证了接收顺序的正确性。

```go
package main

import "fmt"

func main() {
	ch := make(chan int)

	// 启动一个 Goroutine 发送数据到 Channel
	go func() {
		for i := 0; i < 5; i++ {
			ch <- i
		}
		close(ch) // 关闭 Channel
	}()

	// 使用 range 遍历 Channel，接收数据
	for value := range ch {
		fmt.Println(value)
	}
}
```

## channel和select

在 Go 语言中，**`channel`** 和 **`select`** 是两个关键字，用于实现并发编程中的通信和多路复用。

**`channel`** 是用于 Goroutine 之间的通信和同步的机制，用于在不同的 Goroutine 之间传递数据。通过 **`channel`**，一个 Goroutine 可以将数据发送到 **`channel`** 中，而另一个 Goroutine 可以从 **`channel`** 中接收到该数据。这种通信方式保证了数据的安全访问，避免了数据竞争和并发访问的问题。

**`select`** 是用于处理多个通信操作的选择器。它可以同时监视多个 **`channel`**，并在其中任意一个 **`channel`** 准备就绪时执行相应的操作。通过 **`select`**，可以实现非阻塞地等待多个 **`channel`** 的操作，从而实现多路复用。

```go
package main

import (
	"fmt"
	"time"
)

func main() {
	ch1 := make(chan string)
	ch2 := make(chan string)

	// Goroutine 1: 模拟网络请求1
	go func() {
		time.Sleep(2 * time.Second)
		ch1 <- "Response from API 1"
	}()

	// Goroutine 2: 模拟网络请求2
	go func() {
		time.Sleep(1 * time.Second)
		ch2 <- "Response from API 2"
	}()

	// 使用 select 进行多路复用，等待两个通道的结果
	for i := 0; i < 2; i++ {
		select {
		case response := <-ch1:
			fmt.Println(response)
		case response := <-ch2:
			fmt.Println(response)
		}
	}
}
```
