const path = require('path');
const fs = require('fs');
const {
  AttachmentBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} = require('discord.js');
const {
  loadDb,
  listProducts,
  findProduct,
  addProduct,
  editProduct,
  grantOwnership,
  revokeOwnership,
  getVerificationById,
  updateVerificationStatus,
  listVerifications,
  createRelease,
  getTicketById,
  updateTicket,
  listTickets,
  getGuildSettings,
  addAuditLog,
  formatRupiah,
} = require('../../dapcodeStore');
const { acquireLock, releaseLock, safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');

const pendingReleases = new Map();
const pendingRevokes = new Map();

function isValidSemver(ver) {
  return /^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/.test(String(ver || '').trim());
}

async function handleAdminCommand(interaction) {
  if (!isStaffOrAdmin(interaction.member)) {
    return safeReply(interaction, {
      content: 'Command `/admin` hanya dapat digunakan oleh admin/staf berwenang.',
      ephemeral: true,
    });
  }

  const group = interaction.options.getSubcommandGroup(false);
  const sub = interaction.options.getSubcommand(true);

  if (group === 'product') return handleAdminProduct(interaction, sub);
  if (group === 'verify') return handleAdminVerify(interaction, sub);
  if (group === 'role') return handleAdminRole(interaction, sub);
  if (group === 'ticket') return handleAdminTicket(interaction, sub);
  if (sub === 'release') return handleAdminRelease(interaction);
  if (sub === 'stats') return handleAdminStats(interaction);
  if (sub === 'backup') return handleAdminBackup(interaction);
}

// === 14. /admin product ===
async function handleAdminProduct(interaction, sub) {
  if (sub === 'list') {
    const products = listProducts({ includeDisabled: true });
    if (products.length === 0) {
      return safeReply(interaction, { content: 'Belum ada produk di database.', ephemeral: true });
    }
    const lines = products.map(
      (p) =>
        `• **${p.name}** (\`${p.id}\`) — v${p.version} | ${formatRupiah(p.price)} | Status: \`${p.status}\`${p.roleId ? ` | Role: <@&${p.roleId}>` : ''}`
    );
    const embed = new EmbedBuilder()
      .setColor('#38bdf8')
      .setTitle(`Daftar Produk DapCode (${products.length})`)
      .setDescription(lines.join('\n'))
      .setTimestamp();
    return safeReply(interaction, { embeds: [embed], ephemeral: true });
  }

  if (sub === 'add') {
    const name = interaction.options.getString('name', true);
    const price = interaction.options.getInteger('price', true);
    const version = interaction.options.getString('version') || '1.0.0';
    const description = interaction.options.getString('description') || `Produk digital ${name} dari DapCode.`;
    const marketplaceUrl = interaction.options.getString('marketplace_url') || 'https://belisc.com';
    const role = interaction.options.getRole('role');
    const category = interaction.options.getChannel('category');

    if (!isValidSemver(version)) {
      return safeReply(interaction, { content: 'Format versi harus Semantic Versioning, contoh: `1.0.0`.', ephemeral: true });
    }

    const res = addProduct({
      name,
      price,
      version,
      description,
      shortDescription: description.slice(0, 120),
      marketplaceUrl,
      roleId: role?.id || null,
      categoryId: category?.id || null,
    });

    if (!res.ok) {
      return safeReply(interaction, { content: `Produk dengan ID serupa sudah ada.`, ephemeral: true });
    }

    addAuditLog({
      guildId: interaction.guildId,
      action: 'ADMIN_PRODUCT_ADD',
      actorId: interaction.user.id,
      targetId: res.product.id,
      details: `${res.product.name} (${formatRupiah(res.product.price)})`,
    });

    const embed = new EmbedBuilder()
      .setColor('#22c55e')
      .setTitle(`Produk Ditambahkan — ${res.product.name}`)
      .addFields(
        { name: 'ID', value: `\`${res.product.id}\``, inline: true },
        { name: 'Harga', value: formatRupiah(res.product.price), inline: true },
        { name: 'Versi', value: `v${res.product.version}`, inline: true }
      );
    return safeReply(interaction, { embeds: [embed], ephemeral: true });
  }

  if (sub === 'edit') {
    const query = interaction.options.getString('product', true);
    const prod = findProduct(query);
    if (!prod) return safeReply(interaction, { content: `Produk \`${query}\` tidak ditemukan.`, ephemeral: true });

    const patch = {};
    const name = interaction.options.getString('name');
    const price = interaction.options.getInteger('price');
    const version = interaction.options.getString('version');
    const description = interaction.options.getString('description');
    const marketplaceUrl = interaction.options.getString('marketplace_url');
    const docsUrl = interaction.options.getString('docs_url');
    const role = interaction.options.getRole('role');
    const category = interaction.options.getChannel('category');
    const channel = interaction.options.getChannel('channel');
    const status = interaction.options.getString('status');

    if (version && !isValidSemver(version)) {
      return safeReply(interaction, { content: 'Format versi harus Semantic Versioning, contoh: `1.2.0`.', ephemeral: true });
    }
    if (name) patch.name = name;
    if (price !== null) patch.price = price;
    if (version) patch.version = version;
    if (description) {
      patch.description = description;
      patch.shortDescription = description.slice(0, 120);
    }
    if (marketplaceUrl) patch.marketplaceUrl = marketplaceUrl;
    if (docsUrl) patch.docsUrl = docsUrl;
    if (role) patch.roleId = role.id;
    if (category) patch.categoryId = category.id;
    if (channel) patch.channelId = channel.id;
    if (status) patch.status = status;

    const res = editProduct(prod.id, patch);
    addAuditLog({
      guildId: interaction.guildId,
      action: 'ADMIN_PRODUCT_EDIT',
      actorId: interaction.user.id,
      targetId: prod.id,
      details: JSON.stringify(patch),
    });

    return safeReply(interaction, {
      content: `Produk **${res.product.name}** (\`${res.product.id}\`) berhasil diperbarui!`,
      ephemeral: true,
    });
  }

  if (sub === 'disable') {
    const query = interaction.options.getString('product', true);
    const prod = findProduct(query);
    if (!prod) return safeReply(interaction, { content: `Produk \`${query}\` tidak ditemukan.`, ephemeral: true });

    const embed = new EmbedBuilder()
      .setColor('#f59e0b')
      .setTitle(`Konfirmasi Nonaktifkan Produk — ${prod.name}`)
      .setDescription(
        `Apakah kamu yakin ingin menonaktifkan **${prod.name}** dari katalog?\n\n*Data kepemilikan pembeli yang sudah ada TIDAK akan dihapus.*`
      );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`adm_prod_disable_ok:${prod.id}:${interaction.user.id}`)
        .setLabel('Ya, Nonaktifkan')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`adm_cancel:${interaction.user.id}`)
        .setLabel('Batal')
        .setStyle(ButtonStyle.Secondary)
    );

    return safeReply(interaction, { embeds: [embed], components: [row], ephemeral: true });
  }
}

// === 15. /admin verify ===
async function handleAdminVerify(interaction, sub) {
  if (sub === 'pending' || sub === 'history') {
    const list = listVerifications(interaction.guildId, {
      status: sub === 'pending' ? 'Pending' : null,
      limit: 15,
    });

    if (list.length === 0) {
      return safeReply(interaction, {
        content: sub === 'pending' ? 'Tidak ada pengajuan verifikasi yang Pending.' : 'Belum ada riwayat verifikasi.',
        ephemeral: true,
      });
    }

    const lines = list.map(
      (v) =>
        `• \`${v.id}\` — <@${v.userId}> | **${v.productId}** | Order: \`${v.orderId}\` | **${v.status}**${v.processedBy ? ` (oleh <@${v.processedBy}>)` : ''}`
    );

    const embed = new EmbedBuilder()
      .setColor(sub === 'pending' ? '#f59e0b' : '#38bdf8')
      .setTitle(sub === 'pending' ? `Verifikasi Pending (${list.length})` : `Riwayat Verifikasi (${list.length})`)
      .setDescription(lines.join('\n').slice(0, 3900))
      .setTimestamp();

    return safeReply(interaction, { embeds: [embed], ephemeral: true });
  }

  const verificationId = interaction.options.getString('verification_id', true).trim().toUpperCase();
  const existing = getVerificationById(verificationId);
  if (!existing) {
    return safeReply(interaction, { content: `Verification ID \`${verificationId}\` tidak ditemukan.`, ephemeral: true });
  }

  const lockKey = `verify:${verificationId}`;
  if (!acquireLock(lockKey)) {
    return safeReply(interaction, { content: 'Pengajuan ini sedang diproses admin lain.', ephemeral: true });
  }

  try {
    if (sub === 'approve') {
      const res = updateVerificationStatus(verificationId, {
        status: 'Approved',
        processedBy: interaction.user.id,
      });
      if (!res.ok) {
        return safeReply(interaction, {
          content: `Pengajuan \`${verificationId}\` sudah diproses sebelumnya (**${res.record?.status}**).`,
          ephemeral: true,
        });
      }

      const ver = res.record;
      const product = findProduct(ver.productId);
      const settings = getGuildSettings(interaction.guildId);

      grantOwnership({
        guildId: interaction.guildId,
        userId: ver.userId,
        productId: ver.productId,
        orderId: ver.orderId,
        grantedBy: interaction.user.id,
      });

      const member = await interaction.guild.members.fetch(ver.userId).catch(() => null);
      if (member) {
        if (product?.roleId) await member.roles.add(product.roleId).catch(() => {});
        if (settings.customerRoleId) await member.roles.add(settings.customerRoleId).catch(() => {});
      }

      addAuditLog({
        guildId: interaction.guildId,
        action: 'ADMIN_VERIFY_APPROVE',
        actorId: interaction.user.id,
        targetId: ver.userId,
        details: `${ver.id} (${ver.productId})`,
      });

      return safeReply(interaction, {
        content: `Verifikasi \`${ver.id}\` untuk <@${ver.userId}> berhasil **Approved**!`,
        ephemeral: true,
      });
    }

    if (sub === 'reject') {
      const reason = interaction.options.getString('reason', true);
      const res = updateVerificationStatus(verificationId, {
        status: 'Rejected',
        processedBy: interaction.user.id,
        reason,
      });
      if (!res.ok) {
        return safeReply(interaction, {
          content: `Pengajuan \`${verificationId}\` sudah diproses sebelumnya (**${res.record?.status}**).`,
          ephemeral: true,
        });
      }

      addAuditLog({
        guildId: interaction.guildId,
        action: 'ADMIN_VERIFY_REJECT',
        actorId: interaction.user.id,
        targetId: res.record.userId,
        details: `${verificationId} — ${reason}`,
      });

      return safeReply(interaction, {
        content: `Verifikasi \`${verificationId}\` berhasil **Rejected** (Alasan: ${reason}).`,
        ephemeral: true,
      });
    }
  } finally {
    releaseLock(lockKey);
  }
}

// === 17. /admin role ===
async function handleAdminRole(interaction, sub) {
  const targetUser = interaction.options.getUser('user', true);
  const productQuery = interaction.options.getString('product', true);
  const reason = interaction.options.getString('reason', true);
  const product = findProduct(productQuery);

  if (!product) {
    return safeReply(interaction, { content: `Produk \`${productQuery}\` tidak ditemukan.`, ephemeral: true });
  }

  if (sub === 'grant') {
    grantOwnership({
      guildId: interaction.guildId,
      userId: targetUser.id,
      productId: product.id,
      orderId: 'MANUAL-GRANT',
      grantedBy: interaction.user.id,
    });

    const settings = getGuildSettings(interaction.guildId);
    const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
    if (member) {
      if (product.roleId) await member.roles.add(product.roleId, reason).catch(() => {});
      if (settings.customerRoleId) await member.roles.add(settings.customerRoleId, reason).catch(() => {});
    }

    addAuditLog({
      guildId: interaction.guildId,
      action: 'ADMIN_ROLE_GRANT',
      actorId: interaction.user.id,
      targetId: targetUser.id,
      details: `${product.id} — Alasan: ${reason}`,
    });

    return safeReply(interaction, {
      content: `Akses produk **${product.name}** berhasil diberikan ke <@${targetUser.id}> (Database & Role Discord disinkronkan).`,
      ephemeral: true,
    });
  }

  if (sub === 'revoke') {
    const token = `${Date.now().toString(36)}`;
    pendingRevokes.set(token, {
      guildId: interaction.guildId,
      actorId: interaction.user.id,
      userId: targetUser.id,
      productId: product.id,
      reason,
    });

    const embed = new EmbedBuilder()
      .setColor('#ef4444')
      .setTitle('Konfirmasi Cabut Akses Produk')
      .setDescription(
        `Cabut akses **${product.name}** dari <@${targetUser.id}>?\n**Alasan:** ${reason}\n\nRole produk di Discord dan data kepemilikan di database akan dihapus.`
      );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`adm_revoke_ok:${token}`)
        .setLabel('Ya, Cabut Akses')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`adm_cancel:${interaction.user.id}`)
        .setLabel('Batal')
        .setStyle(ButtonStyle.Secondary)
    );

    return safeReply(interaction, { embeds: [embed], components: [row], ephemeral: true });
  }
}

// === 16. /admin release ===
async function handleAdminRelease(interaction) {
  const productQuery = interaction.options.getString('product', true);
  const version = interaction.options.getString('version', true);
  const releaseType = interaction.options.getString('release_type', true);
  const added = interaction.options.getString('added') || '';
  const changed = interaction.options.getString('changed') || '';
  const fixed = interaction.options.getString('fixed') || '';
  const removed = interaction.options.getString('removed') || '';
  const notes = interaction.options.getString('notes') || '';

  const product = findProduct(productQuery);
  if (!product) {
    return safeReply(interaction, { content: `Produk \`${productQuery}\` tidak ditemukan.`, ephemeral: true });
  }
  if (!isValidSemver(version)) {
    return safeReply(interaction, { content: 'Format versi harus Semantic Versioning, contoh: `1.1.0`.', ephemeral: true });
  }

  const token = `${Date.now().toString(36)}`;
  pendingReleases.set(token, {
    guildId: interaction.guildId,
    actorId: interaction.user.id,
    productId: product.id,
    version,
    releaseType,
    added,
    changed,
    fixed,
    removed,
    notes,
  });

  const preview = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle(`[PREVIEW] ${product.name} — v${version} (${releaseType})`)
    .setDescription(notes || 'Pembaruan resmi produk DapCode.')
    .setFooter({ text: 'Klik Publish untuk menyimpan & memublikasikan (tidak akan mention @everyone).' });

  if (added) preview.addFields({ name: 'Added', value: added });
  if (changed) preview.addFields({ name: 'Changed', value: changed });
  if (fixed) preview.addFields({ name: 'Fixed', value: fixed });
  if (removed) preview.addFields({ name: 'Removed', value: removed });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`adm_rel_pub:${token}`)
      .setLabel('Publish')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`adm_cancel:${interaction.user.id}`)
      .setLabel('Cancel')
      .setStyle(ButtonStyle.Secondary)
  );

  return safeReply(interaction, { embeds: [preview], components: [row], ephemeral: true });
}

// === 18. /admin stats ===
async function handleAdminStats(interaction) {
  const db = loadDb();
  const guildId = interaction.guildId;
  const ownerships = db.ownerships.filter((o) => o.guildId === guildId);
  const uniqueCustomers = new Set(ownerships.map((o) => o.userId)).size;
  const pendingVer = db.verifications.filter((v) => v.guildId === guildId && v.status === 'Pending').length;
  const openTickets = db.tickets.filter((t) => t.guildId === guildId && t.status !== 'Closed').length;
  const closedTickets = db.tickets.filter((t) => t.guildId === guildId && t.status === 'Closed').length;

  const perProductLines = db.products.map((p) => {
    const count = ownerships.filter((o) => o.productId === p.id).length;
    return `• **${p.name}**: ${count} owner`;
  });

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle(`Statistik DapCode Assistant — ${interaction.guild.name}`)
    .addFields(
      { name: 'Total Members', value: String(interaction.guild.memberCount), inline: true },
      { name: 'Verified Customers', value: String(uniqueCustomers), inline: true },
      { name: 'Pending Verifications', value: String(pendingVer), inline: true },
      { name: 'Open Tickets', value: String(openTickets), inline: true },
      { name: 'Closed Tickets', value: String(closedTickets), inline: true },
      { name: 'Total Products / Releases', value: `${db.products.length} produk / ${db.releases.length} rilis`, inline: true },
      { name: 'Product Owners per Produk', value: perProductLines.join('\n') || '—', inline: false }
    )
    .setFooter({
      text: 'Catatan: Jumlah Product Owners bukan total penjualan BeliSC (1 pembeli bisa punya beberapa produk & tidak semua pembeli bergabung ke Discord).',
    })
    .setTimestamp();

  return safeReply(interaction, { embeds: [embed], ephemeral: true });
}

// === 19. /admin ticket ===
async function handleAdminTicket(interaction, sub) {
  if (sub === 'list') {
    const active = listTickets(interaction.guildId).filter((t) => t.status !== 'Closed');
    if (active.length === 0) {
      return safeReply(interaction, { content: 'Tidak ada tiket aktif saat ini.', ephemeral: true });
    }
    const lines = active.slice(0, 20).map(
      (t) =>
        `• \`${t.id}\` (<#${t.channelId}>) — <@${t.userId}> | **${t.status}**${t.assignedStaffId ? ` (Staf: <@${t.assignedStaffId}>)` : ''}`
    );
    const embed = new EmbedBuilder()
      .setColor('#38bdf8')
      .setTitle(`Tiket Aktif (${active.length})`)
      .setDescription(lines.join('\n'))
      .setTimestamp();
    return safeReply(interaction, { embeds: [embed], ephemeral: true });
  }

  const ticketId = interaction.options.getString('ticket_id', true).trim().toUpperCase();
  const ticket = getTicketById(ticketId);
  if (!ticket) {
    return safeReply(interaction, { content: `Ticket ID \`${ticketId}\` tidak ditemukan.`, ephemeral: true });
  }

  if (sub === 'assign') {
    const staff = interaction.options.getUser('staff', true);
    updateTicket(ticket.id, { status: 'Claimed', assignedStaffId: staff.id });
    addAuditLog({
      guildId: interaction.guildId,
      action: 'ADMIN_TICKET_ASSIGN',
      actorId: interaction.user.id,
      targetId: ticket.id,
      details: `Assigned to ${staff.id}`,
    });
    return safeReply(interaction, {
      content: `Tiket \`${ticket.id}\` berhasil ditugaskan ke <@${staff.id}>.`,
      ephemeral: true,
    });
  }

  if (sub === 'close') {
    updateTicket(ticket.id, {
      status: 'Closed',
      closedAt: new Date().toISOString(),
      closedBy: interaction.user.id,
    });
    const ch = await interaction.guild.channels.fetch(ticket.channelId).catch(() => null);
    if (ch) {
      await ch.permissionOverwrites.edit(ticket.userId, { SendMessages: false }).catch(() => {});
      await ch.send(`Tiket \`${ticket.id}\` telah ditutup oleh <@${interaction.user.id}>.`).catch(() => {});
    }
    addAuditLog({
      guildId: interaction.guildId,
      action: 'ADMIN_TICKET_CLOSE',
      actorId: interaction.user.id,
      targetId: ticket.id,
    });
    return safeReply(interaction, { content: `Tiket \`${ticket.id}\` berhasil ditutup.`, ephemeral: true });
  }

  if (sub === 'reopen') {
    updateTicket(ticket.id, { status: 'Open', closedAt: null, closedBy: null });
    const ch = await interaction.guild.channels.fetch(ticket.channelId).catch(() => null);
    if (ch) {
      await ch.permissionOverwrites.edit(ticket.userId, { ViewChannel: true, SendMessages: true }).catch(() => {});
      await ch.send(`Tiket \`${ticket.id}\` dibuka kembali oleh <@${interaction.user.id}>.`).catch(() => {});
    }
    addAuditLog({
      guildId: interaction.guildId,
      action: 'ADMIN_TICKET_REOPEN',
      actorId: interaction.user.id,
      targetId: ticket.id,
    });
    return safeReply(interaction, { content: `Tiket \`${ticket.id}\` berhasil dibuka kembali.`, ephemeral: true });
  }
}

async function handleAdminButtons(interaction) {
  const id = interaction.customId;

  if (id.startsWith('adm_cancel:')) {
    await interaction.update({ content: 'Aksi dibatalkan.', embeds: [], components: [] });
    return true;
  }

  if (id.startsWith('adm_prod_disable_ok:')) {
    const [, productId, actorId] = id.split(':');
    if (interaction.user.id !== actorId) {
      await safeReply(interaction, { content: 'Konfirmasi ini milik admin lain.', ephemeral: true });
      return true;
    }
    editProduct(productId, { status: 'disabled' });
    addAuditLog({
      guildId: interaction.guildId,
      action: 'ADMIN_PRODUCT_DISABLE',
      actorId: interaction.user.id,
      targetId: productId,
    });
    await interaction.update({
      content: `Produk \`${productId}\` berhasil dinonaktifkan (data kepemilikan tetap utuh).`,
      embeds: [],
      components: [],
    });
    return true;
  }

  if (id.startsWith('adm_revoke_ok:')) {
    const token = id.split(':')[1];
    const data = pendingRevokes.get(token);
    if (!data || data.actorId !== interaction.user.id) {
      await safeReply(interaction, { content: 'Sesi konfirmasi sudah kedaluwarsa.', ephemeral: true });
      return true;
    }
    pendingRevokes.delete(token);

    revokeOwnership(data.guildId, data.userId, data.productId);
    const product = findProduct(data.productId);
    const member = await interaction.guild.members.fetch(data.userId).catch(() => null);
    if (member && product?.roleId) {
      await member.roles.remove(product.roleId, data.reason).catch(() => {});
    }

    addAuditLog({
      guildId: data.guildId,
      action: 'ADMIN_ROLE_REVOKE',
      actorId: interaction.user.id,
      targetId: data.userId,
      details: `${data.productId} — Alasan: ${data.reason}`,
    });

    await interaction.update({
      content: `Akses **${product?.name || data.productId}** berhasil dicabut dari <@${data.userId}>.`,
      embeds: [],
      components: [],
    });
    return true;
  }

  if (id.startsWith('adm_rel_pub:')) {
    const token = id.split(':')[1];
    const data = pendingReleases.get(token);
    if (!data || data.actorId !== interaction.user.id) {
      await safeReply(interaction, { content: 'Sesi preview rilis sudah kedaluwarsa.', ephemeral: true });
      return true;
    }
    pendingReleases.delete(token);

    const rel = createRelease({ ...data, releasedBy: interaction.user.id });
    const product = findProduct(data.productId);
    const settings = getGuildSettings(interaction.guildId);

    const announceEmbed = new EmbedBuilder()
      .setColor('#22c55e')
      .setTitle(`Update Baru: ${product ? product.name : data.productId} v${rel.version}`)
      .setDescription(rel.notes || 'Pembaruan produk terbaru sudah tersedia.')
      .addFields({ name: 'Release Type', value: rel.releaseType, inline: true })
      .setTimestamp();

    if (rel.added) announceEmbed.addFields({ name: 'Added', value: rel.added });
    if (rel.changed) announceEmbed.addFields({ name: 'Changed', value: rel.changed });
    if (rel.fixed) announceEmbed.addFields({ name: 'Fixed', value: rel.fixed });
    if (rel.removed) announceEmbed.addFields({ name: 'Removed', value: rel.removed });

    if (product?.channelId) {
      const ch = await interaction.guild.channels.fetch(product.channelId).catch(() => null);
      if (ch?.isTextBased()) await ch.send({ embeds: [announceEmbed] }).catch(() => {});
    }
    if (settings.changelogChannelId && settings.changelogChannelId !== product?.channelId) {
      const ch = await interaction.guild.channels.fetch(settings.changelogChannelId).catch(() => null);
      if (ch?.isTextBased()) await ch.send({ embeds: [announceEmbed] }).catch(() => {});
    }

    addAuditLog({
      guildId: interaction.guildId,
      action: 'ADMIN_RELEASE_PUBLISH',
      actorId: interaction.user.id,
      targetId: `${data.productId}@${rel.version}`,
    });

    await interaction.update({
      content: `Rilis **${product?.name || data.productId} v${rel.version}** berhasil dipublikasikan!`,
      embeds: [],
      components: [],
    });
    return true;
  }

  return false;
}

// === 20. /admin backup & AUTO-BACKUP HARIAN ===
const DB_FILE_PATH = path.join(__dirname, '..', '..', '..', 'data', 'dapcode.json');

async function sendDatabaseBackupToChannel(channel, label = 'Manual Backup') {
  if (!fs.existsSync(DB_FILE_PATH)) return false;
  const dateStr = new Date().toISOString().slice(0, 10);
  const attachment = new AttachmentBuilder(DB_FILE_PATH, { name: `dapcode-backup-${dateStr}.json` });
  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle(`Database Backup — ${label}`)
    .setDescription('Salinan cadangan data produk, kepemilikan, donasi, testimoni, tiket, & pengaturan server.')
    .setFooter({ text: 'DapCode Assistant • Auto-Backup' })
    .setTimestamp();

  await channel.send({ embeds: [embed], files: [attachment] });
  return true;
}

async function handleAdminBackup(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const settings = getGuildSettings(interaction.guildId);
  const targetChannelId = settings.staffChannelId || settings.bugLogChannelId || interaction.channelId;
  const ch = await interaction.guild.channels.fetch(targetChannelId).catch(() => interaction.channel);

  const ok = await sendDatabaseBackupToChannel(ch, `Manual oleh ${interaction.user.username}`);
  if (!ok) {
    return safeReply(interaction, { content: 'File database belum terbentuk (belum ada data tersimpan).', ephemeral: true });
  }

  addAuditLog({
    guildId: interaction.guildId,
    action: 'ADMIN_BACKUP',
    actorId: interaction.user.id,
    targetId: ch.id,
  });

  return safeReply(interaction, {
    content: `Backup database berhasil dikirim ke <#${ch.id}>!`,
    ephemeral: true,
  });
}

function startDailyBackupScheduler(client) {
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  setInterval(async () => {
    const db = loadDb();
    for (const [, settings] of Object.entries(db.guildSettings || {})) {
      const targetId = settings.staffChannelId || settings.bugLogChannelId;
      if (!targetId) continue;
      const ch = await client.channels.fetch(targetId).catch(() => null);
      if (ch?.isTextBased()) {
        await sendDatabaseBackupToChannel(ch, 'Auto-Backup Harian').catch(() => {});
      }
    }
  }, ONE_DAY_MS);
}

module.exports = {
  handleAdminCommand,
  handleAdminButtons,
  startDailyBackupScheduler,
};
