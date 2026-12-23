$ErrorActionPreference='Stop'
# Publicly licensed sample recordings only. Run from the project root using pwsh 7+.
$root=Join-Path (Get-Location) '.qa/salamander-ogg'
New-Item -ItemType Directory -Force $root | Out-Null
$notes=@(1..6 | ForEach-Object { $o=$_; @('C','Ds','Fs','A') | ForEach-Object {$_+$o} }) | Where-Object {$_ -notin @('C1','Fs6','A6')}
$jobs=foreach($note in $notes){ foreach($v in @(5,9,12)){ $note+'v'+$v+'.ogg' } }
$jobs | ForEach-Object -ThrottleLimit 8 -Parallel {
 $file=$_; $path=Join-Path $using:root $file
 if(!(Test-Path -LiteralPath $path) -or (Get-Item -LiteralPath $path).Length -lt 1000){
  $url='https://raw.githubusercontent.com/tambien/Piano/master/audio/'+$file
  for($i=0;$i -lt 3;$i++){
   try{ Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 25 -OutFile $path; break }
   catch{ if($i -eq 2){throw} }
  }
 }
}
$files=Get-ChildItem -LiteralPath $root -File
if($files.Count -ne $jobs.Count){throw 'Incomplete sample set'}
Write-Output ('Downloaded '+$files.Count+' piano samples.')
