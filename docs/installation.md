# 安装、升级与卸载

## 方式一 · 在 Codex 插件市场安装

适用于 Windows 10/11 x64。需要已登录的 Codex 桌面应用、支持插件的 Codex CLI、Git、Node.js x64 22.13+（建议 24 LTS）和 WebView2。两种安装方式任选一种。已装 ZIP 版的用户建议继续用 ZIP 升级，以保留授权。

1. 在 PowerShell 添加本项目的 GitHub 插件市场。

   ```powershell
   codex plugin marketplace add dinnergaozhi/codex-map-lite
   ```

2. 完全退出并重开 Codex，在「插件」中选择 **Codex Map GitHub**，找到 **Codex Map Lite** 并安装。也可执行 `codex plugin add codex-map-lite@codex-map-github`。
3. 新建对话，输入 **用 $lite-map 初始化会话地图**。在本机窗口点「查看项目列表」，勾选项目并授权。默认关闭工具读取。需要通过对话搜索和定位时，选择「查询和定位」并新建对话。

这是项目自建市场，需先添加来源。无需下载 ZIP 或运行安装器。市场版包含未签名的 Windows 地图程序。请仅添加你信任的来源。

### 市场更新和卸载

退出地图切换框，执行 `codex plugin marketplace upgrade codex-map-github` 刷新来源，重启 Codex。在插件目录检查已装版本，必要时重新安装。用 `codex plugin list -m codex-map-github --json` 核对版本和启用状态。

两种方式使用同一份本机设置，请勿同时启用。若从 ZIP 改用市场，先用原安装目录的卸载程序移除旧版，保留备注但需重新授权。若从市场切换或卸载，先在地图「设置与隐私」撤销授权，按需清除数据，退出切换框，再在插件目录卸载。也可以依次执行以下命令。移除插件不会自动清除本机授权或备注。

```powershell
codex plugin remove codex-map-lite@codex-map-github
codex plugin marketplace remove codex-map-github
```

## 方式二 · ZIP 安装或升级

使用 Windows 10/11 x64。先确认 `node -v` 至少为 22.13，`codex --version` 可执行，Codex 已登录，系统已安装 WebView2。无需安装 Electron。从 [GitHub 预发布页](https://github.com/dinnergaozhi/codex-map-lite/releases/tag/v1.1.2) 下载 codex-map-lite-1.1.2.zip，请勿下载 Source code。

1. 在下载目录执行 `Get-FileHash .\codex-map-lite-1.1.2.zip -Algorithm SHA256`，与可信渠道公布的摘要核对。若不一致，停止安装。更新清单签名不等同于 Windows 程序签名。
2. 完整解压并保留目录。保存工作，运行「环境检测.exe」后运行「安装插件.exe」。安装程序会关闭旧切换框。不要直接从压缩包内启动。
3. 勾选需要的项目并确认。只想手动浏览时，保持工具访问关闭。旧对话仍连接旧插件时请重开 Codex。

## 更新

- 开发包和同版本重装请直接使用新目录的安装器。v0.9.9 不能跟随 GitHub 下载跳转，首次升级可手动安装。
- 本地签名升级需将 latest.json 和对应 ZIP 放在同一目录，在启动旧版「环境检测.exe」的进程中将 CODEX_MAP_UPDATE_SOURCE 设为该目录的绝对路径，然后选择「检查更新」和「一键升级」。
- 1.1.2 也接受可信 HTTPS 目录。当前没有默认公网源。未设置环境变量时仅查找解压目录上一级。更新失败先保留旧目录和本地记录，核实签名、网络和环境检测结果。

## ZIP 版卸载

如需删除整理记录，先在每个相关账号及工作区的设置中清除本地数据。运行同版本「卸载插件.exe」并确认。卸载会移除当前 Windows 用户的 Lite 插件和所有项目授权，保留原始会话、项目文件、整理记录和 WebView2 缓存。
