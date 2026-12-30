param([Parameter(Mandatory)][string]$Destination,[Parameter(Mandatory)][string]$Package)
$ErrorActionPreference='Stop'
$version='1.0.3405.78'
$hash='D035807B2AABA871E8C014759626F566E96934E6CE6F0587056EE81D5228C373'
$cache=Join-Path $PSScriptRoot '..\.test-output'
[void][IO.Directory]::CreateDirectory($cache)
$pkg=Join-Path $cache "webview2-$version.nupkg"
if(!(Test-Path -LiteralPath $pkg)){
  Invoke-WebRequest -UseBasicParsing -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $pkg
}
if((Get-FileHash -LiteralPath $pkg -Algorithm SHA256).Hash -ne $hash){throw 'WebView2 SDK checksum mismatch'}
[void][IO.Directory]::CreateDirectory($Destination)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead($pkg)
try{
  foreach($file in 'lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','build/native/x64/WebView2Loader.dll','LICENSE.txt','NOTICE.txt'){
    $entry=$zip.GetEntry($file)
    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $Destination $entry.Name),$true)
  }
}finally{$zip.Dispose()}
$framework=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$refs=@('System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll')
foreach($lib in 'WindowsBase','UIAutomationClient','UIAutomationTypes'){$refs+=Join-Path $framework "WPF\$lib.dll"}
foreach($lib in 'Core','WinForms'){$refs+=Join-Path $Destination "Microsoft.Web.WebView2.$lib.dll"}
$arguments=@('/nologo','/target:exe','/platform:x64','/optimize+','/codepage:65001',"/out:$Destination\MapSwitch.exe")
foreach($ref in $refs){$arguments+="/reference:$ref"}
& "$framework\csc.exe" @arguments /reference:System.Web.Extensions.dll "$PSScriptRoot\windows\Switch.cs" "$PSScriptRoot\windows\Jump.cs"
if($LASTEXITCODE){throw "Host build failed ($LASTEXITCODE)"}

$entries=@{ INSTALL='安装插件'; CHECK='环境检测'; REMOVE='卸载插件' }
foreach($key in $entries.Keys){
  $output=Join-Path $Package ($entries[$key]+'.exe')
  & "$framework\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/define:$key" "/out:$output" "/win32icon:$PSScriptRoot\..\desktop\icon.ico" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.Extensions.dll "$PSScriptRoot\windows\Setup.cs"
  if($LASTEXITCODE){throw "Setup build failed ($LASTEXITCODE)"}
}
