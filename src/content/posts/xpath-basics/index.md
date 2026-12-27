---
title: "XPath 入门"
status: "published"
publishedAt: "2025-01-20T12:00:00+08:00"
summary: "从路径表达式、轴与谓词认识节点定位，再用 Python 解析示例文档。"
category: "AI 与自动化"
tags: ["Python", "数据采集", "XPath", "XML"]
---

![文章封面](./images/photo-039a985a374f.webp)

## 引言

在网页数据抓取和 XML 文档处理中，XPath 是一个非常强大且实用的工具。它提供了一种灵活的方式来定位和选择 XML 或 HTML 文档中的节点，是网络爬虫开发者和数据处理人员必备的技能之一。本文将详细介绍 XPath 的基础知识和使用方法。

## 什么是 XPath

XPath（XML Path Language）是一种用于在 XML 文档中定位节点的语言。由于 HTML 是 XML 的一种变体，XPath 同样适用于 HTML 文档。XPath 通过路径表达式来选取 XML 文档中的节点或节点集，这些路径表达式类似于文件系统中的目录路径，只不过它们是在 XML 文档的树形结构中导航。

## XPath 基础语法

### 节点类型

在 XPath 中，主要有以下几种节点类型：

- **元素节点（Element）**：XML 或 HTML 文档中的标签，如 `<html>`、`<body>`、`<div>` 等。
- **属性节点（Attribute）**：元素节点的属性，如 `id`、`class`、`href` 等。
- **文本节点（Text）**：元素节点中的文本内容。

### 基本路径表达式

- **绝对路径**：从根节点开始的完整路径，以 `/` 开头。例如，在一个 HTML 文档中，`/html/body/div` 表示从根节点开始，依次经过 `<html>`、`<body>` 元素，最后定位到 `<div>` 元素。
- **相对路径**：从当前节点开始的路径，不以 `/` 开头。例如，`div/p` 表示当前节点下的 `<div>` 元素中的 `<p>` 元素。

### 常用轴（Axis）

轴定义了相对于当前节点的节点集合，以下是一些常用的轴：

- **`child`**：选取当前节点的所有子节点。例如，`div/child::p` 选取 `<div>` 元素的所有 `<p>` 子节点。
- **`parent`**：选取当前节点的父节点。例如，`p/parent::div` 选取 `<p>` 元素的父 `<div>` 元素。
- **`descendant`**：选取当前节点的所有后代节点（子节点、孙节点等）。例如，`div/descendant::p` 选取 `<div>` 元素的所有后代 `<p>` 节点。
- **`ancestor`**：选取当前节点的所有祖先节点（父节点、祖父节点等）。例如，`p/ancestor::div` 选取 `<p>` 元素的所有祖先 `<div>` 节点。

### 谓语（Predicate）

谓语用于在路径表达式中筛选节点，它被放置在方括号 `[]` 中。例如，`div[@id='content']` 表示选取所有 `id` 属性为 `content` 的 `<div>` 元素。

## 在 Python 中使用 XPath

Python 中有多个库可以使用 XPath 进行节点选择，其中最常用的是 `lxml` 库。以下是一个简单的示例：

```python
from lxml import etree

# 示例 HTML 文档
html = """
<!DOCTYPE html>
<html>
<head>
    <title>示例页面</title>
</head>
<body>
    <div id="content">
        <p>这是一个段落。</p>
    </div>
</body>
</html>
"""

# 解析 HTML 文档
tree = etree.HTML(html)

# 使用 XPath 选择元素
title = tree.xpath('/html/head/title/text()')[0]
paragraph = tree.xpath('//div[@id="content"]/p/text()')[0]

print(f"标题: {title}")
print(f"段落内容: {paragraph}")
```

### 代码解释

1. **导入 `lxml` 库**：`lxml` 是一个功能强大的 XML 和 HTML 处理库，提供了对 XPath 的支持。
2. **解析 HTML 文档**：使用 `etree.HTML()` 函数将 HTML 字符串解析为一个树形结构。
3. **使用 XPath 选择元素**：
    - `tree.xpath('/html/head/title/text()')` 选择 `<title>` 元素的文本内容。
    - `tree.xpath('//div[@id="content"]/p/text()')` 选择 `id` 为 `content` 的 `<div>` 元素中的 `<p>` 元素的文本内容。

## 总结

XPath 是一种强大的语言，用于在 XML 和 HTML 文档中定位和选择节点。通过掌握 XPath 的基础语法和常用轴、谓语，你可以更加灵活地处理网页数据。在 Python 中，使用 `lxml` 库可以方便地应用 XPath 进行节点选择。希望本文能帮助你快速入门 XPath。

## 参考链接

- [W3Schools XPath 教程](https://www.w3schools.com/xml/xpath_intro.asp)
- [lxml 官方文档](https://lxml.de/)
