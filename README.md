# AI-GEN

Aplikasi chat Gemini dengan frontend statis dan server Node.js.

## Konfigurasi lokal

1. Salin `.env.example` menjadi `.env`.
2. Isi environment variable Gemini dan autentikasi seperti dijelaskan di bagian berikut.
3. Siapkan PostgreSQL, lalu jalankan `psql "$DATABASE_URL" -f schema.sql` (di PowerShell, gunakan `psql $env:DATABASE_URL -f schema.sql`).
4. Jalankan `npm install`, lalu `npm start`.
5. Buka `http://localhost:3000`; aplikasi akan mengarahkan ke halaman login.

## Login dengan Google

1. Di [Google Cloud Console](https://console.cloud.google.com/), pilih atau buat project.
2. Buka **Google Auth Platform**. Konfigurasikan **Branding** dan **Audience** untuk aplikasi Anda; tambahkan akun penguji bila status aplikasi masih *Testing*.
3. Buat OAuth client pada **Clients → Create client → Web application**.
4. Tambahkan origin lokal `http://localhost:3000` pada **Authorized JavaScript origins**.
5. Tambahkan redirect URI persis `http://localhost:3000/auth/google/callback` pada **Authorized redirect URIs**. Untuk production, tambahkan `https://DOMAIN-ANDA/auth/google/callback` dan gunakan URI yang sama persis pada environment production.
6. Salin client ID dan client secret ke `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET`. Set `REDIRECT_URI` sesuai origin yang sedang dijalankan.
7. Isi `DATABASE_URL` dengan connection string PostgreSQL dan jalankan `schema.sql`. Buat `SESSION_SECRET` acak minimal 32 byte; misalnya `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.

Callback memverifikasi ID token Google di server, termasuk audience/issuer/expiry, dan hanya menerima email terverifikasi. Akun database dengan email yang sama akan ditautkan hanya jika Google memverifikasi email tersebut; akun `status = 'blocked'` ditolak. Tidak ada proses login email/password pada aplikasi ini, tetapi kolom `password_hash` tersedia untuk integrasi berikutnya.

Sesi berupa token acak opaque yang hash-nya disimpan di PostgreSQL, bukan JWT. Cookie sesi `HttpOnly`, `SameSite=Lax`, dan `Secure` di production. Karena sesi disimpan di PostgreSQL, konfigurasi database yang sama diperlukan pada semua instance deployment. Keluar akan menghapus sesi di server dan cookie browser.

Riwayat chat aplikasi ini tetap disimpan di browser (bukan database) dan kunci `localStorage` dipisahkan berdasarkan ID akun.

### Environment variable autentikasi

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: kredensial OAuth Web dari Google.
- `REDIRECT_URI`: URI callback yang harus identik dengan konfigurasi Google.
- `SESSION_SECRET`: secret HMAC untuk mengikat `state` OAuth ke browser.
- `DATABASE_URL`: koneksi PostgreSQL yang dipakai untuk tabel `users` dan `sessions`.

Untuk production, isi environment variable pada platform hosting (termasuk `DATABASE_URL`) dan jalankan migrasi `schema.sql` pada database sebelum deploy. Jangan commit `.env` atau secret.

### Error login

Halaman login menampilkan pesan yang sesuai ketika pengguna membatalkan consent (`cancelled`), state salah/kedaluwarsa (`csrf`), akun diblokir (`account_blocked`), akun bentrok (`account_conflict`), atau konfigurasi layanan belum siap (`service_unavailable` / `not_configured`). Sesi kedaluwarsa mengarahkan pengguna kembali ke login. API dashboard dan Gemini memerlukan sesi aktif serta menolak request mutasi lintas-origin.

## Deploy ke Vercel

1. Import repository GitHub ke Vercel.
2. Pada **Settings -> Environment Variables**, tambahkan:
   - `GEMINI_API_KEY=<API key Gemini yang aktif>`
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
   - Opsional: `GEMINI_IMAGE_MODEL=gemini-3.1-flash-lite-image`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `REDIRECT_URI` (URI production)
   - `SESSION_SECRET` dan `DATABASE_URL`
3. Deploy ulang setelah environment variable ditambahkan.
4. Jalankan `schema.sql` pada PostgreSQL yang dipakai production.
5. Pastikan endpoint `/api/status` mengembalikan `"configured": true`.

Jangan memasukkan API key ke file frontend atau commit `.env`.
