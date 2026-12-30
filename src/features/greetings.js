// Pengaturan pesan sambutan & pesan keluar yang bisa diubah dari dashboard.
const { EmbedBuilder } = require('discord.js');
const { getGuildSettings, updateGuildSettings } = require('../dapcodeStore');
const { getGuildConfig } = require('../configStore');

const EMPTY_EMBED = {
  enabled: false, color: '#22c55e', authorName: '', authorIcon: '', title: '', description: '',
  thumbnail: true, image: '', footerText: '', footerIcon: '', timestamp: false,
};

const DEFAULTS = {
  join: {
    content: [
      '## Halo {user}, makasih udah mampir!',
      '-# Source code website siap pakai, plus tempat ngobrol bareng',
      '',
      'Mulai dari sini:',
      '1. Baca {rules}',
      '2. Pilih peran kamu di {roles}',
      '3. Lihat produk terbaru di {releases}',
      '4. Kenalan di {general}, lagi bikin website apa?',
    ].join('\n'),
    picture: 'card',
    cardTitle: 'SELAMAT DATANG',
  },
  boost: {
    content: 'Terima kasih {user}! 🌟',
    picture: 'boost',
    cardTitle: 'MAKASIH BOOST-NYA',
    embed: {
      enabled: true,
      color: '#f47fff',
      title: '🌟 New Server Boost',
      description: '{user} baru saja boost server, terima kasih banyak! 🌟\n\n**Boosts**\nServer sekarang memiliki **{boostCount} boosts** · **Level {boostTier}** 💖',
      timestamp: true,
    },
  },
  leave: { content: '**{username}** baru saja keluar dari {server}.', picture: 'card', cardTitle: 'SAMPAI JUMPA' },
};

const CHANNEL_KEYS = { join: 'welcomeChannelId', leave: 'leaveChannelId', boost: 'boostChannelId' };

// Sebelum dashboard pernah menyimpan, perilaku lama dipertahankan.
function getGreeting(guildId, type) {
  const settings = getGuildSettings(guildId);
  const legacy = getGuildConfig(guildId).welcome;
  const saved = settings.greetings?.[type] || {};
  const channelId = settings[CHANNEL_KEYS[type]] || (type === 'join' && legacy.channelId) || null;
  const enabled = {
    join: saved.enabled ?? legacy.enabled,
    leave: saved.enabled ?? false,
    boost: Boolean(channelId) && settings.boostEnabled !== false, // dipakai juga oleh /setup-boost
  }[type];
  // Data lama hanya mengenal card nyala atau mati, dan hanya untuk member masuk.
  // Boost yang tersimpan sebelum bannernya ada ikut memakai banner. Pilihan sesudahnya dihormati.
  const picture = type === 'boost' && !saved.bannerReady ? DEFAULTS.boost.picture : saved.picture ?? (type === 'join' && saved.card === false ? '' : DEFAULTS[type].picture);
  const { card, bannerReady, ...rest } = saved;
  return {
    cardBackground: '',
    ...DEFAULTS[type],
    ...rest,
    cardTitle: saved.cardTitle || DEFAULTS[type].cardTitle,
    picture,
    enabled,
    channelId,
    embed: { ...EMPTY_EMBED, ...DEFAULTS[type].embed, ...saved.embed },
  };
}

function saveGreeting(guildId, type, { channelId, ...data }) {
  const greetings = getGuildSettings(guildId).greetings || {};
  updateGuildSettings(guildId, {
    greetings: { ...greetings, [type]: { ...greetings[type], ...data, ...(type === 'boost' && data.picture !== undefined && { bannerReady: true }) } },
    ...(channelId !== undefined && { [CHANNEL_KEYS[type]]: channelId }),
    ...(type === 'boost' && data.enabled !== undefined && { boostEnabled: data.enabled }),
  });
}

function fill(text, member) {
  const s = getGuildSettings(member.guild.id);
  const ref = (id, fallback) => (id ? `<#${id}>` : fallback);
  const values = {
    user: `<@${member.id}>`,
    username: member.user.globalName || member.user.username,
    server: member.guild.name,
    memberCount: String(member.guild.memberCount),
    boostCount: String(member.guild.premiumSubscriptionCount || 0),
    boostTier: String(member.guild.premiumTier || 0),
    rules: ref(s.rulesChannelId, '#rules'),
    roles: ref(s.getRolesChannelId, '#get-roles'),
    releases: ref(s.newReleasesChannelId, '#new-releases'),
    general: ref(s.generalChannelId, '#general'),
  };
  return String(text || '').replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all);
}

function buildEmbed(cfg, member) {
  if (!cfg.enabled) return null;
  const t = (value, max) => fill(value, member).slice(0, max);
  const embed = new EmbedBuilder().setColor(cfg.color);
  if (cfg.authorName) embed.setAuthor({ name: t(cfg.authorName, 256), iconURL: cfg.authorIcon || undefined });
  if (cfg.title) embed.setTitle(t(cfg.title, 256));
  if (cfg.description) embed.setDescription(t(cfg.description, 4096));
  if (cfg.thumbnail) embed.setThumbnail(member.user.displayAvatarURL({ size: 256 }));
  if (cfg.image) embed.setImage(cfg.image);
  if (cfg.footerText) embed.setFooter({ text: t(cfg.footerText, 2048), iconURL: cfg.footerIcon || undefined });
  if (cfg.timestamp) embed.setTimestamp();
  return embed;
}

module.exports = { getGreeting, saveGreeting, fill, buildEmbed };
