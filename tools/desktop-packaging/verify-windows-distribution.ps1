param(
  [Parameter(Mandatory=$true)][string]$Installer,
  [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$InstallerSha256,
  [Parameter(Mandatory=$true)][string]$InstalledExe,
  [Parameter(Mandatory=$true)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$PublisherCertSha256
)
$ErrorActionPreference = 'Stop'
if ((Get-FileHash -LiteralPath $Installer -Algorithm SHA256).Hash -ine $InstallerSha256) {
  throw 'SHA-256 del paquet incorrecte.'
}
foreach ($file in @($Installer, $InstalledExe)) {
  $sig = Get-AuthenticodeSignature -LiteralPath $file
  if ($sig.Status -ne 'Valid' -or -not $sig.SignerCertificate -or -not $sig.TimeStamperCertificate) {
    throw "Falta una signatura Authenticode valida o un segell de temps: $($sig.Status)"
  }
  $hasher = [Security.Cryptography.SHA256]::Create()
  try {
    $certSha256 = [BitConverter]::ToString($hasher.ComputeHash($sig.SignerCertificate.RawData)).Replace('-', '')
  } finally { $hasher.Dispose() }
  if ($certSha256 -ine $PublisherCertSha256) { throw 'El certificat no correspon al publicador esperat.' }
}
Write-Output 'PASS: els dos EXE estan signats pel publicador esperat.'
