# Coretax Bulk Downloader v3.0.0

Chrome Extension All-in-One untuk 8 modul Coretax DJP (**Faktur Pajak Masukan/Keluaran, BPPU, BP21, BP26, BP A1, BP A2, dan SPT**) dengan fitur **Dual Animated Progress Bar (Layar Utama + Sidebar)**, **Download Per Masa**, **Auto-Split 100 PDF/ZIP**, **Checkpoint Resume**, **Error Logger**, **Hybrid Zoom Side Panel**, **Notifikasi Suara (Chime + TTS)**, dan **Auto-Update GitHub**.

**Developer:** Miko Yakob Pontoh (https://www.facebook.com/mikoyakobpontoh)

## Pembaruan v3.0.0 (2026-12-14)
- **Animasi Progress Bar Proses Download (`i / n`) di Layar Utama & Sidebar:**
  - **Layar Utama Coretax (Floating Overlay):** Bar progres melayang di pojok kanan bawah dengan animasi *striped + shimmer*, counter `i/n`, persentase, dokumen aktif (`Nomor • Nama WP`), badge `✓ Berhasil` / `✕ Gagal`, tombol **Stop** langsung, tombol **`−`** untuk memperkecil menjadi pil mini, dan tombol **`×`** untuk menyembunyikan. Tetap terpantau jelas walaupun Sidebar ditutup.
  - **Sidebar (Side Panel Progress Card):** Kartu progres beranimasi di area bawah Sidebar dengan warna adaptif per mode (**Hijau** untuk ZIP, **Merah/Coral** untuk PDF, **Teal** untuk Download 1 Masa, **Amber** untuk Cool-down / Dihentikan), estimasi sisa waktu (**ETA**), serta **auto-scroll** daftar dokumen ke item yang sedang diproses.
  - **Sinkronisasi Real-Time:** Progres langsung diperbarui saat tiap dokumen mulai diproses dan otomatis tersinkron kembali jika Sidebar ditutup lalu dibuka lagi di tengah antrean download.

## Pembaruan Sebelumnya
- **v2.2.4:** Notifikasi sukses + suara Chime & TTS Bahasa Indonesia (`🔊`/`🔇`), prefix Nama WP Lawan Transaksi pada file PDF, serta stempel `[YYYY-MM-DD_HH-mm-ss]` pada seluruh file `.zip`.
- **v2.2.3:** Kontrol Hybrid Zoom Side Panel (`Auto`/`Fix` 75%–130%, `Ctrl + Scroll`, `Ctrl + +/-/0`) dengan layout viewport presisi.
- **v2.2.2:** Side Panel selalu aktif (`enabled: true`), Modal Error Overlay (`Akses Ditolak` dengan `inert` + `disabled`), serta Footer & Banner Auto-Update tetap aktif di luar overlay.

## Cara Auto-Update
1. **Langsung dari Side Panel:** Klik tombol `↻ Cek Update` pada footer → klik **Update ke Folder** → pilih folder ekstensi Anda → ekstensi otomatis diperbarui dan di-reload.
2. **Via Windows Batch (1-Klik):** Jalankan file `UPDATE_ADDON.bat` di folder ekstensi, lalu klik **Reload** di `chrome://extensions`.
