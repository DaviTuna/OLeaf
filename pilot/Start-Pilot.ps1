[CmdletBinding()]
param([switch]$Stop)
$ErrorActionPreference='Stop'
$project=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$privateDir=Join-Path $project '.risk'
New-Item -ItemType Directory -Force -Path $privateDir | Out-Null
$receiptPath=Join-Path $privateDir 'vila-pilot-processes.json'
$encoding=New-Object Text.UTF8Encoding($false)
function Write-Json($Path,$Value){[IO.File]::WriteAllText($Path,($Value|ConvertTo-Json -Depth 8),$encoding)}
function File-Sha256([string]$Path){
 $stream=[IO.File]::OpenRead($Path);$hash=[Security.Cryptography.SHA256]::Create()
 try{return [BitConverter]::ToString($hash.ComputeHash($stream)).Replace('-','')}
 finally{$hash.Dispose();$stream.Dispose()}
}
function Owned-Process($Receipt,[string]$Prefix){
 if(!$Receipt){return $false}
 $pidField=$Prefix+'Pid';$startField=$Prefix+'Started';$identifier=$Receipt.$pidField
 if(!$identifier){return $false}
 $process=Get-CimInstance Win32_Process -Filter ('ProcessId = '+$identifier) -ErrorAction SilentlyContinue
 if(!$process){return $false}
 $expected=if($Prefix -eq 'server'){$Receipt.nodePath}else{$Receipt.tunnelPath}
 $recorded=$Receipt.$startField
 $started=if($recorded -is [DateTime]){$recorded.ToUniversalTime()}else{[DateTime]::Parse([string]$recorded,[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime()}
 return $process.ExecutablePath -eq $expected -and [Math]::Abs(($process.CreationDate.ToUniversalTime()-$started).TotalSeconds) -lt 2 -and ($Prefix -ne 'server' -or $process.CommandLine -match 'pilot[/\\]start\.cjs')
}
function Start-OwnedService([string]$Service){
 $ticket=Join-Path $privateDir ('start-'+$Service+'-'+[Guid]::NewGuid().ToString('N')+'.json')
 $startup=New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ShowWindow=[uint16]0}
 $command='"{0}" "{1}" {2} "{3}"' -f $nodePath,(Join-Path $project 'pilot/background.cjs'),$Service,$ticket
 $created=Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine=$command;CurrentDirectory=$project;ProcessStartupInformation=$startup}
 if($created.ReturnValue -ne 0){throw ('Falha ao iniciar processo independente: '+$created.ReturnValue)}
 $until=[DateTime]::UtcNow.AddSeconds(8)
 while(!(Test-Path -LiteralPath $ticket) -and [DateTime]::UtcNow -lt $until){Start-Sleep -Milliseconds 100}
 if(!(Test-Path -LiteralPath $ticket)){throw 'Inicializacao nao confirmou processo.'}
 $result=Get-Content -LiteralPath $ticket -Raw | ConvertFrom-Json
 if($result.error){throw $result.error}
 $worker=Get-CimInstance Win32_Process -Filter ('ProcessId = '+$result.pid)
 if(!$worker -or $worker.ExecutablePath -ne $result.executable){throw 'Processo iniciado nao corresponde ao esperado.'}
 return $worker
}
$receipt=if(Test-Path -LiteralPath $receiptPath){Get-Content -LiteralPath $receiptPath -Raw|ConvertFrom-Json}else{$null}
if($receipt -and $receipt.root -ne $project){throw 'Recibo pertence a outra pasta. Nenhum processo alterado.'}
if($Stop){
 foreach($prefix in @('tunnel','server')){if(Owned-Process $receipt $prefix){$field=$prefix+'Pid';Stop-Process -Id $receipt.$field -ErrorAction Stop}}
 Write-Output 'Encerrados somente processos confirmados da tarefa.'
 exit
}
$serverConfig=Join-Path $privateDir 'vila-pilot-server.json'
if(!(Test-Path -LiteralPath $serverConfig)){throw 'Configuracao privada do servidor ausente; preserve as credenciais existentes.'}
$nodePath=(Get-Command node -ErrorAction Stop).Source
if(!(Owned-Process $receipt 'server')){
 if(Get-NetTCPConnection -LocalPort 1471 -State Listen -ErrorAction SilentlyContinue){throw 'A porta 1471 esta em uso por outro processo.'}
 $process=Start-OwnedService 'server'
 if(!$receipt){$receipt=[pscustomobject]@{root=$project}}
 $receipt|Add-Member serverPid $process.ProcessId -Force
 $receipt|Add-Member serverStarted $process.CreationDate.ToUniversalTime().ToString('o') -Force
 $receipt|Add-Member nodePath $nodePath -Force
 Write-Json $receiptPath $receipt
}
$tunnelPath=Join-Path $privateDir 'tools/cloudflared-2026.11.2.exe'
if(!(Test-Path -LiteralPath $tunnelPath)){throw 'Runtime do tunel ausente.'}
if((File-Sha256 $tunnelPath) -ne '555B46C85582461D189CAC30D14AD05480D612613801BE9F110B8CE08C5B2113'){throw 'Checksum do tunel invalido.'}
if(!(Owned-Process $receipt 'tunnel')){
 $process=Start-OwnedService 'tunnel'
 $receipt|Add-Member tunnelPid $process.ProcessId -Force
 $receipt|Add-Member tunnelStarted $process.CreationDate.ToUniversalTime().ToString('o') -Force
 $receipt|Add-Member tunnelPath $tunnelPath -Force
 Write-Json $receiptPath $receipt
}
$deadline=[DateTime]::UtcNow.AddSeconds(45)
$health=$null;$url=''
do{
 $log=Get-Content -LiteralPath (Join-Path $privateDir 'vila-pilot-tunnel.stderr.log') -Raw -ErrorAction SilentlyContinue
 if(![string]::IsNullOrWhiteSpace($log)){$url=[regex]::Match($log,'https://[a-z0-9-]+\.trycloudflare\.com').Value}
 if($url){try{$proof=& $nodePath (Join-Path $project 'pilot/check-public.cjs') $url;if($LASTEXITCODE -eq 0){$health=$proof|ConvertFrom-Json;if($health.ok -and $health.protocol -eq 1){break}}}catch{}}
 Start-Sleep -Milliseconds 400
}while([DateTime]::UtcNow -lt $deadline)
if(!$health.ok){throw 'O tunel nao ficou disponivel. Confira .risk/vila-pilot-*.log.'}
$privateConfig=Get-Content -LiteralPath $serverConfig -Raw|ConvertFrom-Json
$oldClient=if(Test-Path -LiteralPath (Join-Path $privateDir 'vila-pilot.json')){Get-Content -LiteralPath (Join-Path $privateDir 'vila-pilot.json') -Raw|ConvertFrom-Json}else{$null}
$scope=if($oldClient.profileScope){$oldClient.profileScope}else{$oldClient.signalUrl}
$client=@{signalUrl=$url.Replace('https://','wss://')+'/signal';accessKey=$privateConfig.accessKey}
if($scope){$client.profileScope=$scope}
Write-Json (Join-Path $privateDir 'vila-pilot.json') $client
Write-Output ('Sinalizacao pronta e independente do terminal: '+$url)

