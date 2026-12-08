# Maintenance Log

## Backlog Fitur
- [ ] Salin `code.gs` dan `setup.gs` ke Apps Script, atur Script Properties, dan uji alur akun/CRUD secara live.
- [x] Migrasikan upload avatar dan thumbnail ke Vercel Blob untuk hosting production.
- [ ] Setelah pengguna mengonfirmasi, mulai panduan deploy Vercel dan checklist QA production.
- [x] Fitur akun dan redeem: menu profil, avatar inisial/upload, paket 30 hari, redeem sekali pakai, panel admin, otorisasi fitur di server, dan skema Apps Script idempoten sudah diimplementasikan.
- [ ] Salin Apps Script terbaru ke editor, jalankan `initTables()`, deploy versi baru, lalu uji klaim dan dashboard redeem secara live.

## Bug Diketahui
- [ ] Vercel Blob harus dibuat/ditautkan ke project dan `BLOB_READ_WRITE_TOKEN` diset sebelum upload production dapat diuji.
- [x] `/dashboard` menghasilkan `File not found` setelah login karena `index.html` tidak masuk allowlist file statis server. Diperbaiki dengan menambahkan halaman chat ke allowlist yang hanya dilayani setelah pemeriksaan sesi; diuji dengan sesi sementara dan halaman mengembalikan HTML chat `200`.
- [ ] Login OAuth sampai callback, register/login email, dan CRUD penuh masih perlu dites lokal.
- [x] Apps Script memvalidasi secret, `initTables()` selesai, roles terbaca dan `/api/news` memberi `200`.
- [ ] Secret Apps Script terlihat pada screenshot konfigurasi; rotasikan setelah uji, lalu samakan nilai baru pada `.env` dan Script Properties.

## Riwayat Perubahan
- 2026-12-06 - Step 2 dimulai; mempertahankan Node.js/HTML yang ada dan memakai Apps Script sebagai satu-satunya jalur browser-ke-Spreadsheet.
- 2026-12-06 - Login/register, callback OAuth, sesi server-side, dashboard admin, CRUD berita, serta fallback berita landing diimplementasikan; validasi lokal lulus.
- 2026-12-06 - Hash admin bootstrap diperbaiki dan proteksi admin terakhir dipindahkan juga ke Apps Script agar tetap berlaku pada perubahan bersamaan.
- 2026-12-06 - Pengguna mengonfirmasi implementasi Step 2; Step 3 dilewati karena AI-GEN tidak membutuhkan pemesanan/booking.
- 2026-12-07 - Memperbaiki halaman `/dashboard` yang menolak file chat dari allowlist server walau sesi sudah sah.
- 2026-12-07 - Mencatat rencana fitur profil, langganan 30 hari, redeem, dan admin; implementasi menunggu konfirmasi nomor WhatsApp pemesanan dan aturan klaim ulang.
- 2026-12-08 - Menambahkan menu profil/avatar, upload lokal dan Vercel Blob, paket 30 hari, redeem sekali pakai dengan `LockService`, panel admin kode, dan pemeriksaan entitlement di API. Implementasi menunggu pembaruan deployment Apps Script serta uji end-to-end.
