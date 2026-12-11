# Coretax Bulk Downloader v2.2.3

Chrome Extension All-in-One untuk 8 modul Coretax DJP (**Faktur Pajak Masukan/Keluaran, BPPU, BP21, BP26, BP A1, BP A2, dan SPT**) dengan fitur **Download Per Masa**, **Auto-Split 100 PDF/ZIP**, **Checkpoint Resume**, **Error Logger**, **Hybrid Zoom Side Panel**, dan **Auto-Update GitHub**.

**Developer:** Miko Yakob Pontoh (https://www.facebook.com/mikoyakobpontoh)

## Pembaruan v2.2.3 (2026-12-11)
- **Hybrid Zoom Side Panel:** Side Panel otomatis mengikuti zoom tab browser aktif (`75%`–`130%`), dilengkapi kontrol cepat **`−` / `Auto • Fix` / `+`** di header (tersimpan otomatis) serta pintasan **`Ctrl + Scroll`** dan **`Ctrl + +/-/0`**.
- **Layout Viewport Presisi:** Seluruh tampilan Side Panel dibungkus kontainer viewport agar footer, area daftar dokumen, Modal Error, dan Modal About Us tetap proporsional di semua tingkat zoom.

## Pembaruan Sebelumnya (v2.2.2)
- **Side Panel Tetap Terbuka:** Side Panel selalu diaktifkan (`enabled: true`) pada halaman web apa pun.
- **Modal Error Overlay (Akses Ditolak):** Mengunci seluruh tombol & input area kerja (`inert` + `disabled`) saat di luar `https://coretaxdjp.pajak.go.id/` dengan tombol pintas **Buka Coretax DJP Sekarang**.
- **Footer & Auto-Update Tetap Aktif:** Area footer (`v2.2.3`, `↻ Cek Update`, `About Us`) serta banner Auto-Update berada di luar overlay.

## Cara Auto-Update
1. **Langsung dari Side Panel:** Klik tombol `↻ Cek Update` pada footer → klik **Update ke Folder** → pilih folder ekstensi Anda → ekstensi otomatis diperbarui dan di-reload.
2. **Via Windows Batch (1-Klik):** Jalankan file `UPDATE_ADDON.bat` di folder ekstensi, lalu klik **Reload** di `chrome://extensions`.
