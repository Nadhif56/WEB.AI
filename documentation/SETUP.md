# Setup AI-GEN: autentikasi dan Google Spreadsheet

Browser hanya berkomunikasi dengan server AI-GEN. Server yang memegang rahasia lalu berbicara dengan Apps Script; dengan begitu kunci spreadsheet tidak pernah dikirim ke browser.

**Runtime:** Node.js 20 atau lebih baru (diperlukan oleh Vercel Blob SDK 2.4.0).

## 1. Siapkan Apps Script

1. Buat Google Spreadsheet kosong.
2. Dari spreadsheet, pilih **Extensions > Apps Script**.
3. Buka `code.gs` di folder proyek ini, salin seluruh isinya ke editor Apps Script. Tambahkan file script baru bernama `setup.gs`, lalu salin isi file lokal tersebut juga. Nama file lokal ini sengaja masuk `.gitignore`; jangan menghapus salinan lokal.
4. Di Apps Script, buka **Project Settings > Script Properties > Add script property** dan isi:
   - `SPREADSHEET_ID`: ID di antara `/d/` dan `/edit` pada alamat spreadsheet.
   - `APPS_SCRIPT_SECRET`: secret acak minimal 32 karakter. Buat dengan `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` lalu simpan rahasia tersebut. Jangan kirim melalui chat atau masukkan ke GitHub.
5. Pilih fungsi `initTables` di editor, lalu **Run** dan berikan izin yang diminta. Fungsi ini membuat sheet `Roles`, `Users`, `News`, `Sessions`, `Subscriptions`, dan `RedeemCodes`; menjalankannya lagi tidak menghapus data dan akan menambahkan 30 kode awal satu kali.
6. Deploy melalui **Deploy > New deployment > Web app**. Pilih **Execute as: Me** dan **Who has access: Anyone**, lalu salin URL Web App yang berakhir dengan `/exec`.

Web App perlu dapat menerima permintaan dari server tanpa login Google. Keamanannya bergantung pada secret panjang di Script Properties dan server; jangan pernah menaruh secret itu di kode browser atau membagikan URL beserta secret.

## 2. Atur server lokal

Salin `.env.example` menjadi `.env`, lalu isi:

- `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` dari OAuth client bertipe **Web application**.
- `REDIRECT_URI=http://localhost:3000/auth/google/callback`.
- `SESSION_SECRET` dengan nilai acak minimal 32 byte; perintah Node di atas dapat digunakan.
- `APPS_SCRIPT_URL` dengan URL Web App `/exec`.
- `APPS_SCRIPT_SECRET` dengan nilai yang sama persis seperti Script Property.
- `GEMINI_API_KEY` untuk fitur chat AI.
- `BLOB_READ_WRITE_TOKEN` untuk upload foto profil/thumbnail ke Vercel Blob. Di lokal, kosongkan agar file disimpan di `public/uploads/`.

### OAuth Google

Di [Google Cloud Console](https://console.cloud.google.com/), pilih project, buka **Google Auth Platform**, lengkapi branding dan audience, lalu buat **Clients > Create client > Web application**. Tambahkan:

- Authorized JavaScript origin: `http://localhost:3000`
- Authorized redirect URI: `http://localhost:3000/auth/google/callback`

Untuk produksi, tambahkan origin dan callback dengan domain HTTPS yang benar, misalnya `https://domain-anda.vercel.app` dan `https://domain-anda.vercel.app/auth/google/callback`. Nilai `REDIRECT_URI` harus sama persis dengan callback yang terdaftar.

Jalankan `npm install`, lalu `npm start`, dan buka `http://localhost:3000`. Coba daftar/login, masuk ke `/dashboard`, serta `/admin` memakai akun yang sesuai.

## 3. Akun administrator awal

`initTables()` membuat `admin@gmail.com` dengan kata sandi awal `123456`; yang disimpan di sheet adalah hash bcrypt, bukan kata sandi. Akun tersebut diwajibkan mengganti kata sandi setelah login. **Ganti kata sandi awal sebelum website dipublikasikan.** Kata sandi baru minimal 12 karakter.

## 4. Deploy ke Vercel

1. Pastikan seluruh kode (kecuali file `.gs` yang memang diabaikan) sudah berada di repository.
2. Import repository melalui Vercel, lalu masukkan environment variables berikut pada project Vercel:
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` dan `GEMINI_IMAGE_MODEL` (boleh gunakan nilai dari `.env.example`)
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `REDIRECT_URI` dengan URL callback production
   - `SESSION_SECRET` yang berbeda dari secret lokal
   - `APPS_SCRIPT_URL`, `APPS_SCRIPT_SECRET`
   - `BLOB_READ_WRITE_TOKEN` dari Blob Store yang terhubung ke project Vercel
3. Pastikan callback production terdaftar di Google Cloud dan Apps Script sudah di-deploy sebagai Web App.
4. Deploy ulang setelah environment variables disimpan. Uji login Google, daftar/login email, logout, akses `/admin`, dan chat.

Jika kode `code.gs` atau `setup.gs` berubah, salin perubahannya ke editor Apps Script, lalu pilih **Deploy > Manage deployments > Edit > New version > Deploy**.

## Profil, paket, dan kode redeem

- Paket Gratis memakai model Flash-Lite yang tersedia; Basic memakai Flash/Lite; Pro membuka model Flash/Pro non-Lite, mode coding, dan pembuatan gambar; Ultra membuka semua model. Kontrol paket diperiksa lagi oleh server, bukan hanya disembunyikan di UI.
- Kode Basic/Pro/Ultra awal tersedia di sheet `RedeemCodes`. Klaim kode dilakukan di bawah `LockService`; kode yang dipakai menjadi `used` dan tidak dapat diklaim ulang. Setiap klaim memberi 30 hari, ditambahkan setelah masa aktif sebelumnya bila masih berjalan.
- Pengguna memesan paket lewat email `dragonstrong666@gmail.com`; admin dapat membuat, melihat, dan menghapus kode di `/admin` → **Redeem**.
- Perubahan `code.gs` dan `setup.gs` wajib disalin ke Apps Script, `initTables()` dijalankan kembali, lalu deployment Web App diperbarui ke versi baru sebelum fitur paket/redeem diuji.

## Batasan dan keamanan operasional

- Google Spreadsheet cocok untuk aplikasi tahap awal, tetapi bukan database transaksional untuk beban besar. Apps Script juga memiliki kuota dan latensi; pantau pemakaian dan pindah ke database terkelola jika trafik meningkat.
- Upload avatar maksimal 2 MB; thumbnail berita maksimal 3 MB agar payload upload tetap sesuai batas request Vercel. Lokal memakai `public/uploads/`, sedangkan Vercel memakai Vercel Blob dan membutuhkan `BLOB_READ_WRITE_TOKEN`.
- Session disimpan sebagai hash token pada sheet; browser hanya menerima cookie `HttpOnly`, `SameSite=Lax`, dan `Secure` ketika production.
- Jangan commit `.env`, secret Apps Script, atau kredensial Google. Gunakan Vercel Environment Variables untuk production.
