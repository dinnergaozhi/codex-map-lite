# Codex Map Lite

Windows 上的 Codex 会话地图 · **v1.1.2 预发布** · [English](README_EN.md)

在多个项目里找回某一轮问答。按 **Ctrl + K** 搜索，先在右栏核对上下文，再点卡片底部的「前往 Codex」回到原对话。也可以用时间线回顾过程，把两轮回答放在一起比较。

![模拟工作区的地图、搜索、定位、时间线和对比](docs/demo.gif)

[地图](docs/screenshots/map.png) · [搜索](docs/screenshots/search.png) · [定位](docs/screenshots/result.png) · [时间线](docs/screenshots/timeline.png) · [对比](docs/screenshots/compare.png)　以上均为模拟会话。

## 方式一 · 在 Codex 插件市场安装

适用于 Windows 10/11 x64。需要已登录的 Codex 桌面应用、支持插件的 Codex CLI、Git、Node.js x64 22.13+（建议 24 LTS）和 WebView2。两种安装方式任选一种。已装 ZIP 版的用户建议继续用 ZIP 升级，以保留授权。

1. 在 PowerShell 添加本项目的 GitHub 插件市场。

   ```powershell
   codex plugin marketplace add dinnergaozhi/codex-map-lite
   ```

2. 完全退出并重开 Codex，在「插件」中选择 **Codex Map GitHub**，找到 **Codex Map Lite** 并安装。也可执行 `codex plugin add codex-map-lite@codex-map-github`。
3. 新建对话，输入 **用 $lite-map 初始化会话地图**。在本机窗口点「查看项目列表」，勾选项目并授权。默认关闭工具读取。需要通过对话搜索和定位时，选择「查询和定位」并新建对话。

这是项目自建市场，需先添加来源。无需下载 ZIP 或运行安装器。市场版包含未签名的 Windows 地图程序。请仅添加你信任的来源。

## 方式二 · ZIP 安装或升级

[**下载 Windows x64 安装包**](https://github.com/dinnergaozhi/codex-map-lite/releases/download/v1.1.2/codex-map-lite-1.1.2.zip) · [发布说明与 SHA-256](https://github.com/dinnergaozhi/codex-map-lite/releases/tag/v1.1.2)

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

[发布前核对](docs/release.md) · [验收记录](docs/acceptance.md) · [许可](LICENSE) · [第三方声明](THIRD_PARTY.md)。

本项目基于 [liangmianya/dsh-synapse](https://github.com/liangmianya/dsh-synapse) 迁移至 Codex。迁移自上游的内容沿用 [MIT 许可](LICENSE)。Codex Map Lite 自行新增的代码保留版权，尚未授予开源许可。
