# ChurchPresent live relay - Windows setup
# Double-click Start-Relay.bat. This script installs what is missing, gets the relay, and starts it.

$ErrorActionPreference = "Stop"
$RepoUrl = "https://github.com/bunongalliance-collab/ChurchPresent.git"
$InstallDir = Join-Path $env:USERPROFILE "ChurchPresent"

# Fill these in ONCE here. Every computer then uses the same values.
$SupabaseUrl = "https://zknjbexlwsevmbjbzrhp.supabase.co"
$SupabaseAnonKey = "sb_publishable_lB6xi7lRA6WlQiJg-4Y65Q_J_W52OU6"
$AllowedOrigins = "https://churchpresentation-kappa.vercel.app,http://localhost:5174"

function Has($cmd) { return [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }

function Install-IfMissing($cmd, $wingetId) {
    if (Has $cmd) { return }
    Write-Host "Installing $cmd..."
    winget install --id $wingetId -e --accept-source-agreements --accept-package-agreements
    # Refresh PATH for this session
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
    if (-not (Has $cmd)) { throw "$cmd did not install. Restart this computer and run Start-Relay.bat again." }
}

if ($SupabaseUrl -like "PASTE_*" -or $SupabaseAnonKey -like "PASTE_*" -or $AllowedOrigins -like "PASTE_*") {
    throw "Open setup-windows.ps1 and fill in SupabaseUrl, SupabaseAnonKey and AllowedOrigins first."
}

Install-IfMissing "git" "Git.Git"
Install-IfMissing "node" "OpenJS.NodeJS.LTS"
Install-IfMissing "ffmpeg" "Gyan.FFmpeg"

# Get or update the code
if (Test-Path (Join-Path $InstallDir ".git")) {
    git -C $InstallDir pull --ff-only
} else {
    git clone $RepoUrl $InstallDir
}

$RelayDir = Join-Path $InstallDir "relay"

# Write the env file once, with the shared values
# Written without a byte-order mark: a BOM would hide SUPABASE_URL on the first line
$envText = "SUPABASE_URL=$SupabaseUrl`nSUPABASE_ANON_KEY=$SupabaseAnonKey`nALLOWED_ORIGINS=$AllowedOrigins`n"
[System.IO.File]::WriteAllText((Join-Path $RelayDir ".env"), $envText, (New-Object System.Text.UTF8Encoding $false))

Set-Location $RelayDir
npm install --no-audit --no-fund

Write-Host ""
Write-Host "Relay starting. Keep this window open during the service."
node --env-file=.env server.mjs
