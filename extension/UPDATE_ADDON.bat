@echo off
chcp 65001 >nul
title Auto-Updater Coretax Bulk Downloader v2.2.1
set "TARGET_DIR=%~dp0"
echo ============================================================
echo   CORETAX BULK DOWNLOADER v2.2.1 - AUTO UPDATER GITHUB
echo   Repo: https://github.com/MYPo008/coretax-bulk-downloader
echo ============================================================
echo Folder Source Path: %TARGET_DIR%
echo.
echo [1/3] Mengecek rilis terbaru dari GitHub MYPo008/coretax-bulk-downloader...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; $fallback='https://github.com/MYPo008/coretax-bulk-downloader/releases/latest/download/coretax-bulk-downloader-v2.2.1.zip'; try { $meta = Invoke-RestMethod -Uri ('https://raw.githubusercontent.com/MYPo008/coretax-bulk-downloader/main/version.json?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -UseBasicParsing; $url = if ($meta.zip_download_url) { $meta.zip_download_url } else { $fallback }; $ver = if ($meta.version) { $meta.version } else { '2.2.1' }; Write-Host ('[2/3] Mengunduh versi v' + $ver + ' dan mengekstrak ke Source Path...'); $zip=Join-Path $env:TEMP 'coretax_update.zip'; Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing; Expand-Archive -Path $zip -DestinationPath $env:TARGET_DIR -Force; Remove-Item $zip -Force; Write-Host ('[3/3] Update ke v' + $ver + ' selesai! Silakan klik Reload di chrome://extensions.') -ForegroundColor Green } catch { Write-Host ('GAGAL UPDATE: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }"
echo.
pause