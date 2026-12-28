# Panduan Mudah Deploy: GitHub → Cloudflare Workers & D1 SQL

Aplikasi **Kunjungan Rumah Puskesmas Kebonagung Pacitan** sudah dikonfigurasi agar bisa langsung terhubung ke **GitHub**, **Cloudflare Workers (Static Assets)**, dan **Cloudflare D1 SQL** tanpa mengubah kode aplikasi.

## 1. Hubungkan ke GitHub
Klik tombol **GitHub** di chat AI Studio untuk menyinkronkan seluruh proyek ini ke repositori GitHub Anda.

## 2. Buat Database Cloudflare D1
Masuk ke dashboard Cloudflare → **Storage & Databases** → **D1 SQL Database** → **Create** dengan nama:
```text
pkm-kebonagung-kunjungan
```
Setelah dibuat:
- Salin **Database ID**, lalu ganti nilai `GANTI_DENGAN_DATABASE_ID_CLOUDFLARE_D1` di file `wrangler.toml`.
- Masuk ke aplikasi → **Panel Admin** → **Integrasi Cloudflare D1** → **Unduh Dump SQL Lengkap**, lalu impor file `dump-d1-pkm-kebonagung.sql` melalui tab **Console / Import** D1 di Cloudflare (atau via perintah Wrangler):
  ```bash
  npx wrangler d1 execute pkm-kebonagung-kunjungan --remote --file=./dump-d1-pkm-kebonagung.sql
  ```

## 3. Hubungkan GitHub ke Cloudflare Workers & Pages
1. Di dashboard Cloudflare, pilih **Workers & Pages** → **Create** → **Connect to Git**.
2. Pilih repositori GitHub yang baru disinkronkan.
3. Cloudflare akan otomatis membaca `wrangler.toml`:
   - **Build command**: `npx vite build`
   - **Deploy command**: `npx wrangler deploy`
   - **Static assets**: `./dist`
   - **D1 Binding**: `DB` → `pkm-kebonagung-kunjungan`
4. Tambahkan **Secrets** di pengaturan Worker (opsional untuk mengganti password default / kunci sesi):
   - `ADMIN_PASSWORD`
   - `PJPROGRAM_PASSWORD`
   - `SESSION_SECRET`

Setiap kali Anda melakukan **push** ke branch `main` di GitHub, Cloudflare otomatis membangun ulang dan memperbarui aplikasi Anda dengan data tersimpan langsung di **Cloudflare D1 SQL**.

*(Opsional: jika Anda memakai GitHub Actions di `.github/workflows/deploy-cloudflare.yml`, cukup tambahkan `CLOUDFLARE_API_TOKEN` dan `CLOUDFLARE_ACCOUNT_ID` di menu GitHub Repository → Settings → Secrets and variables → Actions.)*
