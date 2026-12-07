# AI-GEN

Aplikasi chat Gemini dengan frontend statis dan server Node.js.

## Menjalankan lokal

1. Salin `.env.example` menjadi `.env` dan isi key yang diperlukan.
2. Ikuti [panduan setup lokal, Google OAuth, dan Apps Script](./documentation/SETUP.md).
3. Jalankan `npm install`, lalu `npm start`.
4. Buka `http://localhost:3000`.

Landing berada di `/`, login/register di `/login`, chat di `/dashboard`, dan dashboard pengelola di `/admin`. Teks landing terpusat di `site-config.js`; sesi dan user dikelola lewat Google Apps Script ke spreadsheet.

## Autentikasi dan database

Google OAuth ID token diverifikasi di server terhadap signature, audience, issuer, nonce, masa berlaku, serta status email terverifikasi. Login/register email memakai bcrypt. Akun admin awal wajib mengganti kata sandi `123456` sebelum publikasi.

Browser tidak pernah menerima secret Google atau Apps Script. Sesi server-side menggunakan token acak, hanya hash token disimpan di spreadsheet, dan browser menerima cookie HttpOnly. Detail setup spreadsheet, Google Cloud, dan Vercel ada di [`documentation/SETUP.md`](./documentation/SETUP.md).

**Catatan production:** Google Sheets/Apps Script memiliki batas kuota dan bukan database transaksi untuk skala besar. Upload `public/uploads/` hanya persisten di komputer lokal, bukan di Vercel; migrasikan ke object storage sebelum mengaktifkan upload di production.

Riwayat chat tetap tersimpan di browser dan dipisahkan per akun. Jangan commit `.env` atau kredensial.
