param([Parameter(Mandatory=$true)][string]$Output,[switch]$NamedStyles)
$ErrorActionPreference = 'Stop'
if ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') { throw 'Cal Windows x64.' }
if (Test-Path -LiteralPath $Output) { throw 'La carpeta de sortida ja existeix.' }
$null = New-Item -ItemType Directory -Path $Output
$Output = (Resolve-Path -LiteralPath $Output).Path
$Revision = 'fe7be5f4dd51f0d1ff2e8a3cc6b02d3a3058f866'
$Expected = '97a6ca77b2defd9b6b68f66552c7fa7ea133b524132c898d06f82fd69b1c7c8f'
$Cached = $env:TRACA_OPENNURBS_8_ARCHIVE
if ($NamedStyles) {
  $Revision = '39742772f4576e2c78063b2c725b10e8fd925500'
  $Expected = '913de5edb6864a6267f9700d1e815acf960b62670bdb46afa84eceac225a6800'
  $Cached = $env:TRACA_OPENNURBS_9_ARCHIVE
}
$Archive = Join-Path $Output 'OpenNURBS-source.tar.gz'
if ($Cached) {
  Copy-Item -LiteralPath $Cached -Destination $Archive
} else {
  Invoke-WebRequest "https://codeload.github.com/mcneel/opennurbs/tar.gz/$Revision" -OutFile $Archive -TimeoutSec 120
}
if ((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash -ne $Expected) {
  throw 'Empremta incorrecta del codi font OpenNURBS.'
}
tar -xzf $Archive -C $Output
if ($LASTEXITCODE) { throw 'Error en extreure OpenNURBS.' }
$Source = Join-Path $Output "opennurbs-$Revision"
$Build = Join-Path $Output 'build'
cmake -S (Join-Path $PSScriptRoot 'windows') -B $Build -A x64 "-DTRACA_OPENNURBS_SOURCE=$Source" "-DTRACA_V9_STYLES=$($NamedStyles.IsPresent)"
if ($LASTEXITCODE) { throw 'Error en preparar la compilació x64.' }
cmake --build $Build --config Release --target TracaGeometry fixture --parallel 3
if ($LASTEXITCODE) { throw 'Error en compilar el nucli de plànols.' }
$Helper = if ($NamedStyles) {'TracaGeometry9.exe'} else {'TracaGeometry.exe'}
$Fixture = if ($NamedStyles) {'fixtureStyles9.exe'} else {'fixture.exe'}
Copy-Item -LiteralPath (Join-Path $Build "Release/$Helper") -Destination $Output
Copy-Item -LiteralPath (Join-Path $Build "Release/$Fixture") -Destination $Output
Copy-Item -LiteralPath (Join-Path $Source 'LICENSE') -Destination (Join-Path $Output 'OpenNURBS-LICENSE.txt')
# The author's notice and redistribution terms are embedded in the pinned zlib header.
Copy-Item -LiteralPath (Join-Path $Source 'zlib/zlib.h') -Destination (Join-Path $Output 'OpenNURBS-zlib-notice.txt')
$Proof = if ($NamedStyles) {'verify-styles-v9.py'} else {'verify.py'}
python (Join-Path $PSScriptRoot $Proof) $Output
if ($LASTEXITCODE) { throw 'La prova nativa de plànols ha fallat.' }
