const fs = require('fs');
const path = require('path');
const {
  AttachmentBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const {
  getGuildSettings,
  updateGuildSettings,
  getDonationLeaderboard,
  formatRupiah,
  addAuditLog,
} = require('../../dapcodeStore');
const { safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');

const ROOT_DIR = path.join(__dirname, '..', '..', '..');
const FOOTER_TEXT = 'DapCode • dapcode.pages.dev';
const DAPWAVE_COLOR = '#23896F';

function chMention(id, fallbackName) {
  return id ? `<#${id}>` : `#${fallbackName}`;
}

function resolveAssetFile(filename, inBannerSubdir = true) {
  const candidates = inBannerSubdir
    ? [
        path.join(ROOT_DIR, 'aset', 'banner', filename),
        path.join(ROOT_DIR, 'assets', 'banner', filename),
      ]
    : [
        path.join(ROOT_DIR, 'aset', filename),
        path.join(ROOT_DIR, 'assets', filename),
      ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * 1 Embed menyatu (Banner langsung di dalam embed yang sama) + warna DapWave (#23896F).
 * Jika file banner belum ada, tetap tampil rapi dengan judul dan dicatat di log.
 */
function buildUnifiedPanel({
  panelKey,
  bannerFile,
  altText,
  title,
  description,
  fields = [],
  components = [],
  inBannerSubdir = true,
}) {
  const filePath = bannerFile ? resolveAssetFile(bannerFile, inBannerSubdir) : null;
  const files = [];

  const embed = new EmbedBuilder()
    .setColor(DAPWAVE_COLOR)
    .setDescription(description)
    .setFooter({ text: FOOTER_TEXT });

  if (fields.length > 0) embed.addFields(fields);

  if (filePath) {
    files.push(
      new AttachmentBuilder(filePath, {
        name: bannerFile,
        description: altText,
      })
    );
    embed.setImage(`attachment://${bannerFile}`);
  } else {
    embed.setTitle(title);
    if (bannerFile) {
      console.warn(`[Panels] Banner "${bannerFile}" belum ditemukan untuk "${panelKey}" — memakai judul biasa.`);
    }
  }

  return {
    embeds: [embed],
    components,
    files,
    hasBanner: Boolean(filePath),
  };
}

function buildRulesPanel(settings) {
  const dontChatRef = chMention(settings.honeypotChannelId, 'dont-chat');
  return buildUnifiedPanel({
    panelKey: 'rules',
    bannerFile: 'rules.png',
    altText: 'Banner Peraturan DapCode',
    title: '📜 Peraturan DapCode',
    description: [
      '1. Saling sopan. Tanpa SARA, hinaan, dan konten dewasa.',
      '2. Jangan spam atau promosi tanpa izin admin.',
      '3. ZIP yang dibeli boleh dipakai untuk usaha sendiri atau proyek klien, tapi tidak boleh dijual ulang atau dibagikan sebagai source code.',
      '4. Jangan kirim password, kode OTP, token, atau data kartu ke siapa pun, termasuk admin.',
      '5. Beli hanya lewat dapcode.pages.dev atau lynk.id/dapwave.',
      `6. Jangan menulis apa pun di ${dontChatRef}. Akunmu akan otomatis di-ban.`,
      '',
      'Melanggar bisa kena peringatan, timeout, atau ban.',
    ].join('\n'),
  });
}

function buildFaqPanel(settings) {
  const openTicketRef = chMention(settings.openTicketChannelId || settings.supportPanelChannelId, 'open-ticket');
  return buildUnifiedPanel({
    panelKey: 'faq',
    bannerFile: 'faq.png',
    altText: 'Banner Yang sering ditanya',
    title: '❓ Yang sering ditanya',
    description: [
      '**Apa yang saya dapat?**',
      'File ZIP berisi source code dan panduan pemasangan.',
      '',
      '**Bayarnya lewat mana?**',
      'Lewat Lynk.id, dari tombol beli di dapcode.pages.dev.',
      '',
      '**Boleh dipakai untuk klien?**',
      'Boleh. Yang tidak boleh adalah menjual ulang atau membagikan source code-nya.',
      '',
      '**Bisa refund?**',
      'Tidak, karena produknya digital. Cek demo dan detailnya dulu sebelum membeli.',
      '',
      '**Dibuat pakai AI?**',
      'Ada bagian yang dibantu AI.',
      '',
      '**Ada masalah setelah beli?**',
      `Buat tiket di ${openTicketRef}.`,
    ].join('\n'),
  });
}

function buildOpenTicketPanel(settings) {
  const faqRef = chMention(settings.faqChannelId, 'faq');
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('sup_panel_create')
      .setEmoji('🎫')
      .setLabel('Buat tiket')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('sup_panel_mine')
      .setEmoji('📋')
      .setLabel('Tiket saya')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('sup_panel_guide')
      .setEmoji('📖')
      .setLabel('Panduan')
      .setStyle(ButtonStyle.Secondary)
  );

  return buildUnifiedPanel({
    panelKey: 'open-ticket',
    bannerFile: 'open-ticket.png',
    altText: 'Banner Butuh bantuan?',
    title: '🎫 Butuh bantuan?',
    description: `Buat tiket privat untuk pertanyaan pembelian, pemasangan, atau produk DapCode. Siapkan nama produk dan jelaskan masalahnya. Cek ${faqRef} dulu, siapa tahu jawabannya sudah ada.`,
    components: [row],
  });
}

function buildBugReportsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('bug_panel_report')
      .setEmoji('🐛')
      .setLabel('Lapor bug')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('bug_panel_mine')
      .setEmoji('📋')
      .setLabel('Laporan saya')
      .setStyle(ButtonStyle.Secondary)
  );

  return buildUnifiedPanel({
    panelKey: 'bug-reports',
    bannerFile: 'bug-reports.png',
    altText: 'Banner Ketemu bug?',
    title: '🐛 Lapor bug',
    description: [
      'Tulis nama produk, langkah sampai errornya muncul, dan browser atau perangkat yang dipakai. Tambahkan screenshot kalau ada.',
      '',
      'Status laporan: Baru · Dicek · Selesai · Ditutup',
    ].join('\n'),
    components: [row],
  });
}

function buildSuggestionsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('idea_panel_open')
      .setEmoji('💡')
      .setLabel('Tulis ide')
      .setStyle(ButtonStyle.Success)
  );

  return buildUnifiedPanel({
    panelKey: 'suggestions',
    bannerFile: 'suggestions.png',
    altText: 'Banner Titip ide website',
    title: '💡 Titip ide website',
    description: 'Mau DapCode bikin website apa berikutnya? Tekan tombol, tulis idemu, lalu yang lain bisa ikut memilih.',
    components: [row],
  });
}

function buildReviewsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setEmoji('🛍️')
      .setLabel('Buka toko')
      .setStyle(ButtonStyle.Link)
      .setURL('https://dapcode.pages.dev')
  );

  return buildUnifiedPanel({
    panelKey: 'reviews',
    bannerFile: 'reviews.png',
    altText: 'Banner Kata pembeli',
    title: '✨ Ulasan pembeli',
    description: 'Ulasan dari pembeli DapCode tampil di sini. Sudah beli? Tulis ulasanmu di toko. Kritik juga boleh, itu yang bikin produk kami makin bagus.',
    components: [row],
  });
}

function buildGetRolesPanel(settings) {
  const r = settings.selfRoleIds || {};
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`selfrole:${r.umkm || 'unset_umkm'}`).setEmoji('🏪').setLabel('Pemilik Usaha').setStyle(ButtonStyle.Secondary).setDisabled(!r.umkm),
    new ButtonBuilder().setCustomId(`selfrole:${r.freelancer || 'unset_freelancer'}`).setEmoji('💼').setLabel('Freelancer').setStyle(ButtonStyle.Secondary).setDisabled(!r.freelancer),
    new ButtonBuilder().setCustomId(`selfrole:${r.pelajar || 'unset_pelajar'}`).setEmoji('🎓').setLabel('Pelajar').setStyle(ButtonStyle.Secondary).setDisabled(!r.pelajar),
    new ButtonBuilder().setCustomId(`selfrole:${r.developer || 'unset_dev'}`).setEmoji('💻').setLabel('Developer').setStyle(ButtonStyle.Secondary).setDisabled(!r.developer)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`selfrole:${r.notifProduk || 'unset_np'}`).setEmoji('🔔').setLabel('Kabari Produk Baru').setStyle(ButtonStyle.Secondary).setDisabled(!r.notifProduk),
    new ButtonBuilder().setCustomId(`selfrole:${r.notifPromo || 'unset_pr'}`).setEmoji('🏷️').setLabel('Kabari Promo').setStyle(ButtonStyle.Secondary).setDisabled(!r.notifPromo)
  );

  return buildUnifiedPanel({
    panelKey: 'get-roles',
    bannerFile: 'get-roles.png',
    altText: 'Banner Kamu yang mana?',
    title: '🎭 Kamu yang mana?',
    description: 'Pilih yang paling cocok, boleh lebih dari satu. Klik lagi untuk melepas.',
    components: [row1, row2],
  });
}

function buildLeaderboardPanel(settings, guildId) {
  const { entries, totalDonors, grandTotal } = getDonationLeaderboard(guildId, 10);
  const desc =
    entries.length === 0
      ? 'Belum ada donatur. Kamu bisa jadi yang pertama.'
      : entries
          .map((e, i) => `**#${i + 1}** ${e.donator} — **${formatRupiah(e.totalAmount)}**${e.count > 1 ? ` (${e.count}x)` : ''}`)
          .join('\n');

  const fields =
    entries.length > 0
      ? [
          { name: 'Total Donatur', value: `${totalDonors} orang`, inline: true },
          { name: 'Total Terkumpul', value: formatRupiah(grandTotal), inline: true },
        ]
      : [];

  const components = [];
  if (settings.donationLinkUrl && settings.donationLinkUrl.startsWith('http')) {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setEmoji('💚').setLabel('Ikut dukung').setStyle(ButtonStyle.Link).setURL(settings.donationLinkUrl)
      )
    );
  }

  return buildUnifiedPanel({
    panelKey: 'leaderboard',
    bannerFile: 'donation.png',
    altText: 'Banner Dukung DapCode',
    title: '🏆 Dukung DapCode',
    description: desc,
    fields,
    components,
  });
}

function buildProductShowcasePanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setEmoji('🛍️').setLabel('Lihat di toko').setStyle(ButtonStyle.Link).setURL('https://dapcode.pages.dev'),
    new ButtonBuilder().setEmoji('🛒').setLabel('Beli di Lynk').setStyle(ButtonStyle.Link).setURL('https://lynk.id/dapwave/471jgg8pdn3r')
  );

  return buildUnifiedPanel({
    panelKey: 'product-showcase',
    bannerFile: 'restoflow.png',
    altText: 'Pratinjau produk RestoFlow dari DapCode',
    title: '🛍️ RestoFlow',
    description: 'Source code website restoran, siap diganti nama, menu, dan fotonya.',
    fields: [
      { name: 'Harga', value: 'Rp100.000', inline: true },
      { name: 'Bentuk', value: 'File ZIP dan panduan', inline: true },
      { name: 'Cocok untuk', value: 'Restoran, kafe, freelancer', inline: false },
    ],
    components: [row],
    inBannerSubdir: false,
  });
}

const PANEL_BUILDERS = {
  'open-ticket': { label: 'open-ticket', channelKey: 'openTicketChannelId', msgKey: 'supportPanelMessageId', build: (s) => buildOpenTicketPanel(s) },
  'bug-reports': { label: 'bug-reports', channelKey: 'bugPanelChannelId', msgKey: 'bugPanelMessageId', build: () => buildBugReportsPanel() },
  rules: { label: 'rules', channelKey: 'rulesChannelId', msgKey: 'rulesPanelMessageId', build: (s) => buildRulesPanel(s) },
  faq: { label: 'faq', channelKey: 'faqChannelId', msgKey: 'faqMessageId', build: (s) => buildFaqPanel(s) },
  suggestions: { label: 'suggestions', channelKey: 'suggestionsChannelId', msgKey: 'suggestionsPanelMessageId', build: () => buildSuggestionsPanel() },
  reviews: { label: 'reviews', channelKey: 'reviewsChannelId', msgKey: 'reviewsPanelMessageId', build: () => buildReviewsPanel() },
  'get-roles': { label: 'get-roles', channelKey: 'getRolesChannelId', msgKey: 'getRolesPanelMessageId', build: (s) => buildGetRolesPanel(s) },
  leaderboard: { label: 'leaderboard', channelKey: 'donationLeaderboardChannelId', msgKey: 'donationLeaderboardMessageId', build: (s, gid) => buildLeaderboardPanel(s, gid) },
  'product-showcase': { label: 'product-showcase', channelKey: 'productShowcaseChannelId', msgKey: 'productShowcaseMessageId', build: () => buildProductShowcasePanel() },
};

async function upsertPanelToChannel(guild, guildId, panelKey, targetChannel, saveMessageId = true) {
  const def = PANEL_BUILDERS[panelKey];
  if (!def) return { ok: false, error: 'Panel tidak dikenal.' };

  const settings = getGuildSettings(guildId);
  const built = def.build(settings, guildId);

  if (saveMessageId && settings[def.msgKey]) {
    const existing = await targetChannel.messages.fetch(settings[def.msgKey]).catch(() => null);
    if (existing) {
      await existing.edit({
        embeds: built.embeds,
        components: built.components,
        files: built.files,
        attachments: [],
      });
      return { ok: true, action: 'edited', channelId: targetChannel.id, hasBanner: built.hasBanner };
    }
  }

  const sent = await targetChannel.send({
    embeds: built.embeds,
    components: built.components,
    files: built.files,
  });
  if (saveMessageId) {
    updateGuildSettings(guildId, {
      [def.channelKey]: targetChannel.id,
      [def.msgKey]: sent.id,
    });
  }
  return { ok: true, action: 'sent', channelId: targetChannel.id, hasBanner: built.hasBanner };
}

function resolveTargetKeys(target) {
  if (target === 'contoh_banner') return ['open-ticket', 'bug-reports', 'rules'];
  if (target === 'semua') return Object.keys(PANEL_BUILDERS);
  return PANEL_BUILDERS[target] ? [target] : [];
}

async function handleSetupPanels(interaction) {
  if (!isStaffOrAdmin(interaction.member)) {
    return safeReply(interaction, { content: 'Perintah `/setup-panels` khusus untuk admin.', ephemeral: true });
  }

  const target = interaction.options.getString('target', true);
  const keys = resolveTargetKeys(target);
  const settings = getGuildSettings(interaction.guildId);
  const firstBuilt = PANEL_BUILDERS[keys[0]].build(settings, interaction.guildId);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`panel_pub:preview:${target}:${interaction.user.id}`)
      .setEmoji('🧪')
      .setLabel('Kirim ke bot-setup')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`panel_pub:live:${target}:${interaction.user.id}`)
      .setEmoji('🚀')
      .setLabel('Kirim ke Channel Asli')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`panel_pub:cancel:${target}:${interaction.user.id}`)
      .setEmoji('✖️')
      .setLabel('Batal')
      .setStyle(ButtonStyle.Secondary)
  );

  await safeReply(interaction, {
    content: `**Pratinjau Panel (${keys.join(', ')})** — Hanya terlihat oleh admin.`,
    embeds: firstBuilt.embeds,
    files: firstBuilt.files,
    components: [row],
    ephemeral: true,
  });
}

async function handlePanelButtons(interaction) {
  if (!interaction.customId.startsWith('panel_pub:')) return false;

  const [, mode, target, actorId] = interaction.customId.split(':');
  if (!isStaffOrAdmin(interaction.member) || interaction.user.id !== actorId) {
    await safeReply(interaction, { content: 'Pratinjau ini hanya dapat dikonfirmasi oleh admin yang membukanya.', ephemeral: true });
    return true;
  }

  if (mode === 'cancel') {
    await interaction.update({ content: 'Pengiriman panel dibatalkan.', embeds: [], components: [], attachments: [] });
    return true;
  }

  await interaction.deferUpdate();
  const settings = getGuildSettings(interaction.guildId);
  const keys = resolveTargetKeys(target);
  const results = [];

  for (const key of keys) {
    const def = PANEL_BUILDERS[key];
    let targetChannel = null;

    if (mode === 'preview') {
      const botSetupId = settings.botSetupChannelId || interaction.channelId;
      targetChannel = await interaction.guild.channels.fetch(botSetupId).catch(() => interaction.channel);
    } else {
      const configuredId = settings[def.channelKey] || (key === 'open-ticket' ? settings.supportPanelChannelId : null);
      if (!configuredId) {
        results.push(`• **${def.label}**: gagal (atur channel di \`/settings\` dulu)`);
        continue;
      }
      targetChannel = await interaction.guild.channels.fetch(configuredId).catch(() => null);
    }

    if (!targetChannel?.isTextBased()) {
      results.push(`• **${def.label}**: gagal (channel tidak ditemukan)`);
      continue;
    }

    const res = await upsertPanelToChannel(interaction.guild, interaction.guildId, key, targetChannel, mode === 'live');
    results.push(`• **${def.label}**: ${res.action === 'edited' ? 'diperbarui' : 'dikirim'} ke <#${res.channelId}>`);
  }

  addAuditLog({
    guildId: interaction.guildId,
    action: `SETUP_PANELS_${mode.toUpperCase()}`,
    actorId: interaction.user.id,
    targetId: target,
    details: results.join(' | '),
  });

  await interaction.editReply({
    content: `**Hasil Pengiriman Panel:**\n${results.join('\n')}`,
    embeds: [],
    components: [],
    attachments: [],
  });
  return true;
}

module.exports = {
  DAPWAVE_COLOR,
  FOOTER_TEXT,
  buildRulesPanel,
  buildFaqPanel,
  buildOpenTicketPanel,
  buildBugReportsPanel,
  buildSuggestionsPanel,
  buildReviewsPanel,
  buildGetRolesPanel,
  buildLeaderboardPanel,
  buildProductShowcasePanel,
  handleSetupPanels,
  handlePanelButtons,
};
