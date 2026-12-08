# Progres Proyek - AI-GEN

Terakhir diperbarui: 2026-12-06
Posisi saat ini: **Gerbang konfirmasi sebelum Step 4 - Deploy & maintenance**

## Ringkasan Produk
- Nama: AI-GEN
- Bidang: Produk web untuk memulai percakapan dengan AI.
- Deskripsi: Website untuk memulai percakapan dengan AI.
- Logo: Belum ada; memakai wordmark dan simbol geometris buatan proyek.
- Lokasi fisik/Google Maps: Tidak berlaku untuk produk digital.
- Arah desain: Editorial modern dengan latar terang hangat, teks charcoal, dan aksen hijau-teal.

## Checklist
- [x] Inisiasi (data usaha & desain terkumpul)
- [x] STEP 1 - Landing page
  - [x] Hero
  - [x] About
  - [x] Service / fitur produk
  - [x] Berita/Post (konten contoh; siap memakai berita published dari Spreadsheet)
  - [x] Contact / CTA (tanpa Google Maps karena produk digital)
  - [x] Responsif & aksesibilitas dicek
  - [x] Dikonfirmasi pengguna
- [x] STEP 2 - User management & dashboard (implementasi diterima; integrasi live masih menunggu setup)
  - [x] Apps Script (`code.gs`, `setup.gs`) + fungsi inisiasi idempoten
  - [x] Login Google, login email, dan register
  - [x] Role admin/user dan pembatasan akses di server
  - [x] Dashboard admin: manajemen user, role, dan CRUD berita
  - [x] Upload lokal tervalidasi melalui modul `storage.js`
  - [x] Tes unit, syntax, smoke route lokal, dan tampilan login
  - [x] Script Properties Apps Script tervalidasi dan `initTables()` selesai dijalankan
  - [x] Koneksi roles dan berita lokal terhubung; endpoint `/api/news` memberi `200`
  - [ ] Uji alur Google OAuth sampai callback dengan akun penguji pemilik
  - [ ] Uji register/login email, ganti kata sandi admin bootstrap, dan CRUD penuh
  - [x] Implementasi dikonfirmasi pengguna untuk lanjut; setup live tetap pending
- [x] STEP 3 - Pemesanan (dilewati; AI-GEN adalah produk percakapan AI tanpa jual beli atau booking)
- [x] Fitur akun & paket
  - [x] Menu profil menggantikan kartu instruksi; avatar inisial atau unggah JPG/PNG/WebP
  - [x] Paket Gratis/Basic/Pro/Ultra, expiry 30 hari, dan perpanjangan masa aktif
  - [x] Kode sekali pakai, 30 kode bawaan, dan panel kelola kode di Admin
  - [x] Pembatasan model, mode coding, dan gambar di server
  - [x] Adapter upload lokal dan Vercel Blob
  - [ ] Salin/deploy Apps Script terbaru, jalankan `initTables()`, dan uji redeem live
- [ ] STEP 4 - Deploy & maintenance (belum dimulai)
  - [ ] Migrasi media ke object storage sebelum mengaktifkan upload di Vercel
  - [ ] Deploy dan uji seluruh alur production

## Catatan & Keputusan
- Aplikasi memakai HTML/CSS/JavaScript vanilla dan Node.js; stack lama dipertahankan.
- Runtime Node.js minimal 20 untuk memakai Vercel Blob SDK 2.4.0 yang lolos audit dependency.
- Browser hanya memanggil server Node.js; Apps Script dan Spreadsheet tidak diakses langsung dari browser.
- Google OAuth memvalidasi signature, audience, issuer, nonce, masa berlaku, serta email terverifikasi di server.
- Sesi menggunakan token acak dengan hash di Spreadsheet dan cookie `HttpOnly`, `SameSite=Lax`, serta `Secure` ketika production.
- Akun awal `admin@gmail.com` memiliki kata sandi sementara `123456`; **wajib diganti sebelum publikasi**.
- `.env` lokal memiliki key database PostgreSQL lama yang tidak lagi dipakai oleh kode; tidak diubah agar nilai konfigurasi pemilik tidak dihapus tanpa izin.
- Apps Script memiliki kuota dan Spreadsheet tidak ditujukan untuk transaksi/beban besar; lihat [SETUP.md](./SETUP.md).
- Upload lokal menggunakan `public/uploads/`; Vercel memakai Vercel Blob dengan `BLOB_READ_WRITE_TOKEN`. Avatar dibatasi 2 MB dan thumbnail berita 3 MB.
- Artikel dan ilustrasi awal adalah konten contoh, bukan testimoni atau berita aktual. Jika Apps Script belum tersedia, landing menampilkan catatan bahwa berita database belum tersedia.
- File `code.gs` dan `setup.gs` sengaja dikecualikan Git; salin ke project Apps Script secara manual sesuai panduan.
- Step 3 dilewati karena alur pemesanan/booking tidak relevan untuk produk AI-GEN.

## Gambar Contoh Lokal
Semua SVG berikut adalah ilustrasi vektor lokal buatan proyek, dapat diganti dengan aset merek sendiri:
- `public/images/hero-chat.svg` - visual utama; rasio ideal 4:3, minimal 1200 x 900 px.
- `public/images/ideas.svg` - kartu artikel; rasio ideal 8:5, minimal 1200 x 750 px.
- `public/images/writing.svg` - kartu artikel; rasio ideal 8:5, minimal 1200 x 750 px.
- `public/images/coding.svg` - kartu artikel; rasio ideal 8:5, minimal 1200 x 750 px.
- `public/images/favicon.svg` - ikon tab browser; format SVG persegi.

## Cara Menjalankan
- Salin `.env.example` menjadi `.env`; isi key sesuai [SETUP.md](./SETUP.md).
- Jalankan `npm install`, lalu `npm start`.
- Buka `http://localhost:3000`; landing `/`, login/register `/login`, chat `/dashboard`, admin `/admin`.

## QA Step 2
- `npm test`: 5 tes lulus.
- Syntax check JavaScript dan Apps Script lolos; `git diff --check` bersih.
- Rute lokal: landing/login `200`, dashboard/admin tanpa sesi diarahkan ke login, `/api/auth/me` dan API admin menolak tanpa sesi, mutasi tanpa Origin ditolak.
- Browser: login/register berpindah tab dengan benar; tidak ada horizontal overflow pada 375, 768, atau 1280 px.
- Pemeriksaan 2026-12-07: format OAuth, redirect callback, dan URL Apps Script valid. Inisiasi `/auth/google` menghasilkan redirect Google yang sah. Pada uji awal Apps Script mengembalikan `unauthorized`; setelah Script Properties diperbaiki dan `initTables()` dijalankan, Apps Script merespons normal.
- Pemeriksaan 2026-12-07: halaman pemilih akun Google merupakan layar Google umum, bukan data akun lama dari aplikasi. Nama aplikasi “Abook Store” berasal dari Branding/Consent Screen OAuth pada project Google Cloud yang memiliki Client ID saat ini; ubah **Google Auth Platform → Branding → App name** menjadi AI-GEN agar nama tersebut tidak muncul.
- Uji ulang lokal 2026-12-07 setelah `initTables()`: roles mengembalikan dua role bawaan (`admin`, `user`); `/`, `/login`, dan `/api/news` memberi `200` (belum ada berita published); `/api/auth/me` memberi `401` tanpa sesi; `/admin` dan `/dashboard` mengarahkan sesi anonim ke login.
- Perubahan paket/redeem telah dibuat di kode lokal, tetapi belum diuji live sampai file Apps Script terbaru disalin dan dideploy. Hak paket: Gratis Flash-Lite, Basic Flash/Lite, Pro Flash/Pro non-Lite + coding/gambar, Ultra semua model.
- Perbaikan dashboard 2026-12-07: halaman chat sebelumnya `File not found` setelah login karena `index.html` tertinggal dari allowlist server. Ditambahkan dengan tetap mempertahankan pemeriksaan sesi; tes sesi sementara menerima HTML chat dengan status `200`, lalu akun tes dibersihkan.
- `/auth/google` memberi redirect `302` ke Google dengan callback localhost yang benar. Pertukaran token/callback Google, register/login pengguna, CRUD penuh, dan upload belum diuji end-to-end.
