# Panduan Mudah Deploy: GitHub → Cloudflare Workers & D1 SQL

Database Cloudflare D1 dan nama Worker Anda sudah disamakan di `wrangler.toml`:
- **Worker Name**: `kunjunganrumahpuskesmas`
- **URL**: `https://kunjunganrumahpuskesmas.pasa.workers.dev`
- **Binding**: `DB`
- **Database Name**: `kunjuganrumahpkm`
- **Database ID**: `fb00bbf1-6573-4b78-a6b7-d68e93e49ed9`

## 1. Sync ke GitHub
Klik tombol **GitHub** di chat AI Studio untuk mengirim pembaruan terbaru ke repositori GitHub Anda. Pastikan Cloudflare Workers Builds memakai nama Worker `kunjunganrumahpuskesmas` agar pembaruan langsung tayang di URL tersebut.

## 2. Inisialisasi Tabel & Akun Otomatis
Pada versi terbaru `worker/index.ts`, saat aplikasi diakses pertama kali di Cloudflare Workers, seluruh tabel D1 (`users`, `visits`, `staff_directory`, `program_targets`, `app_settings`, `audit_logs`) dan akun default (`kebonagung.tu@gmail.com` dan `pjprogram`) dibuat otomatis jika belum ada.

Jika ingin juga mengimpor data contoh historis dari preview lokal:
- Unduh **`dump-d1-pkm-kebonagung.sql`** dari **Panel Admin → Integrasi Cloudflare D1** (setelah login sebagai Admin), lalu impor lewat **Cloudflare Dashboard → D1 → `kunjuganrumahpkm` → Console / Import**, atau:
  ```bash
  npx wrangler d1 execute kunjuganrumahpkm --remote --file=./dump-d1-pkm-kebonagung.sql
  ```
