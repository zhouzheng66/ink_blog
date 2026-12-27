---
title: "用 Python 写爬虫"
status: "published"
publishedAt: "2023-08-02T12:00:00+08:00"
summary: "以提取网页标题和链接为例，串起 requests 与 Beautiful Soup 的基本用法。"
category: "AI 与自动化"
tags: ["Python", "数据采集", "Requests", "Beautiful Soup"]
---

![文章封面](./images/photo-312b39617df3.webp)

[Python3 教程](https://www.runoob.com/python3/python3-tutorial.html)

## 一个简单的实例

```python
import requests
from bs4 import BeautifulSoup

# 目标网站的URL
url = "https://example.com"

# 发送GET请求获取网页内容
response = requests.get(url)

# 使用Beautiful Soup解析网页内容
soup = BeautifulSoup(response.content, 'html.parser')

# 提取标题和链接信息
titles = soup.find_all('h2')  # 假设标题是使用<h2>标签定义的
links = soup.find_all('a')     # 假设链接是使用<a>标签定义的

# 打印提取到的标题和链接信息
for title in titles:
    print("Title:", title.text)

for link in links:
    print("Link:", link.get('href'))
```

## requests模块

主要用于对一个网络发送请求

```python
#1. 导包
import requests
#2. 指定url
url = "https://www.baidu.com"
#3. 使用GET方法发送请求，该方法会返回一个响应对象
response = requests.get(url=url)
#4. 获取响应数据
print(response.status_code)  # 打印状态码
print(response.url)          # 打印请求url
print(response.headers)      # 打印响应头头信息
print(response.text)         #以文本形式打印网页源码

#保存数据
response.encoding = 'utf-8'  #指定编码格式，不然打开乱码
text = response.text
with open('./2.html','w',encoding='utf-8') as f:
    f.write(text)
```

### requests请求方法

最常用的就是post()和get()请求方法

> res = requests.get ()res = requests.post ()res = requests.put ()res = requests.delete ()res = requests.head ()res = requests.options ()

请求方法指定参数

且在指定方法发送请求的时候，有时候还需要在请求方法括号中requests.get(url=url, xx = xx)指定一些参数

HTTP头部

headers

GET参数

params

POST参数

data

文件

files

Cookies

cookies

重定向处理

allow_ redirects = False/True

超时

timeout

证书验证

verify = False/True

工作流(延迟下载)

stream=False/ True

事件挂钩

hooks=dict(response=)

身份验证

auth=

代理

proxies=

## request响应请求方法属性

在上面爬取百度首页时，response = requests.get(url=url)其返回的是一个响应对象，而如果我们想要获取具体的数据比如响应码或者网页源码时，就需要通过指定响应对象的属性进行获取。如response.status_code获取响应码

获取请求url                                   res. url
状态码                                           res. status_code
响应数据（以字符串形式）       res . text
返回的是一个原生字符串，是bytes类型     res. content
查看服务器响应头                       res. headers
查看cookie                                   res.cookies

## beautiful soup4 模块

[beautiful soup4](https://beautiful-soup-4.readthedocs.io/en/latest/)
