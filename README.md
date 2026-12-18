# DapLabsBot

Bot Discord 24/7 dengan fitur:
- **Welcome Card** (gambar PNG otomatis dengan avatar member, bisa diatur langsung di Discord via `/setup-welcome` & `/test-welcome`)
- **Auto Setup Permissions** (atur izin semua channel sesuai nama/teksnya via `/setup-permissions`, mendukung mode Otomatis, Dry-Run/Preview, dan Custom Teks lewat form modal)
- **Integrasi Website Belisc** (terima notifikasi orderan terbaru secara real-time via Webhook `POST /webhook/belisc` atau polling API, plus `/setup-belisc`, `/belisc-orders`, `/belisc-test`)

---

## 1. Pengaturan Wajib di Discord Developer Portal
1. Buka aplikasi bot kamu di [Discord Developer Portal](https://discord.com/developers/applications).
2. Masuk ke menu **Bot** → nyalakan **Server Members Intent** (wajib agar Welcome Card otomatis jalan saat member baru masuk).
3. Salin **Bot Token** (klik *Reset Token* jika belum punya) dan **Application ID** (di menu *General Information*).
4. Invite bot ke server lewat **OAuth2 → URL Generator**:
   - Scopes: `bot`, `applications.commands`
   - Bot Permissions: `Manage Channels`, `Send Messages`, `Embed Links`, `Attach Files`, `Read Message History` (atau `Administrator` agar semua setup permission lancar).

---

## 2. Cara Deploy 100% Gratis 24/7 (Render.com + Cron-job.org)

### A. Upload ke GitHub
1. Buat repository baru di GitHub (bisa **Private**).
2. Upload seluruh isi folder `D:\Daffa Files\DapLabsBot` ke repo tersebut *(file `.env` otomatis diabaikan oleh `.gitignore`)*.

### B. Deploy di Render.com (Gratis, Tanpa Kartu Kredit)
1. Daftar/login di [render.com](https://render.com) menggunakan akun GitHub.
2. Klik **New + → Web Service** → pilih repo `DapLabsBot`.
3. Render otomatis membaca `render.yaml`:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: `Free`
4. Di bagian **Environment Variables**, isi:
   - `DISCORD_TOKEN` = token bot kamu
   - `DISCORD_CLIENT_ID` = application ID bot kamu
   - `BELISC_WEBHOOK_SECRET` = kode rahasia bebas (untuk keamanan webhook Belisc)
5. Klik **Deploy Web Service**. Setelah live, kamu akan dapat URL publik seperti `https://daplabs-bot.onrender.com`.

### C. Biar Nyala 24/7 Anti-Sleep (Cron-job.org Gratis)
Render Free akan tidur jika tidak ada HTTP request selama 15 menit. Supaya tetap bangun 24/7:
1. Daftar gratis di [cron-job.org](https://cron-job.org).
2. Klik **Create Cronjob**:
   - **URL**: `https://daplabs-bot.onrender.com/health` (ganti dengan URL Render kamu)
   - **Execution schedule**: Every **10 minutes**
3. Simpan — selesai! PC kamu bisa dimatikan dan bot tetap online 24/7.

---

## 3. Cara Sambungkan Website Belisc
Kamu bisa pakai salah satu dari 2 cara:

### Cara 1: Webhook (Real-time, Direkomendasikan)
Setiap ada order baru di website `belisc`, kirim `POST` ke:
```
POST https://URL-RENDER-KAMU.onrender.com/webhook/belisc
Header: x-belisc-secret: <ISI_BELISC_WEBHOOK_SECRET>
Content-Type: application/json
```
Contoh body JSON:
```json
{
  "order_id": "INV-202601",
  "product": "Script Auto Order",
  "customer": "Budi",
  "total": 50000,
  "status": "PAID",
  "payment_method": "QRIS",
  "url": "https://belisc.com/order/INV-202601"
}
```

### Cara 2: Polling API
Jika `belisc` punya endpoint API yang mengembalikan daftar order terbaru (JSON), cukup isi Environment Variable `BELISC_API_URL` (dan `BELISC_API_KEY` jika perlu) di Render.

---

## 4. Daftar Slash Command di Discord
- `/ping` — Cek status & uptime bot
- `/setup-welcome` — Atur channel, judul, pesan, dan warna Welcome Card
- `/test-welcome` — Preview Welcome Card langsung ke channel
- `/setup-permissions` — Atur permission semua channel (mode Otomatis, Preview/Dry-Run, atau Custom Teks)
- `/setup-belisc` — Atur channel & role mention untuk orderan Belisc
- `/belisc-orders` — Lihat daftar orderan terbaru Belisc
- `/belisc-test` — Tes simulasi notifikasi orderan Belisc
