# Dashboard Bot DapCode

Seluruh tampilan ada di satu file: `index.html`. Bot menampilkannya sendiri di `http://alamat-bot:port/`, jadi tidak perlu hosting lain. Dibuka langsung dari komputer, file itu memakai data tiruan.

1. Di hosting bot, isi `DASHBOARD_KEY` (minimal 16 karakter acak), lalu restart bot.
2. Buka alamat bot di browser, masuk pakai `DASHBOARD_KEY`.

Kunci tidak pernah dikirim lewat jaringan. Browser hanya mengirim tanda tangan yang berlaku sekali. Isi pengaturan tetap terlihat di jaringan selama alamatnya `http://`.

## Bot tetap nyala 24 jam

Jalankan bot dengan `src/index.js`. File itu menjaga `src/bot.js`: menyalakannya lagi kalau mati, dan menarik versi baru dari branch GitHub yang dipakai tiap 5 menit. Kalau versi baru langsung rusak, bot kembali ke versi sebelumnya. Folder bot harus hasil `git clone`. Matikan dengan `AUTO_UPDATE=0`.

## Webhook

Semua kiriman ditolak kalau kuncinya kosong, salah, atau belum dipasang di `.env` (contohnya di `.env.example`). Statusnya terlihat di halaman Koneksi.

| Alamat | Isi di `.env` | Cara dicek |
| --- | --- | --- |
| `/webhook/bagibagi` | `BAGIBAGI_WEBHOOK_SECRET` | header `x-bagibagi-signature`, HMAC-SHA256 dari isi kiriman |
| `/webhook/tako` | `TAKO_WEBHOOK_SECRET` | header `x-tako-signature`, HMAC-SHA256 dari isi kiriman |
| `/webhook/lynk` | `LYNK_MERCHANT_KEY` | header `x-lynk-signature-v2`, HMAC-SHA256 dari timestamp dan isi kiriman. Tanpa header itu: `x-lynk-signature`, SHA-256 dari grandTotal, refId, message_id, dan kunci |
| `/webhook/vouch`, `/webhook/website` | `WEBSITE_API_KEY` | header `x-api-key` |
