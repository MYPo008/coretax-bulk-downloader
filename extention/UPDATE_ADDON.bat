@echo off
chcp 65001 >nul
title Auto-Updater Coretax Bulk Downloader (MYPo008)
echo ============================================================
echo   CORETAX BULK DOWNLOADER - AUTO UPDATER VIA GITHUB
echo   Repo: https://github.com/MYPo008/coretax-bulk-downloader
echo ============================================================
echo.
set "TARGET_DIR=%~dp0"
echo Folder Source Path terdeteksi:
echo %TARGET_DIR%
echo.
echo [1/3] Mengunduh versi terbaru dari GitHub Releases...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference = 'SilentlyContinue'; $url = 'https://github.com/MYPo008/coretax-bulk-downloader/releases/latest/download/coretax-bulk-downloader.zip'; $zip = Join-Path $env:TEMP 'coretax_bulk_update.zip'; try { Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing; Write-Host '[2/3] Mengekstrak dan menimpa file di Source Path...'; Expand-Archive -Path $zip -DestinationPath $env:TARGET_DIR -Force; Remove-Item $zip -Force; Write-Host '[3/3] BERHASIL! Semua file di folder ini telah diperbarui.' -ForegroundColor Green } catch { Write-Host ('GAGAL: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }"
echo.
echo Silakan klik tombol Reload di chrome://extensions (atau tutup ^& buka ulang Side Panel).
echo.
pause
