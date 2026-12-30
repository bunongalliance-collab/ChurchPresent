# The Sunday agent's Windows part. Run by Install-Sunday.bat and Remove-Sunday.bat, never on its own.
#   install: start the helper at sign-in, then ask for administrator rights once to give the church app's address three
#            Chrome permissions (open its windows, place them on another monitor, full screen without a click)
#   remove:  undo both. Only this app's own entries are touched; other Chrome settings stay as they are.
param([ValidateSet("install", "remove", "chrome-on", "chrome-off")][string]$Do = "install")
$ErrorActionPreference = "Stop"
$App = "https://churchpresentation-kappa.vercel.app"
$Policies = "HKLM:\SOFTWARE\Policies\Google\Chrome"
$Lists = "PopupsAllowedForUrls", "WindowManagementAllowedForUrls", "AutomaticFullscreenAllowedForUrls"
$Link = Join-Path ([Environment]::GetFolderPath("Startup")) "ChurchLive Helper.lnk"

function Entries($key) {
    if (-not (Test-Path $key)) { return @() }
    $k = Get-Item $key
    return @($k.GetValueNames() | ForEach-Object { [pscustomobject]@{ Name = $_; Value = $k.GetValue($_) } })
}
function Chrome-On {
    foreach ($list in $Lists) {
        $key = Join-Path $Policies $list
        if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
        $have = Entries $key
        if ($have | Where-Object { $_.Value -eq $App }) { continue }
        # Chrome reads the entries as numbers: take the next free one, never one already used
        $n = 1
        while ($have | Where-Object { $_.Name -eq "$n" }) { $n++ }
        New-ItemProperty -Path $key -Name "$n" -Value $App -PropertyType String | Out-Null
    }
}
function Chrome-Off {
    foreach ($list in $Lists) {
        $key = Join-Path $Policies $list
        foreach ($e in (Entries $key)) { if ($e.Value -eq $App) { Remove-ItemProperty -Path $key -Name $e.Name } }
        if ((Test-Path $key) -and -not (Entries $key) -and -not (Get-ChildItem $key)) { Remove-Item $key }
    }
}
function As-Admin($what) {
    $p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" $what"
    if ($p.ExitCode -ne 0) { throw "Chrome's permissions could not be changed." }
}

switch ($Do) {
    "chrome-on" { Chrome-On; exit 0 }
    "chrome-off" { Chrome-Off; exit 0 }
    "install" {
        $bat = Join-Path $PSScriptRoot "Start-Relay.bat"
        if (-not (Test-Path $bat)) { throw "Start-Relay.bat is not beside this file. Extract the whole zip first." }
        $s = (New-Object -ComObject WScript.Shell).CreateShortcut($Link)
        $s.TargetPath = $bat; $s.WorkingDirectory = $PSScriptRoot; $s.WindowStyle = 7
        $s.Save()
        Write-Host "The helper now starts when you sign in to Windows."
        As-Admin "chrome-on"
        Write-Host "Chrome may now open the church app's windows and fill the projector by itself."
    }
    "remove" {
        if (Test-Path $Link) { Remove-Item $Link }
        As-Admin "chrome-off"
        Write-Host "Removed. The helper no longer starts by itself, and Chrome's permissions are back as they were."
    }
}
