# Runs the same checks as GitHub on this computer
$root = Split-Path $PSScriptRoot
$failed = @()

node "$PSScriptRoot/check-repo.js"
if ($LASTEXITCODE -ne 0) { $failed += 'repository check' }

node --test "$root/tests/simulation.test.js"
if ($LASTEXITCODE -ne 0) { $failed += 'simulation tests' }

if ($failed) { Write-Host "FAILED: $($failed -join ', ')" -ForegroundColor Red; exit 1 }
Write-Host 'Everything passed' -ForegroundColor Green
