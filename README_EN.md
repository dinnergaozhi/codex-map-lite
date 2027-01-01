# Codex Map Lite for Windows

[中文](README.md) · [v1.1.3 pre-release](https://github.com/dinnergaozhi/codex-map-lite/releases/tag/v1.1.3). The interface is in Chinese.

Search across selected Codex projects, preview an answer and follow a turn back to the original thread. Review the timeline or compare two answers. The overlay uses Windows UI Automation and WebView2. This is an independent project.

![Map, search, result, timeline and comparison with synthetic data](docs/demo.gif)

## Install from the Codex plugin directory

Use the Windows prerequisites below plus Git. In PowerShell, run `codex plugin marketplace add dinnergaozhi/codex-map-lite`. Restart Codex, select **Codex Map GitHub** in Plugins and install **Codex Map Lite**. Alternatively, run `codex plugin add codex-map-lite@codex-map-github` after adding the source. Start a new chat and enter **用 $lite-map 初始化会话地图**. Choose projects locally. Tool access starts off.

This third-party marketplace bundles an unsigned Windows executable. Use one installation method at a time. Revoke access in the map before removing the marketplace plugin. Existing ZIP users can upgrade via ZIP to keep grants.

## ZIP installation

1. Use Windows 10/11 x64, Codex desktop signed in with ChatGPT, the Codex CLI, Node x64 22.13+ (24 LTS recommended), and WebView2 Runtime.
2. [Download the Windows x64 ZIP](https://github.com/dinnergaozhi/codex-map-lite/releases/download/v1.1.3/codex-map-lite-1.1.3.zip), verify its SHA-256 and extract all files. Save your work and run 安装插件.exe. Windows executables are unsigned. Update manifests have a separate publisher signature.
3. Select projects and approve access. Open 会话地图, use Ctrl+K to search or Ctrl+G to locate a turn. Click a card to see its details. Choose 前往 Codex on the card to return to that turn in Codex. Duplicate titles or layout changes may prevent confirmation.

Tool access is off by default. MCP results enter your active conversation. Notes are plain text. Uninstalling with 卸载插件.exe clears grants for the Windows user but retains notes and cache. To erase local records for a workspace, clear its data in settings before uninstalling. Use 环境检测.exe for diagnostics. For 0.9.9 use a manual upgrade or a local signed feed.

Developers need PowerShell 7, the .NET Framework compiler and Chrome. Run `npm ci --ignore-scripts`, `npm test`, `npm run build` and `npm run regression`. The build downloads a checksum-pinned WebView2 SDK. Developer ZIPs support manual installation only. See [license](LICENSE) and [third-party notices](THIRD_PARTY.md).

Codex Map Lite adapts [liangmianya/dsh-synapse](https://github.com/liangmianya/dsh-synapse) for Codex. Upstream material remains under the [MIT license](LICENSE). Original Codex Map Lite contributions have no open-source license.
