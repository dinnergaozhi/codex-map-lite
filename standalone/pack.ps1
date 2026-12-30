param([Parameter(Mandatory)][string]$Folder,[switch]$Development)
$ErrorActionPreference='Stop'
$zipFile=$Folder+'.zip'
if($Development){$zipFile=$Folder+'-dev.zip'}
$stream=[IO.File]::Open($zipFile,[IO.FileMode]::Create)
try{
  $zip=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create,$true,[Text.Encoding]::UTF8)
  $parent=Split-Path -LiteralPath $Folder
  try{
    foreach($file in Get-ChildItem -LiteralPath $Folder -Force -Recurse -File){
      if($Development -and $file.Name -eq 'publisher.json'){continue}
      $relative=[IO.Path]::GetRelativePath($parent,$file.FullName).Replace('\','/')
      [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$relative)
    }
  }finally{$zip.Dispose()}
}finally{$stream.Dispose()}
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$reader=[IO.Compression.ZipFile]::OpenRead($zipFile)
try{$reader.Entries.FullName}finally{$reader.Dispose()}
