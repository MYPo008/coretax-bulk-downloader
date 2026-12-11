@echo off
chcp 65001 >nul
title Auto-Updater Coretax Bulk Downloader v2.2.0
set "TARGET_DIR=%~dp0"
echo Mengunduh rilis terbaru dari GitHub MYPo008/coretax-bulk-downloader...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$url='https://github.com/MYPo008/coretax-bulk-downloader/releases/latest/download/coretax-bulk-downloader-v2.2.0.zip'; $zip=Join-Path $env:TEMP 'coretax_update.zip'; Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing; Expand-Archive -Path $zip -DestinationPath $env:TARGET_DIR -Force; Remove-Item $zip -Force; Write-Host 'Update selesai! Silakan Reload di chrome://extensions.' -ForegroundColor Green"
pause