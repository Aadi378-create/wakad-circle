[CmdletBinding()]param([switch]$Stop)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$stopFile=Join-Path $root '.rupesh-local-demo-stop'
if($Stop){[IO.File]::WriteAllText($stopFile,'stop');Write-Output 'Local demo stop requested.';return}
if(Test-Path -LiteralPath $stopFile){Remove-Item -LiteralPath $stopFile}
function Test-Port([int]$port){$c=New-Object Net.Sockets.TcpClient;try{$c.Connect('127.0.0.1',$port);return $true}catch{return $false}finally{$c.Dispose()}}
function Wait-Port([int]$port,$p){for($i=0;$i -lt 80;$i++){if($p.HasExited){throw 'Local process exited'};if(Test-Port $port){return};Start-Sleep -Milliseconds 250};throw 'Local startup timed out'}
if((Test-Port 8187) -or (Test-Port 8796)){throw 'Dedicated local ports already in use'}
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8187';$env:GCLOUD_PROJECT='demo-wakad-meta-sandbox';$env:GOOGLE_CLOUD_PROJECT='demo-wakad-meta-sandbox';$env:WHATSAPP_ENABLED='false'
Remove-Item Env:GOOGLE_APPLICATION_CREDENTIALS,Env:GEMINI_API_KEY,Env:GEMINI_MODEL -ErrorAction SilentlyContinue
if(!(Test-Path (Join-Path $root 'functions\node_modules'))){$sibling=Join-Path (Split-Path -Parent $root) 'kirana';$env:NODE_PATH=(Join-Path $sibling 'functions\node_modules')+';'+(Join-Path $sibling 'node_modules')}
$jar=Join-Path $env:USERPROFILE '.cache\firebase\emulators\cloud-firestore-emulator-v1.22.0.jar'
if(!(Test-Path -LiteralPath $jar)){throw 'Dedicated local emulator missing'}
$emulator=$null;$worker=$null
try{
 $emulator=Start-Process java -ArgumentList @('-jar',('"' + $jar + '"'),'--host','127.0.0.1','--port','8187','--project_id','demo-wakad-meta-sandbox','--single_project_mode','true','--single_project_mode_error','true') -WindowStyle Hidden -PassThru
 Wait-Port 8187 $emulator
 $worker=Start-Process node -ArgumentList @(('"' + (Join-Path $root 'scripts\rupesh-local-demo.cjs') + '"')) -WorkingDirectory $root -WindowStyle Hidden -PassThru
 Wait-Port 8796 $worker
 Write-Output 'Rupesh Traders local synthetic demo: http://127.0.0.1:8796/'
 while(!$worker.HasExited -and !$emulator.HasExited -and !(Test-Path -LiteralPath $stopFile)){Start-Sleep -Seconds 1}
}finally{
 if($worker -and !$worker.HasExited){Stop-Process -Id $worker.Id}
 if($emulator -and !$emulator.HasExited){Stop-Process -Id $emulator.Id}
 if(Test-Path -LiteralPath $stopFile){Remove-Item -LiteralPath $stopFile}
}
