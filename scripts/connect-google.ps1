$ErrorActionPreference = 'Stop'
$url = (Read-Host 'Apps Script deployment URL ending in /exec').Trim()
if ($url -notmatch '^https://script\.google\.com/macros/s/[\w-]+/exec$') {throw 'Invalid Apps Script URL'}
$key = Read-Host 'Private bridge key' -AsSecureString
$dir = Join-Path $env:LOCALAPPDATA 'PulseRoomOperations'
New-Item -ItemType Directory -Force $dir | Out-Null
# Windows DPAPI protects this value for the current Windows user.
@{url=$url; protectedKey=($key | ConvertFrom-SecureString)} | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $dir 'google.json')
Write-Host 'Saved for this Windows user. Restart START.cmd.'
