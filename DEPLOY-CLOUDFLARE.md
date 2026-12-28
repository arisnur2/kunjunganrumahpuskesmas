# Panduan Mudah Deploy: GitHub → Cloudflare Workers & D1 SQL

Aplikasi **Kunjungan Rumah Puskesmas Kebonagung Pacitan** sudah siap langsung di-deploy dari **GitHub** ke **Cloudflare Workers** tanpa error `database_id` (`[code: 10021]`).

## 1. Sync ke GitHub & Deploy Pertama
1. Sinkronkan proyek ini ke repositori GitHub Anda.
2. Di dashboard Cloudflare, buka **Workers & Pages** → **Create** → **Connect to Git** → pilih repositori GitHub Anda.
3. Biarkan build command `npx vite build` dan deploy command `npx wrangler deploy`. Deploy pertama akan langsung **berhasil**.

## 2. Pasang Binding Database D1 SQL
1. Di dashboard Cloudflare, buka **Storage & Databases** → **D1 SQL Database** → buat database bernama `pkm-kebonagung-kunjungan`.
2. Impor file SQL (`dump-d1-pkm-kebonagung.sql` yang diunduh dari **Panel Admin → Integrasi Cloudflare D1**, atau file `schema.sql`) ke database D1 tersebut.
3. Buka Worker Anda (`kunjungan-rumah-pkm-kebonagung`) → **Settings** → **Bindings** → **Add** → pilih **D1 database**:
   - **Variable name**: `DB`
   - **D1 database**: `pkm-kebonagung-kunjungan`
4. Klik **Deploy / Save**. Semua data aplikasi otomatis langsung tersimpan di **Cloudflare D1 SQL**.

*(Opsional: jika lebih suka lewat file, hapus tanda `#` pada bagian `[[d1_databases]]` di `wrangler.toml` lalu isi dengan UUID `database_id` asli dari Cloudflare D1 Anda.)*
