const path = require('path');
const express = require('express');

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

  // Webhook endpoint untuk menerima notifikasi donasi dari BagiBagi (dan alias /webhook/tako)
  const handleDonationWebhook = async (req, res) => {
    const expectedSecret = process.env.BAGIBAGI_WEBHOOK_SECRET || process.env.TAKO_WEBHOOK_SECRET;
    const providedSecret =
      req.headers['x-bagibagi-secret'] ||
      req.headers['x-tako-secret'] ||
      req.headers['x-webhook-secret'] ||
      req.query.secret;

    if (expectedSecret && providedSecret && providedSecret !== expectedSecret) {
      return res.status(401).json({ ok: false, error: 'Unauthorized: invalid donation webhook secret' });
    }

    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
    }

    try {
      const result = onTakoDonation ? await onTakoDonation(payload) : { delivered: 0 };
      return res.json({ ok: true, delivered: result.delivered });
    } catch (err) {
      console.error('[Webhook BagiBagi] Error:', err);
      return res.status(500).json({ ok: false, error: 'Internal error processing donation' });
    }
  };

  app.post('/webhook/bagibagi', handleDonationWebhook);
  app.post('/webhook/tako', handleDonationWebhook);

  // Webhook endpoint untuk menerima notifikasi order dari Lynk.id
  // POST /webhook/lynk
  app.post('/webhook/lynk', async (req, res) => {
    const expectedSecret = process.env.LYNK_MERCHANT_KEY;
    const providedSecret =
      req.headers['x-lynk-secret'] ||
      req.headers['x-merchant-key'] ||
      req.query.secret;

    if (expectedSecret && providedSecret && providedSecret !== expectedSecret) {
      return res.status(401).json({ ok: false, error: 'Unauthorized: invalid lynk secret' });
    }

    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
    }

    try {
      const result = onLynkOrder ? await onLynkOrder(payload) : { delivered: 0 };
      return res.json({ ok: true, delivered: result.delivered });
    } catch (err) {
      console.error('[Webhook Lynk] Error:', err);
      return res.status(500).json({ ok: false, error: 'Internal error processing lynk order' });
    }
  });

  // 2-Way Vouch API: Website ambil daftar ulasan dari Discord
  // GET /api/vouches?product=restoflow
  app.get('/api/vouches', (req, res) => {
    const data = getPublicVouches ? getPublicVouches(req.query.product || null) : { stats: { count: 0, avg: 0 }, vouches: [] };
    res.json({ ok: true, ...data });
  });

  // 2-Way Vouch Webhook: Website kirim ulasan baru -> tampil otomatis di #testimoni Discord
  // POST /webhook/vouch
  app.post('/webhook/vouch', async (req, res) => {
    const expectedKey = process.env.WEBSITE_API_KEY;
    const providedKey = req.headers['x-api-key'] || req.query.secret;
    if (expectedKey && providedKey !== expectedKey) {
      return res.status(401).json({ ok: false, error: 'Unauthorized: invalid api key' });
    }
    try {
      const result = onWebsiteVouch ? await onWebsiteVouch(req.body || {}) : { delivered: 0 };
      return res.json({ ok: true, delivered: result.delivered });
    } catch (err) {
      console.error('[Webhook Vouch] Error:', err);
      return res.status(500).json({ ok: false, error: 'Internal error processing vouch' });
    }
  });

  // General Website Admin Panel Notification Webhook
  // POST /webhook/website
  app.post('/webhook/website', async (req, res) => {
    const expectedKey = process.env.WEBSITE_API_KEY;
    const providedKey = req.headers['x-api-key'] || req.query.secret;
    if (expectedKey && providedKey !== expectedKey) {
      return res.status(401).json({ ok: false, error: 'Unauthorized: invalid api key' });
    }
    try {
      const result = onWebsiteNotification ? await onWebsiteNotification(req.body || {}) : { delivered: 0 };
      return res.json({ ok: true, delivered: result.delivered });
    } catch (err) {
      console.error('[Webhook Website] Error:', err);
      return res.status(500).json({ ok: false, error: 'Internal error processing website notification' });
    }
  });

  // Wispbyte memberi port lewat SERVER_PORT, dipakai kalau PORT kosong atau salah.
  const port = Number(process.env.PORT) || Number(process.env.SERVER_PORT) || 3000;
  app.listen(port, () => {
    console.log(`[HTTP] Server aktif di port ${port} (webhooks: /webhook/bagibagi, /webhook/lynk, /webhook/vouch, /webhook/website | api: /api/vouches)`);
  });

  return app;
}

module.exports = { startHttpServer };
