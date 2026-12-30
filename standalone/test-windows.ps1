$ErrorActionPreference='Stop'
$qa=Join-Path $PSScriptRoot '../.test-output/ui-windows'
[void][IO.Directory]::CreateDirectory($qa)
$ver=(Get-Content -Raw "$PSScriptRoot\plugin/package.json" | ConvertFrom-Json).version
$src=Join-Path $PSScriptRoot "../dist/codex-map-lite-$ver/plugins/codex-map-lite/windows\$ver"
Copy-Item "$src/*.dll" $qa
$fx=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$refs=@('System.dll','System.Core.dll','System.Web.Extensions.dll','System.Drawing.dll','System.Windows.Forms.dll')
foreach($name in 'WindowsBase','UIAutomationClient','UIAutomationTypes'){$refs+=Join-Path $fx "WPF\$name.dll"}
foreach($name in 'Core','WinForms'){$refs+=Join-Path $qa "Microsoft.Web.WebView2.$name.dll"}
$arguments=@('/nologo','/target:exe','/platform:x64','/main:WindowProbe','/codepage:65001',"/out:$qa\WindowProbe.exe")
foreach($r in $refs){$arguments+="/reference:$r"}

$src=Get-Content "$PSScriptRoot\windows\Switch.cs" -Raw
$src=$src.Replace('[DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();','')
$src=$src.Replace('try{using(var p=System.Diagnostics.Process.GetProcessById((int)pid)){','if(pid==System.Diagnostics.Process.GetCurrentProcess().Id)return true;try{using(var p=System.Diagnostics.Process.GetProcessById((int)pid)){')
$src|Set-Content "$qa\SwitchTest.cs" -Encoding utf8
& "$fx\csc.exe" @arguments "$qa\SwitchTest.cs" "$PSScriptRoot\windows\Jump.cs" "$PSScriptRoot\WindowProbe.cs"
if($LASTEXITCODE){throw 'Window test build failed'}
$p=Start-Process -FilePath "$qa\WindowProbe.exe" -WorkingDirectory $qa -PassThru -WindowStyle Hidden -RedirectStandardOutput "$qa\results.log"
if(!$p.WaitForExit(30000)){throw "Window test still running $($p.Id)"}
Get-Content "$qa\results.log"
if($p.ExitCode){throw 'Window check failed'}
