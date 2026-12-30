# 安装、升级与卸载

使用 Windows 10/11 x64。先确认 `node -v` 至少为 22.13，`codex --version` 可执行，Codex 已登录，系统已安装 WebView2。无需安装 Electron。从 [GitHub 预发布页](https://github.com/dinnergaozhi/codex-map-lite/releases/tag/v1.0.0) 下载 codex-map-lite-1.0.0.zip，请勿下载 Source code。

1. 在下载目录执行 `Get-FileHash .\codex-map-lite-1.0.0.zip -Algorithm SHA256`，与可信渠道公布的摘要核对。若不一致，停止安装。更新清单签名不等同于 Windows 程序签名。
2. 完整解压并保留目录。保存工作，运行「环境检测.exe」后运行「安装插件.exe」。安装程序会关闭旧切换框。不要直接从压缩包内启动。
3. 勾选需要的项目并确认。只想手动浏览时，保持工具访问关闭。旧对话仍连接旧插件时请重开 Codex。

## 更新

- 开发包和同版本重装请直接使用新目录的安装器。v0.9.9 不能跟随 GitHub 下载跳转，首次升级可手动安装。
- 本地签名升级需将 latest.json 和对应 ZIP 放在同一目录，在启动旧版「环境检测.exe」的进程中将 CODEX_MAP_UPDATE_SOURCE 设为该目录的绝对路径，然后选择「检查更新」和「一键升级」。
- 1.0.0 也接受可信 HTTPS 目录。当前没有默认公网源。未设置环境变量时仅查找解压目录上一级。更新失败先保留旧目录和本地记录，核实签名、网络和环境检测结果。

## 卸载

如需删除整理记录，先在每个相关账号及工作区的设置中清除本地数据。运行同版本「卸载插件.exe」并确认。卸载会移除当前 Windows 用户的 Lite 插件和所有项目授权，保留原始会话、项目文件、整理记录和 WebView2 缓存。
