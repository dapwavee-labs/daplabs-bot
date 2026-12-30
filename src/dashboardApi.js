// API untuk dashboard web. Mati total kalau DASHBOARD_KEY belum diisi.
const crypto = require('crypto');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { getGuildSettings, updateGuildSettings } = require('./dapcodeStore');
const { getGreeting, saveGreeting } = require('./features/greetings');
const { sendGreeting } = require('./features/welcomeCard');
const { getLevelConfig, sendLevelUp } = require('./features/dapcode/leveling');

const hash = (v) => crypto.createHash('sha256').update(String(v)).digest();
const GREETINGS = ['join', 'leave', 'boost'];
const EMBED_LIMITS = { authorName: 256, title: 256, description: 4000, footerText: 2048 };
const URL_FIELDS = ['authorIcon', 'image', 'footerIcon'];
// Channel yang dipakai fitur lain, sama dengan pilihan di /settings.
const CHANNEL_SETTINGS = [
  'rulesChannelId', 'getRolesChannelId', 'newReleasesChannelId', 'generalChannelId',
  'suggestionsChannelId', 'openTicketChannelId', 'faqChannelId', 'bugPanelChannelId',
  'reviewsChannelId', 'donationLeaderboardChannelId', 'productShowcaseChannelId', 'staffChannelId',
];

const str = (v, max) => String(v ?? '').slice(0, max);

async function textChannels(guild) {
  return [...(await guild.channels.fetch()).values()]
    .filter((c) => c && (c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement))
    .sort((a, b) => a.rawPosition - b.rawPosition);
}

// Hanya role yang benar-benar bisa dipasang bot. Role Administrator sengaja tidak ditawarkan.
async function assignableRoles(guild) {
  const top = (await guild.members.fetchMe()).roles.highest.position;
  return [...(await guild.roles.fetch()).values()]
    .filter((r) => r.id !== guild.id && !r.managed && r.position < top && !r.permissions.has(PermissionFlagsBits.Administrator))
    .sort((a, b) => b.position - a.position);
}

async function pickers(guild) {
  const channels = new Set((await textChannels(guild)).map((c) => c.id));
  const roles = new Set((await assignableRoles(guild)).map((r) => r.id));
  const pick = (set, label) => (id) => {
    if (!id) return null;
    if (!set.has(id)) throw new Error(`${label} tidak ditemukan atau tidak bisa dipakai bot.`);
    return id;
  };
  return { channel: pick(channels, 'Channel'), role: pick(roles, 'Role') };
}

// Hanya field yang dikenal yang disimpan.
function cleanGreeting(body, pick) {
  const out = {
    enabled: body.enabled === true,
    card: body.card === true,
    content: str(body.content, 2000),
    cardTitle: str(body.cardTitle, 40),
    channelId: pick.channel(body.channelId),
  };
  if (out.enabled && !out.channelId) throw new Error('Pilih channel dulu sebelum diaktifkan.');
  const e = body.embed || {};
  out.embed = { enabled: e.enabled === true, thumbnail: e.thumbnail === true, timestamp: e.timestamp === true };
  out.embed.color = /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : '#22c55e';
  for (const [key, max] of Object.entries(EMBED_LIMITS)) out.embed[key] = str(e[key], max);
  for (const key of URL_FIELDS) {
    const url = str(e[key], 1000).trim();
    if (url && !/^https:\/\/\S+$/.test(url)) throw new Error('Link gambar atau icon harus diawali https://');
    out.embed[key] = url;
  }
  const embedKosong = !out.embed.title && !out.embed.description && !out.embed.authorName && !out.embed.footerText && !out.embed.image;
  if (out.embed.enabled && embedKosong) throw new Error('Embed masih kosong. Isi judul atau deskripsinya dulu.');
  if (out.enabled && !out.content.trim() && !out.card && !out.embed.enabled) throw new Error('Isi pesannya masih kosong.');
  return out;
}

function cleanLevel(body, pick) {
  const seen = new Set();
  const roles = (Array.isArray(body.roles) ? body.roles : []).slice(0, 10).map((r) => {
    const level = Number(r.level);
    const roleId = pick.role(r.roleId);
    if (!Number.isInteger(level) || level < 1 || level > 500) throw new Error('Level hadiah harus angka 1 sampai 500.');
    if (!roleId) throw new Error(`Pilih role untuk hadiah Level ${level}.`);
    if (seen.has(level)) throw new Error(`Hadiah Level ${level} ada dua.`);
    seen.add(level);
    return { level, roleId };
  });
  return {
    enabled: body.enabled === true,
    card: body.card === true,
    channelId: pick.channel(body.channelId),
    multiplier: [0.5, 1, 1.5, 2, 3].includes(Number(body.multiplier)) ? Number(body.multiplier) : 1,
    message: str(body.message, 1500).trim(),
    roles: roles.sort((a, b) => a.level - b.level),
  };
}

function readModules(guildId) {
  const s = getGuildSettings(guildId);
  const autoRole = s.memberRoleId || s.autoRoleId || null;
  return {
    ...Object.fromEntries(GREETINGS.map((t) => [t, getGreeting(guildId, t)])),
    autorole: { enabled: Boolean(autoRole) && s.autoRoleEnabled !== false, roleId: autoRole },
    level: getLevelConfig(guildId),
    channels: Object.fromEntries(CHANNEL_SETTINGS.map((k) => [k, s[k] || null])),
  };
}

function saveModule(guildId, name, body, pick) {
  if (GREETINGS.includes(name)) return saveGreeting(guildId, name, cleanGreeting(body, pick));
  if (name === 'level') return updateGuildSettings(guildId, { level: cleanLevel(body, pick) });
  if (name === 'autorole') {
    const roleId = pick.role(body.roleId);
    if (body.enabled === true && !roleId) throw new Error('Pilih role dulu sebelum diaktifkan.');
    return updateGuildSettings(guildId, { autoRoleId: roleId, memberRoleId: roleId, autoRoleEnabled: body.enabled === true });
  }
  // Yang tidak berubah dilewati, supaya channel yang sudah dihapus tidak menggagalkan simpan.
  const current = getGuildSettings(guildId);
  const patch = {};
  for (const key of CHANNEL_SETTINGS) {
    if ((body[key] || null) !== (current[key] || null)) patch[key] = pick.channel(body[key]);
  }
  return updateGuildSettings(guildId, patch);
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

  const route = (names, handler) => async (req, res) => {
    try {
      const { guildId, name } = req.params;
      const guild = client.guilds.cache.get(guildId);
      if (guildId && !guild) return res.status(404).json({ error: 'Server tidak ditemukan.' });
      if (name && !names.includes(name)) return res.status(404).json({ error: 'Fitur tidak dikenal.' });
      res.json(await handler(req, guild));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  };

  app.get('/api/dashboard/status', route([], async () => ({
    online: client.isReady(),
    bot: client.user?.username || null,
    avatar: client.user?.displayAvatarURL({ extension: 'png', size: 128 }) || null,
    uptimeSec: Math.floor(process.uptime()),
    guilds: client.guilds.cache.map((g) => ({ id: g.id, name: g.name })),
  })));

  app.get('/api/dashboard/guilds/:guildId', route([], async (req, guild) => {
    const channels = await textChannels(guild);
    return {
      id: guild.id,
      name: guild.name,
      icon: guild.iconURL({ extension: 'png', size: 128 }),
      members: guild.memberCount,
      boosts: guild.premiumSubscriptionCount || 0,
      boostTier: guild.premiumTier || 0,
      channels: channels.map((c) => ({ id: c.id, name: c.name })),
      roles: (await assignableRoles(guild)).map((r) => ({ id: r.id, name: r.name, color: r.hexColor })),
      modules: readModules(guild.id),
    };
  }));

  app.put('/api/dashboard/guilds/:guildId/:name', route([...GREETINGS, 'autorole', 'level', 'channels'], async (req, guild) => {
    saveModule(guild.id, req.params.name, req.body || {}, await pickers(guild));
    return readModules(guild.id);
  }));

  // Kirim contoh memakai akun bot sebagai "member".
  app.post('/api/dashboard/guilds/:guildId/:name/test', route([...GREETINGS, 'level'], async (req, guild) => {
    const me = await guild.members.fetchMe();
    if (req.params.name === 'level') {
      const cfg = getLevelConfig(guild.id);
      const channel = cfg.channelId && (await guild.channels.fetch(cfg.channelId).catch(() => null));
      if (!channel) throw new Error('Untuk kirim contoh, pilih dulu channel naik level.');
      await sendLevelUp(channel, me.user, 5, true, cfg);
    } else if (!(await sendGreeting(me, req.params.name))) {
      throw new Error('Gagal kirim. Cek channel dan isi pesannya.');
    }
    return { ok: true };
  }));
}

module.exports = { registerDashboardApi };
