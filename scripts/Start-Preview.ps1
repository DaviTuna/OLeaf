[CmdletBinding()]
param([switch]$CheckOnly, [switch]$Stop)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$runtimeDir = Join-Path $project '.risk\vila-preview'
$receiptPath = Join-Path $runtimeDir 'server.json'
$config = Join-Path $project 'apps\web\vite.config.ts'
$vite = Join-Path $project 'apps\web\node_modules\vite\bin\vite.js'
$url = 'http://127.0.0.1:1470/preview.html'
$receipt = if (Test-Path -LiteralPath $receiptPath) { Get-Content -LiteralPath $receiptPath -Raw | ConvertFrom-Json } else { $null }
$owned = $null
if ($receipt) {
    $candidate = Get-CimInstance Win32_Process -Filter "ProcessId = $($receipt.pid)"
    if ($candidate) {
        $expectedStarted = if ($receipt.started -is [datetime]) { $receipt.started.ToUniversalTime().ToString('o') } else { [string]$receipt.started }
        if ($candidate.ExecutablePath -eq $receipt.binary -and $candidate.CreationDate.ToUniversalTime().ToString('o') -eq $expectedStarted -and $candidate.CommandLine.Contains($config) -and $candidate.CommandLine.Contains('--port 1470')) { $owned = $candidate }
        else { throw 'O recibo corresponde a outro processo. Nada foi encerrado ou reutilizado.' }
    }
}
if ($Stop) {
    if ($owned) { Stop-Process -Id $owned.ProcessId; Write-Output 'Servidor desta previa encerrado.' }
    else { Write-Output 'Nenhum servidor desta previa esta em execucao.' }
    return
}
$listeners = @(Get-NetTCPConnection -LocalPort 1470 -State Listen -ErrorAction SilentlyContinue)
if ($listeners.Count) {
    if (!$owned -or @($listeners | Where-Object OwningProcess -ne $owned.ProcessId).Count) { throw 'A porta 1470 esta ocupada por outro processo. Nada foi alterado.' }
    Write-Output "Previa ja disponivel: $url"
    return
}
if ($owned) { throw 'O servidor registrado ainda nao esta ouvindo. Confira os logs antes de iniciar outra instancia.' }
if (!(Test-Path -LiteralPath $vite)) { throw 'Dependencias ausentes. Prepare o projeto conforme docs/vila-preview.md; o launcher nao instala pacotes.' }
if ($CheckOnly) { Write-Output 'Pre-condicoes verificadas. Nenhum processo iniciado.'; return }
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
$node = (Get-Command node -ErrorAction Stop).Source
$arguments = '"' + $vite + '" --config "' + $config + '" --host 127.0.0.1 --port 1470 --strictPort'
$helper = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory (Join-Path $project 'apps\web') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDir 'stdout.log') -RedirectStandardError (Join-Path $runtimeDir 'stderr.log') -PassThru
try {
    $created = Get-CimInstance Win32_Process -Filter "ProcessId = $($helper.Id)"
    if (!$created -or $created.ExecutablePath -ne $node) { throw 'Nao foi possivel confirmar o processo da previa.' }
    @{ pid = $created.ProcessId; binary = $node; started = $created.CreationDate.ToUniversalTime().ToString('o'); project = $project; url = $url } | ConvertTo-Json | Set-Content -LiteralPath $receiptPath -Encoding UTF8
    $ready = $false
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        $helper.Refresh()
        if ($helper.HasExited) { throw 'O servidor encerrou. Confira .risk/vila-preview/stderr.log.' }
        try { $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 1; $ready = $response.StatusCode -eq 200 } catch { }
        if ($ready) { break }
        Start-Sleep -Milliseconds 250
    }
    if (!$ready) { throw 'A previa nao ficou pronta no prazo esperado.' }
    Write-Output "Previa pronta: $url"
    Write-Output "Servidor local verificado, PID $($helper.Id). Sem instalador, captura ou acesso ao perfil da Vila."
} catch {
    $helper.Refresh()
    if (!$helper.HasExited) { Stop-Process -Id $helper.Id }
    throw
}
