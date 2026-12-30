const {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const {
  findProduct,
  getUserOwnerships,
  hasOwnership,
  getGuildSettings,
  updateGuildSettings,
  createTicket,
  getTicketById,
  getUserOpenTickets,
  listUserTickets,
  updateTicket,
  addAuditLog,
} = require('../../dapcodeStore');
const { checkRateLimit, safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');
const { ensureHelpAndStaffChannels } = require('./channels');

const MAX_OPEN_TICKETS_PER_USER = 1;

function buildSupportPanelEmbed() {
  return new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('DapCode Support Center')
    .setDescription(
      [
        'Butuh bantuan terkait produk, instalasi, atau pembelian **BeliSC**?',
        'Klik tombol di bawah untuk membuat tiket privat bersama tim **DapCode**.',
        '',
        'General  ·  Verification  ·  Product Support  ·  Bug Report',
      ].join('\n')
    )
    .setFooter({ text: 'DapCode Assistant • Jangan bagikan password, token, atau data sensitif' });
}

function buildSupportPanelButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('sup_panel_create')
        .setLabel('🎫 Create Ticket')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId('sup_panel_mine')
        .setLabel('📋 My Tickets')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('sup_panel_guide')
        .setLabel('❓ Support Guide')
        .setStyle(ButtonStyle.Primary)
    ),
  ];
}

async function logTicketEvent(guild, embed) {
  const settings = getGuildSettings(guild.id);
  const logChannelId = settings.ticketLogChannelId || settings.staffChannelId;
  if (!logChannelId) return;
  const logCh = await guild.channels.fetch(logChannelId).catch(() => null);
  if (logCh?.isTextBased()) {
    await logCh.send({ embeds: [embed] }).catch(() => {});
  }
}

async function openSupportCategoryMenu(interaction) {
  const rl = checkRateLimit(interaction.user.id, 'support', 30000);
  if (!rl.allowed) {
    return safeReply(interaction, {
      content: `Tunggu ${rl.retryAfterSec} detik sebelum membuat tiket lagi.`,
      ephemeral: true,
    });
  }

  const openTickets = getUserOpenTickets(interaction.guildId, interaction.user.id);
  if (openTickets.length >= MAX_OPEN_TICKETS_PER_USER) {
    const list = openTickets.map((t) => `<#${t.channelId}> (\`${t.id}\`)`).join(', ');
    return safeReply(interaction, {
      content: `Kamu masih punya tiket terbuka (${list}). Satu orang maksimal **1 tiket terbuka** — tutup tiket lama terlebih dahulu.`,
      ephemeral: true,
    });
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(`sup_cat:${interaction.user.id}`)
    .setPlaceholder('Pilih kategori bantuan...')
    .addOptions(
      { label: 'General Support', value: 'General Support', description: 'Pertanyaan umum seputar DapCode' },
      { label: 'Purchase Verification', value: 'Purchase Verification', description: 'Kendala verifikasi pembelian BeliSC' },
      { label: 'Product Support', value: 'Product Support', description: 'Bantuan teknis produk yang kamu miliki' },
      { label: 'Bug Report', value: 'Bug Report', description: 'Laporkan bug melalui tiket privat' }
    );

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle('🎫 Pilih Kategori Bantuan')
    .setDescription('Pilih kategori bantuan di bawah ini untuk membuat tiket privat bersama staf.');

  await safeReply(interaction, {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)],
    ephemeral: true,
  });
}

async function sendMyTickets(interaction) {
  const tickets = listUserTickets(interaction.guildId, interaction.user.id);
  if (tickets.length === 0) {
    const empty = new EmbedBuilder()
      .setColor('#64748b')
      .setTitle('📋 Tiket Saya')
      .setDescription('Kamu belum pernah membuat tiket bantuan.\n\nKlik tombol di bawah jika membutuhkan bantuan tim DapCode.')
      .setFooter({ text: 'DapCode Assistant' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('sup_panel_create')
        .setLabel('🎫 Create Ticket')
        .setStyle(ButtonStyle.Success)
    );
    return safeReply(interaction, { embeds: [empty], components: [row], ephemeral: true });
  }

  const lines = tickets.slice(0, 15).map((t) => {
    const icon = t.status === 'Open' ? '🟢' : t.status === 'Claimed' ? '🟡' : '⚫';
    const ts = Math.floor(new Date(t.createdAt).getTime() / 1000);
    return `• **${t.id}** (<#${t.channelId}>) — ${icon} **${t.status}**\n  Kategori: ${t.category} • *${t.subject}* • <t:${ts}:d>`;
  });

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle(`📋 Tiket Saya (${tickets.length})`)
    .setDescription(lines.join('\n\n').slice(0, 3900))
    .setFooter({ text: 'Hanya menampilkan tiket milik kamu • DapCode Assistant' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function sendSupportGuide(interaction) {
  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle('❓ Panduan Support DapCode')
    .setDescription(
      [
        '1. Klik tombol **🎫 Create Ticket** di channel `🎫〢open-ticket` atau jalankan `/support create`.',
        '2. Pilih kategori bantuan yang sesuai.',
        '3. Jika memilih **Product Support**, pilih produk yang sudah kamu miliki.',
        '4. Isi **Subject** dan **Description** dengan jelas.',
        '5. Channel tiket privat akan dibuat otomatis (hanya kamu dan staf yang bisa melihatnya).',
        '6. Setelah masalah selesai, klik **🔒 Close Ticket**.',
      ].join('\n')
    )
    .setFooter({ text: 'DapCode Assistant • Jangan bagikan password, token, atau data sensitif' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

// === Slash Command Handler: /support ===
async function handleSupportCommand(interaction) {
  const sub = interaction.options.getSubcommand(true);

  if (sub === 'create') {
    return openSupportCategoryMenu(interaction);
  }

  if (sub === 'mine') {
    return sendMyTickets(interaction);
  }

  if (sub === 'panel') {
    if (!isStaffOrAdmin(interaction.member)) {
      return safeReply(interaction, {
        content: 'Command `/support panel` hanya dapat dijalankan oleh Founder atau Admin.',
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });
    const settings = getGuildSettings(interaction.guildId);
    const openTicketChannel = settings.openTicketChannelId || settings.supportPanelChannelId
      ? await interaction.guild.channels.fetch(settings.openTicketChannelId || settings.supportPanelChannelId).catch(() => interaction.channel)
      : interaction.channel;

    let panelMsg = null;
    if (settings.supportPanelMessageId) {
      panelMsg = await openTicketChannel.messages.fetch(settings.supportPanelMessageId).catch(() => null);
    }

    if (panelMsg) {
      await panelMsg.edit({
        embeds: [buildSupportPanelEmbed(interaction.guild)],
        components: buildSupportPanelButtons(),
      });
      return safeReply(interaction, {
        content: `✅ Panel **DapCode Support Center** di <#${openTicketChannel.id}> berhasil diperbarui (tanpa duplikat).`,
        ephemeral: true,
      });
    }

    const created = await openTicketChannel.send({
      embeds: [buildSupportPanelEmbed(interaction.guild)],
      components: buildSupportPanelButtons(),
    });
    updateGuildSettings(interaction.guildId, {
      supportPanelChannelId: openTicketChannel.id,
      supportPanelMessageId: created.id,
    });
    addAuditLog({
      guildId: interaction.guildId,
      action: 'SUPPORT_PANEL_DEPLOY',
      actorId: interaction.user.id,
      targetId: openTicketChannel.id,
    });

    return safeReply(interaction, {
      content: `✅ Panel **DapCode Support Center** berhasil dikirim ke <#${openTicketChannel.id}>!`,
      ephemeral: true,
    });
  }
}

function buildSupportModal(category, productId = 'none') {
  const modal = new ModalBuilder()
    .setCustomId(`sup_modal:${category}:${productId}`)
    .setTitle(`Tiket — ${category}`.slice(0, 45));

  const subjectInput = new TextInputBuilder()
    .setCustomId('ticket_subject')
    .setLabel('Subject / Judul Singkat')
    .setStyle(TextInputStyle.Short)
    .setMinLength(3)
    .setMaxLength(100)
    .setRequired(true);

  const descInput = new TextInputBuilder()
    .setCustomId('ticket_desc')
    .setLabel('Deskripsi Kendala / Pertanyaan')
    .setStyle(TextInputStyle.Paragraph)
    .setMinLength(10)
    .setMaxLength(1000)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder().addComponents(subjectInput),
    new ActionRowBuilder().addComponents(descInput)
  );
  return modal;
}

async function handleSupportSelect(interaction) {
  const id = interaction.customId;

  if (id.startsWith('sup_cat:')) {
    const ownerId = id.split(':')[1];
    if (interaction.user.id !== ownerId) {
      await safeReply(interaction, { content: 'Menu ini milik pengguna lain.', ephemeral: true });
      return true;
    }

    const category = interaction.values[0];
    if (category === 'Product Support') {
      const owned = getUserOwnerships(interaction.guildId, interaction.user.id);
      if (owned.length === 0) {
        await safeReply(interaction, {
          content: 'Kamu belum memiliki produk terverifikasi untuk **Product Support**. Jalankan `/verify` dulu atau pilih **General Support**.',
          ephemeral: true,
        });
        return true;
      }

      const prodSelect = new StringSelectMenuBuilder()
        .setCustomId(`sup_prod:${interaction.user.id}`)
        .setPlaceholder('Pilih produk yang kamu miliki...')
        .addOptions(
          owned.slice(0, 25).map((o) => {
            const p = findProduct(o.productId);
            return { label: p ? p.name : o.productId, value: o.productId };
          })
        );

      await interaction.update({
        content: 'Pilih produk untuk tiket **Product Support**:',
        embeds: [],
        components: [new ActionRowBuilder().addComponents(prodSelect)],
      });
      return true;
    }

    await interaction.showModal(buildSupportModal(category, 'none'));
    return true;
  }

  if (id.startsWith('sup_prod:')) {
    const ownerId = id.split(':')[1];
    if (interaction.user.id !== ownerId) {
      await safeReply(interaction, { content: 'Menu ini milik pengguna lain.', ephemeral: true });
      return true;
    }
    const productId = interaction.values[0];
    await interaction.showModal(buildSupportModal('Product Support', productId));
    return true;
  }

  return false;
}

async function handleSupportModal(interaction) {
  if (!interaction.customId.startsWith('sup_modal:')) return false;

  const [, category, productIdRaw] = interaction.customId.split(':');
  const productId = productIdRaw && productIdRaw !== 'none' ? productIdRaw : null;
  const subject = interaction.fields.getTextInputValue('ticket_subject').trim();
  const description = interaction.fields.getTextInputValue('ticket_desc').trim();

  const openTickets = getUserOpenTickets(interaction.guildId, interaction.user.id);
  if (openTickets.length >= MAX_OPEN_TICKETS_PER_USER) {
    await safeReply(interaction, { content: 'Batas tiket aktif tercapai.', ephemeral: true });
    return true;
  }

  await interaction.deferReply({ ephemeral: true });

  const settings = getGuildSettings(interaction.guildId);
  const parentChannelId = settings.openTicketChannelId || settings.supportPanelChannelId || interaction.channelId;
  const parentChannel = await interaction.guild.channels.fetch(parentChannelId).catch(() => interaction.channel);

  if (!parentChannel || !parentChannel.threads) {
    await safeReply(interaction, {
      content: 'Channel open-ticket belum diatur atau tidak mendukung thread privat. Atur lewat `/settings` dulu ya.',
      ephemeral: true,
    });
    return true;
  }

  const safeName = `tiket-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14)}-${Date.now().toString(36).slice(-4)}`;

  // Buat Private Thread (tidak membuat channel baru!)
  const thread = await parentChannel.threads.create({
    name: safeName,
    type: ChannelType.PrivateThread,
    invitable: false,
    reason: `Tiket bantuan oleh ${interaction.user.tag}`,
  });

  await thread.members.add(interaction.user.id).catch(() => {});

  const ticket = createTicket({
    guildId: interaction.guildId,
    channelId: thread.id,
    userId: interaction.user.id,
    username: interaction.user.tag || interaction.user.username,
    category,
    productId,
    subject,
    description,
  });

  const prod = productId ? findProduct(productId) : null;
  const ticketEmbed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle(`🎫 Ticket #${ticket.id}`)
    .setDescription('⚠️ **Peringatan Keamanan:** Jangan pernah mengirim password, kode OTP, atau data kartu di dalam tiket ini.')
    .addFields(
      { name: 'Created By', value: `${interaction.user.username} (<@${interaction.user.id}>)`, inline: true },
      { name: 'Category', value: category, inline: true },
      { name: 'Status', value: '🟢 Open', inline: true },
      ...(prod ? [{ name: 'Product', value: prod.name, inline: true }] : []),
      { name: 'Subject', value: subject, inline: false },
      { name: 'Description', value: description, inline: false }
    )
    .setFooter({ text: 'DapCode Assistant • Thread privat ini hanya terlihat oleh kamu & admin' })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`tkt_claim:${ticket.id}`).setLabel('🙋 Claim Ticket').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`tkt_close:${ticket.id}`).setLabel('🔒 Tutup Tiket').setStyle(ButtonStyle.Secondary)
  );

  await thread.send({
    content: `<@${interaction.user.id}>`,
    embeds: [ticketEmbed],
    components: [row],
    allowedMentions: { users: [interaction.user.id] },
  });

  // Log ke channel staf jika diatur
  const logEmbed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle(`🎫 Tiket Baru — ${ticket.id}`)
    .addFields(
      { name: 'Pembuat', value: `<@${interaction.user.id}>`, inline: true },
      { name: 'Kategori', value: category, inline: true },
      { name: 'Thread', value: `<#${thread.id}>`, inline: true },
      { name: 'Subject', value: subject }
    )
    .setFooter({ text: 'DapCode Assistant • Ticket Logs' })
    .setTimestamp();
  await logTicketEvent(interaction.guild, logEmbed);

  await safeReply(interaction, { content: `Tiket privat kamu berhasil dibuat: <#${thread.id}> (\`${ticket.id}\`)`, ephemeral: true });
  return true;
}

async function handleSupportButtons(interaction) {
  const id = interaction.customId;

  if (id === 'sup_panel_create') {
    await openSupportCategoryMenu(interaction);
    return true;
  }
  if (id === 'sup_panel_mine') {
    await sendMyTickets(interaction);
    return true;
  }
  if (id === 'sup_panel_guide') {
    await sendSupportGuide(interaction);
    return true;
  }

  if (!id.startsWith('tkt_claim:') && !id.startsWith('tkt_close:') && !id.startsWith('tkt_close_confirm:') && id !== 'tkt_close_cancel') {
    return false;
  }

  if (id === 'tkt_close_cancel') {
    await interaction.update({ content: 'Penutupan tiket dibatalkan.', components: [] });
    return true;
  }

  const ticketId = id.split(':')[1];
  const ticket = getTicketById(ticketId);
  if (!ticket) {
    await safeReply(interaction, { content: 'Data tiket tidak ditemukan.', ephemeral: true });
    return true;
  }

  if (id.startsWith('tkt_claim:')) {
    if (!isStaffOrAdmin(interaction.member)) {
      await safeReply(interaction, { content: 'Hanya staf berwenang yang dapat mengklaim tiket.', ephemeral: true });
      return true;
    }
    if (ticket.status === 'Closed') {
      await safeReply(interaction, { content: 'Tiket ini sudah ditutup.', ephemeral: true });
      return true;
    }
    updateTicket(ticket.id, { status: 'Claimed', assignedStaffId: interaction.user.id });
    addAuditLog({ guildId: interaction.guildId, action: 'TICKET_CLAIM', actorId: interaction.user.id, targetId: ticket.id });

    await safeReply(interaction, { content: `🙋 Tiket \`${ticket.id}\` sekarang ditangani oleh <@${interaction.user.id}>.` });
    return true;
  }

  // Minta konfirmasi dulu sebelum menutup & mengarsipkan thread
  if (id.startsWith('tkt_close:')) {
    if (interaction.user.id !== ticket.userId && !isStaffOrAdmin(interaction.member)) {
      await safeReply(interaction, { content: 'Hanya pembuat tiket atau staf yang dapat menutup tiket ini.', ephemeral: true });
      return true;
    }
    if (ticket.status === 'Closed') {
      await safeReply(interaction, { content: 'Tiket ini sudah ditutup sebelumnya.', ephemeral: true });
      return true;
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`tkt_close_confirm:${ticket.id}`).setLabel('Ya, Tutup & Arsipkan').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('tkt_close_cancel').setLabel('Batal').setStyle(ButtonStyle.Secondary)
    );
    await safeReply(interaction, {
      content: `Yakin ingin menutup dan mengarsipkan tiket \`${ticket.id}\`?`,
      components: [row],
      ephemeral: true,
    });
    return true;
  }

  if (id.startsWith('tkt_close_confirm:')) {
    if (interaction.user.id !== ticket.userId && !isStaffOrAdmin(interaction.member)) {
      await safeReply(interaction, { content: 'Kamu tidak berwenang menutup tiket ini.', ephemeral: true });
      return true;
    }
    updateTicket(ticket.id, { status: 'Closed', closedAt: new Date().toISOString(), closedBy: interaction.user.id });
    addAuditLog({ guildId: interaction.guildId, action: 'TICKET_CLOSE', actorId: interaction.user.id, targetId: ticket.id });

    await interaction.update({ content: `Tiket \`${ticket.id}\` berhasil ditutup & diarsipkan.`, components: [] });
    await interaction.channel.send(`🔒 Tiket \`${ticket.id}\` ditutup oleh <@${interaction.user.id}>.`).catch(() => {});

    if (interaction.channel.isThread?.()) {
      await interaction.channel.setLocked(true, `Tiket ${ticket.id} ditutup`).catch(() => {});
      await interaction.channel.setArchived(true, `Tiket ${ticket.id} ditutup`).catch(() => {});
    } else {
      await interaction.channel.permissionOverwrites.edit(ticket.userId, { SendMessages: false }).catch(() => {});
    }
    return true;
  }

  return false;
}

// === 11. /documentation ===
async function handleDocumentation(interaction) {
  const query = interaction.options.getString('product', true);
  const product = findProduct(query);
  if (!product) {
    return safeReply(interaction, { content: `Produk \`${query}\` tidak ditemukan.`, ephemeral: true });
  }

  const owned = hasOwnership(interaction.guildId, interaction.user.id, product.id);
  if (product.docsRestricted && !owned && !isStaffOrAdmin(interaction.member)) {
    const locked = new EmbedBuilder()
      .setColor('#f59e0b')
      .setTitle(`Dokumentasi Terbatas — ${product.name}`)
      .setDescription(
        `Dokumentasi lengkap **${product.name}** khusus untuk pembeli terverifikasi.\n\nSudah membeli di BeliSC? Jalankan \`/verify\` untuk membuka akses.`
      );
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Beli di BeliSC').setStyle(ButtonStyle.Link).setURL(product.marketplaceUrl || 'https://belisc.com')
    );
    return safeReply(interaction, { embeds: [locked], components: [row], ephemeral: true });
  }

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle(`Dokumentasi Resmi — ${product.name} (v${product.version})`)
    .addFields(
      { name: 'Installation Guide', value: '1. Ekstrak source code resmi dari BeliSC.\n2. Salin `.env.example` ke `.env` dan isi konfigurasi database.\n3. Jalankan `npm install` lalu `npm run build && npm start`.' },
      { name: 'Customization Guide', value: 'Ubah logo, warna tema, dan pengaturan toko melalui file konfigurasi atau panel admin bawaan.' },
      { name: 'Frequently Asked Questions', value: 'Jika menemui error instalasi, buat tiket privat melalui `/support create` → **Product Support**.' },
      { name: 'Version Compatibility', value: `Kompatibel dengan rilis aktif **v${product.version}** (Node.js 20+).` },
      { name: 'Link Dokumentasi Resmi', value: product.docsUrl ? `[Buka Dokumentasi](${product.docsUrl})` : 'Gunakan panduan di paket resmi BeliSC.' }
    )
    .setFooter({ text: 'DapCode Assistant • Documentation' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

// === 12. /download ===
async function handleDownload(interaction) {
  const query = interaction.options.getString('product', true);
  const product = findProduct(query);
  if (!product) {
    return safeReply(interaction, { content: `Produk \`${query}\` tidak ditemukan.`, ephemeral: true });
  }

  const owned = hasOwnership(interaction.guildId, interaction.user.id, product.id);
  if (!owned) {
    const embed = new EmbedBuilder()
      .setColor('#f59e0b')
      .setTitle(`Akses Download — ${product.name}`)
      .setDescription(
        `Kamu belum tercatat sebagai pemilik terverifikasi **${product.name}**.\n\nBeli produk secara resmi di **BeliSC**, lalu ajukan verifikasi dengan \`/verify\`.`
      );
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setLabel('Buy Now (BeliSC)').setStyle(ButtonStyle.Link).setURL(product.marketplaceUrl || 'https://belisc.com')
    );
    return safeReply(interaction, { embeds: [embed], components: [row], ephemeral: true });
  }

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle(`Informasi Download — ${product.name} (v${product.version})`)
    .setDescription(
      `Kepemilikan kamu atas **${product.name}** sudah terverifikasi!\n\nDemi keamanan lisensi, pengunduhan file source code dilakukan langsung melalui **dashboard resmi BeliSC** pada akun yang kamu gunakan saat membeli.`
    )
    .addFields(
      { name: 'Langkah Download Resmi', value: '1. Login ke [belisc.com/dashboard](https://belisc.com/dashboard)\n2. Buka menu **Pesanan / Pembelian Saya**\n3. Unduh versi terbaru dari produk yang sudah dibeli.' }
    )
    .setFooter({ text: 'DapCode Assistant tidak membagikan file ZIP premium secara langsung di Discord.' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel('Buka Dashboard BeliSC').setStyle(ButtonStyle.Link).setURL('https://belisc.com/dashboard')
  );

  await safeReply(interaction, { embeds: [embed], components: [row], ephemeral: true });
}

module.exports = {
  handleSupportCommand,
  handleSupportSelect,
  handleSupportModal,
  handleSupportButtons,
  handleDocumentation,
  handleDownload,
};
