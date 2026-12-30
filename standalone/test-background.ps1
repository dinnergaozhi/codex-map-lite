param([switch]$Minimize,[switch]$Direct)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class LiteQA {
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int cmd);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c,string title);
}
"@
[void][LiteQA]::SetThreadDpiAwarenessContext(-4)
$ae=[System.Windows.Automation.AutomationElement]
$desc=[System.Windows.Automation.TreeScope]::Descendants
$ids=@((Get-Process ChatGPT,Codex -ErrorAction SilentlyContinue).Id)
$windows=$ae::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.PropertyCondition]::new($ae::ClassNameProperty,'Chrome_WidgetWin_1'))
function Test-WorkspaceHeader($node,$depth){
 if(!$depth){return $false}
 foreach($child in $node.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)){
   if($child.Current.ClassName -like '*shell-header-controls*'){return $true}
   if($child.Current.ClassName -match 'app-shell-left-panel|thread-scroll-container'){continue}
   if($child.Current.ControlType -eq [System.Windows.Automation.ControlType]::Group -and (Test-WorkspaceHeader $child ($depth-1))){return $true}
 }
 return $false
}
$workspaces=@(foreach($win in $windows){
 if($win.Current.ProcessId -notin $ids){continue}
 $doc=$win.FindFirst($desc,[System.Windows.Automation.PropertyCondition]::new($ae::AutomationIdProperty,'RootWebArea'))
 if($doc -and (Test-WorkspaceHeader $doc 5)){
   $win.Current.NativeWindowHandle
 }
})
if($workspaces.Count -ne 1){throw "Expected one Codex workspace, found $($workspaces.Count)"}
$target=[IntPtr]$workspaces[0]
function Get-MapPanel { [LiteQA]::FindWindow([NullString]::Value,'Codex Map Lite · 会话地图') }
function Get-OwnerName($window){
 if(!$window){return 'none'}
 try{(Get-Process -Id $ae::FromHandle($window).Current.ProcessId).ProcessName}catch{'closed'}
}
function Test-MapVisible { [LiteQA]::IsWindowVisible((Get-MapPanel)) }
function Get-BrowserHelpers {
 Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -Match 'codex-map-lite[\\/]view\.cjs' | Select-Object -ExpandProperty ProcessId
}
$before=@(Get-BrowserHelpers)
$other=[Windows.Forms.Form]::new()
$other.Text='Codex Map Lite · 后台验证'
$other.StartPosition='CenterScreen'
$other.Size=[Drawing.Size]::new(480,130)
$hint=[Windows.Forms.Label]::new()
$hint.Dock='Fill'
$hint.TextAlign='MiddleCenter'
$hint.Text='正在验证 Codex 处于后台时的地图请求…'
$other.Controls.Add($hint)
try {
 $other.Show()
 $other.Activate()
 [void][LiteQA]::SetForegroundWindow($other.Handle)
 if($Minimize){[void][LiteQA]::ShowWindowAsync($target,6)}
 [Windows.Forms.Application]::DoEvents()
 Start-Sleep -Milliseconds 500
 $fg=[LiteQA]::GetForegroundWindow()
 "Initial foreground=$(Get-OwnerName $fg) panel=$(Get-MapPanel)"
 if($fg -eq $target -or (Test-MapVisible) -or ($Minimize -and ![LiteQA]::IsIconic($target))){throw 'Codex did not go to background'}
 "Background verified, minimized=$([LiteQA]::IsIconic($target)), foreground test window=$($fg -eq $other.Handle)"
 $info=[Diagnostics.ProcessStartInfo]::new('node.exe',('"'+$PSScriptRoot+'\test-installed.cjs" --coexist --background'))
 if($Direct){$info.Arguments+=' --direct'}
 $info.UseShellExecute=$false
 $info.CreateNoWindow=$true
 $info.RedirectStandardOutput=$true
 $info.RedirectStandardError=$true
 $p=[Diagnostics.Process]::Start($info)
 $out=$p.StandardOutput.ReadToEndAsync()
 $err=$p.StandardError.ReadToEndAsync()
 $changed=$false
 while(!$p.WaitForExit(40)){
   [Windows.Forms.Application]::DoEvents()
   $now=[LiteQA]::GetForegroundWindow()
   if($now -and $now -ne $fg){"Foreground changed to $(Get-OwnerName $now)";$changed=$true;$fg=$now}
   if(Test-MapVisible){$changed=$true}
 }
 $out.Result
 $err.Result
 $launched=@(Get-BrowserHelpers | Where-Object {$_ -notin $before})
 "New Lite browser helpers=$($launched.Count)"
 if($launched.Count){throw 'Browser fallback launched'}
 if($p.ExitCode -or $changed){throw "Background call failed, focus or panel changed=$changed"}
 $ack=[Threading.EventWaitHandle]::OpenExisting('Local\CodexMapLite09NativeRendered')
 if($ack.WaitOne(0)){throw 'Premature render confirmation'}
}finally{
 $other.Close()
 $other.Dispose()
 $time=[Diagnostics.Stopwatch]::StartNew()
 if([LiteQA]::IsIconic($target)){[void][LiteQA]::ShowWindowAsync($target,9);Start-Sleep -Milliseconds 200}
 $activated=[LiteQA]::SetForegroundWindow($target)
 "Windows accepted activation=$activated"
}
while([LiteQA]::GetForegroundWindow() -ne $target -and !(Test-MapVisible) -and $time.ElapsedMilliseconds -lt 20000){Start-Sleep -Milliseconds 25}
if([LiteQA]::GetForegroundWindow() -ne $target -and !(Test-MapVisible)){throw 'Codex did not regain focus'}
"Codex focus observed at $($time.ElapsedMilliseconds) ms"
$time.Restart()
if(!$ack.WaitOne(12000) -or !(Test-MapVisible)){throw "Map not confirmed, Codex foreground=$([LiteQA]::GetForegroundWindow() -eq $target)"}
"Foreground render confirmed after $($time.ElapsedMilliseconds) ms. No second open request."
$ack.Dispose()
