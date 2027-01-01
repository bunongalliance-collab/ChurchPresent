# The phone remote without internet: its Windows part. Run by Install-Remote.bat and Remove-Remote.bat, never on its own.
#   install: ask for administrator rights once, to let devices on the same network reach the helper's remote page, and
#            to let Chrome connect the church app to the helper. Then turn the remote on, and start the helper at sign-in
#   remove:  turn the remote off and undo both permissions. The helper still starts at sign-in: posting and the Sunday
#            agent use it too, and Remove-Sunday.bat stops that
param([ValidateSet("install", "remove", "open", "shut")][string]$Do = "install")
$ErrorActionPreference = "Stop"
$App = "https://churchpresentation-kappa.vercel.app"
$Key = "HKLM:\SOFTWARE\Policies\Google\Chrome\LocalNetworkAccessAllowedForUrls"
$Rule = "ChurchLive-Remote"
$Node = Join-Path $PSScriptRoot "node.exe"
$On = Join-Path $env:APPDATA "ChurchLive\remote-on"
$Link = Join-Path ([Environment]::GetFolderPath("Startup")) "ChurchLive Helper.lnk"

function Entries($key) {
    if (-not (Test-Path $key)) { return @() }
    $k = Get-Item $key
    return @($k.GetValueNames() | ForEach-Object { [pscustomobject]@{ Name = $_; Value = $k.GetValue($_) } })
}
function Open-Up {
    # "Cancel" on Windows' own question leaves rules that block this node.exe, and a block wins over an allow
    Get-NetFirewallApplicationFilter -Program $Node -ErrorAction SilentlyContinue | Get-NetFirewallRule |
        Where-Object { $_.Direction -eq "Inbound" -and $_.Action -eq "Block" } | Remove-NetFirewallRule
    Get-NetFirewallRule -Name $Rule -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    New-NetFirewallRule -Name $Rule -DisplayName "ChurchLive phone remote" -Direction Inbound -Action Allow -Program $Node `
        -Protocol TCP -LocalPort 8788 -RemoteAddress LocalSubnet -Profile Any | Out-Null
    if (-not (Test-Path $Key)) { New-Item -Path $Key -Force | Out-Null }
    $have = Entries $Key
    if ($have | Where-Object { $_.Value -eq $App }) { return }
    $n = 1
    while ($have | Where-Object { $_.Name -eq "$n" }) { $n++ }
    New-ItemProperty -Path $Key -Name "$n" -Value $App -PropertyType String | Out-Null
}
function Shut {
    Get-NetFirewallRule -Name $Rule -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    foreach ($e in (Entries $Key)) { if ($e.Value -eq $App) { Remove-ItemProperty -Path $Key -Name $e.Name } }
    if ((Test-Path $Key) -and -not (Entries $Key) -and -not (Get-ChildItem $Key)) { Remove-Item $Key }
}
function As-Admin($what) {
    $p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" $what"
    if ($p.ExitCode -ne 0) { throw "The permissions could not be changed." }
}

switch ($Do) {
    "open" { Open-Up; exit 0 }
    "shut" { Shut; exit 0 }
    "install" {
        # First the permissions: the helper opens its port as soon as the remote is on, and Windows would ask about it
        As-Admin "open"
        New-Item -ItemType Directory -Force -Path (Split-Path $On) | Out-Null
        Set-Content -Path $On -Value "on"
        Write-Host "Phones on this network can now open the remote."
        $s = (New-Object -ComObject WScript.Shell).CreateShortcut($Link)
        $s.TargetPath = Join-Path $PSScriptRoot "Start-Relay.bat"; $s.WorkingDirectory = $PSScriptRoot; $s.WindowStyle = 7
        $s.Save()
        Write-Host "The helper now starts when you sign in to Windows."
    }
    "remove" {
        if (Test-Path $On) { Remove-Item $On }
        As-Admin "shut"
        Write-Host "Removed. Phones on this network can no longer reach this computer's remote."
    }
}
