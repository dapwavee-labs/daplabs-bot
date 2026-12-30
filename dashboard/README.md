# Dashboard Bot DapCode

Seluruh tampilan ada di satu file: `index.html`. Dibuka langsung dari komputer, file itu memakai data tiruan.

1. Di hosting bot, isi `DASHBOARD_KEY` (minimal 16 karakter acak), lalu restart bot.
2. Di Vercel: import repo ini, set **Root Directory** = `dashboard`, framework **Other**.
3. Tambah environment variable `BOT_URL` = alamat HTTP bot (contoh `https://nama.onrender.com`).
4. Deploy, buka alamatnya, masuk pakai `DASHBOARD_KEY`.

Kalau `BOT_URL` masih `http://` (bukan `https://`), kunci dikirim tanpa enkripsi dari Vercel ke bot.

## Bot tetap nyala 24 jam

Jalankan bot dengan `src/index.js`. File itu menjaga `src/bot.js`: menyalakannya lagi kalau mati, dan menarik versi baru dari branch GitHub yang dipakai tiap 5 menit. Kalau versi baru langsung rusak, bot kembali ke versi sebelumnya. Folder bot harus hasil `git clone`. Matikan dengan `AUTO_UPDATE=0`.
