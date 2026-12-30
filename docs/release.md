# 双渠道发布前核对

在干净构建完成后运行 `node standalone/export-market.cjs` 导出插件，再运行 `node standalone/export-market.cjs --check`。仅提交 .agents/plugins/marketplace.json 和 plugins/codex-map-lite 下的受控产物。若上版运行库仍在导出目录，核对并移除旧版本后重试。不要直接修改导出文件。

用 `pwsh -NoProfile -File standalone/test-market.ps1` 在隔离的 Codex 配置中验证本地市场。推送后加 `-Source dinnergaozhi/codex-map-lite` 验证 GitHub 下载和缓存字节。发布标签与 ZIP、更新清单、市场文件应来自同一构建。

本仓库不配置远程发布。CI 以只读权限运行测试和开发包演练，不持有发布密钥、不创建标签或 Release。rc.1 至 rc.3 对应本地提交阶段，不会被当作可升级版本。

## 重建与验收

1. 在干净的 Windows x64 环境按首页安装依赖，运行单测、构建与解压回归。Chrome 负责无头测试。重复构建时，旧输出移入 .test-output，目录中的旧文件不进入新 ZIP。
2. 开发包的历史升级测试需要从可信历史存档提供 dist/codex-map-lite-0.9.9.zip 及解压目录。核对旧包 SHA-256 和公钥。没有旧包时，日常回归会跳过历史清单复测，禁止将跳过计作通过。
3. 仅在授权的发布机执行 `node standalone/release.cjs --prepare`，检查 ZIP 清单及哈希。该操作会重建文件，任何重建都需重新签署和验证。由获授权的密钥持有人使用 standalone/sign-feed.ps1，参数 Package 为构建目录绝对路径，Version 为 1.1.1。私钥保留在本机 Windows 密钥容器。严禁提交密钥、个人配置、真实会话、测试输出及安装目录。
4. 运行以下本地复验。安装器与升级测试需要图形桌面、Codex CLI 和 WebView2。升级测试使用旧版 ZIP 与新签名清单。最后一项只检查空白配置。

```powershell
node standalone/verify-release.cjs
pwsh -NoProfile -File standalone/test-dev.ps1 -Signed
pwsh -NoProfile -File standalone/test-setup.ps1
pwsh -NoProfile -File standalone/test-upgrade.ps1
node standalone/probe.cjs --audit
```

## 公开前

- 关闭[待验项](acceptance.md)，确认仓库归属、许可证和安全反馈渠道。原始代码当前保留版权。第三方声明与 Windows 无代码签名提示必须随包保留。
- 确定仓库后替换文档模板地址，检查 README 状态和下载链接。首次发布应配置私密漏洞报告，复核只读 CI 结果。不要把 .test-output、整个 dist 或 -dev.zip 当作发布资产。
- 对同一次构建的 ZIP、同名 .sha256 和 latest.json 执行校验。发布说明使用 [发布说明](release-notes.md)。只有另行授权后才能推送、创建标签或发布。
- 正式地址可用后，在隔离环境从实际 HTTPS 源检查版本与 ZIP 下载，复核签名、升级后完整性及数据保留。0.9.9 不支持 HTTP 跳转，首升使用手动安装或本地源。
- 撤回时停用异常更新源并保留上一个已验证包。安装器拒绝降级，优先用更高补丁版本修复并重新验签。不要通过替换清单版本号强制回退。
