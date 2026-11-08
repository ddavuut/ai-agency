$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$file = Join-Path $env:LOCALAPPDATA 'PulseRoomOperations/google.json'
if (Test-Path $file) {
  $g = Get-Content -Raw $file | ConvertFrom-Json
  $env:GOOGLE_BRIDGE_URL = $g.url
  $env:GOOGLE_BRIDGE_KEY = [System.Net.NetworkCredential]::new('',(ConvertTo-SecureString $g.protectedKey)).Password
}
if (!(Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 24, then launch again.' }
node server.mjs
exit $LASTEXITCODE
