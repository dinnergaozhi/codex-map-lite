param([string]$Source=(Split-Path $PSScriptRoot -Parent))
Set-Location (Split-Path $PSScriptRoot -Parent)
$ErrorActionPreference='Stop'
$qa=Join-Path $pwd ('.test-output/market-'+[guid]::NewGuid().ToString('N').Substring(0,8))
$env:LOCALAPPDATA=Join-Path $qa 'local'
$env:CODEX_HOME=Join-Path $qa 'home'
$env:CODEX_SQLITE_HOME=$env:CODEX_HOME
$env:CODEX_LOG_DIR=$env:CODEX_HOME
New-Item -ItemType Directory -Path $env:LOCALAPPDATA,$env:CODEX_HOME | Out-Null
$qa

$env:GIT_TERMINAL_PROMPT='0'
$env:GCM_INTERACTIVE='never'
$market='codex-map-github'
$id="codex-map-lite@$market"
function Invoke-PluginCommand {
  $raw=codex plugin @args --json
  if($LASTEXITCODE){throw "codex plugin $args failed"}
  $raw | ConvertFrom-Json
}
$added=Invoke-PluginCommand marketplace add $Source
if($added.marketplaceName -ne $market){throw 'Unexpected marketplace'}
$items=Invoke-PluginCommand list -m $market --available
if($items.available.pluginId -notcontains $id){throw 'Not listed'}
$install=Invoke-PluginCommand add $id
$version=(Get-Content "$PSScriptRoot/plugin/package.json" -Raw | ConvertFrom-Json).version
if($install.version -ne $version -or !(Invoke-PluginCommand list -m $market).installed.enabled){throw 'Not enabled'}
$root=$install.installedPath
$local=Join-Path $pwd 'plugins/codex-map-lite'
foreach($file in Get-ChildItem $local -Recurse -File -Force){
  $copy=Join-Path $root ([IO.Path]::GetRelativePath($local,$file.FullName))
  if((Get-FileHash $copy).Hash -ne (Get-FileHash $file.FullName).Hash){throw "Bad cache $copy"}
}
& "$root/windows/$version/MapSwitch.exe" --runtime
if($LASTEXITCODE){throw 'WebView2 runtime missing'}
$env:LITE_MARKET_TEST_ROOT=$root
node "$PSScriptRoot/test-installed.cjs" --discovery
if($LASTEXITCODE){throw 'Discovery failed'}
if(Test-Path "$env:LOCALAPPDATA/CodexMapLite/grants"){throw 'Unexpected grant'}
Invoke-PluginCommand remove $id | Out-Null
Invoke-PluginCommand marketplace remove $market | Out-Null
if((Invoke-PluginCommand marketplace list).marketplaces.name -contains $market){throw 'Market still registered'}
if(Test-Path $root){throw 'Plugin cache still installed'}
"PASS marketplace $version discovery, installation, byte comparison, removal"
