// Halaman kelola di dashboard: tiket, laporan, member, panel, jadwal, gambar, dan cadangan.
const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const store = require('./dapcodeStore');
const { FieldError } = require('./fieldError');
const pictures = require('./features/pictures');
const announcements = require('./features/announcements');
const backups = require('./features/backups');
const { setBugStatus } = require('./features/dapcode/bugReports');
const { closeTicket } = require('./features/dapcode/support');
const { logToModLogs } = require('./features/dapcode/moderation');
const { PANEL_BUILDERS, DAPWAVE_COLOR, buildPanel, splitPanel, upsertPanelToChannel } = require('./features/dapcode/panels');

const { getGuildSettings, updateGuildSettings } = store;
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const SUGGESTION_STATUS = ['Baru', 'Direncanakan', 'Dikerjakan', 'Selesai', 'Ditolak'];
const PANEL_BANNER = { leaderboard: 'donation', 'product-showcase': 'restoflow' };

/* ---------- tiket ---------- */
function readTickets(guild) {
  return store.listTickets(guild.id).slice(0, 100).map((t) => ({
    id: t.id, status: t.status, user: t.username, subject: t.subject, description: t.description, category: t.category,
    product: t.productId ? store.findProduct(t.productId)?.name || t.productId : null,
    at: Date.parse(t.createdAt), url: `https://discord.com/channels/${guild.id}/${t.channelId}`,
  }));
}

function ownTicket(guild, id) {
  const ticket = store.getTicketById(id);
  if (!ticket || ticket.guildId !== guild.id) throw new Error('Tiket tidak ditemukan.');
  if (ticket.status === 'Closed') throw new Error('Tiket ini sudah ditutup.');
  return ticket;
}

async function actTicket(client, guild, { id, action, text }) {
  const ticket = ownTicket(guild, id);
  if (action === 'close') await closeTicket(guild, ticket, client.user.id, 'tim DapCode');
  else if (action === 'claim') {
    store.updateTicket(id, { status: 'Claimed', assignedStaffId: client.user.id });
    store.addAuditLog({ guildId: guild.id, action: 'TICKET_CLAIM', actorId: client.user.id, targetId: id });
  } else {
    const message = str(text, 1900);
    if (!message) throw new FieldError('Balasannya masih kosong.', 'balasan');
    const channel = await guild.channels.fetch(ticket.channelId).catch(() => null);
    if (!channel) throw new Error('Thread tiketnya sudah tidak ada di Discord.');
    await channel.send({ content: `<@${ticket.userId}> ${message}`, allowedMentions: { users: [ticket.userId] } });
    if (ticket.status === 'Open') store.updateTicket(id, { status: 'Claimed', assignedStaffId: client.user.id });
  }
  return { tickets: readTickets(guild) };
}

/* ---------- bug dan saran ---------- */
async function votesOf(guild, idea) {
  const channel = idea.messageId && (await guild.channels.fetch(idea.channelId).catch(() => null));
  const message = await channel?.messages.fetch(idea.messageId).catch(() => null);
  const count = (emoji) => Math.max(0, (message?.reactions.cache.get(emoji)?.count || 0) - 1);
  return message ? { up: count('👍'), down: count('👎') } : { up: idea.upvotes?.length || 0, down: 0 };
}

async function readReports(guild) {
  const link = (channelId, messageId) => (messageId ? `https://discord.com/channels/${guild.id}/${channelId}/${messageId}` : null);
  const ideas = store.listSuggestions(guild.id).slice(0, 50);
  const votes = await Promise.all(ideas.map((s, i) => (i < 20 ? votesOf(guild, s) : { up: s.upvotes?.length || 0, down: 0 })));
  return {
    bugs: store.listBugReports(guild.id).slice(0, 100).map((b) => ({
      id: b.id, status: b.status, user: b.username, title: b.title, description: b.description, steps: b.steps, expected: b.expected,
      product: store.findProduct(b.productId)?.name || b.productId, at: Date.parse(b.createdAt), url: link(b.publicChannelId, b.publicMessageId),
    })),
    ideas: ideas.map((s, i) => ({
      id: s.id, status: s.status || 'Baru', user: s.username || 'Member', title: s.title, description: s.description,
      ...votes[i], at: Date.parse(s.createdAt), url: link(s.channelId, s.messageId),
    })),
  };
}

async function setIdeaStatus(guild, id, status) {
  const idea = store.listSuggestions(guild.id).find((s) => s.id === id);
  if (!idea || !SUGGESTION_STATUS.includes(status)) throw new Error('Saran tidak ditemukan.');
  store.updateSuggestion(id, { status });
  const channel = idea.messageId && (await guild.channels.fetch(idea.channelId).catch(() => null));
  const message = await channel?.messages.fetch(idea.messageId).catch(() => null);
  if (message?.embeds[0]) {
    const embed = EmbedBuilder.from(message.embeds[0]).setFields(status === 'Baru' ? [] : [{ name: 'Status', value: status }]);
    await message.edit({ embeds: [embed] }).catch(() => {});
  }
}

// Pesan laporannya di Discord ikut dihapus. Kalau pesannya sudah tidak ada, dilewati.
async function removeReport(client, guild, kind, id) {
  const gone = kind === 'idea' ? store.removeSuggestion(guild.id, id) : store.removeBugReport(guild.id, id);
  if (!gone) throw new Error('Laporan itu sudah tidak ada.');
  store.addAuditLog({ guildId: guild.id, action: 'REPORT_DELETE', actorId: client.user.id, targetId: id, details: gone.title });
  for (const [channelId, messageId] of [[gone.channelId, gone.messageId], [gone.publicChannelId, gone.publicMessageId], [gone.staffChannelId, gone.staffMessageId]]) {
    if (!channelId || !messageId) continue;
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    const message = await channel?.messages.fetch(messageId).catch(() => null);
    await message?.delete().catch((err) => console.error('[Laporan] Pesan tidak bisa dihapus:', err.message));
  }
}

async function actReport(client, guild, { kind, id, status, remove }) {
  if (remove === true) {
    await removeReport(client, guild, kind, id);
    return readReports(guild);
  }
  if (kind === 'idea') await setIdeaStatus(guild, id, status);
  else if (!(await setBugStatus(guild, id, status, client.user.id))) throw new Error('Laporan tidak ditemukan.');
  return readReports(guild);
}

/* ---------- member dan moderasi ---------- */
const isStaff = (m) => m.permissions.has(PermissionFlagsBits.Administrator) || m.permissions.has(PermissionFlagsBits.ManageGuild);

function describeMember(m, warnings) {
  const mute = m.communicationDisabledUntilTimestamp;
  return {
    id: m.id, name: m.displayName, username: m.user.username, bot: m.user.bot, staff: isStaff(m),
    avatar: m.user.displayAvatarURL({ extension: 'png', size: 64 }), joined: m.joinedTimestamp || null,
    roles: [...m.roles.cache.values()].filter((r) => r.id !== m.guild.id).sort((a, b) => b.position - a.position).slice(0, 3).map((r) => ({ name: r.name, color: r.hexColor })),
    muted: mute && mute > Date.now() ? mute : null,
    warnings: warnings.filter((w) => w.userId === m.id).map((w) => ({ id: w.id, reason: w.reason, at: Date.parse(w.createdAt) })),
    can: !m.user.bot && !isStaff(m) ? { mute: m.moderatable, kick: m.kickable, ban: m.bannable } : null,
  };
}

const MOD_LABEL = { MOD_WARN: 'Peringatan', MOD_TIMEOUT: 'Timeout', MOD_UNTIMEOUT: 'Timeout dibuka', MOD_KICK: 'Kick', MOD_BAN: 'Ban', MOD_CLEAR: 'Hapus pesan', HONEYPOT_AUTOBAN: 'Ban otomatis' };

async function readMembers(client, guild, query) {
  const q = str(query, 60);
  const found = q ? await guild.members.search({ query: q, limit: 25 }) : await guild.members.list({ limit: 200 });
  const warnings = store.listWarnings(guild.id);
  const members = [...found.values()].sort((a, b) => (b.joinedTimestamp || 0) - (a.joinedTimestamp || 0)).slice(0, 25);
  const logs = store.listAuditLogs(guild.id, ['MOD_', 'HONEYPOT_']).slice(0, 15);
  const names = new Map();
  await Promise.all([...new Set(logs.map((l) => l.targetId))].map(async (id) => {
    const user = await client.users.fetch(id).catch(() => null);
    names.set(id, user ? user.globalName || user.username : 'Tidak dikenal');
  }));
  return {
    members: members.map((m) => describeMember(m, warnings)),
    logs: logs.map((l) => ({ label: MOD_LABEL[l.action] || l.action, name: l.action === 'MOD_CLEAR' ? '' : names.get(l.targetId), details: String(l.details || '').slice(0, 200), at: Date.parse(l.timestamp) })),
  };
}

async function actMember(client, guild, body) {
  const { id, action } = body;
  const reason = str(body.reason, 300);
  const member = await guild.members.fetch({ user: str(id, 25), force: true }).catch(() => null);
  if (!member) throw new Error('Member itu sudah tidak ada di server.');
  if (member.user.bot || isStaff(member)) throw new Error('Bot dan admin tidak bisa ditindak dari dashboard.');
  if (!reason && action !== 'unmute') throw new FieldError('Tulis alasannya dulu.', 'alasan');
  const need = { mute: 'moderatable', unmute: 'moderatable', kick: 'kickable', ban: 'bannable' }[action];
  if (need && !member[need]) throw new Error('Role bot harus lebih tinggi dari role member itu.');

  const log = (type, details = reason) => store.addAuditLog({ guildId: guild.id, action: type, actorId: client.user.id, targetId: member.id, details });
  if (action === 'warn') {
    const warn = store.addWarning({ guildId: guild.id, userId: member.id, moderatorId: client.user.id, reason });
    log('MOD_WARN', reason);
    await member.send({ content: `⚠️ Kamu mendapat peringatan di **${guild.name}**.\nAlasan: ${reason}`, allowedMentions: { parse: [] } }).catch(() => {});
    await logToModLogs(guild, new EmbedBuilder().setColor('#E5484D').setDescription(`## Peringatan dari dashboard (${warn.id})`)
      .addFields({ name: 'Member', value: `<@${member.id}>`, inline: true }, { name: 'Alasan', value: reason }).setTimestamp());
  } else if (action === 'mute') {
    const minutes = Number(body.minutes);
    if (![5, 10, 60, 360, 1440, 10080].includes(minutes)) throw new FieldError('Pilih lamanya dulu.', 'lama');
    await member.timeout(minutes * 60000, reason);
    log('MOD_TIMEOUT', `${minutes} menit, ${reason}`);
  } else if (action === 'unmute') {
    await member.timeout(null);
    log('MOD_UNTIMEOUT', '');
  } else if (action === 'kick') {
    await member.kick(reason);
    log('MOD_KICK');
  } else if (action === 'ban') {
    await guild.members.ban(member.id, { reason, deleteMessageSeconds: body.wipe === true ? 604800 : 0 });
    log('MOD_BAN');
  } else throw new Error('Tindakan tidak dikenal.');
  return readMembers(client, guild, body.query);
}

const readModeration = (guildId) => {
  const s = getGuildSettings(guildId);
  return {
    antiInvite: Boolean(s.automodAntiInvite), antiLink: Boolean(s.automodAntiLink), antiMention: Boolean(s.automodAntiMention),
    trap: Boolean(s.honeypotEnabled && s.honeypotChannelId), trapChannelId: s.honeypotChannelId || null,
  };
};

async function saveModeration(guild, body, pick) {
  const trapChannelId = pick.channel(body.trapChannelId, 'trapChannelId');
  const trap = body.trap === true;
  const s = getGuildSettings(guild.id);
  if (trap && !trapChannelId) throw new FieldError('Pilih channel jebakannya dulu.', 'trapChannelId');
  // Channel yang dipakai member biasa tidak boleh jadi jebakan, karena yang menulis langsung di-ban.
  const usedElsewhere = Object.entries(s).some(([k, v]) => k.endsWith('ChannelId') && k !== 'honeypotChannelId' && v === trapChannelId);
  if (trap && usedElsewhere) throw new FieldError('Channel itu dipakai fitur lain. Pakai channel khusus.', 'trapChannelId');
  const wasOn = readModeration(guild.id);
  if (trap && (!wasOn.trap || wasOn.trapChannelId !== trapChannelId)) {
    const channel = await guild.channels.fetch(trapChannelId);
    await upsertPanelToChannel(guild, guild.id, 'dont-chat', channel); // papan peringatan dipasang sebelum jebakannya hidup
  }
  updateGuildSettings(guild.id, {
    automodAntiInvite: body.antiInvite === true, automodAntiLink: body.antiLink === true, automodAntiMention: body.antiMention === true,
    honeypotChannelId: trapChannelId, honeypotEnabled: trap,
  });
}

/* ---------- panel embed ---------- */
// Di dashboard channel ditulis #nama, di Discord dikirim sebagai <#id>.
async function channelNames(guild) {
  return [...(await guild.channels.fetch()).values()].filter(Boolean).map((c) => [c.id, c.name]).sort((a, b) => b[1].length - a[1].length);
}
const toNames = (text, names) => text.replace(/<#(\d+)>/g, (all, id) => { const n = names.find(([x]) => x === id); return n ? `#${n[1]}` : all; });
const toIds = (text, names) => text.replace(/#([^\s#*`<>()[\],]+)/g, (all, word) => {
  const n = names.find(([, name]) => word === name || (word.startsWith(name) && /^[.:;!?]+$/.test(word.slice(name.length))));
  return n ? `<#${n[0]}>${word.slice(n[1].length)}` : all;
});

async function readPanels(guild) {
  const names = await channelNames(guild);
  const s = getGuildSettings(guild.id);
  return {
    panels: Object.entries(PANEL_BUILDERS).map(([key, def]) => {
      const embed = buildPanel(key, guild.id).embeds[0];
      const [, title, body] = splitPanel(embed);
      const own = s.panels?.[key];
      return {
        key, name: def.label.slice(3), title, body: toNames(body, names), color: own?.color || DAPWAVE_COLOR,
        picture: own && own.picture !== null ? own.picture : PANEL_BANNER[key] || key,
        fields: (embed.data.fields || []).map((f) => ({ name: f.name, value: f.value })),
        buttons: buildPanel(key, guild.id).components.flatMap((r) => r.components.map((b) => b.data.label)),
        channelId: s[def.channelKey] || null, sent: Boolean(s[def.msgKey]), dynamic: Boolean(def.dynamic), changed: Boolean(own),
      };
    }),
  };
}

async function savePanel(guild, body, pick) {
  const def = Object.hasOwn(PANEL_BUILDERS, body.key) && PANEL_BUILDERS[body.key];
  if (!def) throw new Error('Panel tidak dikenal.');
  const panels = { ...getGuildSettings(guild.id).panels };
  if (body.reset === true) delete panels[body.key];
  else {
    const title = str(body.title, 200).replace(/\s+/g, ' ');
    const text = str(body.body, 3500);
    if (!title) throw new FieldError('Judulnya masih kosong.', 'title');
    if (!text && !def.dynamic) throw new FieldError('Isinya masih kosong.', 'body');
    panels[body.key] = {
      title, body: toIds(text, await channelNames(guild)),
      color: /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : DAPWAVE_COLOR,
      picture: pick.picture(body.picture, 'picture'),
    };
  }
  const channelId = body.reset ? undefined : pick.channel(body.channelId, 'channelId');
  const s = getGuildSettings(guild.id);
  // Pindah channel berarti pesan lamanya tidak bisa diedit lagi, jadi dikirim baru.
  const moved = channelId !== undefined && channelId !== (s[def.channelKey] || null);
  updateGuildSettings(guild.id, { panels, ...(moved && { [def.channelKey]: channelId, [def.msgKey]: null }) });
}

async function sendPanel(guild, body, pick) {
  await savePanel(guild, body, pick);
  const channelId = getGuildSettings(guild.id)[PANEL_BUILDERS[body.key].channelKey];
  if (!channelId) throw new FieldError('Pilih channelnya dulu.', 'channelId');
  const result = await upsertPanelToChannel(guild, guild.id, body.key, await guild.channels.fetch(channelId));
  return { ...(await readPanels(guild)), action: result.action };
}

/* ---------- pengumuman ---------- */
const readAnnouncements = (guildId) => ({ queue: announcements.readQueue(guildId), history: announcements.readHistory(guildId) });

/* ---------- cadangan ---------- */
const collect = (ctx) => (guildId) => ({ modules: { ...ctx.readModules(guildId) }, panels: getGuildSettings(guildId).panels || {} });
const readBackups = (guildId) => ({ backups: backups.listBackups(guildId) });

async function restore(ctx, guild, file) {
  const data = backups.checkBackup(guild.id, file);
  backups.saveBackup(guild, collect(ctx)(guild.id), 'sebelum-pulih');
  const pick = await ctx.pickers(guild);
  const failed = [];
  for (const name of ctx.moduleNames) {
    const body = data.modules[name];
    if (!body || typeof body !== 'object') continue;
    // Gambar unggahan tidak ikut dicadangkan. Kalau sudah dihapus, bagian itu dikosongkan.
    for (const key of ['picture', 'cardBackground']) if (body[key] && body[key] !== 'card' && !pictures.isPicture(guild.id, body[key])) body[key] = '';
    try {
      await ctx.saveModule(guild, name, body, pick);
    } catch (err) {
      failed.push({ name, error: err.message });
    }
  }
  const panels = {};
  for (const [key, p] of Object.entries(data.panels || {})) {
    if (!Object.hasOwn(PANEL_BUILDERS, key) || !p || typeof p !== 'object') continue;
    panels[key] = {
      title: str(p.title, 200), body: str(p.body, 3500), color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : DAPWAVE_COLOR,
      picture: p.picture && !pictures.isPicture(guild.id, p.picture) ? null : p.picture ?? null,
    };
  }
  updateGuildSettings(guild.id, { panels });
  return { failed, modules: ctx.readModules(guild.id), ...readBackups(guild.id) };
}

/* ---------- alamat API ---------- */
function registerPages(app, client, route, ctx) {
  const base = '/api/dashboard/guilds/:guildId';
  const READ = {
    tickets: (_req, guild) => ({ tickets: readTickets(guild) }),
    reports: (_req, guild) => readReports(guild),
    panels: (_req, guild) => readPanels(guild),
    announce: (_req, guild) => readAnnouncements(guild.id),
    backup: (_req, guild) => readBackups(guild.id),
  };
  const ACT = {
    tickets: (body, guild) => actTicket(client, guild, body),
    reports: (body, guild) => actReport(client, guild, body),
    members: (body, guild) => (body.action ? actMember(client, guild, body) : readMembers(client, guild, body.query)),
    async panels(body, guild) {
      const pick = await ctx.pickers(guild);
      if (body.send === true) return sendPanel(guild, body, pick);
      await savePanel(guild, body, pick);
      return readPanels(guild);
    },
    async announce(body, guild) {
      if (body.cancel) announcements.cancel(guild.id, String(body.cancel));
      else {
        const msg = ctx.cleanAnnouncement(body.msg || {}, await ctx.pickers(guild));
        if (body.at) announcements.schedule(guild.id, msg, body.at);
        else await announcements.sendNow(guild, msg);
      }
      return readAnnouncements(guild.id);
    },
    async pictures(body, guild) {
      if (body.remove) pictures.removeUpload(guild.id, String(body.remove));
      else if (body.read) return pictures.readUpload(guild.id, String(body.read));
      const added = body.data ? pictures.addUpload(guild.id, body) : null;
      return { pictures: pictures.listUploads(guild.id), added: added?.id || null };
    },
    async backup(body, guild) {
      if (body.download === true) return backups.pack(guild, collect(ctx)(guild.id));
      if (body.create === true) backups.saveBackup(guild, collect(ctx)(guild.id), 'manual');
      else if (body.restore) return restore(ctx, guild, backups.readBackup(guild.id, String(body.restore)));
      else if (body.file) return restore(ctx, guild, body.file);
      return readBackups(guild.id);
    },
  };
  app.get(`${base}/:name/data`, route(Object.keys(READ), (req, guild) => READ[req.params.name](req, guild)));
  app.post(`${base}/:name/data`, route(Object.keys(ACT), (req, guild) => ACT[req.params.name](req.body || {}, guild)));

  client.once('clientReady', () => {
    announcements.startAnnouncementScheduler(client);
    backups.startDailyBackup(client, collect(ctx));
  });
}

const countOpen = (guildId) => ({
  tickets: store.listTickets(guildId).filter((t) => t.status === 'Open').length,
  reports: store.listBugReports(guildId).filter((b) => b.status === 'Open').length,
});

module.exports = { registerPages, readModeration, saveModeration, countOpen };
