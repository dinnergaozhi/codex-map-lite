# Test the extracted artifact. No changes to the installed profile or release feed.
param([switch]$Signed)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$v=(Get-Content -Raw "$PSScriptRoot/plugin/package.json"|ConvertFrom-Json).version
$zip=Join-Path $root "dist/codex-map-lite-$v-dev.zip"
if($Signed){$zip=Join-Path $root "dist/codex-map-lite-$v.zip"}
$qa=Join-Path $root ('.test-output/dev-'+[guid]::NewGuid().ToString('N').Substring(0,8))
if((Get-FileHash $zip).Hash -ne (Get-Content "$zip.sha256").Split(' ')[0]){throw 'ZIP hash mismatch'}
Expand-Archive -LiteralPath $zip -DestinationPath $qa
$kit=Join-Path $qa "codex-map-lite-$v"
if((Test-Path "$kit/publisher.json") -ne $Signed.IsPresent){throw 'Unexpected publisher'}
$original=$env:LITE_PACKAGE
Push-Location $root
try{
  if($Signed){Copy-Item -LiteralPath "$root/dist/latest.json" -Destination $qa}
  $env:LITE_PACKAGE=Join-Path $kit 'plugins/codex-map-lite'
  "Results $qa"
  foreach($test in 'stream','accounts','prepare','scale','scale-ui','profile','displays','workspace','ui','update'){
    $params=@("standalone/test-$test.cjs")
    if($test -eq 'scale-ui'){$params=@('standalone/test-scale.cjs','--ui')}
    node @params | Tee-Object -FilePath "$qa/$test.log"
    if($LASTEXITCODE){throw "Failed $test"}
  }
}finally{
  Pop-Location
  $env:LITE_PACKAGE=$original
}
