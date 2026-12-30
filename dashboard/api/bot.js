// Perantara Vercel -> bot, supaya browser tidak perlu akses langsung ke server bot.
module.exports = async (req, res) => {
  const base = (process.env.BOT_URL || '').replace(/\/+$/, '');
  if (!base) return res.status(500).json({ error: 'BOT_URL belum diisi di Vercel.' });

  const path = String(req.query.path || '');
  if (!/^(status|update|guilds\/\d+(\/[a-z]+(\/(test|send))?)?)$/.test(path)) {
    return res.status(400).json({ error: 'Alamat tidak dikenal.' });
  }
  const hasBody = req.method === 'PUT' || req.method === 'POST';
  try {
    const upstream = await fetch(`${base}/api/dashboard/${path}`, {
      method: req.method,
      headers: {
        'x-dashboard-key': req.headers['x-dashboard-key'] || '',
        ...(hasBody && { 'content-type': 'application/json' }),
      },
      body: hasBody ? JSON.stringify(req.body || {}) : undefined,
      signal: AbortSignal.timeout(8000),
    });
    res.status(upstream.status).json(await upstream.json());
  } catch {
    res.status(502).json({ error: 'Bot tidak bisa dihubungi. Cek apakah bot sedang online.' });
  }
};
