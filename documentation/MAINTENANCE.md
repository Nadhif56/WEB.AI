# Maintenance Log

## Backlog Fitur
- [ ] Salin `code.gs` dan `setup.gs` ke Apps Script, atur Script Properties, dan uji alur akun/CRUD secara live.
- [ ] Migrasikan media upload ke object storage sebelum deploy production di Vercel.
- [ ] Setelah pengguna mengonfirmasi, mulai panduan deploy Vercel dan checklist QA production.

## Bug Diketahui
- [ ] Upload ke `public/uploads/` hanya penyimpanan lokal; file tidak persisten pada Vercel (batasan hosting yang sudah diketahui).
- [ ] Integrasi Google Sheets/OAuth belum diuji live karena Apps Script dan kredensial belum dikonfigurasi.
- [ ] Apps Script dapat dijangkau, tetapi respons terakhir adalah `unauthorized`; samakan secret lokal dengan Script Properties dan deploy versi baru.

## Riwayat Perubahan
- 2026-12-06 - Step 2 dimulai; mempertahankan Node.js/HTML yang ada dan memakai Apps Script sebagai satu-satunya jalur browser-ke-Spreadsheet.
- 2026-12-06 - Login/register, callback OAuth, sesi server-side, dashboard admin, CRUD berita, serta fallback berita landing diimplementasikan; validasi lokal lulus.
- 2026-12-06 - Hash admin bootstrap diperbaiki dan proteksi admin terakhir dipindahkan juga ke Apps Script agar tetap berlaku pada perubahan bersamaan.
- 2026-12-06 - Pengguna mengonfirmasi implementasi Step 2; Step 3 dilewati karena AI-GEN tidak membutuhkan pemesanan/booking.
