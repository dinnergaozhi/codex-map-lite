# End-to-end smoke test against the real ZIP with an empty, private Codex profile.
param([switch]$Rehearsal,[ValidateSet('0.9.9','1.0.0','1.1.0','1.1.1','1.1.2')][string]$From='0.9.9')
$ErrorActionPreference='Stop'
$project=Split-Path -LiteralPath $PSScriptRoot
$qa=Join-Path $project ('.test-output\setup-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$env:LOCALAPPDATA=Join-Path $qa 'local'
$env:CODEX_HOME=Join-Path $qa 'home'
$env:CODEX_SQLITE_HOME=$env:CODEX_HOME
$env:CODEX_LOG_DIR=$env:CODEX_HOME
New-Item -ItemType Directory -Path $env:LOCALAPPDATA,$env:CODEX_HOME | Out-Null
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class SetupButton {
 delegate bool Callback(IntPtr h,IntPtr arg);
 [DllImport("user32.dll")] static extern bool EnumWindows(Callback f,IntPtr a);
 [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p,Callback f,IntPtr a);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
 [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h,uint m,IntPtr w,StringBuilder s);
 public static bool Click(uint pid,string name){
    bool ok=false;
    EnumWindows(delegate(IntPtr window,IntPtr arg){
      uint id;GetWindowThreadProcessId(window,out id);
      if(id!=pid)return true;
      EnumChildWindows(window,delegate(IntPtr b,IntPtr unused){
        var s=new StringBuilder(128);
        SendMessage(b,13,new IntPtr(128),s);
        if(IsWindowEnabled(b)&&s.ToString()==name)ok=PostMessage(b,245,IntPtr.Zero,IntPtr.Zero);
        return !ok;
      },IntPtr.Zero);
      return !ok;
    },IntPtr.Zero);
    return ok;
 }
}
'@

$env:CODEX_MAP_UPDATE_SOURCE=Join-Path $project 'dist'
$env:CODEX_MAP_CHILD='1'
$target=Join-Path $qa '升级 测试'
Expand-Archive -LiteralPath "$project/dist/codex-map-lite-$From.zip" -DestinationPath $target
$pkg=Join-Path $target "codex-map-lite-$From"
if($Rehearsal){
  $env:CODEX_MAP_UPDATE_SOURCE=Join-Path $qa 'test-feed'
  node "$PSScriptRoot/rehearse.cjs" $pkg $env:CODEX_MAP_UPDATE_SOURCE
  if($LASTEXITCODE){throw 'Fixture error'}
}
Set-Location $pkg
$base=Join-Path $env:LOCALAPPDATA 'CodexMapLite'
if((node install.cjs install | ConvertFrom-Json).installed -ne $From){throw 'baseline install failed'}
$grant=Join-Path $base ('grants\'+('a'*64)+'.json')
$note=Join-Path $base ('accounts\'+('a'*64)+'\map-v4.json')
foreach($f in $grant,$note){[void][IO.Directory]::CreateDirectory((Split-Path $f -Parent))}
@{project=('b'*64);revision='fixture'}|ConvertTo-Json|Set-Content $grant
@{view=@{notes=@{key='private fixture'}}}|ConvertTo-Json -Depth 5|Set-Content $note
$old=@((Get-FileHash $grant,$note).Hash)
$check=node install.cjs check-update | ConvertFrom-Json
if(!$check.available -or $check.version -ne '1.1.3'){throw 'feed failed'}
$instance=Start-Process -WindowStyle Hidden -FilePath (Join-Path $pkg '环境检测.exe') -WorkingDirectory $pkg -PassThru
try{
  foreach($button in '检查更新','一键升级','打开会话地图'){
    $ok=$false
    for($i=0;$i -lt 220;$i++){
      Start-Sleep -Milliseconds 200
      if($button -eq '打开会话地图'){
        if(Test-Path "$base\marketplace\plugins\codex-map-lite\windows\1.1.3\MapSwitch.exe"){
          if([SetupButton]::Click($instance.Id,'关闭')){$ok=$true;break}
        }
      }elseif([SetupButton]::Click($instance.Id,$button)){$ok=$true;break}
    }
    if(!$ok){throw "Missing $button"}
  }
  if(!$instance.WaitForExit(4000) -or $instance.ExitCode -ne 0){throw 'Upgrade failed'}
}finally{if(!$instance.HasExited){[void]$instance.CloseMainWindow()}}
if(Compare-Object $old @((Get-FileHash $grant,$note).Hash)){throw 'Local profile changed'}
$dir=Get-ChildItem "$base\updates\release-*\codex-map-lite-1.1.3" -Directory | Select-Object -First 1
Set-Location $dir.FullName
$report=node install.cjs diagnose | ConvertFrom-Json
if(!$report.intact -or $report.installed -ne '1.1.3'){throw 'post-install diagnosis failed'}
if(($report | ConvertTo-Json) -match 'private fixture|[a-f0-9]{64}|:\\\\'){throw 'Sensitive data in report'}
$report | ConvertTo-Json | Set-Content "$qa\report.json"
"PASS $From to 1.1.3 GUI upgrade, authorization and notes preserved, diagnostics $qa"
