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
    card: true,
    cardTitle: 'SELAMAT DATANG',
  },
  leave: { content: '**{username}** baru saja keluar dari {server}.', card: false, cardTitle: '' },
};

// Sebelum dashboard pernah menyimpan, perilaku lama dipertahankan.
function getGreeting(guildId, type) {
  const settings = getGuildSettings(guildId);
  const legacy = getGuildConfig(guildId).welcome;
  const saved = settings.greetings?.[type] || {};
  const isJoin = type === 'join';
  return {
    ...DEFAULTS[type],
    enabled: isJoin ? legacy.enabled : false,
    ...saved,
    channelId: (isJoin ? settings.welcomeChannelId || legacy.channelId : settings.leaveChannelId) || null,
    embed: { ...EMPTY_EMBED, ...saved.embed },
  };
}

function saveGreeting(guildId, type, { channelId, ...data }) {
  const greetings = getGuildSettings(guildId).greetings || {};
  updateGuildSettings(guildId, {
    greetings: { ...greetings, [type]: { ...greetings[type], ...data } },
    ...(channelId !== undefined && { [type === 'join' ? 'welcomeChannelId' : 'leaveChannelId']: channelId }),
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
