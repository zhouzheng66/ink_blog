# 桌面软件更新

## 使用方法

带更新器的 Mac 独立版和 Windows 桌面版会在打开创作台时自动检查新版本，之后每 12 小时在空闲时再检查一次。也可以点击顶栏的「软件更新」手动检查。检查只访问发布站上的公开文件，文章、用户配置和备份留在本机。没有网络或暂时没有有效的发行清单时仍可继续写作。

1. 打开「软件更新」，查看版本号、下载大小和更新说明。选「稍后提醒」可以继续工作。
2. 保存所有窗口的修改，等发布和部署完成，再点「立即更新」。安装前会检查更新签名、文件大小与校验值，并试运行新版原生窗口的启动检查。
3. 保持软件打开。更新器停止本地服务，备份并校验用户文件，切换程序并重启服务。创作台重新加载后可在「软件更新」查看结果。原生窗口的改动在下次打开应用时生效。

软件更新不触发博客发布，也不会升级远程服务器。支持 Apple 芯片 Mac 的独立版，以及 Windows x64 的轻量安装版、完整安装版和便携版。

## 首次切换

不含更新器的旧程序需要安装一次带更新器的桌面版。在迁移前保存并退出旧服务，另行备份原项目。请先核对文章、相册、站点资料和服务器地址，再开始写作或发布。

| 原来的版本 | 第一次启动带更新器的版本 |
| --- | --- |
| Mac 独立版 | 首次创建 `~/Library/Application Support/InkBlog/Desktop` 时，会从同级的 `Project-1.0.0` 复制个人资料和内容。保留原目录，两份项目之后各自独立。已存在 Desktop 时只复用它。 |
| Windows 安装版 | 退出旧程序后安装到原目录。安装器保留已有的内容、配置、自定义资源和工作区。默认目录为 `%LOCALAPPDATA%\Programs\InkBlog`。 |
| Windows 便携版、旧 Mac 项目包或源码版 | 使用单独的可写目录。先运行一次新程序并退出，再将备份中的个人内容迁到新目录。源码目录不会自动被修改或扫描。 |

手动迁移只接续个人的 `src/content`、`src/config`、`public` 和下节列出的工作区资料。不要用旧项目整体覆盖新程序。已存在同名文件时先核对差异。不要搬移旧的更新记录、程序依赖、缓存或发行签名私钥。

## 数据与失败恢复

- 更新包只能替换指定的程序文件、依赖、业务运行时和新版窗口。引导程序、随包的启动运行时、内置部署镜像和用户目录都保留在原位。
- 切换前逐文件复制并校验 `src/content`（文章、附件、关于页、作品和相册）、`src/config`、`public`、初始化标记，以及 `.ink` 下的 `workspace`、`history`、`trash`、`recovery`、`pixel-wall`、`remote.json`、`ai-usage.json` 和 `deployment-knowledge.json`。检测到特殊文件、符号链接、写入冲突或备份空间不足时停止安装。系统用户目录中的 AI 设置和 SSH 私钥不参与切换或复制。
- 更新事务位于项目的 `.ink/client-updates`。每个任务的 `backup` 保存个人数据副本和 `files.json` 校验清单，成功更新后 `previous` 保留此前的程序文件。这些目录可能含隐私资料，请勿公开或打入发行包。旧备份会占用磁盘空间。
- 下载或校验失败时继续用原版本。程序切换失败或试运行未通过创作台、博客首页、读稿和像素墙检查时，自动恢复旧程序并重启。切换时意外断电，重新打开应用会根据 `pending.json` 和磁盘上的文件位置继续恢复。恢复不会用旧稿覆盖外部编辑。
- 如果外部程序占用或移动了文件，更新器可能暂停恢复。请先关闭占用文件的程序，保留整个项目和备份，重新启动。仍然失败时查看 `.ink/launcher.log` 或 `.ink/windows-launcher.log`，不要手动删除 `pending.json`。
- 自动回滚覆盖本次安装和启动检查，无法判断更新成功数天后才显现的业务问题。新增数据格式应保持向后兼容，试运行不得执行不可逆的数据迁移。更新前的本机备份无法防止整块硬盘损坏，请定期保留独立副本。

## 发行流程

无需单独部署更新后台。客户端从 GitHub Releases 获取清单或文件，访问失败时尝试 Gitee 的同名附件。两个站都使用固定标签 `desktop-updates`。生产清单用 Ed25519 离线签名，客户端内置 `tools/client-update/release.pub`。私钥单独保管，绝对不要随安装包、仓库、日志或 CI 产物分发。

1. 将 `package.json` 和锁文件中的项目版本同步提升为三个数字段，例如 `1.1.0`。同版本和降级包都不会安装。打包脚本通过 Git 导出干净的已提交源码，构建前应包含更新器、公钥和相关文档。
2. 运行 macOS 和 Windows 的构建、验证工作流。选择仅构建，不使用历史 `v1.0.0` 的补发任务。首次用户下载桌面安装包，后续更新使用工作流输出中的 `.ink.gz` 文件。保留同目录的 `.ink.gz.json` 供签名工具核对。
3. 在可信机器上验收两个平台的产物，准备 UTF-8 更新说明 `notes.md`。默认读取本机 `.ink/update-signing/private.pem`，也可用 `INK_UPDATE_KEY_FILE` 指定离线保管的密钥路径。密钥已经生成的项目不要再运行初始化。发行公钥一旦随包发布，丢失私钥就无法通过该密钥向已有客户端签发更新。
4. 在仓库根目录执行签名命令。示例中的文件应替换为实际构建产物。

```sh
node tools/packaging/sign-update.mjs out/Ink-Blog-darwin-arm64-v1.1.0.ink.gz notes.md
node tools/packaging/sign-update.mjs out/Ink-Blog-win32-x64-v1.1.0.ink.gz notes.md
```

5. 在下列两个发行页先上传带版本号的更新包，确认能下载后，再替换对应平台的已签名清单。两个站发布相同字节的文件。不要上传未签名的 `.ink.gz.json` 作为客户端清单。不存在有效清单时客户端会提示暂时无法检查。清单有效期从构建时起算 180 天，发布者应在到期前续发有效签名清单。

- [GitHub 的 desktop-updates 发行页](https://github.com/zhouzheng66/ink_blog/releases/tag/desktop-updates)
- [Gitee 的 desktop-updates 发行页](https://gitee.com/zhou-zheng20040102/ink_blog/releases/tag/desktop-updates)

| 平台 | 先上传的更新包示例 | 最后上传的签名清单 |
| --- | --- | --- |
| Mac | `Ink-Blog-darwin-arm64-v1.1.0.ink.gz` | `Ink-Blog-darwin-arm64.json` |
| Windows | `Ink-Blog-win32-x64-v1.1.0.ink.gz` | `Ink-Blog-win32-x64.json` |

## 开发验证

```sh
node --test tests/client-update.test.mjs tests/client-update-ui.test.mjs
node --test tests/integration/client-update.test.mjs
```

集成测试在 Mac arm64 或 Windows x64 的临时目录中构建完整更新包，使用临时签名密钥和本地下载源，模拟新版启动失败、回滚、立即重试、成功升级及重启读稿。Mac 使用 Swift 编译器，Windows 使用 PowerShell 和 .NET Framework 编译器。测试不会发布任何文件。
