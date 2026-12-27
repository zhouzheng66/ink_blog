---
title: "OpenClaw 使用教程"
status: "published"
publishedAt: "2026-03-02T12:00:00+08:00"
summary: "记录安装、接入 Telegram 与 Notion 的过程，介绍技能系统、长期记忆和每日记录。"
category: "AI 与自动化"
tags: ["AI", "自动化", "OpenClaw", "Notion"]
---

![文章封面](./images/photo-1d530afa2505.webp)

> OpenClaw 是一个基于 Claude/GPT 等大模型的智能助手框架，支持多平台接入和自动化任务

OpenClaw 是一个功能强大的 AI 助手平台，它可以连接到 Telegram、Discord、WhatsApp 等多个聊天平台，帮你完成各种任务：从聊天回答问题，到自动化执行脚本，再到浏览网页、管理文件，无所不能。

## 什么是 OpenClaw？

OpenClaw 是一个开源的 AI 助手框架，它的核心理念是让 AI 真正成为你生活和工作中的助手，而不仅仅是一个聊天机器人。它有以下特点：

> 📱 🎯 多平台支持：Telegram、Discord、WhatsApp、Signal 等

> 🛠️ 🔧 工具集成：浏览器控制、文件操作、Web 搜索、Notion 集成等

> 💾 🧠 记忆系统：长期记忆和短期记忆，记住你的偏好和历史

> 🎭 🤖 多模型支持：Claude、GPT、GLM 等多种大模型

## 快速开始

### 1. 安装 OpenClaw

通过 npm 全局安装 OpenClaw：

```bash
npm install -g openclaw
```

### 2. 配置 API 密钥

OpenClaw 需要配置大模型的 API 密钥。支持 OpenAI、Anthropic 等多种提供商。

```bash
openclaw configure --set api_key=your_api_key
```

### 3. 连接聊天平台

OpenClaw 支持 Telegram、Discord 等平台，按照官方文档配置即可快速接入。

## 常用功能

OpenClaw 提供了丰富的工具和技能，让你的 AI 助手变得更强大：

1. Web 搜索：快速搜索信息，获取最新资讯
2. 浏览器控制：打开网页、截图、点击、输入等自动化操作
3. 文件操作：读取、编辑、创建文件
4. Notion 集成：创建、更新 Notion 页面
5. 天气查询：获取实时天气和预报
6. 图片分析：分析图片内容，提取信息

## 技能系统 (Skills)

OpenClaw 的技能系统让你可以扩展 AI 助手的能力。每个技能都是一个独立的模块，定义了特定领域的功能和指令。

常用技能包括：

- healthcheck：服务器安全检查和风险配置
- weather：天气查询
- notion：Notion 页面管理
- github：GitHub 仓库操作

## 记忆系统

OpenClaw 的记忆系统让 AI 能够记住你的偏好、历史对话和重要信息。

### 长期记忆 (MEMORY.md)

MEMORY.md 存储长期的重要信息，比如你的偏好、项目信息、常用命令等。AI 每次会话都会读取这个文件。

### 每日记录 (memory/YYYY-MM-DD.md)

每天的记忆存储在单独的文件中，AI 会定期回顾这些文件，更新长期记忆。

## 总结

OpenClaw 是一个功能强大、灵活可扩展的 AI 助手框架。无论你是个人用户还是开发者，都可以通过 OpenClaw 打造属于自己的智能助手。

从简单的聊天问答，到复杂的自动化任务，OpenClaw 都能帮你实现。更重要的是，它的记忆系统和技能系统让 AI 助手变得越来越聪明，越来越懂你。

> 🎉 🚀 立即开始你的 AI 助手之旅吧！

## 连接 Telegram

Telegram 是 OpenClaw 最常用的接入平台之一。以下是详细配置步骤：

### 步骤 1：创建 Telegram Bot

1. 在 Telegram 中搜索 @BotFather
2. 发送 /newbot 创建新机器人
3. 按照提示设置机器人名称和用户名
4. 保存 BotFather 返回的 API Token（格式：123456:YOUR_BOT_TOKEN）

### 步骤 2：配置 OpenClaw

在 OpenClaw 配置文件中添加 Telegram 设置：

```bash
# channels.telegram.apiKey
openclaw configure --set channels.telegram.apiKey=your_bot_token

# 可选：设置聊天模式（simple/inline）
openclaw configure --set channels.telegram.chatMode=simple
```

或者直接编辑配置文件（通常是 ~/.config/openclaw/config.yaml）：

```yaml
channels:
  telegram:
    apiKey: "your_bot_token_here"
    chatMode: "simple"  # simple 或 inline
```

### 步骤 3：启动 OpenClaw

启动 OpenClaw Gateway 服务：

```bash
openclaw gateway start
```

### 步骤 4：开始使用

在 Telegram 中找到你的机器人，发送消息即可开始使用！

> 💡 💡 提示：你可以在 Telegram 中设置机器人命令菜单，让用户更方便地使用功能。

## 连接 Notion

Notion skill 让 OpenClaw 能够创建、更新和管理 Notion 页面和数据库。

### 步骤 1：创建 Notion Integration

1. 访问 https://notion.so/my-integrations
2. 点击 "New integration" 创建新的集成
3. 填写名称（如 "OpenClaw"），选择你的 workspace
4. 点击 "Submit" 获取 API Token（以 ntn_ 开头）

### 步骤 2：保存 API Token

将 Notion API Token 保存到本地配置文件：

```bash
mkdir -p ~/.config/notion
echo "ntn_your_token_here" > ~/.config/notion/api_key
```

### 步骤 3：授权访问页面/数据库

Notion integration 默认无法访问任何页面，需要手动授权：

1. 在 Notion 中打开你想操作的页面或数据库
2. 点击右上角 "..." 菜单
3. 选择 "Connect to"（连接到）
4. 选择刚才创建的 integration 名称

> ⚠️ ⚠️ 注意：必须为每个需要操作的页面/数据库单独授权，否则 API 无法访问。

### 步骤 4：使用 Notion Skill

配置完成后，你可以在对话中直接使用 Notion 功能：

- "创建一个 Notion 页面，标题是 xxx"
- "在 Notion 中搜索 xxx"
- "更新这个页面的内容：..."

## Skills 详细说明

OpenClaw 的技能系统是其强大扩展性的核心。每个 skill 都是一个独立的模块，可以添加特定的功能和工具。

### 内置 Skills 列表

> 🌤️ 🌤️ weather - 天气查询技能

功能：获取实时天气和天气预报
使用方式："今天北京天气怎么样？" 或 "上海未来三天天气"
数据源：wttr.in 或 Open-Meteo API
特点：无需 API key，支持全球城市

> 🔐 🔐 healthcheck - 服务器安全检查技能

功能：服务器安全审计、防火墙配置、SSH 设置
使用场景：定期检查服务器安全性、风险评估
适用平台：Linux 服务器（Ubuntu、CentOS 等）
特点：自动化安全检查，提供详细报告

> 📝 📝 notion - Notion 页面管理技能

功能：创建、更新、搜索 Notion 页面和数据库
使用方式："创建 Notion 页面"、"更新页面内容"
数据格式：支持 Markdown 和富文本
特点：完整的 Notion API 支持，可操作数据库

> 🎭 🎭 skill-creator - 技能创建工具

功能：创建和打包新的 OpenClaw skills
使用方式："帮我创建一个新技能" 或 "生成 skill 模板"
输出：完整的 skill 目录结构和 SKILL.md
特点：自动生成 skill 所需的配置文件

### 其他常用 Skills

• github：GitHub 仓库操作（issue 管理、PR 检查等）
• discord：Discord 机器人功能（消息管理、频道操作）
• apple-notes：Apple Notes 集成（读取、创建笔记）
• bluebubbles：iMessage 消息管理
• slack：Slack 集成
• trello：Trello 看板管理
• spotify-player：Spotify 播放控制

### 创建自定义 Skill

你可以使用 skill-creator 来创建自己的技能。skill-creator 会生成标准的技能结构，包括：

- SKILL.md：技能描述和使用说明
- scripts/：可执行脚本目录
- docs/：文档和资源
- metadata.json：技能元数据配置

## 高级配置

### 模型配置

OpenClaw 支持多种大模型提供商，可以通过配置切换：

```bash
# 设置默认模型
openclaw configure --set model=zai/glm-4.7

# 或使用其他模型
openclaw configure --set model=openai/gpt-4
openclaw configure --set model=anthropic/claude-3-opus
```

### 推理模式控制

可以控制 AI 的推理详细程度：

```bash
# 推理模式：off（隐藏）/ on（显示）/ stream（实时流式）
openclaw configure --set reasoning=off

# 思考级别：low / medium / high
openclaw configure --set thinking=low
```

### 工作空间配置

OpenClaw 的工作空间默认位于 ~/.openclaw/workspace，这里存储了你的配置、记忆和项目文件。

> 📁 📁 工作空间结构：
> • AGENTS.md - Agent 行为指南
> • SOUL.md - Agent 个性定义
> • USER.md - 用户信息
> • MEMORY.md - 长期记忆
> • memory/ - 每日记录目录
> • TOOLS.md - 本地工具配置
