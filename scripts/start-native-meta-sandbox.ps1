[CmdletBinding()]
param(
 [string]$VaultPath=(Join-Path $env:LOCALAPPDATA 'WakadMetaTest\config.dpapi.clixml'),
 [switch]$EnableTestSends,
 [switch]$FixtureSelfTest,
 [switch]$NoPrompt
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$defaultVault=[IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'WakadMetaTest\config.dpapi.clixml'))
$vault=[IO.Path]::GetFullPath($VaultPath)
if($FixtureSelfTest -and ($vault -eq $defaultVault -or $EnableTestSends)){throw 'Fixture requires a separate vault; cannot send.'}
if($EnableTestSends){throw 'Meta is offline on this staging branch; only fixture tests are available.'};if(!$FixtureSelfTest){throw 'Fixture self-test required; no live launcher.'}
if(!(Test-Path -LiteralPath $vault -PathType Leaf)){throw 'Secure config vault unavailable.'}
$names=@('WAKAD_META_ACCESS_TOKEN','WAKAD_META_GRAPH_VERSION','WAKAD_META_APP_SECRET','WAKAD_META_VERIFY_TOKEN','WAKAD_META_TEST_RECIPIENT')
$fixed=@{FIRESTORE_EMULATOR_HOST='127.0.0.1:8187';GCLOUD_PROJECT='demo-wakad-meta-sandbox';GOOGLE_CLOUD_PROJECT='demo-wakad-meta-sandbox';WHATSAPP_ENABLED='false';WAKAD_META_WABA_ID='1364834919046339';WAKAD_META_PHONE_ID='1549533331577899';WAKAD_META_APP_ID='1501175121341493';WAKAD_META_TEST_ENABLED='1';WAKAD_META_TEST_SEND='0';WAKAD_META_TEST_TRANSPORT='fixture'}
if($EnableTestSends){$fixed.WAKAD_META_TEST_SEND='1';$fixed.WAKAD_META_TEST_TRANSPORT='graph'}
$secretFields=Import-Clixml -LiteralPath $vault
function Read-Field([string]$name){
 $secure=if($secretFields -is [Collections.IDictionary]){$secretFields[$name]}else{$secretFields.PSObject.Properties[$name].Value};if($null -eq $secure){
   if($NoPrompt -or $FixtureSelfTest -or $name -in @('WAKAD_META_ACCESS_TOKEN','WAKAD_META_GRAPH_VERSION')){throw ('Missing secure field: '+$name)}
   $secure=Read-Host ('Enter '+$name+' (masked)') -AsSecureString
 }
 if($secure -isnot [Security.SecureString]){throw ('Expected SecureString field: '+$name)}
 $bstr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)}
}
$restore=@{};$emulator=$null;$worker=$null
function Set-ProcessEnv([string]$name,[string]$value){
 if(!$restore.ContainsKey($name)){$restore[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
 [Environment]::SetEnvironmentVariable($name,$value,'Process')
}
function Test-Port([int]$port){
 $client=New-Object Net.Sockets.TcpClient
 try{$client.Connect('127.0.0.1',$port);return $true}catch{return $false}finally{$client.Dispose()}
}
function Wait-Port([int]$port,$process){
 for($i=0;$i -lt 80;$i++){if($process.HasExited){throw 'Local sandbox process exited before listening.'};if(Test-Port $port){return};Start-Sleep -Milliseconds 250}
 throw 'Local sandbox startup timed out.'
}
function Invoke-Fixture([string]$method,[string]$url,[byte[]]$body=$null,[hashtable]$headers=@{}){
 $req=[Net.HttpWebRequest]::Create($url);$req.Method=$method;$req.Timeout=10000
 foreach($key in $headers.Keys){$req.Headers[$key]=$headers[$key]}
 if($method -eq 'POST'){$req.ContentType='application/json';$req.ContentLength=$body.Length;$stream=$req.GetRequestStream();try{$stream.Write($body,0,$body.Length)}finally{$stream.Dispose()}}
 try{$resp=$req.GetResponse()}catch [Net.WebException]{$resp=$_.Exception.Response;if($null -eq $resp){throw 'Fixture HTTP check failed.'}}
 try{$reader=New-Object IO.StreamReader($resp.GetResponseStream());try{return @{status=[int]$resp.StatusCode;body=$reader.ReadToEnd()}}finally{$reader.Dispose()}}finally{$resp.Close()}
}
try{
 foreach($name in $fixed.Keys){Set-ProcessEnv $name $fixed[$name]}
 Set-ProcessEnv 'GOOGLE_APPLICATION_CREDENTIALS' $null
 Set-ProcessEnv 'GEMINI_API_KEY' $null
 Set-ProcessEnv 'GEMINI_MODEL' $null
 # The sibling is a dependency path only, never its Firebase data/config.
 if(!(Test-Path (Join-Path $root 'functions\node_modules'))){
   $sibling=Join-Path (Split-Path -Parent $root) 'kirana'
   if(!(Test-Path (Join-Path $sibling 'functions\node_modules'))){throw 'Install sandbox dependencies before launching.'}
   Set-ProcessEnv 'NODE_PATH' ((Join-Path $sibling 'functions\node_modules')+';'+(Join-Path $sibling 'node_modules'))
 }
 if((Test-Port 8187) -or (Test-Port 8795)){throw 'Dedicated local port already in use; no process was changed.'}
 $jar=Join-Path $env:USERPROFILE '.cache\firebase\emulators\cloud-firestore-emulator-v1.22.0.jar'
 if(!(Test-Path -LiteralPath $jar)){throw 'Install the verified Firestore emulator before launching.'}
 $emulator=Start-Process java -ArgumentList @('-jar',('"' + $jar + '"'),'--host','127.0.0.1','--port','8187','--project_id','demo-wakad-meta-sandbox','--single_project_mode','true','--single_project_mode_error','true') -WindowStyle Hidden -PassThru
 Wait-Port 8187 $emulator
 foreach($name in $names){$value=Read-Field $name;Set-ProcessEnv $name $value;$value=$null}
 $script=Join-Path $root 'scripts\native-meta-sandbox.cjs'
 $worker=Start-Process node -ArgumentList @(('"' + $script + '"')) -WorkingDirectory $root -WindowStyle Hidden -PassThru
 Wait-Port 8795 $worker
 if($FixtureSelfTest){
   $base='http://127.0.0.1:8795/webhooks/whatsapp'
   $token=[Uri]::EscapeDataString($env:WAKAD_META_VERIFY_TOKEN)
   $good=Invoke-Fixture GET ($base+'?hub.mode=subscribe&hub.challenge=12345&hub.verify_token='+$token)
   if($good.status -ne 200 -or $good.body -ne '12345'){throw 'Verification challenge failed'}
   if((Invoke-Fixture GET ($base+'?hub.mode=subscribe&hub.challenge=12345&hub.verify_token=wrong')).status -ne 403){throw 'Wrong verification token accepted'}
   if((Invoke-Fixture GET 'http://127.0.0.1:8795/').status -ne 404){throw 'Unexpected route exposed'}
   $m=@{from=$env:WAKAD_META_TEST_RECIPIENT;id='wamid.fixture';timestamp=[string][DateTimeOffset]::UtcNow.ToUnixTimeSeconds();type='text';text=@{body='hi'}}
   $payload=@{object='whatsapp_business_account';entry=@(@{id=$env:WAKAD_META_WABA_ID;changes=@(@{field='messages';value=@{messaging_product='whatsapp';metadata=@{phone_number_id=$env:WAKAD_META_PHONE_ID};messages=@($m)}})})}
   $raw=[Text.Encoding]::UTF8.GetBytes(($payload|ConvertTo-Json -Depth 12 -Compress))
   $hmac=New-Object Security.Cryptography.HMACSHA256
   $hmac.Key=[Text.Encoding]::UTF8.GetBytes($env:WAKAD_META_APP_SECRET)
   try{$sig='sha256='+([BitConverter]::ToString($hmac.ComputeHash($raw)).Replace('-','').ToLowerInvariant())}finally{$hmac.Dispose()}
   if((Invoke-Fixture POST $base $raw @{'X-Hub-Signature-256'=('sha256='+('0'*64))}).status -ne 403){throw 'Bad signature accepted'}
   if((Invoke-Fixture POST $base $raw @{'X-Hub-Signature-256'=$sig}).status -ne 200){throw 'Signed message rejected'}
   if((Invoke-Fixture POST $base (New-Object byte[] 32769) @{'X-Hub-Signature-256'=$sig}).status -ne 413){throw 'Oversize body accepted'}
   Write-Output 'PASS: local path, verification challenge, invalid token, raw HMAC, invalid signature, payload limit; fixture transport only.'
 }else{
   foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$restore[$name],'Process')};$secretFields=$null
   Write-Output 'Rupesh Traders test-only webhook listening on 127.0.0.1:8795/webhooks/whatsapp. Press Ctrl+C to stop. No public ingress configured.'
   while(!$worker.HasExited -and !$emulator.HasExited){Start-Sleep -Seconds 1}
   throw 'A sandbox process exited.'
 }
}finally{
 if($worker -and !$worker.HasExited){Stop-Process -Id $worker.Id}
 if($emulator -and !$emulator.HasExited){Stop-Process -Id $emulator.Id}
 foreach($name in $restore.Keys){[Environment]::SetEnvironmentVariable($name,$restore[$name],'Process')}
 $secretFields=$null
}
