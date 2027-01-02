const path = require('path');
const express = require('express');
const { requireKey } = require('./webhookAuth');

const DASHBOARD_PAGE = path.join(__dirname, '..', 'dashboard', 'index.html');

function startHttpServer({ client, onTakoDonation, onLynkOrder, onWebsiteVouch, onWebsiteNotification, getPublicVouches }) {
  const app = express();
  // Isi asli disimpan untuk mencocokkan tanda tangan dari dashboard.
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); } }));

  // CORS header agar Website kamu bisa langsung fetch GET /api/vouches
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Content-Type, x-api-key, x-lynk-secret, x-tako-secret');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  const startedAt = new Date();

  // Health check endpoint (dipakai Render + Cron-job.org agar bot tetap 24/7)
  // Dibuka lewat browser: tampilkan dashboard. Dipanggil program: jawab status.
  app.get('/', (req, res) => {
    if (process.env.DASHBOARD_KEY && req.accepts(['json', 'html']) === 'html') {
      res.removeHeader('Access-Control-Allow-Origin');
      res.set({
        'Cache-Control': 'no-cache',
        'X-Robots-Tag': 'noindex',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      });
      return res.sendFile(DASHBOARD_PAGE);
    }
    res.json({
      status: 'ok',
      bot: client.user ? client.user.tag : 'starting',
      uptimeSec: Math.floor(process.uptime()),
      startedAt: startedAt.toISOString(),
    });
  });

  app.get('/health', (_req, res) => {
    res.status(200).send('OK');
  });

  // Semua webhook wajib lolos requireKey dulu (src/webhookAuth.js).
  const webhook = (label, handler) => async (req, res) => {
    if (!req.body || typeof req.body !== 'object') return res.status(400).json({ ok: false, error: 'Isi kiriman bukan JSON' });
    try {
      const result = handler ? await handler(req.body) : { delivered: 0 };
      return res.json({ ok: true, delivered: result.delivered, ...(result.sudah && { sudah: true }) });
    } catch (err) {
      console.error(`[Webhook ${label}] Error:`, err);
      return res.status(500).json({ ok: false, error: 'Gagal diproses' });
    }
  };

  app.post('/webhook/bagibagi', requireKey('bagibagi'), webhook('BagiBagi', (body) => onTakoDonation?.(body, 'BagiBagi') ?? { delivered: 0 }));
  app.post('/webhook/tako', requireKey('tako'), webhook('Tako', (body) => onTakoDonation?.(body, 'Tako.id') ?? { delivered: 0 }));
  app.post('/webhook/lynk', requireKey('lynk'), webhook('Lynk', onLynkOrder));
  app.post('/webhook/vouch', requireKey('website'), webhook('Vouch', onWebsiteVouch));
  app.post('/webhook/website', requireKey('website'), webhook('Website', onWebsiteNotification));

  // 2-Way Vouch API: Website ambil daftar ulasan dari Discord
  // GET /api/vouches?product=restoflow
  app.get('/api/vouches', (req, res) => {
    const data = getPublicVouches ? getPublicVouches(req.query.product || null) : { stats: { count: 0, avg: 0 }, vouches: [] };
    res.json({ ok: true, ...data });
  });

  // Wispbyte memberi port lewat SERVER_PORT, dipakai kalau PORT kosong atau salah.
  const port = Number(process.env.PORT) || Number(process.env.SERVER_PORT) || 3000;
  app.listen(port, () => {
    console.log(`[HTTP] Server aktif di port ${port} (webhooks: /webhook/bagibagi, /webhook/lynk, /webhook/vouch, /webhook/website | api: /api/vouches)`);
  });

  return app;
}

module.exports = { startHttpServer };
