# Recompile the local test copy with an isolated IPC namespace. Leave the
# installed switch and its activation slot alone during native timing trials.
param([string]$SwitchSource="$PSScriptRoot\windows\Switch.cs")
$ErrorActionPreference='Stop'
$ver=(Get-Content -Raw "$PSScriptRoot/plugin/package.json" | ConvertFrom-Json).version
$lab=Join-Path $PSScriptRoot ('../.test-output/host-'+[guid]::NewGuid().ToString('N').Substring(0,10))
[void][IO.Directory]::CreateDirectory($lab)
Copy-Item "$PSScriptRoot/../dist/codex-map-lite-$ver/plugins/codex-map-lite" "$lab/plugin" -Recurse
$dir=Join-Path $lab "plugin/windows/$ver"
$fx=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$refs=@('System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Web.Extensions.dll')
foreach($name in 'WindowsBase','UIAutomationClient','UIAutomationTypes'){$refs+=Join-Path $fx "WPF\$name.dll"}
foreach($name in 'Core','WinForms'){$refs+=Join-Path $dir "Microsoft.Web.WebView2.$name.dll"}
$options=@('/nologo','/target:exe','/platform:x64','/optimize+','/codepage:65001',"/out:$dir\MapSwitch.exe")
foreach($r in $refs){$options+="/reference:$r"}
$src=Get-Content $SwitchSource -Raw
if(!$src.Contains('Local\CodexMapLite09Native')){throw 'Missing IPC prefix'}
$src.Replace('Local\CodexMapLite09Native','Local\CodexMapLiteTimingLab').Replace('target=findWorkspace(', 'log("lookup");target=findWorkspace(').Replace('await browser.EnsureCoreWebView2Async(env);','await browser.EnsureCoreWebView2Async(env);log("controller");') | Set-Content "$lab\Switch.cs" -Encoding utf8
& "$fx\csc.exe" @options "$lab\Switch.cs" "$PSScriptRoot\windows\Jump.cs"
if($LASTEXITCODE){throw 'Failed to compile disposable host'}
(Resolve-Path "$lab/plugin").Path
