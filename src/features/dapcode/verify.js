const {
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} = require('discord.js');
const {
  listProducts,
  findProduct,
  hasOwnership,
  grantOwnership,
  findOrderUsage,
  createVerification,
  getVerificationById,
  updateVerificationStatus,
  getGuildSettings,
  updateGuildSettings,
  addAuditLog,
} = require('../../dapcodeStore');
const { checkRateLimit, acquireLock, releaseLock, safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');

function buildAdminVerifyEmbed(verification, product, extraNote = null) {
  const statusColor =
    verification.status === 'Approved'
      ? '#22c55e'
      : verification.status === 'Rejected'
        ? '#ef4444'
        : '#f59e0b';

  const embed = new EmbedBuilder()
    .setColor(statusColor)
    .setTitle(`Pengajuan Verifikasi — ${verification.id}`)
    .addFields(
      { name: 'Discord Username', value: `${verification.username} (<@${verification.userId}>)`, inline: true },
      { name: 'Discord User ID', value: `\`${verification.userId}\``, inline: true },
      { name: 'Product Name', value: product ? product.name : verification.productId, inline: true },
      { name: 'Order ID (BeliSC)', value: `\`${verification.orderId}\``, inline: true },
      {
        name: 'Submission Date',
        value: `<t:${Math.floor(new Date(verification.submittedAt).getTime() / 1000)}:F>`,
        inline: true,
      },
      { name: 'Verification Status', value: `**${verification.status}**`, inline: true }
    )
    .setFooter({ text: 'PENTING: Cek validitas transaksi langsung di dashboard BeliSC sebelum Approve.' })
    .setTimestamp();

  if (verification.processedBy) {
    embed.addFields({
      name: 'Diproses Oleh',
      value: `<@${verification.processedBy}>`,
      inline: true,
    });
  }
  if (verification.reason) {
    embed.addFields({
      name: 'Alasan Penolakan',
      value: verification.reason,
      inline: false,
    });
  }
  if (extraNote) {
    embed.addFields({ name: 'Catatan Sistem', value: extraNote, inline: false });
  }

  return embed;
}

function buildAdminVerifyButtons(verificationId, disabled = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`ver_approve:${verificationId}`)
        .setLabel('Approve')
        .setStyle(ButtonStyle.Success)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId(`ver_reject:${verificationId}`)
        .setLabel('Reject')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(disabled)
    ),
  ];
}

async function handleSetupDapcode(interaction) {
  const staffChannel = interaction.options.getChannel('staff_channel');
  const customerRole = interaction.options.getRole('customer_role');
  const suggestionsChannel = interaction.options.getChannel('suggestions_channel');
  const changelogChannel = interaction.options.getChannel('changelog_channel');
  const ticketCategory = interaction.options.getChannel('ticket_category');

  const patch = {};
  if (staffChannel) patch.staffChannelId = staffChannel.id;
  if (customerRole) patch.customerRoleId = customerRole.id;
  if (suggestionsChannel) patch.suggestionsChannelId = suggestionsChannel.id;
  if (changelogChannel) patch.changelogChannelId = changelogChannel.id;
  if (ticketCategory) patch.ticketCategoryId = ticketCategory.id;

  const updated = updateGuildSettings(interaction.guildId, patch);
  addAuditLog({
    guildId: interaction.guildId,
    action: 'SETUP_DAPCODE',
    actorId: interaction.user.id,
    details: JSON.stringify(patch),
  });

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('Pengaturan DapCode Assistant Disimpan')
    .addFields(
      {
        name: 'Channel Verifikasi Staf',
        value: updated.staffChannelId ? `<#${updated.staffChannelId}>` : 'Belum diatur',
        inline: true,
      },
      {
        name: 'Role Customer',
        value: updated.customerRoleId ? `<@&${updated.customerRoleId}>` : 'Belum diatur',
        inline: true,
      },
      {
        name: 'Channel Suggestions',
        value: updated.suggestionsChannelId ? `<#${updated.suggestionsChannelId}>` : 'Default channel asal',
        inline: true,
      },
      {
        name: 'Public Changelog',
        value: updated.changelogChannelId ? `<#${updated.changelogChannelId}>` : 'Belum diatur',
        inline: true,
      },
      {
        name: 'Kategori Tiket',
        value: updated.ticketCategoryId ? `<#${updated.ticketCategoryId}>` : 'Root server',
        inline: true,
      }
    )
    .setTimestamp();

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function handleVerify(interaction) {
  const rl = checkRateLimit(interaction.user.id, 'verify', 15000);
  if (!rl.allowed) {
    return safeReply(interaction, {
      content: `Tunggu ${rl.retryAfterSec} detik sebelum mengajukan verifikasi lagi.`,
      ephemeral: true,
    });
  }

  const settings = getGuildSettings(interaction.guildId);
  if (!settings.staffChannelId) {
    return safeReply(interaction, {
      content: 'Sistem verifikasi belum dikonfigurasi oleh admin (channel staf belum diatur via `/setup-dapcode`).',
      ephemeral: true,
    });
  }

  const products = listProducts({ includeDisabled: false });
  if (products.length === 0) {
    return safeReply(interaction, {
      content: 'Belum ada produk aktif yang bisa diverifikasi saat ini.',
      ephemeral: true,
    });
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(`ver_select_prod:${interaction.user.id}`)
    .setPlaceholder('Pilih produk yang kamu beli di BeliSC...')
    .addOptions(
      products.slice(0, 25).map((p) => ({
        label: p.name,
        description: `v${p.version} — ${(p.shortDescription || '').slice(0, 80)}`,
        value: p.id,
      }))
    );

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle('Verifikasi Pembelian Produk BeliSC')
    .setDescription(
      'Pilih produk yang sudah kamu beli pada menu di bawah.\n\n*Catatan: Nomor pesanan akan diperiksa terlebih dahulu oleh admin melalui dashboard BeliSC sebelum akses dibuka.*'
    );

  await safeReply(interaction, {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)],
    ephemeral: true,
  });
}

async function handleVerifySelect(interaction) {
  if (!interaction.customId.startsWith('ver_select_prod:')) return false;

  const ownerId = interaction.customId.split(':')[1];
  if (interaction.user.id !== ownerId) {
    await safeReply(interaction, { content: 'Menu ini milik pengguna lain.', ephemeral: true });
    return true;
  }

  const productId = interaction.values[0];
  const product = findProduct(productId);
  if (!product) {
    await safeReply(interaction, { content: 'Produk tidak ditemukan.', ephemeral: true });
    return true;
  }

  if (hasOwnership(interaction.guildId, interaction.user.id, product.id)) {
    await safeReply(interaction, {
      content: `Kamu sudah memiliki akses terverifikasi untuk **${product.name}**. Cek di \`/myproducts\`.`,
      ephemeral: true,
    });
    return true;
  }

  const modal = new ModalBuilder()
    .setCustomId(`ver_modal:${product.id}`)
    .setTitle(`Verifikasi ${product.name}`.slice(0, 45));

  const orderInput = new TextInputBuilder()
    .setCustomId('belisc_order_id')
    .setLabel('Nomor Pesanan / Order ID BeliSC')
    .setPlaceholder('Contoh: BSC-202600123')
    .setStyle(TextInputStyle.Short)
    .setMinLength(3)
    .setMaxLength(64)
    .setRequired(true);

  modal.addComponents(new ActionRowBuilder().addComponents(orderInput));
  await interaction.showModal(modal);
  return true;
}

async function handleVerifyModalSubmit(interaction) {
  if (interaction.customId.startsWith('ver_modal:')) {
    const productId = interaction.customId.split(':')[1];
    const orderId = interaction.fields.getTextInputValue('belisc_order_id').trim();
    const product = findProduct(productId);

    if (!product) {
      await safeReply(interaction, { content: 'Produk tidak valid.', ephemeral: true });
      return true;
    }

    // Validasi duplikasi nomor pesanan
    const existingUsage = findOrderUsage(orderId);
    if (existingUsage) {
      await safeReply(interaction, {
        content: `Nomor pesanan \`${orderId}\` sudah pernah diajukan sebelumnya (Status: **${existingUsage.status}**). Jika ini kesalahan, silakan hubungi staf.`,
        ephemeral: true,
      });
      return true;
    }

    const settings = getGuildSettings(interaction.guildId);
    const staffChannel = settings.staffChannelId
      ? await interaction.guild.channels.fetch(settings.staffChannelId).catch(() => null)
      : null;

    if (!staffChannel || !staffChannel.isTextBased()) {
      await safeReply(interaction, {
        content: 'Channel verifikasi staf tidak ditemukan. Hubungi admin server.',
        ephemeral: true,
      });
      return true;
    }

    const verification = createVerification({
      guildId: interaction.guildId,
      userId: interaction.user.id,
      username: interaction.user.tag || interaction.user.username,
      productId: product.id,
      orderId,
    });

    await staffChannel.send({
      embeds: [buildAdminVerifyEmbed(verification, product)],
      components: buildAdminVerifyButtons(verification.id, false),
    });

    const userEmbed = new EmbedBuilder()
      .setColor('#f59e0b')
      .setTitle('Pengajuan Verifikasi Diterima')
      .setDescription(
        `Pengajuan verifikasi kamu untuk **${product.name}** telah masuk antrean pemeriksaan admin.`
      )
      .addFields(
        { name: 'ID Verifikasi', value: `\`${verification.id}\``, inline: true },
        { name: 'Order ID', value: `\`${orderId}\``, inline: true },
        { name: 'Status', value: '**Pending**', inline: true }
      )
      .setFooter({ text: 'Kamu akan menerima notifikasi setelah admin memeriksa transaksi di dashboard BeliSC.' });

    await safeReply(interaction, { embeds: [userEmbed], ephemeral: true });
    return true;
  }

  // Modal alasan penolakan dari admin
  if (interaction.customId.startsWith('ver_reject_modal:')) {
    if (!isStaffOrAdmin(interaction.member)) {
      await safeReply(interaction, { content: 'Hanya admin berwenang yang dapat menolak verifikasi.', ephemeral: true });
      return true;
    }

    const verificationId = interaction.customId.split(':')[1];
    const reason = interaction.fields.getTextInputValue('reject_reason').trim();
    const lockKey = `verify:${verificationId}`;

    if (!acquireLock(lockKey)) {
      await safeReply(interaction, { content: 'Pengajuan ini sedang diproses oleh admin lain.', ephemeral: true });
      return true;
    }

    try {
      const result = updateVerificationStatus(verificationId, {
        status: 'Rejected',
        processedBy: interaction.user.id,
        reason,
      });

      if (!result.ok) {
        await safeReply(interaction, {
          content:
            result.error === 'ALREADY_PROCESSED'
              ? `Pengajuan ini sudah diproses sebelumnya (**${result.record.status}** oleh <@${result.record.processedBy}>).`
              : 'Data pengajuan tidak ditemukan.',
          ephemeral: true,
        });
        return true;
      }

      const ver = result.record;
      const product = findProduct(ver.productId);

      addAuditLog({
        guildId: interaction.guildId,
        action: 'VERIFY_REJECT',
        actorId: interaction.user.id,
        targetId: ver.userId,
        details: `${ver.id} (${ver.productId}, ${ver.orderId}) — Alasan: ${reason}`,
      });

      // Update pesan embed admin jika tersedia
      if (interaction.message) {
        await interaction.message
          .edit({
            embeds: [buildAdminVerifyEmbed(ver, product)],
            components: buildAdminVerifyButtons(ver.id, true),
          })
          .catch(() => {});
      }

      // Notifikasi DM ke pembeli
      const buyer = await interaction.client.users.fetch(ver.userId).catch(() => null);
      if (buyer) {
        const dmEmbed = new EmbedBuilder()
          .setColor('#ef4444')
          .setTitle(`Verifikasi Ditolak — ${product ? product.name : ver.productId}`)
          .setDescription(`Pengajuan verifikasi kamu (\`${ver.id}\`) belum dapat disetujui.`)
          .addFields(
            { name: 'Order ID', value: `\`${ver.orderId}\``, inline: true },
            { name: 'Alasan', value: reason }
          )
          .setFooter({ text: 'Jika ada kekeliruan, silakan hubungi staf DapCode.' });

        await buyer.send({ embeds: [dmEmbed] }).catch(() => {});
      }

      await safeReply(interaction, {
        content: `Pengajuan \`${ver.id}\` berhasil **ditolak** dan pembeli telah diberi notifikasi.`,
        ephemeral: true,
      });
      return true;
    } finally {
      releaseLock(lockKey);
    }
  }

  return false;
}

async function handleVerifyButtons(interaction) {
  const id = interaction.customId;
  if (!id.startsWith('ver_approve:') && !id.startsWith('ver_reject:')) return false;

  if (!isStaffOrAdmin(interaction.member)) {
    await safeReply(interaction, {
      content: 'Hanya admin/staf berwenang yang dapat memproses verifikasi.',
      ephemeral: true,
    });
    return true;
  }

  const verificationId = id.split(':')[1];
  const existing = getVerificationById(verificationId);
  if (!existing) {
    await safeReply(interaction, { content: 'Data pengajuan verifikasi tidak ditemukan.', ephemeral: true });
    return true;
  }

  if (existing.status !== 'Pending') {
    await safeReply(interaction, {
      content: `Pengajuan \`${verificationId}\` sudah diproses (**${existing.status}** oleh <@${existing.processedBy}>).`,
      ephemeral: true,
    });
    return true;
  }

  // REJECT -> buka modal alasan
  if (id.startsWith('ver_reject:')) {
    const modal = new ModalBuilder()
      .setCustomId(`ver_reject_modal:${verificationId}`)
      .setTitle(`Tolak Verifikasi ${verificationId}`.slice(0, 45));

    const reasonInput = new TextInputBuilder()
      .setCustomId('reject_reason')
      .setLabel('Alasan Penolakan')
      .setPlaceholder('Contoh: Nomor pesanan tidak ditemukan di dashboard BeliSC')
      .setStyle(TextInputStyle.Paragraph)
      .setMinLength(5)
      .setMaxLength(300)
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(reasonInput));
    await interaction.showModal(modal);
    return true;
  }

  // APPROVE -> atomic lock + grant role + update DB + notify buyer
  const lockKey = `verify:${verificationId}`;
  if (!acquireLock(lockKey)) {
    await safeReply(interaction, {
      content: 'Pengajuan ini sedang diproses oleh admin lain.',
      ephemeral: true,
    });
    return true;
  }

  try {
    await interaction.deferReply({ ephemeral: true });

    const result = updateVerificationStatus(verificationId, {
      status: 'Approved',
      processedBy: interaction.user.id,
    });

    if (!result.ok) {
      await safeReply(interaction, {
        content: `Pengajuan sudah diproses sebelumnya (**${result.record?.status || 'Unknown'}**).`,
        ephemeral: true,
      });
      return true;
    }

    const ver = result.record;
    const product = findProduct(ver.productId);
    const settings = getGuildSettings(interaction.guildId);

    // Simpan kepemilikan ke database
    grantOwnership({
      guildId: interaction.guildId,
      userId: ver.userId,
      productId: ver.productId,
      orderId: ver.orderId,
      grantedBy: interaction.user.id,
    });

    // Berikan role produk & role Customer jika ada
    const roleNotes = [];
    const member = await interaction.guild.members.fetch(ver.userId).catch(() => null);
    const botMember = await interaction.guild.members.fetchMe();

    if (member && botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
      if (product?.roleId) {
        await member.roles.add(product.roleId, `Verifikasi ${ver.id}`).catch(() => {
          roleNotes.push(`Gagal pasang role produk (<@&${product.roleId}>) — cek hierarki role bot.`);
        });
      }
      if (settings.customerRoleId && !member.roles.cache.has(settings.customerRoleId)) {
        await member.roles.add(settings.customerRoleId, `Customer terverifikasi ${ver.id}`).catch(() => {
          roleNotes.push(`Gagal pasang role Customer (<@&${settings.customerRoleId}>).`);
        });
      }
    }

    addAuditLog({
      guildId: interaction.guildId,
      action: 'VERIFY_APPROVE',
      actorId: interaction.user.id,
      targetId: ver.userId,
      details: `${ver.id} (${ver.productId}, ${ver.orderId})`,
    });

    // Update embed admin
    await interaction.message
      .edit({
        embeds: [buildAdminVerifyEmbed(ver, product, roleNotes.join(' ') || null)],
        components: buildAdminVerifyButtons(ver.id, true),
      })
      .catch(() => {});

    // Notifikasi DM ke pembeli
    const buyer = await interaction.client.users.fetch(ver.userId).catch(() => null);
    if (buyer) {
      const dmEmbed = new EmbedBuilder()
        .setColor('#22c55e')
        .setTitle(`Verifikasi Disetujui — ${product ? product.name : ver.productId}`)
        .setDescription(
          `Selamat! Pembelian kamu telah diverifikasi oleh admin. Role akses produk sudah diberikan.\n\nGunakan \`/myproducts\` di server untuk melihat daftar produk milikmu.`
        )
        .addFields(
          { name: 'ID Verifikasi', value: `\`${ver.id}\``, inline: true },
          { name: 'Order ID', value: `\`${ver.orderId}\``, inline: true }
        )
        .setTimestamp();

      await buyer.send({ embeds: [dmEmbed] }).catch(() => {});
    }

    await safeReply(interaction, {
      content: `Pengajuan \`${ver.id}\` berhasil **disetujui**! Kepemilikan diperbarui & pembeli diberi notifikasi.${roleNotes.length ? `\nCatatan: ${roleNotes.join(' ')}` : ''}`,
      ephemeral: true,
    });
    return true;
  } finally {
    releaseLock(lockKey);
  }
}

module.exports = {
  handleSetupDapcode,
  handleVerify,
  handleVerifySelect,
  handleVerifyModalSubmit,
  handleVerifyButtons,
};
