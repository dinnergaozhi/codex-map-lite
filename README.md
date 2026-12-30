# Codex Map Lite

Windows 上的 Codex 会话地图 · **v1.0.0 预发布** · [English](README_EN.md)

在多个项目里找回某一轮问答。按 **Ctrl + K** 搜索，先在右栏核对上下文，再点卡片回到原对话。也可以用时间线回顾过程，把两轮回答放在一起比较。

![模拟工作区的地图、搜索、定位、时间线和对比](docs/demo.gif)

[地图](docs/screenshots/map.png) · [搜索](docs/screenshots/search.png) · [定位](docs/screenshots/result.png) · [时间线](docs/screenshots/timeline.png) · [对比](docs/screenshots/compare.png)　以上均为模拟会话。

[**下载 Windows x64 安装包**](https://github.com/dinnergaozhi/codex-map-lite/releases/download/v1.0.0/codex-map-lite-1.0.0.zip) · [发布说明与 SHA-256](https://github.com/dinnergaozhi/codex-map-lite/releases/tag/v1.0.0)

## 三步开始

1. 准备 Windows 10/11 x64、已登录 ChatGPT 账号的 Codex 桌面客户端、可用的 Codex CLI、Node.js x64 22.13+（建议 24 LTS）和 Edge WebView2 Runtime。
2. 下载上方安装包，确认 SHA-256 与发布页一致后完整解压。保存工作，双击 **安装插件.exe**。程序尚未签名，若 Windows 提示“已保护你的电脑”且仅提示应用未被识别，可点击 **更多信息 → 仍要运行**。若提示发现病毒或恶意软件，请停止安装。
3. 选择项目并授权，切到「会话地图」。按 **Ctrl + G** 定位轮次。需要自然语言调用时，在设置中启用「查询和定位」，新建对话输入「用 $lite-map 打开会话地图」。

这是独立开发的本地插件。切换框使用 Windows 浮层和 UI 自动化，客户端布局、同名对话与多窗口会影响原文跳转。搜索结果随索引加载补齐。工具默认关闭，启用后返回的历史片段会进入当前 Codex 对话。备注以明文存储。

[安装与升级](docs/installation.md) · [完整操作手册](standalone/README.md) · [排错](docs/troubleshooting.md) · [隐私](PRIVACY.md) · [安全反馈](SECURITY.md) · [更新记录](CHANGELOG.md)

## 本地开发

Windows x64，安装 PowerShell 7、.NET Framework 4.x 编译器和 Chrome。初次构建下载并核对固定版本的 WebView2 SDK。根目录依次执行

```powershell
npm ci --ignore-scripts
npm test
npm run build
npm run regression
```

产物在 dist，开发 ZIP 仅支持手动升级。standalone 是插件、安装器和原生窗口源码，desktop 存放随仓库提供的渲染、数据及兼容模块，plugin/server.cjs 供旧接口回归使用。无需安装旧桌面版。

[发布前核对](docs/release.md) · [验收记录](docs/acceptance.md) · [许可](LICENSE) · [第三方声明](THIRD_PARTY.md)。当前保留原始代码版权，尚未授予开源许可。
