# Coretax Bulk Downloader v2.2.4

Chrome Extension All-in-One untuk 8 modul Coretax DJP (**Faktur Pajak Masukan/Keluaran, BPPU, BP21, BP26, BP A1, BP A2, dan SPT**) dengan fitur **Download Per Masa**, **Auto-Split 100 PDF/ZIP**, **Checkpoint Resume**, **Error Logger**, **Hybrid Zoom Side Panel**, **Notifikasi Suara (Chime + TTS)**, dan **Auto-Update GitHub**.

**Developer:** Miko Yakob Pontoh (https://www.facebook.com/mikoyakobpontoh)

## Pembaruan v2.2.4 (2026-12-11)
- **Notifikasi & Suara Selesai Download:** Menampilkan banner sukses + bunyi Chime & suara TTS Bahasa Indonesia (**"Download Massal PDF Sukses!"** untuk PDF individu, **"Download Massal ZIP Sukses!"** untuk ZIP/Per Masa), dilengkapi tombol toggle mute **`🔊` / `🔇`** di footer (tersimpan otomatis).
- **Prefix Nama WP Lawan Transaksi pada PDF:** File PDF asli (baik Download Massal PDF individu maupun PDF di dalam ZIP) otomatis diberi prefix `Nama_WP_[nama_file_original_CoreTax].pdf` berdasarkan Nama WP/Lawan Transaksi di tiap baris tabel.
- **Stempel Tanggal & Jam pada File ZIP:** Seluruh file `.zip` kini mencantumkan `[YYYY-MM-DD_HH-mm-ss]` sebelum `.zip` (contoh: `Coretax_Faktur_Pajak_Masukan_2026-12-11_14-35-08.zip`).

## Pembaruan Sebelumnya
- **v2.2.3:** Kontrol Hybrid Zoom Side Panel (`Auto`/`Fix` 75%–130%, `Ctrl + Scroll`, `Ctrl + +/-/0`) dengan layout viewport presisi.
- **v2.2.2:** Side Panel selalu aktif (`enabled: true`), Modal Error Overlay (`Akses Ditolak` dengan `inert` + `disabled`), serta Footer & Banner Auto-Update tetap aktif di luar overlay.

## Cara Auto-Update
1. **Langsung dari Side Panel:** Klik tombol `↻ Cek Update` pada footer → klik **Update ke Folder** → pilih folder ekstensi Anda → ekstensi otomatis diperbarui dan di-reload.
2. **Via Windows Batch (1-Klik):** Jalankan file `UPDATE_ADDON.bat` di folder ekstensi, lalu klik **Reload** di `chrome://extensions`.
