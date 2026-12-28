# Panduan Mudah Deploy: GitHub → Cloudflare Workers & D1 SQL

Database Cloudflare D1 Anda sudah terhubung otomatis di `wrangler.toml`:
- **Binding**: `DB`
- **Database Name**: `kunjuganrumahpkm`
- **Database ID**: `fb00bbf1-6573-4b78-a6b7-d68e93e49ed9`

## 1. Sync ke GitHub
Klik tombol **GitHub** di chat AI Studio untuk mengirim pembaruan `wrangler.toml` dan `worker/index.ts` ke repositori GitHub Anda. Cloudflare Workers otomatis membangun dan men-deploy aplikasi beserta binding `DB`.

## 2. Impor Tabel & Data Awal ke D1
Pilih salah satu cara berikut:
- **Lewat Dashboard Cloudflare**: Buka **Storage & Databases → D1 SQL Database → `kunjuganrumahpkm` → Console / Import**, lalu jalankan isi file **`dump-d1-pkm-kebonagung.sql`** (dapat diunduh dari **Panel Admin → Integrasi Cloudflare D1**) atau **`schema.sql`**.
- **Lewat Wrangler CLI**:
  ```bash
  npx wrangler d1 execute kunjuganrumahpkm --remote --file=./dump-d1-pkm-kebonagung.sql
  ```

Setelah tabel terimpor, seluruh kunjungan, target bulanan, petugas, akun login, dan log aktivitas langsung tersimpan di **`kunjuganrumahpkm`**.
