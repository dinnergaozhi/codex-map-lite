# Only target the child process of a disposable copy. Do not close installed instances.
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$lab=& "$PSScriptRoot/bench-host.ps1"
$ver=(Get-Content "$PSScriptRoot/plugin/package.json" -Raw | ConvertFrom-Json).version
$qa=Join-Path $root ('.test-output\crash-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
[void][IO.Directory]::CreateDirectory($qa)
$env:LOCALAPPDATA=$qa
Copy-Item -LiteralPath $lab -Destination "$qa/plugin" -Recurse
$exe=(Resolve-Path "$qa/plugin/windows/$ver/MapSwitch.exe").Path
$p=Start-Process node.exe -ArgumentList @('switch.cjs','--auto') -WorkingDirectory "$qa/plugin" -WindowStyle Hidden -RedirectStandardOutput "$qa/stdout.log" -RedirectStandardError "$qa/stderr.log" -PassThru
function Get-TestSwitch {
  Get-CimInstance Win32_Process -Filter "Name='MapSwitch.exe' AND ParentProcessId=$($p.Id)" | Where-Object {$_.ExecutablePath -eq $exe}
}
function Wait-TestSwitch([int]$count){
  for($i=0;$i -lt 60;$i++){
    if($p.HasExited){throw "Test owner exited $($p.ExitCode)"}
    $matchesFound=@(Get-TestSwitch)
    if($matchesFound.Count -eq 1 -and @(Select-String -Path "$qa/stdout.log" -Pattern '^ready ').Count -ge $count){return $matchesFound[0]}
    Start-Sleep -Milliseconds 200
  }
  throw "No ready signal $count"
}
try{
  $first=Wait-TestSwitch 1
  $victim=Get-Process -Id $first.ProcessId
  if($victim.Path -ne $exe -or !(Get-TestSwitch)){throw 'unexpected child'}
  Stop-Process -InputObject $victim -Force
  $second=Wait-TestSwitch 2
  if($first.ProcessId -eq $second.ProcessId){throw 'no recovery'}
  $name="ProcessId=$($second.ProcessId) OR ProcessId=$($p.Id)"
  $before=Get-CimInstance Win32_Process -Filter $name
  Start-Sleep -Seconds 8
  $after=Get-CimInstance Win32_Process -Filter $name
  if(@(Get-TestSwitch).Count -ne 1){throw 'expected one replacement'}
  function Get-Total($values,$property){($values|Measure-Object -Property $property -Sum).Sum}
  $cpu=(Get-Total $after 'KernelModeTime')+(Get-Total $after 'UserModeTime')-(Get-Total $before 'KernelModeTime')-(Get-Total $before 'UserModeTime')
  $bytes=(Get-Total $after 'ReadTransferCount')-(Get-Total $before 'ReadTransferCount')
  $rss=[Math]::Round((Get-Total $after 'WorkingSetSize')/1MB,1)
  "PASS recovered once, 8s idle Node + switch: CPU $($cpu/10000) ms, RSS $rss MiB, read transfers $bytes B"
}finally{
  if(!$p.HasExited){Stop-Process -InputObject $p -Force}
  Start-Sleep -Seconds 1
  if(Get-TestSwitch){throw 'test process still active'}
}
