param([switch]$InspectOnly)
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
if($InspectOnly){return $target}
if([LiteQA]::IsIconic($target)){
  [void][LiteQA]::ShowWindowAsync($target,9)
  Start-Sleep -Milliseconds 350
}
if(![LiteQA]::SetForegroundWindow($target)){
  try{$ae::FromHandle($target).SetFocus()}catch{}
}
Start-Sleep -Milliseconds 200
# Re-open the active test thread if Windows declined focus restoration.
if([LiteQA]::GetForegroundWindow() -ne $target -and $env:CODEX_THREAD_ID -match '^[0-9a-f-]{36}$'){
  Start-Process -FilePath "codex://threads/$env:CODEX_THREAD_ID" -WindowStyle Hidden
  Start-Sleep -Milliseconds 800
}
[LiteQA]::GetForegroundWindow() -eq $target
