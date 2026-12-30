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

  // 5. Atur permission Role di level server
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

  // === PHASE 1: DAPCODE ASSISTANT CORE COMMANDS ===
  // 11. /help
  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Panduan penggunaan DapCode Assistant berdasarkan kategori'),

  // 12. /products
  new SlashCommandBuilder()
    .setName('products')
    .setDescription('Menampilkan katalog produk digital & source code DapCode'),

  // 13. /product name:[produk]
  new SlashCommandBuilder()
    .setName('product')
    .setDescription('Menampilkan informasi lengkap sebuah produk DapCode')
    .addStringOption((opt) =>
      opt
        .setName('name')
        .setDescription('Pilih nama produk')
        .setAutocomplete(true)
        .setRequired(true)
    ),

  // 14. /verify
  new SlashCommandBuilder()
    .setName('verify')
    .setDescription('Ajukan verifikasi pembelian produk DapCode untuk membuka akses'),

  // 15. /myproducts
  new SlashCommandBuilder()
    .setName('myproducts')
    .setDescription('Menampilkan daftar produk DapCode yang sudah kamu miliki'),

  // 16. /setup-dapcode (konfigurasi channel & role DapCode Assistant)
  new SlashCommandBuilder()
    .setName('setup-dapcode')
    .setDescription('Atur channel staf, role Customer, suggestions, changelog, & kategori tiket')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((opt) =>
      opt
        .setName('staff_channel')
        .setDescription('Channel privat staf untuk menerima pengajuan verifikasi & bug report')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(false)
    )
    .addRoleOption((opt) =>
      opt
        .setName('customer_role')
        .setDescription('Role Customer yang otomatis diberikan saat verifikasi disetujui')
        .setRequired(false)
    )
    .addChannelOption((opt) =>
      opt
        .setName('suggestions_channel')
        .setDescription('Channel publik untuk memublikasikan saran (/suggest)')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(false)
    )
    .addChannelOption((opt) =>
      opt
        .setName('changelog_channel')
        .setDescription('Channel public-changelog untuk ringkasan rilis produk')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(false)
    )
    .addChannelOption((opt) =>
      opt
        .setName('ticket_category')
        .setDescription('Kategori tempat channel tiket privat dibuat')
        .addChannelTypes(ChannelType.GuildCategory)
        .setRequired(false)
    ),

  // === PHASE 2: PRODUCT UPDATES & CHANGELOG ===
  new SlashCommandBuilder()
    .setName('updates')
    .setDescription('Melihat pembaruan produk terbaru dari DapCode')
    .addStringOption((opt) =>
      opt.setName('product').setDescription('Filter berdasarkan produk (opsional)').setAutocomplete(true).setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('changelog')
    .setDescription('Menampilkan riwayat perubahan (Semantic Versioning) suatu produk')
    .addStringOption((opt) =>
      opt.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true)
    ),

  // === PHASE 3: CUSTOMER SUPPORT & INTERACTIVE PANELS ===
  new SlashCommandBuilder()
    .setName('support')
    .setDescription('Sistem tiket bantuan interaktif DapCode Assistant')
    .addSubcommand((sub) => sub.setName('create').setDescription('Membuka alur pembuatan tiket bantuan privat'))
    .addSubcommand((sub) => sub.setName('mine').setDescription('Melihat daftar tiket bantuan milik kamu'))
    .addSubcommand((sub) => sub.setName('panel').setDescription('[Admin] Kirim atau perbarui panel Support Center di 🎫〢open-ticket')),

  new SlashCommandBuilder()
    .setName('bugreport')
    .setDescription('Sistem laporan bug interaktif DapCode Assistant')
    .addSubcommand((sub) => sub.setName('report').setDescription('Membuka formulir laporan bug produk'))
    .addSubcommand((sub) => sub.setName('mine').setDescription('Melihat riwayat laporan bug milik kamu'))
    .addSubcommand((sub) => sub.setName('panel').setDescription('[Admin] Kirim atau perbarui panel Bug Report Center di 🐛〢bug-reports'))
    .addSubcommand((sub) =>
      sub
        .setName('attach')
        .setDescription('Lampirkan screenshot secara aman ke laporan bug milikmu')
        .addStringOption((o) => o.setName('report_id').setDescription('Contoh: BUG-0001').setRequired(true))
        .addAttachmentOption((o) => o.setName('screenshot').setDescription('File screenshot/gambar').setRequired(true))
    ),

  new SlashCommandBuilder()
    .setName('documentation')
    .setDescription('Menampilkan panduan & dokumentasi resmi produk')
    .addStringOption((opt) => opt.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true)),

  new SlashCommandBuilder()
    .setName('download')
    .setDescription('Menampilkan informasi download resmi produk yang kamu miliki')
    .addStringOption((opt) => opt.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true)),

  // === PHASE 4: COMMUNITY ===
  new SlashCommandBuilder()
    .setName('suggest')
    .setDescription('Kirim saran fitur atau produk ke komunitas')
    .addStringOption((opt) =>
      opt
        .setName('category')
        .setDescription('Kategori saran')
        .setRequired(true)
        .addChoices(
          { name: 'Fitur Produk', value: 'Fitur Produk' },
          { name: 'Produk Baru', value: 'Produk Baru' },
          { name: 'Server / Komunitas', value: 'Server / Komunitas' }
        )
    )
    .addStringOption((opt) => opt.setName('title').setDescription('Judul saran').setRequired(true))
    .addStringOption((opt) => opt.setName('description').setDescription('Detail saran').setRequired(true))
    .addStringOption((opt) => opt.setName('product').setDescription('Produk terkait (opsional)').setAutocomplete(true).setRequired(false)),

  new SlashCommandBuilder()
    .setName('feedback')
    .setDescription('Kirim rating (1–5) dan ulasan untuk produk yang kamu miliki')
    .addStringOption((opt) => opt.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
    .addIntegerOption((opt) => opt.setName('rating').setDescription('Rating 1 sampai 5').setMinValue(1).setMaxValue(5).setRequired(true))
    .addStringOption((opt) => opt.setName('feedback').setDescription('Ulasan kamu tentang produk').setRequired(true))
    .addStringOption((opt) => opt.setName('feature_request').setDescription('Permintaan fitur tambahan (opsional)').setRequired(false)),

  // === PHASE 2 & 5: ADMIN OPERATIONS ===
  new SlashCommandBuilder()
    .setName('admin')
    .setDescription('Panel command admin DapCode Assistant')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommandGroup((group) =>
      group
        .setName('product')
        .setDescription('Kelola katalog produk DapCode')
        .addSubcommand((sub) =>
          sub
            .setName('add')
            .setDescription('Tambah produk baru')
            .addStringOption((o) => o.setName('name').setDescription('Nama produk').setRequired(true))
            .addIntegerOption((o) => o.setName('price').setDescription('Harga (IDR)').setMinValue(0).setRequired(true))
            .addStringOption((o) => o.setName('version').setDescription('Versi awal (contoh: 1.0.0)').setRequired(false))
            .addStringOption((o) => o.setName('description').setDescription('Deskripsi produk').setRequired(false))
            .addStringOption((o) => o.setName('marketplace_url').setDescription('Link Lynk.id / toko').setRequired(false))
            .addRoleOption((o) => o.setName('role').setDescription('Role Discord khusus produk').setRequired(false))
            .addChannelOption((o) => o.setName('category').setDescription('Kategori channel produk').addChannelTypes(ChannelType.GuildCategory).setRequired(false))
        )
        .addSubcommand((sub) =>
          sub
            .setName('edit')
            .setDescription('Ubah informasi produk')
            .addStringOption((o) => o.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
            .addStringOption((o) => o.setName('name').setDescription('Nama baru').setRequired(false))
            .addIntegerOption((o) => o.setName('price').setDescription('Harga baru (IDR)').setMinValue(0).setRequired(false))
            .addStringOption((o) => o.setName('version').setDescription('Versi baru (semver)').setRequired(false))
            .addStringOption((o) => o.setName('description').setDescription('Deskripsi baru').setRequired(false))
            .addStringOption((o) => o.setName('marketplace_url').setDescription('Link Lynk.id / toko baru').setRequired(false))
            .addStringOption((o) => o.setName('docs_url').setDescription('Link dokumentasi resmi').setRequired(false))
            .addRoleOption((o) => o.setName('role').setDescription('Role Discord produk').setRequired(false))
            .addChannelOption((o) => o.setName('category').setDescription('Kategori produk').addChannelTypes(ChannelType.GuildCategory).setRequired(false))
            .addChannelOption((o) => o.setName('channel').setDescription('Channel pengumuman produk').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
            .addStringOption((o) =>
              o.setName('status').setDescription('Status produk').addChoices(
                { name: 'Active', value: 'active' },
                { name: 'Coming Soon', value: 'coming_soon' },
                { name: 'Disabled', value: 'disabled' }
              ).setRequired(false)
            )
        )
        .addSubcommand((sub) =>
          sub
            .setName('disable')
            .setDescription('Nonaktifkan produk (tanpa menghapus kepemilikan)')
            .addStringOption((o) => o.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
        )
        .addSubcommand((sub) => sub.setName('list').setDescription('Lihat semua produk (termasuk nonaktif)'))
    )
    .addSubcommandGroup((group) =>
      group
        .setName('verify')
        .setDescription('Kelola pengajuan verifikasi pembelian')
        .addSubcommand((sub) => sub.setName('pending').setDescription('Lihat semua pengajuan Pending'))
        .addSubcommand((sub) =>
          sub
            .setName('approve')
            .setDescription('Setujui verifikasi berdasarkan ID')
            .addStringOption((o) => o.setName('verification_id').setDescription('Contoh: VER-XXXX').setRequired(true))
        )
        .addSubcommand((sub) =>
          sub
            .setName('reject')
            .setDescription('Tolak verifikasi berdasarkan ID')
            .addStringOption((o) => o.setName('verification_id').setDescription('Contoh: VER-XXXX').setRequired(true))
            .addStringOption((o) => o.setName('reason').setDescription('Alasan penolakan').setRequired(true))
        )
        .addSubcommand((sub) => sub.setName('history').setDescription('Lihat riwayat verifikasi terbaru'))
    )
    .addSubcommandGroup((group) =>
      group
        .setName('role')
        .setDescription('Kelola akses produk secara manual')
        .addSubcommand((sub) =>
          sub
            .setName('grant')
            .setDescription('Berikan akses produk ke pengguna')
            .addUserOption((o) => o.setName('user').setDescription('Pengguna target').setRequired(true))
            .addStringOption((o) => o.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
            .addStringOption((o) => o.setName('reason').setDescription('Alasan pemberian akses').setRequired(true))
        )
        .addSubcommand((sub) =>
          sub
            .setName('revoke')
            .setDescription('Cabut akses produk dari pengguna (dengan konfirmasi)')
            .addUserOption((o) => o.setName('user').setDescription('Pengguna target').setRequired(true))
            .addStringOption((o) => o.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
            .addStringOption((o) => o.setName('reason').setDescription('Alasan pencabutan (wajib)').setRequired(true))
        )
    )
    .addSubcommandGroup((group) =>
      group
        .setName('ticket')
        .setDescription('Kelola tiket bantuan')
        .addSubcommand((sub) => sub.setName('list').setDescription('Lihat semua tiket aktif'))
        .addSubcommand((sub) =>
          sub
            .setName('assign')
            .setDescription('Tugaskan staf ke tiket')
            .addStringOption((o) => o.setName('ticket_id').setDescription('Contoh: TKT-XXXX').setRequired(true))
            .addUserOption((o) => o.setName('staff').setDescription('Staf yang ditugaskan').setRequired(true))
        )
        .addSubcommand((sub) =>
          sub
            .setName('close')
            .setDescription('Tutup tiket')
            .addStringOption((o) => o.setName('ticket_id').setDescription('Contoh: TKT-XXXX').setRequired(true))
        )
        .addSubcommand((sub) =>
          sub
            .setName('reopen')
            .setDescription('Buka kembali tiket yang ditutup')
            .addStringOption((o) => o.setName('ticket_id').setDescription('Contoh: TKT-XXXX').setRequired(true))
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('release')
        .setDescription('Publikasikan update produk dengan preview')
        .addStringOption((o) => o.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
        .addStringOption((o) => o.setName('version').setDescription('Versi baru (semver, misal 1.1.0)').setRequired(true))
        .addStringOption((o) =>
          o.setName('release_type').setDescription('Jenis rilis').setRequired(true).addChoices(
            { name: 'Major', value: 'Major' },
            { name: 'Minor', value: 'Minor' },
            { name: 'Patch / Hotfix', value: 'Patch' }
          )
        )
        .addStringOption((o) => o.setName('added').setDescription('Fitur yang ditambahkan').setRequired(false))
        .addStringOption((o) => o.setName('changed').setDescription('Perubahan yang dilakukan').setRequired(false))
        .addStringOption((o) => o.setName('fixed').setDescription('Bug yang diperbaiki').setRequired(false))
        .addStringOption((o) => o.setName('removed').setDescription('Fitur yang dihapus').setRequired(false))
        .addStringOption((o) => o.setName('notes').setDescription('Catatan rilis tambahan').setRequired(false))
    )
    .addSubcommand((sub) => sub.setName('stats').setDescription('Lihat statistik lengkap DapCode Assistant'))
    .addSubcommand((sub) => sub.setName('backup').setDescription('Kirim backup database JSON ke channel staf sekarang')),

  // === SERVER BOOST & TAKO.ID DONATION ===
  new SlashCommandBuilder()
    .setName('setup-boost')
    .setDescription('Atur channel notifikasi Server Boost Card')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) =>
      o.setName('channel').setDescription('Channel tempat kartu Server Boost dikirim').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true)
    )
    .addBooleanOption((o) => o.setName('aktif').setDescription('Aktifkan notifikasi boost (default: true)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('test-boost')
    .setDescription('Kirim preview Server Boost Card ke channel yang sudah diatur')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('setup-donation')
    .setDescription('Atur channel notifikasi donasi dari BagiBagi')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) =>
      o.setName('channel').setDescription('Channel tempat kartu donasi BagiBagi dikirim').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true)
    )
    .addBooleanOption((o) => o.setName('aktif').setDescription('Aktifkan notifikasi donasi (default: true)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('test-donation')
    .setDescription('Kirim preview BagiBagi Donation Card ke channel yang sudah diatur')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  new SlashCommandBuilder()
    .setName('donation-leaderboard')
    .setDescription('Lihat papan peringkat donasi dari terbesar ke terkecil')
    .addIntegerOption((o) =>
      o.setName('jumlah').setDescription('Jumlah top donatur (1-20, default 10)').setMinValue(1).setMaxValue(20).setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('donation-leaderboard-panel')
    .setDescription('[Admin] Pasang card Donation Leaderboard permanen yang otomatis update')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) =>
      o.setName('channel').setDescription('Channel tempat card leaderboard permanen dipasang').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('donation-add')
    .setDescription('[Admin] Catat donasi secara manual ke leaderboard')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName('nama').setDescription('Nama donatur').setRequired(true))
    .addIntegerOption((o) => o.setName('nominal').setDescription('Nominal donasi (IDR, contoh: 100000)').setMinValue(1000).setRequired(true))
    .addStringOption((o) => o.setName('pesan').setDescription('Pesan donasi (opsional)').setRequired(false)),

  // === EXTRAS: FAQ, SELF-ROLE, ANNOUNCE, GIVEAWAY, LIVE COUNTER ===
  new SlashCommandBuilder()
    .setName('faq-panel')
    .setDescription('[Admin] Kirim atau perbarui panel FAQ interaktif di ❓〢faq')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) =>
      o.setName('channel').setDescription('Channel tujuan (default: ❓〢faq)').addChannelTypes(ChannelType.GuildText).setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('role-panel')
    .setDescription('[Admin] Buat panel tombol Self-Role agar member bisa ambil role sendiri')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel tujuan').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addRoleOption((o) => o.setName('role1').setDescription('Role tombol 1').setRequired(true))
    .addRoleOption((o) => o.setName('role2').setDescription('Role tombol 2 (opsional)').setRequired(false))
    .addRoleOption((o) => o.setName('role3').setDescription('Role tombol 3 (opsional)').setRequired(false))
    .addRoleOption((o) => o.setName('role4').setDescription('Role tombol 4 (opsional)').setRequired(false))
    .addStringOption((o) => o.setName('judul').setDescription('Judul panel (opsional)').setRequired(false))
    .addStringOption((o) => o.setName('deskripsi').setDescription('Deskripsi panel (opsional)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('announce')
    .setDescription('[Admin] Buat pengumuman embed rapi lewat Modal Form')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) =>
      o.setName('channel').setDescription('Channel pengumuman').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true)
    )
    .addStringOption((o) => o.setName('warna').setDescription('Warna hex (contoh: #22c55e atau #38bdf8)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('[Admin] Kelola giveaway otomatis dengan tombol ikut')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('start')
        .setDescription('Mulai giveaway baru')
        .addStringOption((o) => o.setName('hadiah').setDescription('Hadiah giveaway').setRequired(true))
        .addIntegerOption((o) => o.setName('durasi_menit').setDescription('Durasi dalam menit (contoh: 60)').setMinValue(1).setMaxValue(10080).setRequired(true))
        .addIntegerOption((o) => o.setName('pemenang').setDescription('Jumlah pemenang (default: 1)').setMinValue(1).setMaxValue(10).setRequired(false))
        .addChannelOption((o) => o.setName('channel').setDescription('Channel giveaway (default: channel ini)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('reroll')
        .setDescription('Undi ulang pemenang giveaway')
        .addStringOption((o) => o.setName('giveaway_id').setDescription('ID Giveaway (contoh: GW-XXXX)').setRequired(true))
    ),

  new SlashCommandBuilder()
    .setName('setup-counter')
    .setDescription('[Admin] Aktifkan atau matikan Live Server Counter (Members & Boosts)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addBooleanOption((o) => o.setName('aktif').setDescription('true = Aktifkan, false = Matikan').setRequired(true)),

  // === AUTO-ROLE ===
  new SlashCommandBuilder()
    .setName('setup-autorole')
    .setDescription('[Admin] Atur role yang otomatis diberikan saat member baru masuk')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addRoleOption((o) => o.setName('role').setDescription('Role otomatis untuk member baru').setRequired(false))
    .addBooleanOption((o) => o.setName('aktif').setDescription('Aktifkan atau matikan Auto-Role (default: true)').setRequired(false)),

  // === MODERATION, AUTOMOD & HONEYPOT ANTI-SCAM ===
  new SlashCommandBuilder()
    .setName('clear')
    .setDescription('[Staff] Hapus banyak pesan sekaligus di channel ini')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((o) => o.setName('jumlah').setDescription('Jumlah pesan yang dihapus (1-100)').setMinValue(1).setMaxValue(100).setRequired(true)),

  new SlashCommandBuilder()
    .setName('warn')
    .setDescription('[Staff] Beri peringatan tercatat ke member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member target').setRequired(true))
    .addStringOption((o) => o.setName('alasan').setDescription('Alasan peringatan').setRequired(true)),

  new SlashCommandBuilder()
    .setName('warnings')
    .setDescription('Lihat daftar peringatan seorang member')
    .addUserOption((o) => o.setName('user').setDescription('Member (kosongkan untuk diri sendiri)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('[Staff] Mute sementara (timeout) seorang member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member target').setRequired(true))
    .addIntegerOption((o) => o.setName('durasi_menit').setDescription('Durasi timeout dalam menit (1-10080)').setMinValue(1).setMaxValue(10080).setRequired(true))
    .addStringOption((o) => o.setName('alasan').setDescription('Alasan timeout').setRequired(false)),

  new SlashCommandBuilder()
    .setName('kick')
    .setDescription('[Staff] Keluarkan (kick) member dari server')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member target').setRequired(true))
    .addStringOption((o) => o.setName('alasan').setDescription('Alasan kick').setRequired(false)),

  new SlashCommandBuilder()
    .setName('ban')
    .setDescription('[Staff] Ban member dari server (bisa sekaligus hapus pesan 7 hari terakhir)')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((o) => o.setName('user').setDescription('Member target').setRequired(true))
    .addStringOption((o) => o.setName('alasan').setDescription('Alasan ban').setRequired(false))
    .addBooleanOption((o) => o.setName('hapus_pesan').setDescription('Hapus semua pesan 7 hari terakhir (default: true)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('setup-automod')
    .setDescription('[Admin] Atur proteksi otomatis Anti-Invite, Anti-Link, dan Anti-Spam Mention')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption((o) => o.setName('anti_invite').setDescription('Hapus link invite server Discord lain').setRequired(false))
    .addBooleanOption((o) => o.setName('anti_link').setDescription('Hapus semua link eksternal dari member biasa').setRequired(false))
    .addBooleanOption((o) => o.setName('anti_spam_mention').setDescription('Hapus pesan yang mention 5+ orang sekaligus').setRequired(false)),

  new SlashCommandBuilder()
    .setName('setup-honeypot')
    .setDescription('[Admin] Pasang channel jebakan Anti-Scam (chat di sini = Auto-Ban & hapus semua chat)')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel jebakan yang dilarang untuk chat').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addBooleanOption((o) => o.setName('aktif').setDescription('Aktifkan atau matikan Honeypot (default: true)').setRequired(false)),

  // === ENGAGEMENT: POLL, LEVELING & STICKY ===
  new SlashCommandBuilder()
    .setName('poll')
    .setDescription('Buat voting / polling interaktif dengan persentase suara real-time')
    .addStringOption((o) => o.setName('pertanyaan').setDescription('Pertanyaan polling').setRequired(true))
    .addStringOption((o) => o.setName('opsi1').setDescription('Pilihan 1').setRequired(true))
    .addStringOption((o) => o.setName('opsi2').setDescription('Pilihan 2').setRequired(true))
    .addStringOption((o) => o.setName('opsi3').setDescription('Pilihan 3 (opsional)').setRequired(false))
    .addStringOption((o) => o.setName('opsi4').setDescription('Pilihan 4 (opsional)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('sticky')
    .setDescription('[Admin] Pasang atau hapus Sticky Message yang selalu nempel di bawah channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addSubcommand((sub) =>
      sub
        .setName('set')
        .setDescription('Pasang sticky message di channel ini')
        .addStringOption((o) => o.setName('pesan').setDescription('Isi pesan sticky').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('remove').setDescription('Hapus sticky message di channel ini')),

  // === MARKETPLACE: LYNK.ID, VERIFY EMAIL BOX, VOUCH, STORE, RULES, SHOWCASE ===
  new SlashCommandBuilder()
    .setName('setup-lynk')
    .setDescription('[Admin] Atur channel notifikasi orderan real-time dari Lynk.id')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel notifikasi order Lynk.id').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addBooleanOption((o) => o.setName('aktif').setDescription('Aktifkan notifikasi Lynk.id (default: true)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('test-lynk')
    .setDescription('[Admin] Simulasi order masuk dari Lynk.id untuk tes notifikasi & Verify Email')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
    .addStringOption((o) => o.setName('email').setDescription('Email pembeli simulasi').setRequired(true)),

  new SlashCommandBuilder()
    .setName('verify-panel')
    .setDescription('[Admin] Pasang box Verify Email permanen di channel produk (misal #restoflow)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName('product').setDescription('Pilih produk').setAutocomplete(true).setRequired(true))
    .addChannelOption((o) => o.setName('channel').setDescription('Channel tujuan (default: channel ini)').addChannelTypes(ChannelType.GuildText).setRequired(false)),

  new SlashCommandBuilder()
    .setName('setup-vouch')
    .setDescription('[Admin] Atur channel testimoni terverifikasi (/vouch)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel testimoni').addChannelTypes(ChannelType.GuildText).setRequired(true)),

  new SlashCommandBuilder()
    .setName('vouch')
    .setDescription('Kirim testimoni terverifikasi (khusus pembeli yang sudah diverifikasi)')
    .addStringOption((o) => o.setName('product').setDescription('Pilih produk yang dibeli').setAutocomplete(true).setRequired(true))
    .addIntegerOption((o) => o.setName('rating').setDescription('Rating 1 sampai 5').setMinValue(1).setMaxValue(5).setRequired(true))
    .addStringOption((o) => o.setName('ulasan').setDescription('Tulis ulasan/testimoni kamu').setRequired(true)),

  new SlashCommandBuilder()
    .setName('store-panel')
    .setDescription('[Admin] Kirim etalase produk permanen (Buy Now + Verify Email + Detail)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel etalase (default: channel ini)').addChannelTypes(ChannelType.GuildText).setRequired(false)),

  new SlashCommandBuilder()
    .setName('rules-panel')
    .setDescription('[Admin] Kirim panel aturan server dengan tombol Setuju & Masuk Server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel rules').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addRoleOption((o) => o.setName('member_role').setDescription('Role Member yang diberikan saat klik Setuju').setRequired(true)),

  new SlashCommandBuilder()
    .setName('setup-showcase')
    .setDescription('[Admin] Aktifkan auto-thread diskusi di channel showcase')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel showcase').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addBooleanOption((o) => o.setName('aktif').setDescription('Aktifkan atau matikan (default: true)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('setup-website-notif')
    .setDescription('[Admin] Atur channel notifikasi dari Admin Panel Website (/webhook/website)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('channel').setDescription('Channel tujuan notifikasi website').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addBooleanOption((o) => o.setName('aktif').setDescription('Aktifkan notifikasi website (default: true)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('say')
    .setDescription('[Admin] Kirim pesan teks atau embed atas nama bot ke channel pilihan')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((o) => o.setName('pesan').setDescription('Isi pesan yang ingin dikirim').setRequired(true))
    .addChannelOption((o) => o.setName('channel').setDescription('Channel tujuan (default: channel ini)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
    .addStringOption((o) => o.setName('judul').setDescription('Jika diisi, pesan dikirim sebagai Embed rapi').setRequired(false))
    .addStringOption((o) => o.setName('warna').setDescription('Warna embed hex (contoh: #22c55e)').setRequired(false)),

  new SlashCommandBuilder()
    .setName('setup-jtc')
    .setDescription('[Admin] Aktifkan Join-to-Create Voice Room (buat room voice pribadi otomatis)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addBooleanOption((o) => o.setName('aktif').setDescription('true = Aktifkan, false = Matikan').setRequired(true))
    .addChannelOption((o) => o.setName('channel').setDescription('Voice channel pemicu (kosongkan agar bot buatkan otomatis)').addChannelTypes(ChannelType.GuildVoice).setRequired(false)),

  // === DAPCODE CORE SETTINGS, PRODUK, IDEA & ROLE PEMBELI ===
  new SlashCommandBuilder()
    .setName('settings')
    .setDescription('[Admin] Pilih channel & role server DapCode lewat pilihan Discord (tanpa ubah channel)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('welcome').setDescription('Channel welcome card & pesan sambutan').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('rules').setDescription('Channel peraturan').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('get_roles').setDescription('Channel tombol pilih peran (UMKM, Freelancer, Pelajar, Developer)').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('new_releases').setDescription('Channel produk baru').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false))
    .addChannelOption((o) => o.setName('general').setDescription('Channel ngobrol/kenalan').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('suggestions').setDescription('Channel teks untuk hasil /idea').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('open_ticket').setDescription('Channel panel tombol Buat tiket').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('faq').setDescription('Channel FAQ (Yang sering ditanya)').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('dont_chat').setDescription('Channel jebakan dont-chat (honeypot)').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('bot_setup').setDescription('Channel bot-setup untuk pratinjau contoh & donasi tes').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('bug_reports').setDescription('Channel laporan bug').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption((o) => o.setName('staff_channel').setDescription('Channel privat staf/log').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addRoleOption((o) => o.setName('member_role').setDescription('Role Member otomatis setelah setuju peraturan').setRequired(false))
    .addRoleOption((o) => o.setName('buyer_role').setDescription('Role Pembeli untuk /beri-pembeli & /cabut-pembeli').setRequired(false)),

  new SlashCommandBuilder()
    .setName('produk')
    .setDescription('Kirim link website resmi katalog DapCode (https://dapcode.pages.dev)'),

  new SlashCommandBuilder()
    .setName('idea')
    .setDescription('Titip ide website lewat formulir (dikirim ke channel suggestions)'),

  new SlashCommandBuilder()
    .setName('beri-pembeli')
    .setDescription('[Admin] Berikan role Pembeli kepada member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addUserOption((o) => o.setName('user').setDescription('Member yang diberi role Pembeli').setRequired(true)),

  new SlashCommandBuilder()
    .setName('cabut-pembeli')
    .setDescription('[Admin] Cabut role Pembeli dari member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addUserOption((o) => o.setName('user').setDescription('Member yang dicabut role Pembelinya').setRequired(true)),

  new SlashCommandBuilder()
    .setName('setup-panels')
    .setDescription('[Admin] Pratinjau & kirim/perbarui panel channel dengan banner')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) =>
      o
        .setName('target')
        .setDescription('Pilih panel yang ingin dipratinjau & dikirim')
        .setRequired(true)
        .addChoices(
          { name: 'Contoh Banner (open-ticket, bug-reports, rules)', value: 'contoh_banner' },
          { name: 'Semua Panel Banner', value: 'semua' },
          { name: 'open-ticket — Butuh bantuan?', value: 'open-ticket' },
          { name: 'bug-reports — Lapor bug', value: 'bug-reports' },
          { name: 'rules — Peraturan DapCode', value: 'rules' },
          { name: 'faq — Yang sering ditanya', value: 'faq' },
          { name: 'get-roles — Kamu yang mana?', value: 'get-roles' },
          { name: 'suggestions — Titip ide website', value: 'suggestions' },
          { name: 'reviews — Ulasan pembeli', value: 'reviews' },
          { name: 'leaderboard — Dukung DapCode', value: 'leaderboard' },
          { name: 'product-showcase — RestoFlow', value: 'product-showcase' }
        )
    ),
];

async function registerCommands(token, clientId, guildIds = []) {
  const rest = new REST({ version: '10' }).setToken(token);
  const body = commandBuilders.map((cmd) => cmd.toJSON());

  if (guildIds.length > 0) {
    // Kosongkan global commands agar TIDAK PERNAH muncul double di Discord!
    await rest.put(Routes.applicationCommands(clientId), { body: [] }).catch(() => {});

    for (const guildId of guildIds) {
      try {
        await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
        console.log(`[Commands] Berhasil daftar ${body.length} slash command (instan, tanpa duplikat) di server ${guildId}.`);
      } catch (err) {
        console.error(`[Commands] Gagal daftar di server ${guildId}:`, err.message);
      }
    }
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body });
    console.log(`[Commands] Berhasil mendaftarkan ${body.length} slash command (global).`);
  }
}

module.exports = {
  registerCommands,
};
