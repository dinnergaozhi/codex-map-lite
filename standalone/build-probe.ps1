$ErrorActionPreference='Stop'
$qa=Join-Path $PSScriptRoot '../.test-output/ui-jump'
[void][IO.Directory]::CreateDirectory($qa)
$ver=(Get-Content -Raw "$PSScriptRoot\plugin/package.json" | ConvertFrom-Json).version
$src=Join-Path $PSScriptRoot "../dist/codex-map-lite-$ver/plugins/codex-map-lite/windows\$ver"
Copy-Item "$src/*.dll" $qa
$fx=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$refs=@('System.dll','System.Core.dll','System.Web.Extensions.dll','System.Drawing.dll','System.Windows.Forms.dll')
foreach($name in 'WindowsBase','UIAutomationClient','UIAutomationTypes'){$refs+=Join-Path $fx "WPF\$name.dll"}
foreach($name in 'Core','WinForms'){$refs+=Join-Path $qa "Microsoft.Web.WebView2.$name.dll"}
$arguments=@('/nologo','/target:exe','/platform:x64','/main:MapSwitchProbe','/codepage:65001',"/out:$qa\Probe.exe")
foreach($r in $refs){$arguments+="/reference:$r"}
& "$fx\csc.exe" @arguments "$PSScriptRoot\windows\Switch.cs" "$PSScriptRoot\windows\Jump.cs" "$PSScriptRoot\Probe.cs"
if($LASTEXITCODE){throw 'probe build failed'}

