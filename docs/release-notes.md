# Codex Map Lite v1.1.0 · 预发布说明

在 Windows 版 Codex 中按项目查看历史问答。使用 Ctrl + K 搜索、Ctrl + G 定位，点击卡片回到原对话。可以收藏、添加备注、查看时间线和比较两轮回答。

本版优先加载首批会话，在读取过程中复核账号与项目权限，并支持受限的 HTTPS 更新跳转。检索范围会随加载进度扩大。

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

需要 Windows 10/11 x64、已登录的 Codex、Codex CLI、Node x64 22.13+ 和 WebView2。下载 **codex-map-lite-1.1.0.zip**，核对摘要，完整解压，双击「安装插件.exe」并选择项目。保留安装目录用于诊断与卸载。

SHA-256 `4956b8c03c40577ba8a2a6ffbe0970308d977f656c7548aca3f7ec650b1aac8e`

更新清单已签名，Windows EXE 尚无代码签名。v0.9.9 可手动覆盖升级或使用本地签名更新源。开发包需手动安装。旧版升级前保存编辑。

## 测试范围

已在本机验证安装和升级。第二台电脑、真实双账号双工作区及不同缩放比例的多屏环境仍待验证。

## 注意事项

备注以明文存储，MCP 返回的片段会进入当前对话。跳转依赖前台窗口、唯一标题及客户端布局。切到后台时请求可能先排队。若无法确认原文位置，请在地图详情中核对。
