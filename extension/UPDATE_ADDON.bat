@echo off
title Auto-Updater Coretax Bulk Downloader
echo ======================================================
echo   CORETAX BULK DOWNLOADER - AUTO UPDATER VIA GITHUB
echo ======================================================
echo.
echo Folder Source Path terdeteksi:
echo %~dp0
echo.
echo [1/3] Mengunduh versi terbaru dari GitHub...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$url = 'https://github.com/MYPo008/coretax-bulk-downloader/releases/latest/download/coretax-bulk-downloader.zip';" ^
  "$zip = Join-Path $env:TEMP 'coretax_update.zip';" ^
  "Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing;" ^
  "Write-Host '[2/3] Mengekstrak dan menimpa file di Source Path...';" ^
  "Expand-Archive -Path $zip -DestinationPath '%~dp0' -Force;" ^
  "Remove-Item $zip -Force"

echo.
echo [3/3] Selesai! Silakan klik tombol Reload di chrome://extensions
echo       atau tutup & buka kembali Side Panel Chrome Anda.
pause