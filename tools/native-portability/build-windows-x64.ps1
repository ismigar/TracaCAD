param([Parameter(Mandatory=$true)][string]$Output)
$ErrorActionPreference = 'Stop'
if ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') { throw 'Cal Windows x64.' }
if (Test-Path -LiteralPath $Output) { throw 'La carpeta de sortida ja existeix.' }
$null = New-Item -ItemType Directory -Path $Output
$Output = (Resolve-Path -LiteralPath $Output).Path
$Revision = 'fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866'
$Archive = Join-Path $Output 'OpenNURBS-source.tar.gz'
if ($env:TRACA_OPENNURBS_8_ARCHIVE) {
  Copy-Item -LiteralPath $env:TRACA_OPENNURBS_8_ARCHIVE -Destination $Archive
} else {
  Invoke-WebRequest "https://codeload.github.com/mcneel/opennurbs/tar.gz/$Revision" -OutFile $Archive -TimeoutSec 120
}
$Expected = '97a6ca77b2defd9b6b68f66552c7fa7ea133b524132c898d06f82fd69b1c7c8f'
if ((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash -ne $Expected) {
  throw 'L’empremta del codi font OpenNURBS no coincideix.'
}
tar -xzf $Archive -C $Output
if ($LASTEXITCODE) { throw 'No s’ha pogut extreure OpenNURBS.' }
$Source = Join-Path $Output "opennurbs-$Revision"
$Build = Join-Path $Output 'build'
cmake -S (Join-Path $PSScriptRoot 'windows') -B $Build -A x64 "-DTRACA_OPENNURBS_SOURCE=$Source"
if ($LASTEXITCODE) { throw 'No s’ha pogut preparar la compilació x64.' }
cmake --build $Build --config Release --target TracaGeometry fixture --parallel 3
if ($LASTEXITCODE) { throw 'No s’ha pogut compilar l’ajudant de plànols.' }
Copy-Item -LiteralPath (Join-Path $Build 'Release/TracaGeometry.exe') -Destination $Output
Copy-Item -LiteralPath (Join-Path $Build 'Release/fixture.exe') -Destination $Output
Copy-Item -LiteralPath (Join-Path $Source 'LICENSE') -Destination (Join-Path $Output 'OpenNURBS-LICENSE.txt')
# The author's notice and redistribution terms are embedded in the pinned zlib header.
Copy-Item -LiteralPath (Join-Path $Source 'zlib/zlib.h') -Destination (Join-Path $Output 'OpenNURBS-zlib-notice.txt')
python (Join-Path $PSScriptRoot 'verify.py') $Output
if ($LASTEXITCODE) { throw 'La prova nativa de plànols ha fallat.' }
