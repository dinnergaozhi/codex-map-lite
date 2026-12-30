# Isolated IPC and a read-only map. Do not quit the installed switch.
$ErrorActionPreference='Stop'
$lab=& "$PSScriptRoot/bench-host.ps1"
$prior=$env:LITE_PACKAGE
$env:LITE_PACKAGE=$lab
$window=& "$PSScriptRoot/focus-test.ps1" -InspectOnly
$wasMinimized=[LiteQA]::IsIconic($window)
try{
  if(!$wasMinimized){[void][LiteQA]::ShowWindowAsync($window,6)}
  Start-Sleep -Milliseconds 500
  if(![LiteQA]::IsIconic($window)){throw 'Unable to establish background condition'}
  node "$PSScriptRoot/test-target.cjs" --expect-queued
  if($LASTEXITCODE){throw 'Background target test failed'}
}finally{
  $env:LITE_PACKAGE=$prior
  if($wasMinimized -and ![LiteQA]::IsIconic($window)){[void][LiteQA]::ShowWindowAsync($window,6)}
  if(!$wasMinimized -and [LiteQA]::IsIconic($window)){[void][LiteQA]::ShowWindowAsync($window,9)}
}
