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
 * Susunan panel 1-embed:
 * 1. # Judul \n -# Subjudul \n\n <isi> di description
 * 2. Banner di bagian bawah memakai setImage('attachment://banner.png')
 * 3. Footer: DapCode • dapcode.pages.dev
 * 4. Tombol di bawah embed
 */
function buildHeaderBannerPanel({
  panelKey,
  bannerFile,
  altText,
  heading,
  subheading,
  body,
  fields = [],
  components = [],
  inBannerSubdir = true,
}) {
  const filePath = bannerFile ? resolveAssetFile(bannerFile, inBannerSubdir) : null;
  const files = [];
  const fullDescription = [`-# ${subheading}`, '', body].join('\n');

  const embed = new EmbedBuilder()
    .setColor(DAPWAVE_COLOR)
    .setTitle(heading)
    .setDescription(fullDescription)
    .setFooter({ text: FOOTER_TEXT });

  if (fields.length > 0) embed.addFields(fields);

  if (filePath) {
    files.push(
      new AttachmentBuilder(filePath, {
        name: 'banner.png',
        description: altText,
      })
    );
    embed.setImage('attachment://banner.png');
  } else if (bannerFile) {
    console.warn(`[Panels] Banner "${bannerFile}" tidak ditemukan untuk "${panelKey}".`);
  }

  return {
    embeds: [embed],
    components,
    files,
    hasBanner: Boolean(filePath),
  };
}

// === 02–17: SEMUA PANEL DENGAN # JUDUL & -# SUBJUDUL ===

function buildRulesPanel(settings) {
  const dontChatRef = chMention(settings.honeypotChannelId, 'dont-chat');
  return buildHeaderBannerPanel({
    panelKey: 'rules',
    bannerFile: 'rules.png',
    altText: 'Banner Peraturan DapCode',
    heading: 'Aturan main di DapCode',
    subheading: 'Berlaku untuk semua member, termasuk admin',
    body: [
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

function buildAnnouncementsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setEmoji('🛍️').setLabel('Buka toko').setStyle(ButtonStyle.Link).setURL('https://dapcode.pages.dev')
  );
  return buildHeaderBannerPanel({
    panelKey: 'announcements',
    bannerFile: 'announcements.png',
    altText: 'Banner Pengumuman DapCode',
    heading: 'DapCode sudah buka',
    subheading: 'Info resmi hanya dikirim di channel ini',
    body: 'DapCode menjual source code website siap pakai, lengkap dengan panduannya. Info penting, promo, dan perubahan aturan akan diumumkan di sini.',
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

  return buildHeaderBannerPanel({
    panelKey: 'get-roles',
    bannerFile: 'get-roles.png',
    altText: 'Banner Pilih Peran DapCode',
    heading: 'Pilih peranmu',
    subheading: 'Biar kamu dapat info yang cocok',
    body: 'Pilih yang paling cocok, boleh lebih dari satu. Klik lagi untuk melepas.',
    components: [row1, row2],
  });
}

function buildLeaderboardPanel(settings, guildId) {
  const { entries, totalDonors, grandTotal } = getDonationLeaderboard(guildId, 10);
  const body =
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

  return buildHeaderBannerPanel({
    panelKey: 'leaderboard',
    bannerFile: 'donation.png',
    altText: 'Banner Donatur Teratas DapCode',
    heading: 'Donatur teratas',
    subheading: 'Diperbarui otomatis setiap ada donasi masuk',
    body,
    fields,
    components,
  });
}

function buildProductShowcasePanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setEmoji('🛍️').setLabel('Lihat di toko').setStyle(ButtonStyle.Link).setURL('https://dapcode.pages.dev'),
    new ButtonBuilder().setEmoji('🛒').setLabel('Beli di Lynk').setStyle(ButtonStyle.Link).setURL('https://lynk.id/dapwave/471jgg8pdn3r')
  );

  return buildHeaderBannerPanel({
    panelKey: 'product-showcase',
    bannerFile: 'restoflow.png',
    altText: 'Banner RestoFlow DapCode',
    heading: 'RestoFlow',
    subheading: 'Website restoran, Rp100.000',
    body: 'Source code website restoran, siap diganti nama, menu, dan fotonya.',
    fields: [
      { name: 'Bentuk', value: 'File ZIP dan panduan', inline: true },
      { name: 'Cocok untuk', value: 'Restoran, kafe, freelancer', inline: true },
    ],
    components: [row],
    inBannerSubdir: false,
  });
}

function buildNewReleasesPanel(settings) {
  const getRolesRef = chMention(settings.getRolesChannelId, 'get-roles');
  return buildHeaderBannerPanel({
    panelKey: 'new-releases',
    bannerFile: 'new-releases.png',
    altText: 'Banner Rilisan Terbaru DapCode',
    heading: 'Rilisan terbaru',
    subheading: 'Dikabarkan otomatis dari toko DapCode',
    body: `Setiap produk baru di DapCode otomatis dikabarkan di channel ini. Mau diberi tahu? Ambil role Kabari Produk Baru di ${getRolesRef}.`,
  });
}

function buildPublicChangelogPanel() {
  return buildHeaderBannerPanel({
    panelKey: 'public-changelog',
    bannerFile: 'public-changelog.png',
    altText: 'Banner Catatan Pembaruan DapCode',
    heading: 'Catatan pembaruan',
    subheading: 'Yang ditambah, diperbaiki, dan diubah',
    body: 'Perbaikan dan tambahan di produk serta toko DapCode dicatat di sini.',
  });
}

function buildReviewsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setEmoji('🛍️').setLabel('Buka toko').setStyle(ButtonStyle.Link).setURL('https://dapcode.pages.dev')
  );
  return buildHeaderBannerPanel({
    panelKey: 'reviews',
    bannerFile: 'reviews.png',
    altText: 'Banner Ulasan Pembeli DapCode',
    heading: 'Ulasan pembeli',
    subheading: 'Ditulis oleh orang yang sudah beli',
    body: 'Ulasan dari pembeli DapCode tampil di sini. Sudah beli? Tulis ulasanmu di toko. Kritik juga boleh, itu yang bikin produk kami makin bagus.',
    components: [row],
  });
}

function buildGeneralPanel() {
  return buildHeaderBannerPanel({
    panelKey: 'general',
    bannerFile: 'general.png',
    altText: 'Banner General DapCode',
    heading: 'Ceritain tentang kamu',
    subheading: 'Tempat ngobrol santai semua member',
    body: 'Tulis namamu, lagi bikin website apa, dan bagian yang paling bikin pusing.',
  });
}

function buildShowcasePanel() {
  return buildHeaderBannerPanel({
    panelKey: 'showcase',
    bannerFile: 'showcase.png',
    altText: 'Banner Showcase DapCode',
    heading: 'Tunjukkan karyamu',
    subheading: 'Website yang belum selesai juga boleh',
    body: 'Kirim gambar, link, dan cerita singkat tentang websitemu. Hargai karya orang lain dan beri masukan yang membantu.',
  });
}

function buildDevTalkPanel(settings) {
  const bugRef = chMention(settings.bugPanelChannelId, 'bug-reports');
  return buildHeaderBannerPanel({
    panelKey: 'dev-talk',
    bannerFile: 'dev-talk.png',
    altText: 'Banner Dev Talk DapCode',
    heading: 'Tanya dan bantu sesama',
    subheading: 'Untuk error, tips, dan obrolan koding',
    body: `Mau tanya error? Tulis apa yang kamu coba, pesan errornya, dan potongan kodenya. Hapus token dan password sebelum mengirim. Masalah produk DapCode dilaporkan di ${bugRef}.`,
  });
}

function buildSuggestionsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('idea_panel_open').setEmoji('💡').setLabel('Tulis ide').setStyle(ButtonStyle.Success)
  );
  return buildHeaderBannerPanel({
    panelKey: 'suggestions',
    bannerFile: 'suggestions.png',
    altText: 'Banner Titip Ide DapCode',
    heading: 'Mau website apa berikutnya?',
    subheading: 'Ide yang paling banyak dipilih kami lihat duluan',
    body: 'Tekan tombol di bawah, tulis idemu, lalu yang lain bisa ikut memilih.',
    components: [row],
  });
}

function buildFaqPanel(settings) {
  const openTicketRef = chMention(settings.openTicketChannelId || settings.supportPanelChannelId, 'open-ticket');
  return buildHeaderBannerPanel({
    panelKey: 'faq',
    bannerFile: 'faq.png',
    altText: 'Banner Tanya Jawab DapCode',
    heading: 'Tanya jawab',
    subheading: 'Baca ini dulu sebelum membeli',
    body: [
      '### Apa yang saya dapat?',
      'File ZIP berisi source code dan panduan pemasangan.',
      '',
      '### Bayarnya lewat mana?',
      'Lewat Lynk.id, dari tombol beli di dapcode.pages.dev.',
      '',
      '### Boleh dipakai untuk klien?',
      'Boleh. Yang tidak boleh adalah menjual ulang atau membagikan source code-nya.',
      '',
      '### Bisa refund?',
      'Tidak, karena produknya digital. Cek demo dan detailnya dulu sebelum membeli.',
      '',
      '### Dibuat pakai AI?',
      'Ada bagian yang dibantu AI.',
      '',
      '### Ada masalah setelah beli?',
      `Buat tiket di ${openTicketRef}.`,
    ].join('\n'),
  });
}

function buildOpenTicketPanel(settings) {
  const faqRef = chMention(settings.faqChannelId, 'faq');
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('sup_panel_create').setEmoji('🎫').setLabel('Buat tiket').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('sup_panel_mine').setEmoji('📋').setLabel('Tiket saya').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('sup_panel_guide').setEmoji('📖').setLabel('Panduan').setStyle(ButtonStyle.Secondary)
  );

  return buildHeaderBannerPanel({
    panelKey: 'open-ticket',
    bannerFile: 'open-ticket.png',
    altText: 'Banner Pusat Bantuan DapCode',
    heading: 'Pusat bantuan DapCode',
    subheading: 'Tiketmu hanya dilihat kamu dan tim',
    body: `Buat tiket privat untuk pertanyaan pembelian, pemasangan, atau produk DapCode. Siapkan nama produk dan jelaskan masalahnya. Cek ${faqRef} dulu, siapa tahu jawabannya sudah ada.`,
    components: [row],
  });
}

function buildBugReportsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('bug_panel_report').setEmoji('🐛').setLabel('Lapor bug').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('bug_panel_mine').setEmoji('📋').setLabel('Laporan saya').setStyle(ButtonStyle.Secondary)
  );

  return buildHeaderBannerPanel({
    panelKey: 'bug-reports',
    bannerFile: 'bug-reports.png',
    altText: 'Banner Laporkan Masalah DapCode',
    heading: 'Laporkan masalah',
    subheading: 'Makin lengkap laporannya, makin cepat dicek',
    body: [
      'Tulis nama produk, langkah sampai errornya muncul, dan browser atau perangkat yang dipakai. Tambahkan screenshot kalau ada.',
      '',
      'Status laporan: Baru · Dicek · Selesai · Ditutup',
    ].join('\n'),
    components: [row],
  });
}

function buildDontChatPanel() {
  return buildHeaderBannerPanel({
    panelKey: 'dont-chat',
    bannerFile: 'dont-chat.png',
    altText: 'Banner Jangan Kirim Pesan',
    heading: 'Jangan kirim pesan apa pun',
    subheading: 'Channel jebakan untuk bot spam',
    body: 'Akun yang menulis di sini dianggap bot spam atau akun yang dibajak, lalu otomatis di-ban dari server dan seluruh pesannya dihapus.',
  });
}

const PANEL_BUILDERS = {
  rules: { label: '02-rules', channelKey: 'rulesChannelId', msgKey: 'rulesPanelMessageId', build: (s) => buildRulesPanel(s) },
  announcements: { label: '03-announcements', channelKey: 'announcementsChannelId', msgKey: 'announcementsPanelMessageId', build: () => buildAnnouncementsPanel() },
  'get-roles': { label: '04-get-roles', channelKey: 'getRolesChannelId', msgKey: 'getRolesPanelMessageId', build: (s) => buildGetRolesPanel(s) },
  leaderboard: { label: '05-leaderboard', channelKey: 'donationLeaderboardChannelId', msgKey: 'donationLeaderboardMessageId', build: (s, gid) => buildLeaderboardPanel(s, gid) },
  'product-showcase': { label: '06-product-showcase', channelKey: 'productShowcaseChannelId', msgKey: 'productShowcaseMessageId', build: () => buildProductShowcasePanel() },
  'new-releases': { label: '07-new-releases', channelKey: 'newReleasesChannelId', msgKey: 'newReleasesPanelMessageId', build: (s) => buildNewReleasesPanel(s) },
  'public-changelog': { label: '08-public-changelog', channelKey: 'changelogChannelId', msgKey: 'changelogPanelMessageId', build: () => buildPublicChangelogPanel() },
  reviews: { label: '09-reviews', channelKey: 'reviewsChannelId', msgKey: 'reviewsPanelMessageId', build: () => buildReviewsPanel() },
  general: { label: '10-general', channelKey: 'generalChannelId', msgKey: 'generalPanelMessageId', build: () => buildGeneralPanel() },
  showcase: { label: '11-showcase', channelKey: 'showcaseChannelId', msgKey: 'showcasePanelMessageId', build: () => buildShowcasePanel() },
  'dev-talk': { label: '12-dev-talk', channelKey: 'devTalkChannelId', msgKey: 'devTalkPanelMessageId', build: (s) => buildDevTalkPanel(s) },
  suggestions: { label: '13-suggestions', channelKey: 'suggestionsChannelId', msgKey: 'suggestionsPanelMessageId', build: () => buildSuggestionsPanel() },
  faq: { label: '14-faq', channelKey: 'faqChannelId', msgKey: 'faqMessageId', build: (s) => buildFaqPanel(s) },
  'open-ticket': { label: '15-open-ticket', channelKey: 'openTicketChannelId', msgKey: 'supportPanelMessageId', build: (s) => buildOpenTicketPanel(s) },
  'bug-reports': { label: '16-bug-reports', channelKey: 'bugPanelChannelId', msgKey: 'bugPanelMessageId', build: () => buildBugReportsPanel() },
  'dont-chat': { label: '17-dont-chat', channelKey: 'honeypotChannelId', msgKey: 'honeypotMessageId', build: () => buildDontChatPanel() },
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
      return { ok: true, action: 'edited', channelId: targetChannel.id };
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
  return { ok: true, action: 'sent', channelId: targetChannel.id };
}

function resolveTargetKeys(target) {
  if (target === 'contoh_judul') return ['rules', 'open-ticket', 'bug-reports'];
  if (target === 'semua') return Object.keys(PANEL_BUILDERS);
  return PANEL_BUILDERS[target] ? [target] : [];
}

async function sendDensityTestVariants(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const settings = getGuildSettings(interaction.guildId);
  const botSetupId = settings.botSetupChannelId || interaction.channelId;
  const ch = await interaction.guild.channels.fetch(botSetupId).catch(() => interaction.channel);
  const dontChatRef = chMention(settings.honeypotChannelId, 'dont-chat');

  const isi = [
    '1. Saling sopan. Tanpa SARA, hinaan, dan konten dewasa.',
    '2. Jangan spam atau promosi tanpa izin admin.',
    '3. ZIP yang dibeli boleh dipakai untuk usaha sendiri atau proyek klien, tapi tidak boleh dijual ulang atau dibagikan sebagai source code.',
    '4. Jangan kirim password, kode OTP, token, atau data kartu ke siapa pun, termasuk admin.',
    '5. Beli hanya lewat dapcode.pages.dev atau lynk.id/dapwave.',
    `6. Jangan menulis apa pun di ${dontChatRef}. Akunmu akan otomatis di-ban.`,
    'Melanggar bisa kena peringatan, timeout, atau ban.',
  ].join('\n');

  const variants = [
    { label: 'Versi A', description: `# Aturan Main\n-# Berlaku untuk semua member\n${isi}` },
    { label: 'Versi B', description: `## Aturan Main\n-# Berlaku untuk semua member\n${isi}` },
    { label: 'Versi C', description: `**Aturan Main**\n-# Berlaku untuk semua member\n${isi}` },
  ];

  const bannerPath = resolveAssetFile('rules.png', true);
  const sentIds = [];

  for (const v of variants) {
    // Log JSON.stringify sebelum mengirim untuk memastikan hanya satu \n di antara judul, subjudul, dan isi
    console.log(`[DensityTest] ${v.label}:`, JSON.stringify(v.description));

    const embed = new EmbedBuilder()
      .setColor(DAPWAVE_COLOR)
      .setDescription(v.description)
      .setFooter({ text: FOOTER_TEXT });

    const files = [];
    if (bannerPath) {
      files.push(new AttachmentBuilder(bannerPath, { name: 'banner.png', description: 'Banner Peraturan DapCode' }));
      embed.setImage('attachment://banner.png');
    }

    const msg = await ch.send({
      content: v.label,
      embeds: [embed],
      files,
    });
    sentIds.push(msg.id);
  }

  updateGuildSettings(interaction.guildId, {
    densityTestChannelId: ch.id,
    densityTestMessageIds: sentIds,
  });

  await safeReply(interaction, {
    content: `Ketiga contoh (**Versi A**, **Versi B**, **Versi C**) berhasil dikirim ke <#${ch.id}> dan isi description sudah dicetak ke log Console! Pilih versi yang paling pas, nanti saya terapkan ke semua panel 02–17 & hapus ketiga contoh ini.`,
    ephemeral: true,
  });
}

async function handleSetupPanels(interaction) {
  if (!isStaffOrAdmin(interaction.member)) {
    return safeReply(interaction, { content: 'Perintah `/setup-panels` khusus untuk admin.', ephemeral: true });
  }

  const target = interaction.options.getString('target', true);
  if (target === 'density_abc') {
    return sendDensityTestVariants(interaction);
  }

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
    results.push(`• **${def.label}**: ${res.action === 'edited' ? 'diperbarui (edit)' : 'dikirim'} ke <#${res.channelId}>`);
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
  PANEL_BUILDERS,
  handleSetupPanels,
  handlePanelButtons,
};
