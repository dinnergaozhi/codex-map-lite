# Build machine only. Windows keeps the non-exportable key in the current user's key store.
param([Parameter(Mandatory)][string]$Package,[string]$Version)
$ErrorActionPreference='Stop'
$cfg=[Security.Cryptography.CspParameters]::new(24)
$cfg.KeyContainerName='CodexMapLite.Release.v1'
$cfg.Flags=[Security.Cryptography.CspProviderFlags]::UseExistingKey
$key=[Security.Cryptography.RSACryptoServiceProvider]::new(3072,$cfg)
try{
  # Only use the existing publisher identity. Never provision a new key.
  if(!$Version){throw 'Version required'}
  $pub=$key.ExportParameters($false)
  function Convert-PublicPart([byte[]]$bytes){[Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')}
  $file=Join-Path $Package 'publisher.json'
  $public=[ordered]@{kty='RSA';n=Convert-PublicPart $pub.Modulus;e=Convert-PublicPart $pub.Exponent}
  if((Get-Content -LiteralPath $file -Raw|ConvertFrom-Json).n -cne $public.n -or (Get-Content -LiteralPath "$PSScriptRoot/publisher-public.json" -Raw|ConvertFrom-Json).n -cne $public.n){
    throw 'Signing identity changed. Use the original Windows build account.'
  }
  if($Version -ne (Get-Content "$PSScriptRoot/plugin/package.json" -Raw|ConvertFrom-Json).version){throw 'Version mismatch'}
  $hash=(Get-FileHash -LiteralPath "$Package.zip" -Algorithm SHA256).Hash.ToLowerInvariant()
  if($hash -ne (Get-Content "$Package.zip.sha256").Split(' ')[0]){throw 'ZIP mismatch'}
  $body=[Text.Encoding]::UTF8.GetBytes("codex-map-lite/$Version/$hash")
  $sig=[Convert]::ToBase64String($key.SignData($body,'SHA256'))
  @{version=$Version;sha256=$hash;signature=$sig} | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path (Split-Path $Package -Parent) 'latest.json') -Encoding utf8
}finally{$key.Dispose()}
