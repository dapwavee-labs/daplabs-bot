const express = require('express');

function startHttpServer({ client, onBeliscOrder, onTakoDonation }) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const startedAt = new Date();

  // Health check endpoint (dipakai Render + Cron-job.org agar bot tetap 24/7)
  app.get('/', (_req, res) => {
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

  // Webhook endpoint untuk menerima orderan terbaru dari website belisc
  // POST /webhook/belisc
  // Header: x-belisc-secret: <BELISC_WEBHOOK_SECRET> (atau query ?secret=...)
  app.post('/webhook/belisc', async (req, res) => {
    const expectedSecret = process.env.BELISC_WEBHOOK_SECRET;
    const providedSecret =
      req.headers['x-belisc-secret'] ||
      req.headers['authorization']?.replace(/^Bearer\s+/i, '') ||
      req.query.secret;

    if (expectedSecret && providedSecret !== expectedSecret) {
      return res.status(401).json({ ok: false, error: 'Unauthorized: invalid webhook secret' });
    }

    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
    }

    try {
      const result = await onBeliscOrder(payload);
      return res.json({ ok: true, delivered: result.delivered });
    } catch (err) {
      console.error('[Webhook Belisc] Error:', err);
      return res.status(500).json({ ok: false, error: 'Internal error processing order' });
    }
  });

  // Webhook endpoint untuk menerima notifikasi donasi dari Tako.id
  // POST /webhook/tako
  app.post('/webhook/tako', async (req, res) => {
    const expectedSecret = process.env.TAKO_WEBHOOK_SECRET;
    const providedSecret =
      req.headers['x-tako-secret'] ||
      req.headers['x-webhook-secret'] ||
      req.query.secret;

    if (expectedSecret && providedSecret !== expectedSecret) {
      return res.status(401).json({ ok: false, error: 'Unauthorized: invalid tako webhook secret' });
    }

    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ ok: false, error: 'Invalid JSON payload' });
    }

    try {
      const result = onTakoDonation ? await onTakoDonation(payload) : { delivered: 0 };
      return res.json({ ok: true, delivered: result.delivered });
    } catch (err) {
      console.error('[Webhook Tako] Error:', err);
      return res.status(500).json({ ok: false, error: 'Internal error processing donation' });
    }
  });

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`[HTTP] Server aktif di port ${port} (healthcheck: /, webhooks: /webhook/belisc, /webhook/tako)`);
  });

  return app;
}

module.exports = { startHttpServer };
