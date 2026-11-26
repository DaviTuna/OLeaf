[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$electron = Join-Path $project 'apps\desktop\node_modules\electron\dist\electron.exe'
$entry = Join-Path $project 'apps\desktop\preview.cjs'
$audio = Join-Path $project 'native\audio-router\target\debug\vila-audio-router.exe'
if (!(Test-Path -LiteralPath $electron)) {
    throw 'Runtime Electron ausente. Execute node apps/desktop/node_modules/electron/install.js na raiz do projeto.'
}
if (!(Test-Path -LiteralPath $audio)) {
    throw 'Modulo de audio ausente. Execute npx --yes pnpm@10.15.0 build:audio na raiz do projeto.'
}
& (Join-Path $PSScriptRoot 'Start-Preview.ps1')
$runtimeDir = Join-Path $project '.risk\vila-preview'
# Visible native window is the requested output. Electron reuses its isolated single-instance profile.
Start-Process -FilePath $electron -ArgumentList ('"' + $entry + '"') -WorkingDirectory $project -RedirectStandardOutput (Join-Path $runtimeDir 'desktop-stdout.log') -RedirectStandardError (Join-Path $runtimeDir 'desktop-stderr.log') | Out-Null
Write-Output 'Abrindo Vila Conexoes em janela desktop local, sem instalador.'
