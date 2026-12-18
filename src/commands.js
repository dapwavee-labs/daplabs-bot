const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  REST,
  Routes,
} = require('discord.js');

const commandBuilders = [
  // 1. Ping / Status
  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Cek status & latency bot 24/7'),

  // 2. Setup Welcome Card
  new SlashCommandBuilder()
    .setName('setup-welcome')
    .setDescription('Atur Welcome Card langsung dari Discord')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('Channel tempat Welcome Card dikirim')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName('judul')
        .setDescription('Judul di kartu (contoh: WELCOME TO DAPLABS)')
        .setRequired(false)
    )
    .addStringOption((opt) =>
      opt
        .setName('pesan')
        .setDescription('Pesan sambutan (bisa pakai {user}, {server}, {memberCount})')
        .setRequired(false)
    )
    .addStringOption((opt) =>
      opt
        .setName('warna')
        .setDescription('Warna aksen hex (contoh: #38bdf8 atau #f43f5e)')
        .setRequired(false)
    )
    .addBooleanOption((opt) =>
      opt
        .setName('aktif')
        .setDescription('Aktifkan atau matikan Welcome Card (default: true)')
        .setRequired(false)
    ),

  // 3. Test Welcome Card
  new SlashCommandBuilder()
    .setName('test-welcome')
    .setDescription('Kirim preview Welcome Card ke channel yang sudah diatur')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  // 4. Setup Permissions sesuai teks/nama channel
  new SlashCommandBuilder()
    .setName('setup-permissions')
    .setDescription('Atur permission semua channel sesuai nama/teksnya')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addStringOption((opt) =>
      opt
        .setName('mode')
        .setDescription('Pilih mode pengaturan permission')
        .setRequired(true)
        .addChoices(
          { name: 'Otomatis (deteksi dari nama channel)', value: 'auto' },
          { name: 'Custom Teks (input aturan lewat form)', value: 'custom' },
          { name: 'Preview Saja (lihat rencana tanpa mengubah)', value: 'dry-run' }
        )
    )
    .addRoleOption((opt) =>
      opt
        .setName('staff_role')
        .setDescription('Role staff/admin yang selalu punya akses penuh (opsional)')
        .setRequired(false)
    ),

  // 5. Setup Integrasi Belisc
  new SlashCommandBuilder()
    .setName('setup-belisc')
    .setDescription('Atur channel notifikasi orderan terbaru dari website Belisc')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('Channel tempat notifikasi orderan Belisc muncul')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true)
    )
    .addRoleOption((opt) =>
      opt
        .setName('mention_role')
        .setDescription('Role yang di-tag setiap ada orderan baru (opsional)')
        .setRequired(false)
    )
    .addBooleanOption((opt) =>
      opt
        .setName('aktif')
        .setDescription('Aktifkan notifikasi Belisc (default: true)')
        .setRequired(false)
    ),

  // 6. Lihat orderan terbaru Belisc
  new SlashCommandBuilder()
    .setName('belisc-orders')
    .setDescription('Lihat daftar orderan terbaru dari website Belisc')
    .addIntegerOption((opt) =>
      opt
        .setName('jumlah')
        .setDescription('Jumlah orderan yang ditampilkan (1-10, default 5)')
        .setMinValue(1)
        .setMaxValue(10)
        .setRequired(false)
    ),

  // 7. Test kirim orderan Belisc
  new SlashCommandBuilder()
    .setName('belisc-test')
    .setDescription('Simulasi notifikasi orderan baru dari Belisc')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
];

async function registerCommands(token, clientId) {
  const rest = new REST({ version: '10' }).setToken(token);
  const body = commandBuilders.map((cmd) => cmd.toJSON());
  await rest.put(Routes.applicationCommands(clientId), { body });
  console.log(`[Commands] Berhasil mendaftarkan ${body.length} slash command.`);
}

module.exports = {
  registerCommands,
};
