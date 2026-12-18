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

  // 8. Atur permission Role di level server
  new SlashCommandBuilder()
    .setName('role-permission')
    .setDescription('Atur atau cek permission sebuah Role di server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addRoleOption((opt) =>
      opt
        .setName('role')
        .setDescription('Role yang mau diatur atau dicek')
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName('preset')
        .setDescription('Pilih preset permission role')
        .setRequired(true)
        .addChoices(
          { name: 'Admin (Manage Server, Channels, Roles, Kick/Ban)', value: 'admin' },
          { name: 'Moderator / Staff (Timeout, Kick, Manage Messages)', value: 'moderator' },
          { name: 'Customer / VIP (Chat, Attach Files, Embed, Emoji)', value: 'vip' },
          { name: 'Member Biasa (Chat normal, Reaksi, Voice)', value: 'member' },
          { name: 'Read-Only (Cuma baca, tidak bisa chat/voice)', value: 'readonly' },
          { name: 'Cek Permission Role Saat Ini', value: 'check' }
        )
    ),

  // 9. Atur permission Role di channel tertentu
  new SlashCommandBuilder()
    .setName('channel-permission')
    .setDescription('Atur akses Role tertentu di satu channel spesifik')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('Channel yang mau diatur')
        .addChannelTypes(
          ChannelType.GuildText,
          ChannelType.GuildAnnouncement,
          ChannelType.GuildVoice,
          ChannelType.GuildCategory
        )
        .setRequired(true)
    )
    .addRoleOption((opt) =>
      opt
        .setName('role')
        .setDescription('Role yang mau diatur aksesnya')
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName('akses')
        .setDescription('Tingkat akses role di channel ini')
        .setRequired(true)
        .addChoices(
          { name: 'Full Access (Lihat, Chat, Kelola Pesan)', value: 'full' },
          { name: 'Bisa Chat (Lihat & Kirim Pesan)', value: 'chat' },
          { name: 'Read-Only (Cuma Baca, Tidak Bisa Chat)', value: 'readonly' },
          { name: 'Private / Sembunyikan (Tidak Bisa Lihat)', value: 'hidden' }
        )
    ),

  // 10. Server Lockdown 1 klik
  new SlashCommandBuilder()
    .setName('server-lockdown')
    .setDescription('Kunci atau buka akses chat @everyone di semua channel teks publik')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addBooleanOption((opt) =>
      opt
        .setName('aktif')
        .setDescription('true = Kunci server, false = Buka kembali')
        .setRequired(true)
    ),
];

async function registerCommands(token, clientId, guildIds = []) {
  const rest = new REST({ version: '10' }).setToken(token);
  const body = commandBuilders.map((cmd) => cmd.toJSON());

  // Daftarkan ke setiap server agar slash command muncul INSTAN (tanpa nunggu cache global Discord)
  for (const guildId of guildIds) {
    try {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
      console.log(`[Commands] Berhasil daftar ${body.length} slash command (instan) di server ${guildId}.`);
    } catch (err) {
      console.error(`[Commands] Gagal daftar di server ${guildId}:`, err.message);
    }
  }

  // Tetap daftarkan global untuk server baru di masa depan
  await rest.put(Routes.applicationCommands(clientId), { body });
  console.log(`[Commands] Berhasil mendaftarkan ${body.length} slash command (global).`);
}

module.exports = {
  registerCommands,
};
