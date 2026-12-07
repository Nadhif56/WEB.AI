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
  - [ ] Salin file Apps Script, atur Script Properties, jalankan `initTables()`, dan uji alur end-to-end dengan akun Google pemilik
  - [ ] Samakan `APPS_SCRIPT_SECRET` di `.env` dan Script Properties Apps Script, lalu buat deployment baru
  - [x] Implementasi dikonfirmasi pengguna untuk lanjut; setup live tetap pending
- [x] STEP 3 - Pemesanan (dilewati; AI-GEN adalah produk percakapan AI tanpa jual beli atau booking)
- [ ] STEP 4 - Deploy & maintenance (belum dimulai)
  - [ ] Migrasi media ke object storage sebelum mengaktifkan upload di Vercel
  - [ ] Deploy dan uji seluruh alur production

## Catatan & Keputusan
- Aplikasi memakai HTML/CSS/JavaScript vanilla dan Node.js; stack lama dipertahankan.
- Browser hanya memanggil server Node.js; Apps Script dan Spreadsheet tidak diakses langsung dari browser.
- Google OAuth memvalidasi signature, audience, issuer, nonce, masa berlaku, serta email terverifikasi di server.
- Sesi menggunakan token acak dengan hash di Spreadsheet dan cookie `HttpOnly`, `SameSite=Lax`, serta `Secure` ketika production.
- Akun awal `admin@gmail.com` memiliki kata sandi sementara `123456`; **wajib diganti sebelum publikasi**.
- `.env` lokal memiliki key database PostgreSQL lama yang tidak lagi dipakai oleh kode; tidak diubah agar nilai konfigurasi pemilik tidak dihapus tanpa izin.
- Apps Script memiliki kuota dan Spreadsheet tidak ditujukan untuk transaksi/beban besar; lihat [SETUP.md](./SETUP.md).
- Upload folder `public/uploads/` hanya untuk lokal. Vercel tidak menyimpan file yang ditulis fungsi saat runtime.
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
- Pemeriksaan 2026-12-07: format OAuth, redirect callback, dan URL Apps Script valid. Inisiasi `/auth/google` menghasilkan redirect Google yang sah. Endpoint Apps Script dapat dijangkau, tetapi mengembalikan `unauthorized`; secret lokal dan/atau Script Properties belum cocok atau deployment belum diperbarui.
- Pemeriksaan 2026-12-07: halaman pemilih akun Google merupakan layar Google umum, bukan data akun lama dari aplikasi. Nama aplikasi “Abook Store” berasal dari Branding/Consent Screen OAuth pada project Google Cloud yang memiliki Client ID saat ini; ubah **Google Auth Platform → Branding → App name** menjadi AI-GEN agar nama tersebut tidak muncul.
- `/api/news` saat ini memberi `503` yang diharapkan karena URL/secret Apps Script belum dikonfigurasi; Google OAuth, akun bootstrap, CRUD Spreadsheet, dan upload sungguhan belum bisa diuji end-to-end sebelum setup pemilik.
