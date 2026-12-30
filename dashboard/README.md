# Dashboard Bot DapCode

Seluruh tampilan ada di satu file: `index.html`. Bot menampilkannya sendiri di `http://alamat-bot:port/`, jadi tidak perlu hosting lain. Dibuka langsung dari komputer, file itu memakai data tiruan.

1. Di hosting bot, isi `DASHBOARD_KEY` (minimal 16 karakter acak), lalu restart bot.
2. Buka alamat bot di browser, masuk pakai `DASHBOARD_KEY`.

Kunci tidak pernah dikirim lewat jaringan. Browser hanya mengirim tanda tangan yang berlaku sekali. Isi pengaturan tetap terlihat di jaringan selama alamatnya `http://`.

## Bot tetap nyala 24 jam

Jalankan bot dengan `src/index.js`. File itu menjaga `src/bot.js`: menyalakannya lagi kalau mati, dan menarik versi baru dari branch GitHub yang dipakai tiap 5 menit. Kalau versi baru langsung rusak, bot kembali ke versi sebelumnya. Folder bot harus hasil `git clone`. Matikan dengan `AUTO_UPDATE=0`.
