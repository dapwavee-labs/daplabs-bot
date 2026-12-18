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
    title: 'DapCode Assistant — General Commands',
    description: 'Panduan umum untuk navigasi dan status bot DapCode Assistant.',
    fields: [
      { name: '/help', value: 'Menampilkan panduan lengkap semua command sesuai kategori.' },
      { name: '/ping', value: 'Cek status aktif, latency, dan uptime bot.' },
    ],
  },
  products: {
    title: 'DapCode Assistant — Product Commands',
    description: 'Jelajahi katalog source code DapCode, verifikasi pembelian BeliSC, dan akses produk.',
    fields: [
      { name: '/products', value: 'Menampilkan katalog produk digital DapCode beserta harga & versi terbaru.' },
      { name: '/product name:[produk]', value: 'Detail lengkap produk, fitur utama, tech stack, dan status kepemilikan.' },
      { name: '/verify', value: 'Ajukan verifikasi pembelian BeliSC untuk mendapatkan role & akses.' },
      { name: '/myproducts', value: 'Melihat daftar produk DapCode yang sudah kamu miliki (privat).' },
      { name: '/updates & /changelog', value: 'Lihat pembaruan terbaru & riwayat perubahan (Semantic Versioning).' },
      { name: '/documentation & /download', value: 'Panduan instalasi & informasi download resmi BeliSC.' },
    ],
  },
  support: {
    title: 'DapCode Assistant — Support & Community',
    description: 'Bantuan pelanggan, laporan bug, saran fitur, dan penilaian produk.',
    fields: [
      { name: '/support', value: 'Buat tiket bantuan privat bersama staf (General, Verification, Product, Bug).' },
      { name: '/bugreport', value: 'Laporkan bug produk secara privat ke tim staf (dapat Report ID).' },
      { name: '/suggest', value: 'Kirim saran fitur/produk ke channel suggestions (dengan tombol Upvote).' },
      { name: '/feedback', value: 'Kirim rating (1–5) & ulasan untuk produk yang kamu miliki.' },
      { name: '/belisc-orders', value: 'Lihat daftar orderan terbaru yang tercatat di server.' },
    ],
  },
  admin: {
    title: 'DapCode Assistant — Admin & Staff Commands',
    description: 'Khusus admin/staf berwenang untuk pengelolaan produk, verifikasi, rilis, tiket, dan server.',
    fields: [
      { name: '/admin product', value: '`add`, `edit`, `disable`, `list` katalog produk.' },
      { name: '/admin verify', value: '`pending`, `approve`, `reject`, `history` pengajuan verifikasi.' },
      { name: '/admin role', value: '`grant` & `revoke` akses produk secara manual (sinkron DB & role).' },
      { name: '/admin release', value: 'Publikasikan update produk dengan preview sebelum tayang.' },
      { name: '/admin stats & /admin ticket', value: 'Statistik server/produk serta kelola tiket (`list`, `assign`, `close`, `reopen`).' },
      { name: '/setup-dapcode', value: 'Atur channel staf, role Customer, channel suggestions, changelog, & kategori tiket.' },
      { name: 'Server & Welcome', value: '`/setup-welcome`, `/test-welcome`, `/setup-permissions`, `/role-permission`, `/channel-permission`, `/server-lockdown`.' },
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
