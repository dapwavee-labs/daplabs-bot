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
const { pictureAttachment } = require('../pictures');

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
 * Fungsi seragam buatPanel untuk semua panel folder 02 sampai 17:
 * .setDescription(`## ${judul.trim()}\n${isi.trim()}`)
 * Tanpa subjudul, tanpa setTitle, rata kiri, banner di bawah, warna DapWave #23896F.
 */
function buatPanel({
  panelKey,
  bannerFile,
  altText,
  judul,
  isi,
  fields = [],
  components = [],
  inBannerSubdir = true,
}) {
  const filePath = bannerFile ? resolveAssetFile(bannerFile, inBannerSubdir) : null;
  const files = [];
  const description = `## ${judul.trim()}\n${isi.trim()}`;

  const embed = new EmbedBuilder()
    .setColor(DAPWAVE_COLOR)
    .setDescription(description)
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
    console.warn(`[buatPanel] Banner "${bannerFile}" tidak ditemukan untuk "${panelKey}".`);
  }

  return {
    embeds: [embed],
    components,
    files,
    hasBanner: Boolean(filePath),
  };
}

// === 02–17: SEMUA PANEL POLISHED TANPA SUBJUDUL ===

function buildRulesPanel(settings) {
  const dontChatRef = chMention(settings.honeypotChannelId, 'dont-chat');
  return buatPanel({
    panelKey: '02-rules',
    bannerFile: 'rules.png',
    altText: 'Banner Peraturan DapCode',
    judul: 'Peraturan DapCode',
    isi: [
      '`01` · Saling menghormati. Dilarang SARA, hinaan, dan konten dewasa.',
      '`02` · Dilarang spam atau promosi tanpa izin admin.',
      '`03` · Source code yang dibeli boleh dipakai untuk usaha sendiri atau proyek klien, namun dilarang dijual ulang atau dibagikan kembali.',
      '`04` · Jangan pernah kirim password, kode OTP, token, atau data kartu ke siapa pun, termasuk admin.',
      '`05` · Pembelian resmi hanya melalui **dapcode.pages.dev** atau **lynk.id/dapwave**.',
      `\`06\` · Jangan mengirim pesan apa pun di ${dontChatRef} — akun akan otomatis di-ban.`,
      '',
      '• Pelanggaran dapat dikenakan peringatan, timeout, hingga ban permanen.',
    ].join('\n'),
  });
}

function buildAnnouncementsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setEmoji('🛍️').setLabel('Buka toko').setStyle(ButtonStyle.Link).setURL('https://dapcode.pages.dev')
  );
  return buatPanel({
    panelKey: '03-announcements',
    bannerFile: 'announcements.png',
    altText: 'Banner Pengumuman DapCode',
    judul: 'Pengumuman Resmi',
    isi: 'DapCode menyediakan source code website siap pakai lengkap dengan panduannya. Seluruh informasi penting, promo, dan pembaruan resmi akan diumumkan di channel ini.',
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

  return buatPanel({
    panelKey: '04-get-roles',
    bannerFile: 'get-roles.png',
    altText: 'Banner Pilih Peran DapCode',
    judul: 'Pilih Peran',
    isi: [
      'Pilih peran yang paling sesuai dengan kamu, boleh lebih dari satu.',
      '',
      '• Baris atas — peran profil kamu di komunitas.',
      '• Baris bawah — notifikasi produk baru & promo.',
      '• Klik tombol yang sama lagi untuk melepas peran.',
    ].join('\n'),
    components: [row1, row2],
  });
}

function buildLeaderboardPanel(settings, guildId) {
  const { entries, totalDonors, grandTotal } = getDonationLeaderboard(guildId, 10);
  const isi =
    entries.length === 0
      ? 'Belum ada donatur saat ini. Kamu bisa jadi yang pertama mendukung DapCode.'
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

  return buatPanel({
    panelKey: '05-leaderboard',
    bannerFile: 'donation.png',
    altText: 'Banner Donatur Teratas DapCode',
    judul: 'Top Donatur',
    isi,
    fields,
    components,
  });
}

function buildProductShowcasePanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setEmoji('🛍️').setLabel('Lihat di toko').setStyle(ButtonStyle.Link).setURL('https://dapcode.pages.dev'),
    new ButtonBuilder().setEmoji('🛒').setLabel('Beli di Lynk').setStyle(ButtonStyle.Link).setURL('https://lynk.id/dapwave/471jgg8pdn3r')
  );

  return buatPanel({
    panelKey: '06-product-showcase',
    bannerFile: 'restoflow.png',
    altText: 'Banner RestoFlow DapCode',
    judul: 'RestoFlow',
    isi: 'Source code website restoran siap pakai — tinggal ganti nama, daftar menu, dan fotonya.',
    fields: [
      { name: 'Harga', value: 'Rp100.000', inline: true },
      { name: 'Bentuk', value: 'File ZIP & panduan', inline: true },
      { name: 'Cocok untuk', value: 'Restoran & kafe', inline: true },
    ],
    components: [row],
    inBannerSubdir: false,
  });
}

function buildNewReleasesPanel(settings) {
  const getRolesRef = chMention(settings.getRolesChannelId, 'get-roles');
  return buatPanel({
    panelKey: '07-new-releases',
    bannerFile: 'new-releases.png',
    altText: 'Banner Rilisan Terbaru DapCode',
    judul: 'Rilisan Terbaru',
    isi: `Setiap produk baru dari DapCode otomatis dikabarkan di sini. Ingin dapat notifikasi? Ambil peran **Kabari Produk Baru** di ${getRolesRef}.`,
  });
}

function buildPublicChangelogPanel() {
  return buatPanel({
    panelKey: '08-public-changelog',
    bannerFile: 'public-changelog.png',
    altText: 'Banner Catatan Pembaruan DapCode',
    judul: 'Catatan Pembaruan',
    isi: 'Seluruh penambahan fitur, perbaikan bug, dan pembaruan produk maupun toko DapCode dicatat di sini.',
  });
}

function buildReviewsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setEmoji('🛍️').setLabel('Buka toko').setStyle(ButtonStyle.Link).setURL('https://dapcode.pages.dev')
  );
  return buatPanel({
    panelKey: '09-reviews',
    bannerFile: 'reviews.png',
    altText: 'Banner Ulasan Pembeli DapCode',
    judul: 'Ulasan Pembeli',
    isi: 'Ulasan asli dari pembeli DapCode tampil di sini. Sudah membeli? Tulis ulasanmu di toko — pujian maupun kritik sangat membantu kami berkembang.',
    components: [row],
  });
}

function buildGeneralPanel() {
  return buatPanel({
    panelKey: '10-general',
    bannerFile: 'general.png',
    altText: 'Banner General DapCode',
    judul: 'Ruang Obrolan',
    isi: [
      'Tempat ngobrol santai semua member DapCode. Kenalan dulu, yuk!',
      '',
      '• Tulis namamu dan kesibukan sekarang.',
      '• Lagi bikin website atau proyek apa?',
      '• Bagian mana yang paling seru atau menantang?',
    ].join('\n'),
  });
}

function buildShowcasePanel() {
  return buatPanel({
    panelKey: '11-showcase',
    bannerFile: 'showcase.png',
    altText: 'Banner Showcase DapCode',
    judul: 'Pamer Karya',
    isi: [
      'Tunjukkan website yang sedang atau sudah kamu bangun — yang belum selesai juga boleh.',
      '',
      '• Bagikan tangkapan layar, tautan, dan cerita singkatnya.',
      '• Saling apresiasi dan berikan masukan yang membangun.',
    ].join('\n'),
  });
}

function buildDevTalkPanel(settings) {
  const bugRef = chMention(settings.bugPanelChannelId, 'bug-reports');
  return buatPanel({
    panelKey: '12-dev-talk',
    bannerFile: 'dev-talk.png',
    altText: 'Banner Dev Talk DapCode',
    judul: 'Diskusi Koding',
    isi: [
      'Tempat tanya error, berbagi tips, dan ngobrol seputar koding.',
      '',
      '• Sertakan apa yang sudah dicoba, pesan error, dan potongan kodenya.',
      '• Hapus password dan token sebelum mengirim kode.',
      `• Untuk kendala produk DapCode, laporkan di ${bugRef}.`,
    ].join('\n'),
  });
}

function buildSuggestionsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('idea_panel_open').setEmoji('💡').setLabel('Tulis ide').setStyle(ButtonStyle.Success)
  );
  return buatPanel({
    panelKey: '13-suggestions',
    bannerFile: 'suggestions.png',
    altText: 'Banner Titip Ide DapCode',
    judul: 'Titip Ide',
    isi: [
      'Punya ide website yang ingin DapCode buat berikutnya?',
      '',
      '• Klik tombol di bawah untuk mengirim ide kamu.',
      '• Member lain bisa ikut memilih dengan reaksi 👍 atau 👎.',
    ].join('\n'),
    components: [row],
  });
}

function buildFaqPanel(settings) {
  const openTicketRef = chMention(settings.openTicketChannelId || settings.supportPanelChannelId, 'open-ticket');
  return buatPanel({
    panelKey: '14-faq',
    bannerFile: 'faq.png',
    altText: 'Banner Tanya Jawab DapCode',
    judul: 'Tanya Jawab',
    isi: [
      '**• Apa yang saya dapat?**\n— File ZIP berisi source code lengkap beserta panduan pemasangan.',
      '**• Bayarnya lewat mana?**\n— Melalui Lynk.id lewat tombol beli resmi di **dapcode.pages.dev**.',
      '**• Boleh dipakai untuk klien?**\n— Boleh. Yang dilarang adalah menjual ulang atau membagikan ulang source code-nya.',
      '**• Bisa refund?**\n— Tidak, karena produk bersifat digital. Pastikan cek demo dan detail produk sebelum membeli.',
      '**• Dibuat pakai AI?**\n— Ada bagian yang dibantu AI dan tetap dicek serta dirapikan secara manual.',
      `**• Ada kendala setelah membeli?**\n— Buat tiket bantuan privat di ${openTicketRef}.`,
    ].join('\n\n'),
  });
}

function buildOpenTicketPanel(settings) {
  const faqRef = chMention(settings.faqChannelId, 'faq');
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('sup_panel_create').setEmoji('🎫').setLabel('Buat tiket').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('sup_panel_mine').setEmoji('📋').setLabel('Tiket saya').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('sup_panel_guide').setEmoji('📖').setLabel('Panduan').setStyle(ButtonStyle.Secondary)
  );

  return buatPanel({
    panelKey: '15-open-ticket',
    bannerFile: 'open-ticket.png',
    altText: 'Banner Pusat Bantuan DapCode',
    judul: 'Pusat Bantuan',
    isi: [
      'Buat tiket privat untuk pertanyaan pembelian, pemasangan, atau produk DapCode.',
      '',
      '• Siapkan nama produk dan jelaskan kendalanya.',
      `• Cek ${faqRef} terlebih dahulu, siapa tahu jawabannya sudah tersedia.`,
      '• Jangan bagikan password, kode OTP, atau data kartu sensitif.',
    ].join('\n'),
    components: [row],
  });
}

function buildBugReportsPanel() {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('bug_panel_report').setEmoji('🐛').setLabel('Lapor bug').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('bug_panel_mine').setEmoji('📋').setLabel('Laporan saya').setStyle(ButtonStyle.Secondary)
  );

  return buatPanel({
    panelKey: '16-bug-reports',
    bannerFile: 'bug-reports.png',
    altText: 'Banner Laporkan Masalah DapCode',
    judul: 'Lapor Bug',
    isi: [
      'Menemukan error atau kendala pada produk DapCode? Kirim laporan lewat tombol di bawah.',
      '',
      '• Sebutkan nama produk dan langkah sampai error muncul.',
      '• Sertakan browser atau perangkat yang digunakan.',
      '• Tambahkan screenshot bila ada.',
      '',
      '**• Status Laporan**\n— Baru · Dicek · Selesai · Ditutup',
    ].join('\n'),
    components: [row],
  });
}

function buildDontChatPanel() {
  return buatPanel({
    panelKey: '17-dont-chat',
    bannerFile: 'dont-chat.png',
    altText: 'Banner Jangan Kirim Pesan',
    judul: 'Jangan Kirim Pesan',
    isi: [
      'Channel ini adalah jebakan otomatis untuk bot spam atau akun yang dibajak.',
      '',
      '• Akun yang mengirim pesan di sini akan otomatis di-ban.',
      '• Seluruh pesan dari akun tersebut akan langsung dihapus.',
    ].join('\n'),
  });
}

const PANEL_BUILDERS = {
  rules: { label: '02-rules', channelKey: 'rulesChannelId', msgKey: 'rulesPanelMessageId', build: (s) => buildRulesPanel(s) },
  announcements: { label: '03-announcements', channelKey: 'announcementsChannelId', msgKey: 'announcementsPanelMessageId', build: () => buildAnnouncementsPanel() },
  'get-roles': { label: '04-get-roles', channelKey: 'getRolesChannelId', msgKey: 'getRolesPanelMessageId', build: (s) => buildGetRolesPanel(s) },
  leaderboard: { dynamic: true, label: '05-leaderboard', channelKey: 'donationLeaderboardChannelId', msgKey: 'donationLeaderboardMessageId', build: (s, gid) => buildLeaderboardPanel(s, gid) },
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

// Isi panel yang diubah dari dashboard (settings.panels) menggantikan isi bawaannya.
function buildPanel(panelKey, guildId) {
  const settings = getGuildSettings(guildId);
  const built = PANEL_BUILDERS[panelKey].build(settings, guildId);
  const own = settings.panels?.[panelKey];
  if (!own) return built;

  const embed = built.embeds[0];
  const [, title, body] = splitPanel(embed);
  embed.setColor(own.color).setDescription(`## ${own.title || title}\n${PANEL_BUILDERS[panelKey].dynamic ? body : own.body}`);
  if (own.picture === null) return built; // banner bawaan
  const picture = pictureAttachment(guildId, own.picture);
  embed.setImage(picture ? `attachment://${picture.name}` : null);
  return { ...built, files: picture ? [picture] : [] };
}

const splitPanel = (embed) => /^## (.*)\n([\s\S]*)$/.exec(embed.data.description) || ['', '', embed.data.description];

async function refreshPanel(guild, panelKey, message) {
  const built = buildPanel(panelKey, guild.id);
  return message
    .edit({ embeds: built.embeds, components: built.components, files: built.files, attachments: [] })
    .then(() => true, () => false);
}

async function upsertPanelToChannel(guild, guildId, panelKey, targetChannel, saveMessageId = true) {
  const def = PANEL_BUILDERS[panelKey];
  if (!def) return { ok: false, error: 'Panel tidak dikenal.' };

  const settings = getGuildSettings(guildId);
  const built = buildPanel(panelKey, guildId);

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
  if (target === 'contoh_judul') return ['rules', 'faq', 'open-ticket'];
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
  const firstBuilt = buildPanel(keys[0], interaction.guildId);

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
  buildPanel,
  splitPanel,
  refreshPanel,
  upsertPanelToChannel,
  handleSetupPanels,
  handlePanelButtons,
};
