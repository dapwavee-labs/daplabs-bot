const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} = require('discord.js');
const { safeReply } = require('../../utils/rateLimiter');

const BRAND_COLOR = '#22c55e';

function isStaffOrAdmin(member) {
  if (!member?.permissions) return false;
  return (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild)
  );
}

const HELP_SECTIONS = {
  general: {
    title: 'DapCode Assistant — General',
    description: 'Panduan umum untuk navigasi, polling, dan leaderboard komunitas.',
    fields: [
      { name: '/help', value: 'Menampilkan panduan command berdasarkan kategori.' },
      { name: '/ping', value: 'Cek status aktif, latency, dan uptime bot.' },
      { name: '/poll', value: 'Buat voting / polling interaktif dengan persentase real-time.' },
      { name: '/donation-leaderboard', value: 'Lihat papan peringkat donatur terbesar via Tako.id.' },
    ],
  },
  products: {
    title: 'DapCode Assistant — Products & Verification',
    description: 'Katalog produk DapCode, verifikasi pembelian, testimoni, & pembaruan.',
    fields: [
      { name: '/products & /product', value: 'Lihat katalog & detail produk lengkap (harga, fitur, tech stack).' },
      { name: '/verify & /myproducts', value: 'Verifikasi pembelian & lihat daftar produk milikmu secara privat.' },
      { name: '/vouch', value: 'Kirim testimoni terverifikasi (rating 1–5) ke channel testimoni.' },
      { name: '/updates & /changelog', value: 'Lihat pembaruan terbaru & riwayat versi (Semantic Versioning).' },
      { name: '/documentation & /download', value: 'Panduan instalasi & link download resmi produk.' },
    ],
  },
  support: {
    title: 'DapCode Assistant — Support & Community',
    description: 'Bantuan pelanggan, laporan bug, saran fitur, dan ulasan.',
    fields: [
      { name: '/support create & /support mine', value: 'Buat tiket bantuan privat bersama staf & lihat tiket kamu.' },
      { name: '/bugreport report & /bugreport mine', value: 'Laporkan bug produk lewat formulir modal & pantau statusnya.' },
      { name: '/suggest & /feedback', value: 'Kirim saran fitur (dengan Upvote) & penilaian produk.' },
    ],
  },
  admin: {
    title: 'DapCode Assistant — Admin & Staff',
    description: 'Panel lengkap pengelolaan server, produk, keamanan, dan integrasi.',
    fields: [
      { name: 'Produk & Toko', value: '`/admin product`, `/admin verify`, `/admin role`, `/admin release`, `/admin stats`, `/admin backup`, `/store-panel`, `/verify-panel`' },
      { name: 'Panel Interaktif', value: '`/bugreport panel`, `/support panel`, `/faq-panel`, `/rules-panel`, `/role-panel`, `/donation-leaderboard-panel`' },
      { name: 'Integrasi & Notifikasi', value: '`/setup-lynk`, `/test-lynk`, `/setup-website-notif`, `/setup-donation`, `/setup-boost`, `/setup-vouch`, `/setup-welcome`' },
      { name: 'Komunikasi & Server', value: '`/say`, `/announce`, `/sticky`, `/giveaway`, `/setup-jtc`, `/setup-autorole`, `/setup-counter`, `/setup-showcase`' },
      { name: 'Keamanan & Moderasi', value: '`/setup-honeypot`, `/setup-automod`, `/setup-permissions`, `/role-permission`, `/channel-permission`, `/server-lockdown`, `/clear`, `/warn`, `/timeout`, `/kick`, `/ban`' },
    ],
  },
};

function buildHelpEmbed(sectionKey, isAdmin) {
  const safeKey = sectionKey === 'admin' && !isAdmin ? 'general' : sectionKey;
  const sec = HELP_SECTIONS[safeKey] || HELP_SECTIONS.general;

  return new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(sec.title)
    .setDescription(sec.description)
    .addFields(sec.fields)
    .setFooter({ text: 'DapCode Assistant • Gunakan tombol di bawah untuk berpindah kategori' })
    .setTimestamp();
}

function buildHelpButtons(activeKey, isAdmin, ownerId) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`help_nav:general:${ownerId}`)
      .setLabel('General')
      .setStyle(activeKey === 'general' ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`help_nav:products:${ownerId}`)
      .setLabel('Products')
      .setStyle(activeKey === 'products' ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`help_nav:support:${ownerId}`)
      .setLabel('Support')
      .setStyle(activeKey === 'support' ? ButtonStyle.Success : ButtonStyle.Secondary)
  );

  if (isAdmin) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`help_nav:admin:${ownerId}`)
        .setLabel('Admin')
        .setStyle(activeKey === 'admin' ? ButtonStyle.Danger : ButtonStyle.Secondary)
    );
  }

  return [row];
}

async function handleHelp(interaction) {
  const isAdmin = isStaffOrAdmin(interaction.member);
  const embed = buildHelpEmbed('general', isAdmin);
  const components = buildHelpButtons('general', isAdmin, interaction.user.id);

  await safeReply(interaction, {
    embeds: [embed],
    components,
    ephemeral: true,
  });
}

async function handleHelpButton(interaction) {
  if (!interaction.customId.startsWith('help_nav:')) return false;

  const [, sectionKey, ownerId] = interaction.customId.split(':');
  if (ownerId && interaction.user.id !== ownerId) {
    await safeReply(interaction, {
      content: 'Tombol navigasi ini milik pengguna lain. Jalankan `/help` untuk membuka panduanmu sendiri.',
      ephemeral: true,
    });
    return true;
  }

  const isAdmin = isStaffOrAdmin(interaction.member);
  if (sectionKey === 'admin' && !isAdmin) {
    await safeReply(interaction, {
      content: 'Kategori Admin hanya dapat diakses oleh staf/admin berwenang.',
      ephemeral: true,
    });
    return true;
  }

  const embed = buildHelpEmbed(sectionKey, isAdmin);
  const components = buildHelpButtons(sectionKey, isAdmin, ownerId || interaction.user.id);

  await interaction.update({ embeds: [embed], components });
  return true;
}

module.exports = {
  handleHelp,
  handleHelpButton,
  isStaffOrAdmin,
};
