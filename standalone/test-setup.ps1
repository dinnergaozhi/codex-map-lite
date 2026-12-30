# End-to-end smoke test against the real ZIP with an empty, private Codex profile.
param([switch]$Development)
$ErrorActionPreference='Stop'
$project=Split-Path -LiteralPath $PSScriptRoot
$qa=Join-Path $project ('.test-output\setup-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$env:LOCALAPPDATA=Join-Path $qa 'local'
$env:CODEX_HOME=Join-Path $qa 'home'
$env:CODEX_SQLITE_HOME=$env:CODEX_HOME
$env:CODEX_LOG_DIR=$env:CODEX_HOME
New-Item -ItemType Directory -Path $env:LOCALAPPDATA,$env:CODEX_HOME | Out-Null
$version=(Get-Content "$PSScriptRoot/plugin/package.json" -Raw|ConvertFrom-Json).version
$target=Join-Path $qa '中文 测试'
$pkg=Join-Path $target "codex-map-lite-$version"
$base=Join-Path $env:LOCALAPPDATA 'CodexMapLite'
$zip=Join-Path $project "dist/codex-map-lite-$version.zip"
if($Development){$zip=Join-Path $project "dist/codex-map-lite-$version-dev.zip"}
if((Get-FileHash $zip).Hash -ne (Get-Content "$zip.sha256").Split(' ')[0]){throw 'ZIP hash mismatch'}
Expand-Archive -LiteralPath $zip -DestinationPath $target
Set-Location -LiteralPath $pkg
function Invoke-SetupReport([string]$name,[string]$tag){
  $shot=Join-Path $qa "$tag.png"
  $instance=Start-Process -WindowStyle Hidden -FilePath (Join-Path $pkg "$name.exe") -WorkingDirectory $pkg -ArgumentList @('--snapshot',('"'+$shot+'"')) -PassThru
  if(!$instance.WaitForExit(75000) -or $instance.ExitCode -ne 0 -or !(Test-Path -LiteralPath $shot)){throw "$tag failed"}
}
function Read-LiteStatus {
  $data=node install.cjs doctor | ConvertFrom-Json
  if($LASTEXITCODE){throw $data.error}
  return $data
}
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
function Invoke-RemovalDialog([string[]]$buttons){
  $instance=Start-Process -WindowStyle Hidden -FilePath (Join-Path $pkg '卸载插件.exe') -WorkingDirectory $pkg -PassThru
  foreach($button in $buttons){
    $ok=$false
    for($i=0;$i -lt 120;$i++){
      Start-Sleep -Milliseconds 200
      if([SetupButton]::Click($instance.Id,$button)){$ok=$true;break}
    }
    if(!$ok){throw "Missing $button"}
  }
  if(!$instance.WaitForExit(5000) -or $instance.ExitCode -ne 0){throw 'Uninstall failed'}
}
if((Read-LiteStatus).installed){throw 'Expected an empty profile'}
if($Development){
  if(Test-Path "$pkg/publisher.json"){throw 'Unexpected publisher'}
  if(!(node install.cjs check-update | ConvertFrom-Json).manual){throw 'Expected manual updates'}
}
Invoke-SetupReport '安装插件' 'install'
if(!(Read-LiteStatus).intact){throw 'Install failed'}
$configPath=Join-Path $base 'marketplace\plugins\codex-map-lite\.mcp.json'
$config=[IO.File]::ReadAllText($configPath)
$previous=$config|ConvertFrom-Json
$previous.mcpServers.'codex-map-lite'.command='C:\test\alternate\node.exe'
[IO.File]::WriteAllText($configPath,($previous|ConvertTo-Json -Depth 6 -Compress))
node -e "const fs=require('node:fs'),f=process.argv[1];fs.writeFileSync(f,JSON.stringify(JSON.parse(fs.readFileSync(f)),null,2))" $configPath
$changed=Read-LiteStatus
if($changed.intact -or $changed.issue -ne 'runtime'){throw 'Node path mismatch not detected'}
$backup=Join-Path $base 'marketplace\plugins\codex-map-lite\web\map.css'
Add-Content -LiteralPath $backup -Value '/* repair test */'
if((Read-LiteStatus).issue -ne 'files'){throw 'Corruption not detected'}
Invoke-SetupReport '安装插件' 'repair'
if(!(Read-LiteStatus).intact){throw 'Repair failed'}
Invoke-SetupReport '环境检测' 'check'
Invoke-SetupReport '卸载插件' 'scope'
$grants=Join-Path $base 'grants'
New-Item -ItemType Directory -Path $grants -Force | Out-Null
$grant=Join-Path $grants (('a'*64)+'.json')
@{project=('b'*64);revision='example'}|ConvertTo-Json|Set-Content -LiteralPath $grant
$multi=Join-Path $grants (('c'*64)+'.json')
@{format=2;projects=@(('b'*64),('d'*64));revision='new';mcp='read';interval=30}|ConvertTo-Json|Set-Content -LiteralPath $multi
$keep=Join-Path $base 'unrelated.txt'
Set-Content -LiteralPath $keep -Value 'untouched'
Invoke-RemovalDialog @('取消')
if(!(Read-LiteStatus).intact -or !(Test-Path $grant)){throw 'Cancel changed state'}
Invoke-RemovalDialog @('确认卸载','完成')
if((Read-LiteStatus).installed -or (Test-Path "$base/marketplace") -or (Test-Path $grant) -or (Test-Path $multi) -or !(Test-Path $keep)){throw 'Unexpected uninstall state'}
if((codex plugin marketplace list --json | ConvertFrom-Json).marketplaces.Count){throw 'Market still registered'}
if($Development){
  $oldKit=Join-Path $project 'dist/codex-map-lite-0.9.9'
  if((node "$oldKit/install.cjs" install | ConvertFrom-Json).installed -ne '0.9.9'){throw 'Baseline install failed'}
  $record=Join-Path $base ('accounts\'+('c'*64)+'\map-v4.json')
  [void][IO.Directory]::CreateDirectory((Split-Path $record -Parent))
  [void][IO.Directory]::CreateDirectory($grants)
  @{format=2;projects=@(('b'*64));revision='upgrade';mcp='read';interval=30}|ConvertTo-Json|Set-Content -LiteralPath $multi
  @{owner=('c'*64);settings=$null;anchors=@{};view=@{notes=@{t='test'};stars=@{t=$true}}}|ConvertTo-Json -Depth 6|Set-Content -LiteralPath $record
  $before=@((Get-FileHash $multi,$record).Hash)
  Invoke-SetupReport '安装插件' 'upgrade'
  $state=Read-LiteStatus
  if(!$state.intact -or $state.installed -ne $version -or (Compare-Object $before @((Get-FileHash $multi,$record).Hash))){throw 'Upgrade or data retention failed'}
  Invoke-RemovalDialog @('确认卸载','完成')
  if((Test-Path "$base/marketplace") -or (Test-Path $multi) -or !(Test-Path $record)){throw 'Legacy upgrade cleanup failed'}
  "PASS 0.9.9 to $version manual upgrade, authorization and annotations preserved"
}
node install.cjs uninstall --yes
if($LASTEXITCODE){throw 'Second uninstall failed'}
$asset=Join-Path $pkg 'plugins/codex-map-lite/web/map.css'
Add-Content -LiteralPath $asset -Value '/* invalid package */'
node install.cjs install
if(!$LASTEXITCODE -or (Test-Path "$base/marketplace")){throw 'Damaged package was accepted'}
"PASS install, repair, check, cancel, uninstall, repeat, bad package, isolated in $qa"
