# Moonlight AutoConnect - Windows host bootstrap
# Run in elevated PowerShell. Downloads only from official LizardByte GitHub releases.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw "Open PowerShell as Administrator." }
if (-not [Environment]::Is64BitOperatingSystem) { throw "64-bit Windows is required." }
$work = Join-Path $env:TEMP "MoonlightAutoConnect"
New-Item -ItemType Directory -Force -Path $work | Out-Null
Write-Host "[1/5] Checking latest official Sunshine release..." -ForegroundColor Cyan
$release = Invoke-RestMethod -Uri "https://api.github.com/repos/LizardByte/Sunshine/releases/latest" -Headers @{ "User-Agent" = "Moonlight-AutoConnect" }
$asset = $release.assets | Where-Object { $_.name -eq "Sunshine-Windows-AMD64-installer.msi" } | Select-Object -First 1
if (-not $asset) { throw "Official Windows AMD64 MSI not found in latest release." }
$msi = Join-Path $work $asset.name
Write-Host "[2/5] Downloading $($release.tag_name)..." -ForegroundColor Cyan
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $msi -Headers @{ "User-Agent" = "Moonlight-AutoConnect" }
if ($asset.digest -and $asset.digest -match '^sha256:(.+)$') {
    $expected = $Matches[1].ToLowerInvariant()
    $actual = (Get-FileHash -Path $msi -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $expected) { Remove-Item $msi -Force; throw "SHA-256 mismatch. Installer deleted." }
    Write-Host "SHA-256 verified." -ForegroundColor Green
} else { Write-Warning "No release digest supplied; downloaded from official HTTPS release URL." }
Write-Host "[3/5] Launching official Sunshine installer..." -ForegroundColor Cyan
$proc = Start-Process msiexec.exe -ArgumentList @("/i", "\`"$msi\`"", "/passive", "/norestart") -Wait -PassThru
if ($proc.ExitCode -notin @(0, 3010)) { throw "Sunshine installer exit code: $($proc.ExitCode)" }
Write-Host "[4/5] Adding Sunshine streaming firewall rules..." -ForegroundColor Cyan
$group = "Moonlight AutoConnect - Sunshine"
Get-NetFirewallRule -Group $group -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName "Moonlight AutoConnect - Sunshine TCP" -Group $group -Direction Inbound -Action Allow -Protocol TCP -LocalPort 47984,47989,48010 -Profile Any | Out-Null
New-NetFirewallRule -DisplayName "Moonlight AutoConnect - Sunshine UDP" -Group $group -Direction Inbound -Action Allow -Protocol UDP -LocalPort 47998,47999,48000,48002,48010 -Profile Any | Out-Null
Write-Host "[5/5] Detecting host address..." -ForegroundColor Cyan
try { $publicIP = (Invoke-RestMethod -Uri "https://api.ipify.org").Trim() } catch { $publicIP = "Unavailable" }
$services = Get-Service -Name "SunshineService","Sunshine" -ErrorAction SilentlyContinue | Select-Object -First 1
if ($services) {
    Set-Service -Name $services.Name -StartupType Automatic
    if ($services.Status -ne "Running") { Start-Service -Name $services.Name }
    Write-Host "Sunshine service is running and set to Automatic." -ForegroundColor Green
} else {
    $programFilesX86 = [Environment]::GetFolderPath("ProgramFilesX86")
    $candidates = @((Join-Path $env:ProgramFiles "Sunshine\sunshine.exe"),(Join-Path $programFilesX86 "Sunshine\sunshine.exe")) | Where-Object { Test-Path $_ }
    if ($candidates.Count -gt 0) {
        $exe = $candidates[0]
        $runKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
        New-Item -Path $runKey -Force | Out-Null
        New-ItemProperty -Path $runKey -Name "Sunshine" -Value ('"' + $exe + '"') -PropertyType String -Force | Out-Null
        Start-Process -FilePath $exe
        Write-Host "Sunshine launched; configured to start at next sign-in." -ForegroundColor Green
    } else {
        Write-Warning "Sunshine installed. Start it from the Start menu to complete setup."
    }
}
$gpu = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name
Write-Host ""
Write-Host "========== MOONLIGHT HOST DETAILS ==========" -ForegroundColor Green
Write-Host "Public IP: $publicIP"
Write-Host "Moonlight host address: $publicIP"
Write-Host "TCP: 47984, 47989, 48010"
Write-Host "UDP: 47998, 47999, 48000, 48002, 48010"
Write-Host "Sunshine admin page (host only): https://localhost:47990"
Write-Host "GPU: $($gpu -join ', ')"
Write-Host "RDP 3389 unchanged. Sunshine admin port 47990 not opened."
Write-Host "NEXT: Create Sunshine login. Add public IP in Moonlight. Pair with Moonlight PIN in Sunshine > PIN."
Write-Host "Also allow listed ports in your VPS provider firewall/security group."
Write-Host "============================================" -ForegroundColor Green
Start-Process "https://localhost:47990"
