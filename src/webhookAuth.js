// Pemeriksa kunci webhook. Tanpa kunci yang benar, kiriman selalu ditolak.
const crypto = require('crypto');

function same(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

const hmac = (key, text) => crypto.createHmac('sha256', key).update(text).digest('hex');

// BagiBagi dan Tako: HMAC-SHA256 dari isi kiriman, kuncinya token webhook.
function signedBody(req, key, header) {
  const sign = String(req.headers[header] || '').trim().toLowerCase().replace(/^sha256=/, '');
  return same(sign, hmac(key, req.rawBody || '')) || same(sign, hmac(key, JSON.stringify(req.body ?? null)));
}

const LYNK_MAX_AGE = 5 * 60; // detik

// Lynk.id V2: HMAC-SHA256 dari "timestamp\nisi asli", kuncinya Merchant Key.
function signedByLynkV2(req, key) {
  const time = String(req.headers['x-lynk-timestamp'] || '').trim();
  if (!/^\d{1,12}$/.test(time) || Math.abs(Date.now() / 1000 - Number(time)) > LYNK_MAX_AGE) return false;
  const sign = String(req.headers['x-lynk-signature-v2']).trim().toLowerCase();
  return same(sign, hmac(key, `${time}\n${req.rawBody || ''}`));
}

// Cara lama, hanya kalau header V2 tidak ada: sha256(grandTotal + refId + message_id + Merchant Key).
function signedByLynk(req, key) {
  if (req.headers['x-lynk-signature-v2'] !== undefined) return signedByLynkV2(req, key);
  const { message_data: order, message_id: messageId } = req.body?.data || {};
  const total = order?.totals?.grandTotal;
  if (!order?.refId || !messageId || total === undefined) return false;
  const expected = crypto.createHash('sha256').update(`${total}${order.refId}${messageId}${key}`).digest('hex');
  return same(String(req.headers['x-lynk-signature'] || '').trim().toLowerCase(), expected);
}

// Perantara milik sendiri (website, Cloudflare Worker) mengirim kuncinya langsung.
const plainKey = (...headers) => (req, key) => [...headers.map((h) => req.headers[h]), req.query.secret].some((v) => same(v, key));

const SOURCES = {
  bagibagi: {
    label: 'BagiBagi',
    env: 'BAGIBAGI_WEBHOOK_SECRET',
    check: (req, key) => signedBody(req, key, 'x-bagibagi-signature') || plainKey('x-bagibagi-secret', 'x-webhook-secret')(req, key),
  },
  tako: {
    label: 'Tako',
    env: 'TAKO_WEBHOOK_SECRET',
    check: (req, key) => signedBody(req, key, 'x-tako-signature') || plainKey('x-tako-secret', 'x-webhook-secret')(req, key),
  },
  lynk: { label: 'Lynk.id', env: 'LYNK_MERCHANT_KEY', check: signedByLynk },
  website: { label: 'Website', env: 'WEBSITE_API_KEY', check: plainKey('x-api-key') },
};

// Dua kunci donasi saling menggantikan, sama seperti sebelumnya.
const FALLBACK = { bagibagi: 'TAKO_WEBHOOK_SECRET', tako: 'BAGIBAGI_WEBHOOK_SECRET' };
const keyOf = (name) => String(process.env[SOURCES[name].env] || process.env[FALLBACK[name]] || '').trim();

const requireKey = (name) => (req, res, next) => {
  const key = keyOf(name);
  if (!key) return res.status(503).json({ ok: false, error: `${SOURCES[name].env} belum dipasang di server` });
  if (!SOURCES[name].check(req, key)) return res.status(401).json({ ok: false, error: 'Kunci webhook kosong atau salah' });
  next();
};

const webhookStatus = () => Object.entries(SOURCES).map(([name, s]) => ({ label: s.label, env: s.env, ok: Boolean(keyOf(name)) }));

module.exports = { requireKey, webhookStatus };
