const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  REST,
  Routes,
} = require('discord.js');
const { getGuildSettings } = require('./dapcodeStore');

// Daftar Slash Command DapWave yang bersih, ringkas, dan mudah digunakan (tanpa command sampah/duplikat)
const commandBuilders = [
  // === UMUM (MEMBER) ===
  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Panduan perintah DapWave'),

  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Cek status dan kecepatan respon bot'),

  new SlashCommandBuilder()
    .setName('produk')
    .setDescription('Lihat toko resmi DapCode (dapcode.pages.dev)'),

  new SlashCommandBuilder()
    .setName('idea')
    .setDescription('Titip ide website lewat formulir'),

  new SlashCommandBuilder()
    .setName('verify')
    .setDescription('Verifikasi pembelian produk DapCode'),

  new SlashCommandBuilder()
    .setName('myproducts')
    .setDescription('Lihat produk DapCode yang sudah kamu miliki'),

  new SlashCommandBuilder()
    .setName('vouch')
    .setDescription('Tulis ulasan terverifikasi untuk produk yang dibeli')
    .addStringOption((o) => o.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
    .addIntegerOption((o) => o.setName('rating').setDescription('Rating 1 sampai 5').setMinValue(1).setMaxValue(5).setRequired(true))
    .addStringOption((o) => o.setName('ulasan').setDescription('Tulis ulasan kamu').setRequired(true)),

  new SlashCommandBuilder()
    .setName('donation-leaderboard')
    .setDescription('Lihat papan peringkat donatur DapCode'),

  new SlashCommandBuilder()
    .setName('rank')
    .setDescription('Lihat kartu level, lencana, dan progress XP kamu')
    .addUserOption((o) => o.setName('user').setDescription('Member lain (opsional)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('top')
    .setDescription('Lihat daftar member paling aktif di DapCode'),

  // === SUPPORT & BUG ===
  new SlashCommandBuilder()
    .setName('support')
    .setDescription('Tiket bantuan privat DapCode')
    .addSubcommand((sub) => sub.setName('create').setDescription('Buat tiket bantuan privat'))
    .addSubcommand((sub) => sub.setName('mine').setDescription('Lihat tiket milik kamu')),

  new SlashCommandBuilder()
    .setName('bugreport')
    .setDescription('Laporan bug produk DapCode')
    .addSubcommand((sub) => sub.setName('report').setDescription('Buka formulir laporan bug'))
    .addSubcommand((sub) => sub.setName('mine').setDescription('Lihat laporan bug milik kamu'))
    .addSubcommand((sub) =>
      sub
        .setName('attach')
        .setDescription('Lampirkan screenshot ke laporan bug milikmu')
        .addStringOption((o) => o.setName('report_id').setDescription('Contoh: BUG-0001').setRequired(true))
        .addAttachmentOption((o) => o.setName('screenshot').setDescription('File screenshot').setRequired(true))
    ),

  // === ADMIN: SETUP RINGKAS (2 COMMAND UTAMA) ===
  new SlashCommandBuilder()
    .setName('settings')
    .setDescription('[Admin] Atur semua channel & role server DapCode')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('welcome').setDescription('Channel welcome').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('rules').setDescription('Channel rules').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('get_roles').setDescription('Channel get-roles').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('new_releases').setDescription('Channel new-releases').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
    .addChannelOption((o) => o.setName('general').setDescription('Channel general').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('suggestions').setDescription('Channel suggestions').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('open_ticket').setDescription('Channel open-ticket').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('faq').setDescription('Channel faq').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('bug_reports').setDescription('Channel bug-reports').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('reviews').setDescription('Channel reviews (ulasan pembeli)').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('leaderboard').setDescription('Channel leaderboard donasi').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('product_showcase').setDescription('Channel product-showcase (RestoFlow)').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('dont_chat').setDescription('Channel dont-chat (honeypot)').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('bot_setup').setDescription('Channel bot-setup (pratinjau)').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('staff_channel').setDescription('Channel staf/log privat').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addRoleOption((o) => o.setName('member_role').setDescription('Role Member otomatis').setRequired(false))
    .addRoleOption((o) => o.setName('buyer_role').setDescription('Role Pembeli').setRequired(false)),

  new SlashCommandBuilder()
    .setName('setup-panels')
    .setDescription('[Admin] Pratinjau & pasang panel channel (banner + judul besar)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) =>
      o
        .setName('target')
        .setDescription('Pilih panel')
        .setRequired(true)
        .addChoices(
          { name: 'Contoh buatPanel (02-rules, 14-faq, 15-open-ticket)', value: 'contoh_judul' },
          { name: 'Semua 16 Panel', value: 'semua' },
          { name: '02-rules — Aturan main di DapCode', value: 'rules' },
          { name: '03-announcements — DapCode sudah buka', value: 'announcements' },
          { name: '04-get-roles — Pilih peranmu', value: 'get-roles' },
          { name: '05-leaderboard — Donatur teratas', value: 'leaderboard' },
          { name: '06-product-showcase — RestoFlow', value: 'product-showcase' },
          { name: '07-new-releases — Rilisan terbaru', value: 'new-releases' },
          { name: '08-public-changelog — Catatan pembaruan', value: 'public-changelog' },
          { name: '09-reviews — Ulasan pembeli', value: 'reviews' },
          { name: '10-general — Ceritain tentang kamu', value: 'general' },
          { name: '11-showcase — Tunjukkan karyamu', value: 'showcase' },
          { name: '12-dev-talk — Tanya dan bantu sesama', value: 'dev-talk' },
          { name: '13-suggestions — Mau website apa berikutnya?', value: 'suggestions' },
          { name: '14-faq — Tanya jawab', value: 'faq' },
          { name: '15-open-ticket — Pusat bantuan DapCode', value: 'open-ticket' },
          { name: '16-bug-reports — Laporkan masalah', value: 'bug-reports' },
          { name: '17-dont-chat — Jangan kirim pesan apa pun', value: 'dont-chat' }
        )
    ),

  // === ADMIN: TES, PENGUMUMAN & ROLE PEMBELI ===
  new SlashCommandBuilder()
    .setName('test-welcome')
    .setDescription('[Admin] Kirim contoh Welcome Card')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('test-donation')
    .setDescription('[Admin] Kirim contoh kartu donasi BagiBagi')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('test-boost')
    .setDescription('[Admin] Kirim contoh kartu Server Boost')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('test-level-cards')
    .setDescription('[Admin] Kirim semua contoh kartu level, rank (0/62/100%), & /top ke bot-setup')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('beri-pembeli')
    .setDescription('[Admin] Berikan role Pembeli ke member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addUserOption((o) => o.setName('user').setDescription('Member target').setRequired(true)),

  new SlashCommandBuilder()
    .setName('cabut-pembeli')
    .setDescription('[Admin] Cabut role Pembeli dari member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addUserOption((o) => o.setName('user').setDescription('Member target').setRequired(true)),

  new SlashCommandBuilder()
    .setName('announce')
    .setDescription('[Admin] Buat pengumuman embed lewat formulir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel tujuan').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true)),

  new SlashCommandBuilder()
    .setName('say')
    .setDescription('[Admin] Kirim pesan teks/embed sebagai bot ke channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((o) => o.setName('pesan').setDescription('Isi pesan').setRequired(true))
    .addChannelOption((o) => o.setName('channel').setDescription('Channel tujuan').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
    .addStringOption((o) => o.setName('judul').setDescription('Judul embed (opsional)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('setup-honeypot')
    .setDescription('[Admin] Aktifkan jebakan anti-spam di channel dont-chat')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel dont-chat').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addBooleanOption((o) => o.setName('aktif').setDescription('Aktifkan (default: true)').setRequired(false)),

  // === ADMIN: MODERASI INTI ===
  new SlashCommandBuilder()
    .setName('clear')
    .setDescription('[Staff] Hapus pesan sekaligus di channel ini')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((o) => o.setName('jumlah').setDescription('Jumlah pesan (1-100)').setMinValue(1).setMaxValue(100).setRequired(true)),

  new SlashCommandBuilder()
    .setName('warn')
    .setDescription('[Staff] Beri peringatan ke member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member target').setRequired(true))
    .addStringOption((o) => o.setName('alasan').setDescription('Alasan peringatan').setRequired(true)),

  new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('[Staff] Timeout member sementara')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member target').setRequired(true))
    .addIntegerOption((o) => o.setName('durasi_menit').setDescription('Durasi dalam menit').setMinValue(1).setMaxValue(10080).setRequired(true))
    .addStringOption((o) => o.setName('alasan').setDescription('Alasan').setRequired(false)),

  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('[Staff] Ban member dari server')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member target').setRequired(true))
    .addStringOption((o) => o.setName('alasan').setDescription('Alasan ban').setRequired(false))
    .addBooleanOption((o) => o.setName('hapus_pesan').setDescription('Hapus pesan 7 hari terakhir (default: true)').setRequired(false)),

  // === ADMIN PANEL UTAMA ===
  new SlashCommandBuilder()
    .setName('admin')
    .setDescription('[Admin] Kelola produk, verifikasi, rilis, statistik, & backup')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommandGroup((group) =>
      group
        .setName('product')
        .setDescription('Kelola katalog produk')
        .addSubcommand((sub) =>
          sub
            .setName('add')
            .setDescription('Tambah produk baru')
            .addStringOption((o) => o.setName('name').setDescription('Nama produk').setRequired(true))
            .addIntegerOption((o) => o.setName('price').setDescription('Harga (IDR)').setMinValue(0).setRequired(true))
            .addStringOption((o) => o.setName('version').setDescription('Versi awal (contoh: 1.0.0)').setRequired(false))
            .addStringOption((o) => o.setName('description').setDescription('Deskripsi produk').setRequired(false))
            .addStringOption((o) => o.setName('marketplace_url').setDescription('Link Lynk.id / toko').setRequired(false))
            .addRoleOption((o) => o.setName('role').setDescription('Role Discord produk').setRequired(false))
        )
        .addSubcommand((sub) =>
          sub
            .setName('edit')
            .setDescription('Ubah info produk')
            .addStringOption((o) => o.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
            .addStringOption((o) => o.setName('name').setDescription('Nama baru').setRequired(false))
            .addIntegerOption((o) => o.setName('price').setDescription('Harga baru').setMinValue(0).setRequired(false))
            .addStringOption((o) => o.setName('version').setDescription('Versi baru').setRequired(false))
            .addStringOption((o) => o.setName('marketplace_url').setDescription('Link Lynk.id baru').setRequired(false))
            .addRoleOption((o) => o.setName('role').setDescription('Role produk').setRequired(false))
        )
        .addSubcommand((sub) => sub.setName('list').setDescription('Lihat semua produk'))
    )
    .addSubcommand((sub) => sub.setName('stats').setDescription('Statistik server & produk DapCode'))
    .addSubcommand((sub) => sub.setName('backup').setDescription('Kirim backup database JSON ke channel staf')),
];

const builtIn = commandBuilders.map((cmd) => cmd.toJSON());
const isBuiltIn = (name) => builtIn.some((c) => c.name === name);

// Command bawaan ditambah command buatan sendiri dari dashboard.
function buildGuildCommands(custom = []) {
  return [...builtIn, ...custom.map(({ name, description }) => ({ type: 1, name, description }))];
}

async function registerCommands(token, clientId, guildIds = []) {
  const rest = new REST({ version: '10' }).setToken(token);

  if (guildIds.length > 0) {
    await rest.put(Routes.applicationCommands(clientId), { body: [] }).catch(() => {});

    for (const guildId of guildIds) {
      try {
        const body = buildGuildCommands(getGuildSettings(guildId).customCommands);
        await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
        console.log(`[Commands] Berhasil daftar ${body.length} slash command bersih di server ${guildId}.`);
      } catch (err) {
        console.error(`[Commands] Gagal daftar di server ${guildId}:`, err.message);
      }
    }
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body: builtIn });
    console.log(`[Commands] Berhasil mendaftarkan ${builtIn.length} slash command (global).`);
  }
}

module.exports = {
  buildGuildCommands,
  isBuiltIn,
  registerCommands,
};
