[CmdletBinding()]
param([string]$OutputDirectory = (Join-Path $PSScriptRoot '../../../outputs/OLeaf'), [string]$Version = '', [switch]$NoArchive)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$destination = [IO.Path]::GetFullPath($OutputDirectory)
$releaseVersion = (Get-Content -LiteralPath (Join-Path $project 'package.json') -Raw | ConvertFrom-Json).version
if (!$Version) { $Version = $releaseVersion }
if ($Version -ne $releaseVersion) { throw 'A versao do pacote precisa corresponder ao manifesto de release.' }
if ((Test-Path -LiteralPath $destination) -and (Get-ChildItem -LiteralPath $destination -Force | Select-Object -First 1)) { throw 'Use uma pasta de saida nova e vazia para nao reutilizar artefatos antigos.' }
$runtime = Join-Path $project 'apps/desktop/node_modules/electron/dist'
$web = Join-Path $project 'apps/web/dist'
$audio = Join-Path $project 'native/audio-router/target/x86_64-pc-windows-msvc/release/vila-audio-router.exe'
Push-Location $project
try {
    $ErrorActionPreference = 'Continue'
    & node (Join-Path $project 'scripts/build-oleaf-assets.cjs')
    $buildExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($buildExit -ne 0) { throw 'Falha ao construir web, audio e servidor local do OLeaf.' }
} finally { Pop-Location; $ErrorActionPreference = 'Stop' }
foreach ($required in @((Join-Path $runtime 'electron.exe'), (Join-Path $web 'preview.html'), $audio)) {
    if (!(Test-Path -LiteralPath $required)) { throw "Arquivo necessario ausente: $required" }
}
New-Item -ItemType Directory -Force -Path $destination | Out-Null
foreach ($item in Get-ChildItem -LiteralPath $runtime) {
    $target = if ($item.Name -eq 'electron.exe') { Join-Path $destination 'OLeaf.exe' } else { Join-Path $destination $item.Name }
    Copy-Item -LiteralPath $item.FullName -Destination $target -Recurse -Force
}
Copy-Item -LiteralPath (Join-Path $runtime 'LICENSE') -Destination (Join-Path $destination 'LICENSE.electron.txt') -Force
& node (Join-Path $project 'scripts/brand-oleaf-portable.cjs') (Join-Path $destination 'OLeaf.exe') $Version
if($LASTEXITCODE -ne 0){throw 'Falha ao aplicar a identidade OLeaf ao executavel.'}
$application = Join-Path $destination 'resources/app'
New-Item -ItemType Directory -Force -Path $application, (Join-Path $application 'bin') | Out-Null
foreach ($file in @('preview.cjs','preview-platform.cjs','preview-preload.cjs','preview-capture.cjs','preview-audio.cjs','preview-mac-audio.cjs','preview-config.cjs','preview-web.cjs','preview-local-pilot.cjs','preview-pilot.cjs','preview-direct.cjs','preview-direct-ipc.cjs','preview-tray.cjs','tray-preload.cjs','tray.html','tray-renderer.js')) {
    Copy-Item -LiteralPath (Join-Path $project "apps/desktop/$file") -Destination (Join-Path $application $file) -Force
}
New-Item -ItemType Directory -Force -Path (Join-Path $application 'build') | Out-Null
foreach ($asset in @('icon.png','icon.ico','oleaf.svg')) {
    Copy-Item -LiteralPath (Join-Path $project "apps/desktop/build/$asset") -Destination (Join-Path $application "build/$asset") -Force
}
New-Item -ItemType Directory -Force -Path (Join-Path $application 'web') | Out-Null
Get-ChildItem -LiteralPath $web | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $application 'web') -Recurse -Force }
Copy-Item -LiteralPath $audio -Destination (Join-Path $application 'bin/vila-audio-router.exe') -Force
$encoding = New-Object Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path $application 'package.json'), (@{name='oleaf';version=$Version;private=$true;main='preview.cjs'} | ConvertTo-Json -Compress), $encoding)
if(Test-Path -LiteralPath (Join-Path $destination 'vila-pilot.json')) { throw 'Use uma pasta de saida nova, sem configuracao de servidor legado.' }
foreach ($file in @('LICENSE','VILA_ATTRIBUTION.md','THIRD_PARTY_NOTICES.md')) { Copy-Item -LiteralPath (Join-Path $project $file) -Destination (Join-Path $destination $file) -Force }
if (Test-Path -LiteralPath (Join-Path $project 'LICENSES')) { Copy-Item -LiteralPath (Join-Path $project 'LICENSES') -Destination (Join-Path $destination 'LICENSES') -Recurse -Force }
Copy-Item -LiteralPath (Join-Path $project 'docs/oleaf-direct-p2p.md') -Destination (Join-Path $destination 'LEIA-PRIMEIRO.md') -Force
$sourceArchive = Join-Path $destination 'Codigo-fonte.zip'
# Export the actual working source, including this update, without private configs.
$source = Join-Path $destination 'Codigo-fonte'
& node (Join-Path $project 'scripts/export-oleaf-source.cjs') $project $source
if ($LASTEXITCODE -ne 0) { throw 'Falha ao exportar o codigo-fonte correspondente.' }
if (!$NoArchive) {
    Compress-Archive -LiteralPath $source -DestinationPath $sourceArchive -Force
}
$commit = (& git -C $project rev-parse HEAD).Trim()
[IO.File]::WriteAllText((Join-Path $destination 'BUILD.txt'), "OLeaf $Version`r`nBase: $commit (inclui alteracoes locais, fonte correspondente em Codigo-fonte)`r`n", $encoding)
Write-Output "Pacote portatil preparado em $destination"
