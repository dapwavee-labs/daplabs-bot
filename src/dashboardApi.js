// API untuk dashboard web. Mati total kalau DASHBOARD_KEY belum diisi.
const crypto = require('crypto');
const { ChannelType } = require('discord.js');
const { getGreeting, saveGreeting } = require('./features/greetings');
const { sendGreeting } = require('./features/welcomeCard');

const hash = (v) => crypto.createHash('sha256').update(String(v)).digest();
const TEXT_LIMITS = { content: 2000, cardTitle: 40 };
const EMBED_LIMITS = { authorName: 256, title: 256, description: 4000, footerText: 2048 };
const URL_FIELDS = ['authorIcon', 'image', 'footerIcon'];

// Hanya field yang dikenal yang disimpan.
function clean(body, textChannelIds) {
  const str = (v, max) => String(v ?? '').slice(0, max);
  const out = { enabled: body.enabled === true, card: body.card === true };
  for (const [key, max] of Object.entries(TEXT_LIMITS)) out[key] = str(body[key], max);
  out.channelId = body.channelId || null;
  if (out.channelId && !textChannelIds.has(out.channelId)) throw new Error('Channel tidak ditemukan.');
  if (out.enabled && !out.channelId) throw new Error('Pilih channel dulu.');
  const e = body.embed || {};
  out.embed = { enabled: e.enabled === true, thumbnail: e.thumbnail === true, timestamp: e.timestamp === true };
  out.embed.color = /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : '#22c55e';
  for (const [key, max] of Object.entries(EMBED_LIMITS)) out.embed[key] = str(e[key], max);
  for (const key of URL_FIELDS) {
    const url = str(e[key], 1000).trim();
    if (url && !/^https:\/\/\S+$/.test(url)) throw new Error('Link gambar/icon harus diawali https://');
    out.embed[key] = url;
  }
  return out;
}

function registerDashboardApi(app, client) {
  const key = process.env.DASHBOARD_KEY || '';
  if (key.length < 16) {
    console.log('[Dashboard] Nonaktif: DASHBOARD_KEY belum diisi (minimal 16 karakter).');
    return;
  }

  app.use('/api/dashboard', (req, res, next) => {
    res.removeHeader('Access-Control-Allow-Origin');
    if (!crypto.timingSafeEqual(hash(req.headers['x-dashboard-key']), hash(key))) {
      return res.status(401).json({ error: 'Kunci dashboard salah.' });
    }
    next();
  });

  const textChannels = async (guild) =>
    [...(await guild.channels.fetch()).values()]
      .filter((c) => c && (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement))
      .sort((a, b) => a.rawPosition - b.rawPosition);

  const route = (handler) => async (req, res) => {
    try {
      const guild = client.guilds.cache.get(req.params.guildId);
      if (req.params.guildId && !guild) return res.status(404).json({ error: 'Server tidak ditemukan.' });
      if (req.params.type && !['join', 'leave'].includes(req.params.type)) return res.status(404).json({ error: 'Jenis pesan tidak dikenal.' });
      res.json(await handler(req, guild));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  };

  app.get('/api/dashboard/status', route(async () => ({
    online: client.isReady(),
    bot: client.user?.tag || null,
    uptimeSec: Math.floor(process.uptime()),
    guilds: client.guilds.cache.map((g) => ({ id: g.id, name: g.name, members: g.memberCount })),
  })));

  app.get('/api/dashboard/guilds/:guildId', route(async (req, guild) => ({
    channels: (await textChannels(guild)).map((c) => ({ id: c.id, name: c.name })),
    join: getGreeting(guild.id, 'join'),
    leave: getGreeting(guild.id, 'leave'),
  })));

  app.put('/api/dashboard/guilds/:guildId/:type', route(async (req, guild) => {
    const ids = new Set((await textChannels(guild)).map((c) => c.id));
    saveGreeting(guild.id, req.params.type, clean(req.body || {}, ids));
    return getGreeting(guild.id, req.params.type);
  }));

  // Kirim contoh memakai akun bot sebagai "member".
  app.post('/api/dashboard/guilds/:guildId/:type/test', route(async (req, guild) => {
    const ok = await sendGreeting(await guild.members.fetchMe(), req.params.type);
    if (!ok) throw new Error('Gagal kirim. Cek channel dan isi pesannya.');
    return { ok: true };
  }));
}

module.exports = { registerDashboardApi };
