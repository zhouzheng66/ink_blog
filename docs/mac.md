# Mac 独立版使用说明

适用于配备 Apple 芯片的 Mac，最低系统版本为 macOS 13.5。请从 [GitHub](https://github.com/zhouzheng66/ink_blog/releases/tag/v1.1.0) 或 [Gitee](https://gitee.com/zhou-zheng20040102/ink_blog/releases/tag/v1.1.0) 下载名称含 `macOS-arm64-Bundled` 的 ZIP。较早的项目包需自行安装依赖。

## 选一个版本

| 版本 | 内容 |
| --- | --- |
| Bundled-Lite.zip | 日常写作、预览、检查整站和发布。已内置 Node.js 24.24.0 和运行依赖。 |
| Bundled-Full.zip | 包含轻量版全部功能，另附 Linux AMD64 和 ARM64 版 Node 与 Nginx 部署镜像。 |

服务器无法拉取 Node 镜像时，轻量版需要本机能访问 Docker Hub。完整版可直接中转内置镜像。服务器上的 Nginx 仍通过系统包管理器安装。外部 AI 接口和远程部署需要相应服务可用。

## 首次打开

1. 在 Gitee 下载分卷时，请先按发行说明合并。可在终端运行 `shasum -a 256`，空一格后把完整 ZIP 拖入终端，按回车。对照文件名含 `macOS-arm64-Bundled-SHA256SUMS` 的校验清单。
2. 解压并双击 **博客创作台.app**。也可以先将它拖入「应用程序」。应用采用本机临时签名，未经 Apple 公证，系统可能阻止首次打开。请核对来源与校验值，并遵循当前设备的安全策略。
3. 第一次启动会将随包项目解压至 `~/Library/Application Support/InkBlog/Desktop`，不需要安装 Node.js、npm 或运行终端命令。以后打开会复用同一项目。启动失败时可查看项目里的 `.ink/launcher.log`。独立版使用本机 14321、14322、14334、14335 端口，不会接管旧版的创作台。
4. 在「我的文章」新建草稿，按 ⌘S 保存、⌘P 预览。可从「文章 → 在访达中显示项目」找到项目。首次安装的稿架为空，演示站点与个人稿件相互独立。发布前请核对站点资料和目标主机。

## 切换和备份

请先退出旧版。首次解包时，新版会复制同级 `Project-1.0.0` 中的个人数据并保留旧目录。新旧目录后续独立使用。任意位置的源码项目需要单独迁移。详见[桌面软件更新](client-update.md)。

轻量版与完整版共用项目。先保存稿件，等待部署和发布完成，再退出应用。退出独立版会停止它启动的本地服务。替换或移除应用会保留个人项目。

使用旧版项目时，请先退出服务、备份原目录，再打开独立版一次并退出。通过访达的「前往文件夹」打开上述项目路径，按需迁移 `src/content/`、`src/config/`、`public/` 中的个人文件，保留旧项目的 `.ink/` 备份。不要覆盖新项目的运行时、依赖和 `MACOS-SOURCE.txt`。两个版本共用当前用户的 AI 设置 `~/Library/Application Support/ZhouBlog/ai.json`，请勿公开该文件。
