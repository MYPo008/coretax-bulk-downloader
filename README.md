# Coretax Bulk Downloader v2.2.2

Chrome Extension All-in-One untuk 8 modul Coretax DJP (**Faktur Pajak Masukan/Keluaran, BPPU, BP21, BP26, BP A1, BP A2, dan SPT**) dengan fitur **Download Per Masa**, **Auto-Split 100 PDF/ZIP**, **Checkpoint Resume**, **Error Logger**, dan **Auto-Update GitHub**.

**Developer:** Miko Yakob Pontoh (https://www.facebook.com/mikoyakobpontoh)

## Pembaruan v2.2.2 (2026-12-11)
- **Side Panel Tetap Terbuka:** Side Panel kini selalu diaktifkan (`enabled: true`) sehingga dapat dibuka di halaman web apa pun.
- **Modal Error Overlay (Akses Ditolak):** Saat pengguna berada di luar `https://coretaxdjp.pajak.go.id/`, muncul Modal Error berlatar buram tepat di atas area kerja (dengan atribut `inert` + `disabled` pada seluruh tombol dan input di belakangnya) beserta tombol pintas **Buka Coretax DJP Sekarang**.
- **Footer & Auto-Update Tetap Aktif:** Area footer (`v2.2.2`, `↻ Cek Update`, dan `About Us`) serta banner Auto-Update GitHub berada di luar overlay sehingga tetap dapat diakses kapan saja.

## Cara Auto-Update
1. **Langsung dari Side Panel:** Klik tombol `↻ Cek Update` pada footer → klik **Update ke Folder** → pilih folder ekstensi Anda → ekstensi otomatis diperbarui dan di-reload.
2. **Via Windows Batch (1-Klik):** Jalankan file `UPDATE_ADDON.bat` di folder ekstensi, lalu klik **Reload** di `chrome://extensions`.
