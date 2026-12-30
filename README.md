# 落袋 · Luodai

一个 Windows 本地项目工作台。把 Git 仓库、文书和视频放在同一份项目列表里，记录下一步、核对修改、选定版本，再打包交付。

[下载 Windows x64 版](https://github.com/Ratel-pwn/Luodai/releases/latest) · [反馈问题](https://github.com/Ratel-pwn/Luodai/issues) · [AGPL-3.0](LICENSE)

## 开始使用

解压到有写入权限的文件夹，打开 **落袋.exe**。运行需要 [.NET 8 桌面运行时 x64](https://dotnet.microsoft.com/download/dotnet/8.0) 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。

首次启动时，点击 **添加项目**。可以直接粘贴文件夹路径，也可以点击项目类型后再选目录。

| 想做的事 | 选择 |
| --- | --- |
| 查看一个 Git 仓库的分支、工作树、改动和提交 | 开发项目 |
| 从总目录发现多个仓库和常见工程 | 自动发现开发项目，检查所选目录及两层子目录 |
| 把报告、报价、合同和附件放在一起 | 文书项目 |
| 把一组素材、封面和字幕放在一起 | 影音项目 |
| 每部片子都有独立文件夹，以后还会增加 | 自动发现视频项目，每个含受支持视频的一级子目录对应一个项目 |

落袋在启动、回到窗口和前台使用期间刷新目录。按 **F5** 可立即刷新，**Ctrl + K** 搜索项目和资料。Git 状态来自本机，查看工作树不会切换分支。

## 从审阅到交付

1. 打开视频预览，暂停后点击画面标记位置。输入修改意见，点击 **保存批注** 或按 **Ctrl + Enter**。
2. 点击旧批注的铅笔，在卡片内修改文字。保存保留原时间点和坐标，**Esc** 取消编辑。点击时间戳才会跳转。
3. **复制改稿单** 将原文件路径和本版批注复制到剪贴板。发给他人前请检查其中的本机路径。
4. 选好版本后标记定稿，将待交付的文件加入交付袋。入袋只记录选择。复制文件或导出 ZIP 时才会生成交付内容，原件留在原处。

## 数据与升级

- 项目、待办、文件来源、定稿、交付袋和已保存的批注都在程序旁的 **落袋数据** 文件夹内。批注与文件路径、大小和修改时间关联。移动或覆盖原件后，旧记录可能需要核对。
- 升级前先保存正在编辑的批注，退出程序并备份整个 **落袋数据**。在原目录替换程序，保留数据文件夹。备份应用数据不会备份视频和文档原件。
- 缩略图和窗口缓存位于 `%LOCALAPPDATA%\Luodai`。分享程序请使用发布包，避免附带个人记录。
- [Git](https://git-scm.com/) 用于仓库信息，[VS Code](https://code.visualstudio.com/) 用于打开工程。[FFmpeg](https://ffmpeg.org/) 用于生成音视频缩略图和波形，可放进 PATH 或放在程序旁。部分格式需要使用外部播放器。

## 从源码构建

在 Windows x64 安装 .NET 8 SDK 或兼容的更新版本，用 PowerShell 在仓库根目录执行以下命令。

```powershell
dotnet run --project tests/Smoke -c Release
dotnet publish src/Luodai/Luodai.csproj -c Release -o artifacts/publish
& .\artifacts\publish\落袋.exe
```

运行 `./scripts/package.ps1` 可在 `artifacts` 下生成 ZIP 并输出 SHA-256。打包脚本只选取可执行文件、说明与许可文件。

Windows 宿主使用 WinForms 和 WebView2，位于 `src/Luodai`。界面资源位于 `src/Luodai/ui`，编译时嵌入程序，无需另起 Web 服务。测试在临时目录内生成示例文件。

## 许可

Copyright © 2026 Ratel-pwn. 落袋采用 [GNU Affero General Public License v3.0](LICENSE)（`AGPL-3.0-only`）。

[Lucide 图标](src/Luodai/ui/lucide.txt) 和 [WebView2 SDK 及其第三方组件](src/Luodai/ui/notice.txt) 保留各自的许可声明。
