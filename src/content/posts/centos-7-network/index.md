---
title: "CentOS 7 网络配置"
status: "published"
publishedAt: "2023-04-02T12:00:00+08:00"
summary: "对照 VMware 的三种网络模式，通过主机与虚拟机之间的连通性验证配置。"
category: "系统与网络"
tags: ["Linux", "网络", "CentOS", "VMware"]
---

![文章封面](./images/photo-cfd0c7f15d25.webp)

> [参考文章1](https://cloud.tencent.com/developer/article/2038079) [参考文章2](https://blog.csdn.net/qq_39192827/article/details/85872025) [网络结构图来源](https://www.linuxidc.com/Linux/2016-09/135521p3.htm)

## 原理讲解

在VMware虚拟网网络编辑器中我们可以看到有三个虚拟交换机分别对应不同的网络模式：

- VMnet0：用于桥接模式下的虚拟交换机
- VMnet1：用于仅主机模式下的虚拟交换机
- VMnet8：用于NAT模式下的虚拟交换机

对应地，在Windows主机上对应虚拟了VMware Network Adapter VMnet1和VMware Network Adapter VMnet8两块虚拟网卡，至于为什么没有VMnot0的虚拟网卡，且看下文。

![CentOS 7 网络配置 · 图 1](./images/figure-01.png)

### 1.桥接模式

桥接模式就是将主机网卡与虚拟的网卡利用虚拟网桥进行通信。类似于把物理主机虚拟为一个交换机，所有桥接设置的虚拟机连接到这个交换机的一个接口上，物理主机也同样插在这个交换机当中，所以所有桥接下的网卡与网卡都是交换模式的，相互可以访问而不干扰。在桥接模式下，虚拟机IP地址需要与主机在同一网段，如果需要联网，则网关与DNS需要与主机网卡一致。

![CentOS 7 网络配置 · 图 2](./images/figure-02.png)

所以，桥接模式下的所有虚拟机都是和主机是在同一网段的，可以把它们看成是"平等"的关系，这就会带来一些麻烦，比如192.168.1段下只有254个主机地址，所以桥接模式下虚拟机和物理的总数不能超过这个数字！

### 2.NAT模式

上面说，桥接模式可能会导致一定的ip资源紧缺，这时候NAT模式时最佳选择。并且WLAN模式访问校园网的时候桥接模式也不行。先看网络结构图

![CentOS 7 网络配置 · 图 3](./images/figure-03.png)

在NAT模式中，主机网卡直接与虚拟NAT设备相连，然后虚拟NAT设备与虚拟DHCP服务器一起连接在虚拟交换机VMnet8上，这样就实现了虚拟机联网。VMware Network Adapter VMnet8网卡是为了实现主机与虚拟机之间的通信。

可见NAT模式下主机更像是虚拟机们的"路由器"，通过VMnet8虚拟网卡为虚拟机分发地址。所以虚拟机和主机不再同一网段下，可以理解为主机是虚拟机的"上级"，这也就是为什么桥接模式没有VMnet0这个虚拟网卡，因为桥接模式下的虚拟机和主机是"平等"的，共用同一个路由器呀。

### 3.仅主机模式

仅主机模式可有看成是NAT模式去除了虚拟NAT设备，然后使用VMware Network Adapter VMnet1虚拟网卡连接VMnet1虚拟交换机来与虚拟机通信的，Host-Only模式将虚拟机与外网隔开，使得虚拟机成为一个独立的系统，只与主机相互通讯。

如果你懂了NAT模式，那理解仅主机模式起来就很简单了~

网络结构图：

![CentOS 7 网络配置 · 图 4](./images/figure-04.png)

## 配置步骤

### 1.桥接模式

1. 在虚拟机设置中将网络连接模式选择为桥接模式

![CentOS 7 网络配置 · 图 5](./images/figure-05.png)

1. 因为桥接模式虚拟机和宿主机在同一网络下，我们先看写宿主机的网络信息`ipconfig`（用的以太网就看以太网，用的WLAN就看WLAN配置）

![CentOS 7 网络配置 · 图 6](./images/figure-06.png)

1. 接下来在虚拟机中配置网卡（/etc/sysconfig/network-scripts/ifcfg-ens**）文件

![CentOS 7 网络配置 · 图 7](./images/figure-07.png)

4、重启网络服务，测试：

![CentOS 7 网络配置 · 图 8](./images/figure-08.png)

### 2.NAT模式

编辑虚拟网络设置，选择NAT模式,只能更改红圈IP值

![CentOS 7 网络配置 · 图 9](./images/figure-09.jpg)

点击NAT设置，点击查看DHCP设置只修改蓝色圈内，和并记住ip、子网掩码、起始IP地址、结束IP地址（后面设置ip会用到）

![CentOS 7 网络配置 · 图 10](./images/figure-10.jpg)

查看网关IP，并记住192.168.0.2，用于网络配置文件设置

![CentOS 7 网络配置 · 图 11](./images/figure-11.jpg)

配置window的internet连接共享

1、我的电脑——空白处右键属性——控制面板主页——网络和internet——网络和共享中心——更改适配器设置——以太网（或叫本地网络）右键属性——共享——选择家庭网络连接（H）：VMware Network Adapter VMnet8——勾选：允许其他网络用户通过此计算机的internet连接来连接——确定

![CentOS 7 网络配置 · 图 12](./images/figure-12.jpg)

查看主机CentOS7 ip地址 前先查看网络是否连接

`ifconfig`复制有网连接状态

![CentOS 7 网络配置 · 图 13](./images/figure-13.jpg)

> ————————————————
 etho 表示网卡的代号（这里只有一块网卡，所以只有一个eth0，如果有若干>网卡，则会有eth1，eth2等）
 Link encap:表示网络接入类型，这里是Ethernet 表示以太网！
 HWaddr: 硬件地址，也就MAC地址，图片里为FA:16:3E:9C:85:EB
 inet addr:表示IP地址
 Bcast:表示Broadcast，即广播地址
 Mask:表示子网掩码
 inet6 addr:ipv6的地址
 MTU:链路帧长最大为1500字节
 Metric:表示跃点数：指出路由的成本，通常表示到达目的地址的跳数
 RX packets：表示从网络启动开始，接收到的包的总数
 TX packets：表示从网络启动开始，发送包的总数
 collisions :表示包碰撞的情况（如果碰撞的包很多，表明你的网络不太好）
 txqueuelen:表示传送数据缓冲区的长度
 RX bytes:接收的总字节数
 TX bytes:发送的总字节数
 lo表示本机的环回接口
 ————————————————

**无网连接状态**

![CentOS 7 网络配置 · 图 14](./images/figure-14.jpg)

**三、网络配置文件**

进入网络配置文件目录 ls查看目录

```bash
cd /etc/sysconfig/network-scripts
ls
```

找到自己现在所使用的NAT模式 在这里我的是ens33并打开配置

![CentOS 7 网络配置 · 图 15](./images/figure-15.jpg)

开始配置

`vim ifcfg-ens33`复制

ifcfg-ens33文件配置添加 键盘A键开始编辑文档 编辑完ESC键退出编辑 shift+：输入wq保存退出。

代码示例:

```toml

TYPE=Ethernet
PROXY_METHOD=none
BROWSER_ONLY=no
BOOTPROTO=static  #启动的时候的 IP 取得的协议，这里是固定的，如果是动态主机的话，要改成 dhcp 才行#
DEFROUTE=yes
IPV4_FAILURE_FATAL=no
IPV6INIT=yes
IPV6_AUTOCONF=yes
IPV6_DEFROUTE=yes
IPV6_FAILURE_FATAL=no
IPV6_ADDR_GEN_MODE=stable-privacy
NAME=ens33     #设定网卡的名称，要跟文件名称对应 #
UUID=f5e37a10-3da9-47af-8dbb-370b7bf24509
DEVICE=ens33   #设定网卡的名称，要跟文件名称对应 #
ONBOOT=yes    #是否在开机的的时候启动网卡#
IPADDR=192.168.0.7        #IP 地址#   必设置
GATEWAY=192.168.0.2       #网关地址#  必须设置
NETWORK=192.168.0.3　　    #该网段的第一个 IP# 可以不设置
BROADCAST=192.168.0.255　　#最后一个同网段的广播地址#  可以不设置
NETMASK=255.255.255.0     #子网掩码#   必设置
DNS1=192.168.0.1   必设置   跟ip地址一样，只需要把最后末尾改成1即可
#GATEWAYDEV=eth0 推荐阅读： linux网络配置文件(redhat、ubuntu系统) centos基本网络配置-网卡eth0、DNS、Host等
linux主机刚安装好时，ONBOOT属性的缺省值为no，需要修改为yes，BOORPROTO缺省值为dhcp，需要修改为static。
然后，设置IP地址，网络掩码，网关等。
```

重启network服务
 设置好后使用

三种选择使用第一第二都可以
```bash
systemctl restart network #重启网卡
service network restart   #重启网卡network服务
systemctl enable network #开机启动网卡
ping www.baidu.com
```

![CentOS 7 网络配置 · 图 16](./images/figure-16.png)

出现确定表示静态IP地址完成搭建。

### 3.仅主机模式

类似前面两种模式

![CentOS 7 网络配置 · 图 17](./images/figure-17.png)

查看VMnet1

![CentOS 7 网络配置 · 图 18](./images/figure-18.png)

所以肯定ping不同外网

![CentOS 7 网络配置 · 图 19](./images/figure-19.png)

有趣的是

![CentOS 7 网络配置 · 图 20](./images/figure-20.png)

主机能ping通虚拟机，而虚拟机不能ping通192.168.1.107

所以我们可以推测，虚拟机ping主机很可能是通过NAT模式下的NAT虚拟设备，而仅主机模式没有这个设备；而主机ping虚拟机是通过VMnet1网卡。而禁用NAT虚拟设备有些困难，我们也不太好验证。

虚拟机自然可以ping通192.168.224.1

![CentOS 7 网络配置 · 图 21](./images/figure-21.png)
