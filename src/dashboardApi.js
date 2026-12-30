// API untuk dashboard web. Mati total kalau DASHBOARD_KEY belum diisi.
const crypto = require('crypto');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { getGuildSettings, updateGuildSettings, getLevelLeaderboard } = require('./dapcodeStore');
const { readStats } = require('./features/stats');
const { getGreeting, saveGreeting, fill, buildEmbed } = require('./features/greetings');
const { getCustomCommands, saveCustomCommands, syncCommands } = require('./features/customCommands');
const { sendGreeting } = require('./features/welcomeCard');
const { getLevelConfig, sendLevelUp } = require('./features/dapcode/leveling');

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

// Izin yang dipakai fitur bot. Administrator sengaja tidak diminta.
const PERMISSIONS = {
  ViewChannel: 'Lihat channel',
  SendMessages: 'Kirim pesan',
  EmbedLinks: 'Kirim embed',
  AttachFiles: 'Kirim gambar',
  ReadMessageHistory: 'Baca riwayat pesan',
  ManageRoles: 'Atur role',
  ManageChannels: 'Atur channel',
  MentionEveryone: 'Sebut @everyone',
};

async function readConnection(client, guild, channels) {
  const me = await guild.members.fetchMe();
  const s = getGuildSettings(guild.id);
  const used = new Set([
    ...GREETINGS.map((t) => getGreeting(guild.id, t)).filter((g) => g.enabled).map((g) => g.channelId),
    getLevelConfig(guild.id).channelId,
    ...CHANNEL_SETTINGS.map((k) => s[k]),
  ].filter(Boolean));
  const need = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
  const appId = client.application?.id || client.user.id;
  const bits = Object.keys(PERMISSIONS).reduce((sum, k) => sum | PermissionFlagsBits[k], 0n);
  return {
    ping: Math.max(0, Math.round(client.ws?.ping ?? 0)),
    permissions: Object.entries(PERMISSIONS).map(([k, label]) => ({ label, ok: me.permissions.has(PermissionFlagsBits[k]) })),
    blocked: channels.filter((c) => used.has(c.id) && !c.permissionsFor(me)?.has(need)).map((c) => c.name),
    portal: `https://discord.com/developers/applications/${appId}/bot`,
    invite: `https://discord.com/oauth2/authorize?client_id=${appId}&scope=bot+applications.commands&permissions=${bits}&guild_id=${guild.id}`,
  };
}

async function topMembers(guild) {
  const list = getLevelLeaderboard(guild.id, 5);
  return Promise.all(list.map(async ({ userId, level, messages }) => {
    const member = await guild.members.fetch(userId).catch(() => null);
    return {
      name: member ? member.displayName : 'Sudah keluar',
      avatar: member?.user.displayAvatarURL({ extension: 'png', size: 64 }) || null,
      level: Math.max(1, level),
      messages: messages || 0,
    };
  }));
}

async function sendAnnouncement(guild, body, pick) {
  const msg = cleanGreeting({ ...body, enabled: true, card: false, embed: { ...body.embed, thumbnail: false } }, pick);
  const mention = ['everyone', 'here'].includes(body.mention) ? body.mention : null;
  const me = await guild.members.fetchMe();
  const channel = await guild.channels.fetch(msg.channelId);
  const embed = buildEmbed(msg.embed, me);
  const content = [mention && `@${mention}`, fill(msg.content, me)].filter(Boolean).join('\n').slice(0, 2000);
  await channel.send({
    content: content || undefined,
    embeds: embed ? [embed] : [],
    allowedMentions: { parse: mention ? ['everyone'] : [] },
  });
}

function readModules(guildId) {
  const s = getGuildSettings(guildId);
  const autoRole = s.memberRoleId || s.autoRoleId || null;
  return {
    ...Object.fromEntries(GREETINGS.map((t) => [t, getGreeting(guildId, t)])),
    autorole: { enabled: Boolean(autoRole) && s.autoRoleEnabled !== false, roleId: autoRole },
    level: getLevelConfig(guildId),
    commands: { list: getCustomCommands(guildId) },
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

// Minta penjaga (src/index.js) memeriksa versi baru di GitHub.
let updating = null;
function requestUpdate() {
  if (!process.send) throw new Error('Update otomatis nggak aktif di hosting ini.');
  updating ??= new Promise((resolve, reject) => {
    const done = (fn, value) => { clearTimeout(timer); process.off('message', onReply); updating = null; fn(value); };
    const onReply = (r) => (r.error ? done(reject, new Error(`Gagal update: ${r.error}`)) : done(resolve, r));
    const timer = setTimeout(() => done(reject, new Error('Update masih berjalan. Cek lagi sebentar.')), 7000);
    process.on('message', onReply);
    process.send('update');
  });
  return updating;
}

function registerDashboardApi(app, client) {
  const key = process.env.DASHBOARD_KEY || '';
  if (key.length < 16) {
    console.log('[Dashboard] Nonaktif: DASHBOARD_KEY belum diisi (minimal 16 karakter).');
    return;
  }

  // Kunci tidak pernah dikirim. Browser menandatangani tiap permintaan dengan kunci itu,
  // dan satu tanda tangan hanya berlaku sekali dalam 2 menit.
  const used = new Map();
  app.use('/api/dashboard', (req, res, next) => {
    res.removeHeader('Access-Control-Allow-Origin');
    const now = Date.now();
    for (const [sign, expires] of used) if (expires < now) used.delete(sign);

    const time = String(req.headers['x-dashboard-time'] || '');
    const sign = Buffer.from(String(req.headers['x-dashboard-sign'] || ''));
    const text = [time, req.method, req.path.slice(1), req.rawBody || ''].join('\n');
    const expected = Buffer.from(crypto.createHmac('sha256', key).update(text).digest('hex'));
    const valid = sign.length === expected.length && crypto.timingSafeEqual(sign, expected);

    // Tebakan salah dijawab lambat supaya tidak bisa dicoba beruntun dengan cepat.
    if (!valid) return setTimeout(() => res.status(401).json({ error: 'Kunci dashboard salah.' }), 1000);
    if (Math.abs(now - Number(time.split('.')[0])) > 120000) return res.status(409).json({ error: 'Jam komputer berbeda.', now });
    if (used.has(String(sign))) return res.status(409).json({ error: 'Permintaan ini sudah dipakai.', now });
    used.set(String(sign), now + 240000);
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
      const noAccess = [50001, 50013].includes(err.code);
      res.status(400).json({ error: noAccess ? 'Bot belum punya izin. Cek halaman Koneksi.' : err.message });
    }
  };

  app.get('/api/dashboard/status', route([], async () => ({
    online: client.isReady(),
    bot: client.user?.username || null,
    avatar: client.user?.displayAvatarURL({ extension: 'png', size: 128 }) || null,
    uptimeSec: Math.floor(process.uptime()),
    guilds: client.guilds.cache.map((g) => ({ id: g.id, name: g.name })),
  })));

  app.post('/api/dashboard/update', route([], requestUpdate));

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
      stats: readStats(guild.id),
      top: await topMembers(guild),
      connection: await readConnection(client, guild, channels),
    };
  }));

  app.put('/api/dashboard/guilds/:guildId/:name', route([...GREETINGS, 'autorole', 'level', 'channels', 'commands'], async (req, guild) => {
    if (req.params.name === 'commands') {
      await saveCustomCommands(guild, req.body?.list);
      return readModules(guild.id);
    }
    saveModule(guild.id, req.params.name, req.body || {}, await pickers(guild));
    return readModules(guild.id);
  }));

  app.post('/api/dashboard/guilds/:guildId/:name/send', route(['announce', 'commands'], async (req, guild) => {
    if (req.params.name === 'commands') return { total: (await syncCommands(guild)).size };
    await sendAnnouncement(guild, req.body || {}, await pickers(guild));
    return { ok: true };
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
