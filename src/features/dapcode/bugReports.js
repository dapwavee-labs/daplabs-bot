const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const {
  listProducts,
  findProduct,
  createBugReport,
  getBugReportById,
  listUserBugReports,
  updateBugReport,
  getGuildSettings,
  updateGuildSettings,
  addAuditLog,
} = require('../../dapcodeStore');
const { checkRateLimit, acquireLock, releaseLock, safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');
const { ensureHelpAndStaffChannels } = require('./channels');

const STATUS_STYLE = {
  Open: { color: '#ef4444', icon: '🔴', label: 'Open' },
  Investigating: { color: '#f59e0b', icon: '🟡', label: 'Investigating' },
  Fixed: { color: '#22c55e', icon: '🟢', label: 'Fixed' },
  Closed: { color: '#64748b', icon: '⚫', label: 'Closed' },
};

function getStatusMeta(status) {
  return STATUS_STYLE[status] || STATUS_STYLE.Open;
}

function buildBugPanelEmbed() {
  return new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle('🐛 Bug Report Center')
    .setDescription(
      [
        'Menemukan bug atau kendala saat menggunakan produk DapCode?',
        '',
        'Bantu kami meningkatkan kualitas produk dengan mengirimkan laporan melalui formulir yang tersedia.',
        '',
        '**📋 Cara Melaporkan**',
        '1. Klik tombol **Report a Bug** di bawah.',
        '2. Pilih atau masukkan nama produk.',
        '3. Jelaskan masalah yang ditemukan.',
        '4. Tuliskan langkah untuk memunculkan masalah.',
        '5. Kirim formulir.',
        '6. Laporan akan muncul secara otomatis di channel ini.',
        '',
        '**💡 Tips Laporan**',
        '• Gunakan judul yang jelas.',
        '• Jelaskan masalah secara spesifik.',
        '• Sertakan langkah yang bisa diikuti untuk menemukan bug.',
        '• Pastikan masalah belum pernah dilaporkan.',
        '• Jangan membagikan password, token, atau informasi sensitif.',
      ].join('\n')
    )
    .setFooter({ text: 'DapCode Assistant • Bug Reporting System' });
}

function buildBugPanelButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('bug_panel_report')
        .setLabel('🐛 Report a Bug')
        .setStyle(ButtonStyle.Primary)
    ),
  ];
}

function buildBugReportModal() {
  const modal = new ModalBuilder()
    .setCustomId('bug_modal_submit')
    .setTitle('🐛 Submit Bug Report');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('bug_product')
        .setLabel('Product Name')
        .setPlaceholder('Contoh: RestoFlow')
        .setStyle(TextInputStyle.Short)
        .setMinLength(2)
        .setMaxLength(60)
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('bug_title')
        .setLabel('Bug Title')
        .setPlaceholder('Contoh: Tombol checkout tidak berfungsi')
        .setStyle(TextInputStyle.Short)
        .setMinLength(5)
        .setMaxLength(100)
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('bug_desc')
        .setLabel('Bug Description')
        .setPlaceholder('Jelaskan masalah secara lengkap...')
        .setStyle(TextInputStyle.Paragraph)
        .setMinLength(10)
        .setMaxLength(800)
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('bug_steps')
        .setLabel('Steps to Reproduce')
        .setPlaceholder('1. Buka halaman menu\n2. Tambahkan produk ke keranjang\n3. Tekan Checkout')
        .setStyle(TextInputStyle.Paragraph)
        .setMinLength(5)
        .setMaxLength(800)
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('bug_expected')
        .setLabel('Expected Result (Opsional)')
        .setPlaceholder('Jelaskan hasil yang seharusnya terjadi...')
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(400)
        .setRequired(false)
    )
  );

  return modal;
}

function buildPublicBugReportEmbed(report, product) {
  const meta = getStatusMeta(report.status);
  const ts = Math.floor(new Date(report.createdAt).getTime() / 1000);

  const embed = new EmbedBuilder()
    .setColor(meta.color)
    .setTitle(`🐛 Bug Report #${report.id}`)
    .addFields(
      { name: '📦 Product', value: product ? product.name : report.productId, inline: true },
      { name: '👤 Reported By', value: `<@${report.userId}>`, inline: true },
      { name: `${meta.icon} Status`, value: meta.label, inline: true },
      { name: '📝 Bug Title', value: report.title },
      { name: '📋 Description', value: report.description.slice(0, 1024) },
      { name: '🔄 Steps to Reproduce', value: report.steps.slice(0, 1024) },
      { name: '🎯 Expected Result', value: (report.expected || '—').slice(0, 512) },
      { name: '🕒 Submitted', value: `<t:${ts}:F>` }
    )
    .setFooter({ text: `DapCode Assistant • ${report.id}` })
    .setTimestamp(new Date(report.updatedAt || report.createdAt));

  if (Array.isArray(report.attachments) && report.attachments.length > 0) {
    const firstImg = report.attachments.find((a) => a.contentType?.startsWith('image/'));
    if (firstImg) embed.setImage(firstImg.url);
  }

  return embed;
}

function buildPublicBugReportButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('bug_panel_report')
        .setLabel('🐛 Report Another Bug')
        .setStyle(ButtonStyle.Primary)
    ),
  ];
}

function buildStaffBugButtons(reportId, status) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`bug_staff_details:${reportId}`)
        .setLabel('🔍 View Details')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`bug_staff_status:Investigating:${reportId}`)
        .setLabel('🟡 Investigating')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(status === 'Investigating'),
      new ButtonBuilder()
        .setCustomId(`bug_staff_status:Fixed:${reportId}`)
        .setLabel('🟢 Mark Fixed')
        .setStyle(ButtonStyle.Success)
        .setDisabled(status === 'Fixed'),
      new ButtonBuilder()
        .setCustomId(`bug_staff_status:Closed:${reportId}`)
        .setLabel('⚫ Close Report')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(status === 'Closed')
    ),
  ];
}

function buildUserReportDetailEmbed(report, product) {
  const meta = getStatusMeta(report.status);
  const createdTs = Math.floor(new Date(report.createdAt).getTime() / 1000);
  const updatedTs = Math.floor(new Date(report.updatedAt || report.createdAt).getTime() / 1000);

  return new EmbedBuilder()
    .setColor(meta.color)
    .setTitle(`📋 Detail Laporan — ${report.id}`)
    .addFields(
      { name: '📦 Product', value: product ? product.name : report.productId, inline: true },
      { name: `${meta.icon} Status`, value: meta.label, inline: true },
      { name: '📝 Bug Title', value: report.title },
      { name: '📋 Description', value: report.description.slice(0, 1024) },
      { name: '🔄 Steps to Reproduce', value: report.steps.slice(0, 1024) },
      { name: '🎯 Expected Result', value: (report.expected || '—').slice(0, 512) },
      { name: '🕒 Submitted', value: `<t:${createdTs}:F>`, inline: true },
      { name: 'Diperbarui', value: `<t:${updatedTs}:R>`, inline: true }
    )
    .setFooter({ text: `DapCode Assistant • ${report.id}` });
}

async function openBugModalDirect(interaction) {
  const rl = checkRateLimit(interaction.user.id, 'bugreport_open', 8000);
  if (!rl.allowed) {
    return safeReply(interaction, {
      content: `Tunggu ${rl.retryAfterSec} detik sebelum membuka formulir laporan bug lagi.`,
      ephemeral: true,
    });
  }
  await interaction.showModal(buildBugReportModal());
}

async function sendMyBugReports(interaction) {
  const reports = listUserBugReports(interaction.guildId, interaction.user.id);
  if (reports.length === 0) {
    const empty = new EmbedBuilder()
      .setColor('#64748b')
      .setTitle('📋 Laporan Bug Saya')
      .setDescription('Kamu belum pernah mengirim laporan bug.\n\nKlik tombol di bawah untuk membuka formulir laporan bug.')
      .setFooter({ text: 'DapCode Assistant' });

    return safeReply(interaction, {
      embeds: [empty],
      components: buildBugPanelButtons(),
      ephemeral: true,
    });
  }

  const recent = reports.slice(0, 15);
  const lines = recent.map((r) => {
    const p = findProduct(r.productId);
    const meta = getStatusMeta(r.status);
    const createdTs = Math.floor(new Date(r.createdAt).getTime() / 1000);
    return `• **${r.id}** — ${p ? p.name : r.productId} | ${meta.icon} ${meta.label}\n  *${r.title}* • <t:${createdTs}:d>`;
  });

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle(`📋 Laporan Bug Saya (${reports.length})`)
    .setDescription(lines.join('\n\n').slice(0, 3900))
    .setFooter({ text: 'Pilih laporan di bawah untuk melihat detail • DapCode Assistant' });

  const select = new StringSelectMenuBuilder()
    .setCustomId(`bug_mine_view:${interaction.user.id}`)
    .setPlaceholder('Lihat detail laporan...')
    .addOptions(
      recent.map((r) => ({
        label: `${r.id} — ${r.title.slice(0, 60)}`,
        description: `Status: ${r.status}`,
        value: r.id,
      }))
    );

  await safeReply(interaction, {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)],
    ephemeral: true,
  });
}

// === Slash Command Handler: /bugreport ===
async function handleBugReportCommand(interaction) {
  const sub = interaction.options.getSubcommand(true);

  if (sub === 'report') {
    return openBugModalDirect(interaction);
  }

  if (sub === 'mine') {
    return sendMyBugReports(interaction);
  }

  if (sub === 'attach') {
    const reportId = interaction.options.getString('report_id', true).trim().toUpperCase();
    const file = interaction.options.getAttachment('screenshot', true);
    const report = getBugReportById(reportId);

    if (!report) {
      return safeReply(interaction, { content: `Report ID \`${reportId}\` tidak ditemukan.`, ephemeral: true });
    }
    if (report.userId !== interaction.user.id && !isStaffOrAdmin(interaction.member)) {
      return safeReply(interaction, { content: 'Kamu hanya dapat melampirkan file ke laporan milikmu sendiri.', ephemeral: true });
    }

    const attachments = [...(report.attachments || []), { name: file.name, url: file.url, contentType: file.contentType || '' }].slice(-5);
    const updated = updateBugReport(report.id, { attachments });
    const prod = findProduct(updated.productId);

    // Update embed publik & staf
    if (updated.publicChannelId && updated.publicMessageId) {
      const ch = await interaction.guild.channels.fetch(updated.publicChannelId).catch(() => null);
      const msg = ch ? await ch.messages.fetch(updated.publicMessageId).catch(() => null) : null;
      if (msg) {
        await msg.edit({
          embeds: [buildPublicBugReportEmbed(updated, prod)],
          components: buildPublicBugReportButtons(),
        }).catch(() => {});
      }
    }
    if (updated.staffChannelId && updated.staffMessageId) {
      const ch = await interaction.guild.channels.fetch(updated.staffChannelId).catch(() => null);
      const msg = ch ? await ch.messages.fetch(updated.staffMessageId).catch(() => null) : null;
      if (msg) {
        await msg.edit({
          embeds: [buildPublicBugReportEmbed(updated, prod)],
          components: buildStaffBugButtons(updated.id, updated.status),
        }).catch(() => {});
      }
    }

    return safeReply(interaction, {
      content: `✅ Lampiran **${file.name}** berhasil ditambahkan ke laporan \`${report.id}\`.`,
      ephemeral: true,
    });
  }

  if (sub === 'panel') {
    if (!isStaffOrAdmin(interaction.member)) {
      return safeReply(interaction, {
        content: 'Command `/bugreport panel` hanya dapat dijalankan oleh Founder atau Admin.',
        ephemeral: true,
      });
    }

    await interaction.deferReply({ ephemeral: true });
    const { bugReportsChannel } = await ensureHelpAndStaffChannels(interaction.guild);
    const settings = getGuildSettings(interaction.guildId);

    let panelMsg = null;
    if (settings.bugPanelMessageId) {
      panelMsg = await bugReportsChannel.messages.fetch(settings.bugPanelMessageId).catch(() => null);
    }

    if (panelMsg) {
      await panelMsg.edit({
        embeds: [buildBugPanelEmbed()],
        components: buildBugPanelButtons(),
      });
      return safeReply(interaction, {
        content: `✅ Panel **Bug Report Center** di <#${bugReportsChannel.id}> berhasil diperbarui (tanpa duplikat).`,
        ephemeral: true,
      });
    }

    const created = await bugReportsChannel.send({
      embeds: [buildBugPanelEmbed()],
      components: buildBugPanelButtons(),
    });
    updateGuildSettings(interaction.guildId, {
      bugPanelChannelId: bugReportsChannel.id,
      bugPanelMessageId: created.id,
    });
    addAuditLog({
      guildId: interaction.guildId,
      action: 'BUG_PANEL_DEPLOY',
      actorId: interaction.user.id,
      targetId: bugReportsChannel.id,
    });

    return safeReply(interaction, {
      content: `✅ Panel **Bug Report Center** berhasil dikirim ke <#${bugReportsChannel.id}>!`,
      ephemeral: true,
    });
  }
}

async function handleBugReportSelect(interaction) {
  const id = interaction.customId;
  if (!id.startsWith('bug_mine_view:')) return false;

  const ownerId = id.split(':')[1];
  if (interaction.user.id !== ownerId) {
    await safeReply(interaction, { content: 'Menu ini milik pengguna lain.', ephemeral: true });
    return true;
  }
  const reportId = interaction.values[0];
  const report = getBugReportById(reportId);
  if (!report || report.userId !== interaction.user.id) {
    await safeReply(interaction, { content: 'Laporan tidak ditemukan.', ephemeral: true });
    return true;
  }
  const prod = findProduct(report.productId);
  await safeReply(interaction, {
    embeds: [buildUserReportDetailEmbed(report, prod)],
    ephemeral: true,
  });
  return true;
}

async function handleBugReportModal(interaction) {
  if (interaction.customId !== 'bug_modal_submit') return false;

  const lockKey = `bug_submit:${interaction.user.id}`;
  if (!acquireLock(lockKey)) {
    await safeReply(interaction, { content: 'Laporan kamu sedang diproses, tunggu sebentar.', ephemeral: true });
    return true;
  }

  try {
    const productInput = interaction.fields.getTextInputValue('bug_product').trim();
    const title = interaction.fields.getTextInputValue('bug_title').trim();
    const description = interaction.fields.getTextInputValue('bug_desc').trim();
    const steps = interaction.fields.getTextInputValue('bug_steps').trim();
    const expected = interaction.fields.getTextInputValue('bug_expected')?.trim() || '—';

    // Validasi nama produk terhadap database existing
    const product = findProduct(productInput);
    if (!product) {
      const available = listProducts({ includeDisabled: false }).map((p) => `\`${p.name}\``).join(', ');
      await safeReply(interaction, {
        content: `Produk **${productInput}** tidak ditemukan di database.\nProduk yang tersedia: ${available || '`RestoFlow`'}. Silakan klik **🐛 Report a Bug** lagi.`,
        ephemeral: true,
      });
      return true;
    }

    await interaction.deferReply({ ephemeral: true });

    const report = createBugReport({
      guildId: interaction.guildId,
      userId: interaction.user.id,
      username: interaction.user.tag || interaction.user.username,
      productId: product.id,
      title,
      description,
      steps,
      expected,
      actual: '—',
    });

    const settings = getGuildSettings(interaction.guildId);
    let bugChannel = settings.bugPanelChannelId
      ? await interaction.guild.channels.fetch(settings.bugPanelChannelId).catch(() => null)
      : null;
    let logChannel = settings.bugLogChannelId
      ? await interaction.guild.channels.fetch(settings.bugLogChannelId).catch(() => null)
      : null;

    if (!bugChannel || !logChannel) {
      const ensured = await ensureHelpAndStaffChannels(interaction.guild).catch(() => null);
      bugChannel = bugChannel || ensured?.bugReportsChannel || null;
      logChannel = logChannel || ensured?.bugLogsChannel || null;
    }

    const patch = {};

    // 1. Posting otomatis laporan ke 🐛〢bug-reports dengan tombol Report Another Bug
    if (bugChannel?.isTextBased()) {
      const pubMsg = await bugChannel.send({
        embeds: [buildPublicBugReportEmbed(report, product)],
        components: buildPublicBugReportButtons(),
      });
      patch.publicChannelId = bugChannel.id;
      patch.publicMessageId = pubMsg.id;
    }

    // 2. Posting kartu kontrol status untuk staf di 📋〢bug-report-logs
    if (logChannel?.isTextBased()) {
      const staffMsg = await logChannel.send({
        embeds: [buildPublicBugReportEmbed(report, product)],
        components: buildStaffBugButtons(report.id, report.status),
      });
      patch.staffChannelId = logChannel.id;
      patch.staffMessageId = staffMsg.id;
    }

    if (Object.keys(patch).length > 0) {
      updateBugReport(report.id, patch);
    }

    // 3. Konfirmasi privat kepada pengguna
    const confirmEmbed = new EmbedBuilder()
      .setColor('#22c55e')
      .setTitle('✅ Laporan Bug Berhasil Dikirim')
      .setDescription(
        [
          `**Report ID:** \`${report.id}\``,
          `**Product:** ${product.name}`,
          `**Status:** 🔴 Open`,
          '',
          bugChannel ? `Laporan kamu sudah tampil otomatis di <#${bugChannel.id}>.` : 'Laporan kamu sudah tersimpan.',
          `*Ingin menambah screenshot? Gunakan \`/bugreport attach report_id:${report.id} screenshot:[file]\`.*`,
        ].join('\n')
      )
      .setFooter({ text: `DapCode Assistant • ${report.id}` });

    await safeReply(interaction, {
      embeds: [confirmEmbed],
      components: buildPublicBugReportButtons(),
      ephemeral: true,
    });
    return true;
  } finally {
    releaseLock(lockKey);
  }
}

async function handleBugReportButtons(interaction) {
  const id = interaction.customId;

  if (id === 'bug_panel_report') {
    await openBugModalDirect(interaction);
    return true;
  }

  if (id.startsWith('bug_staff_details:')) {
    if (!isStaffOrAdmin(interaction.member)) {
      await safeReply(interaction, { content: 'Hanya staf berwenang yang dapat melihat detail staf.', ephemeral: true });
      return true;
    }
    const reportId = id.split(':')[1];
    const report = getBugReportById(reportId);
    if (!report) {
      await safeReply(interaction, { content: 'Laporan tidak ditemukan.', ephemeral: true });
      return true;
    }
    const historyLines = (report.statusHistory || []).map(
      (h) => `• **${h.status}** oleh <@${h.by}> (<t:${Math.floor(new Date(h.at).getTime() / 1000)}:R>)`
    );
    const meta = getStatusMeta(report.status);
    const detailEmbed = new EmbedBuilder()
      .setColor(meta.color)
      .setTitle(`🔍 Riwayat Status — ${report.id}`)
      .addFields(
        { name: 'Pelapor', value: `${report.username} (\`${report.userId}\`)`, inline: true },
        { name: 'Status Saat Ini', value: `${meta.icon} ${meta.label}`, inline: true },
        { name: 'Riwayat Status', value: historyLines.join('\n') || '—' }
      )
      .setFooter({ text: 'DapCode Assistant • Staff View' });

    await safeReply(interaction, { embeds: [detailEmbed], ephemeral: true });
    return true;
  }

  if (id.startsWith('bug_staff_status:')) {
    if (!isStaffOrAdmin(interaction.member)) {
      await safeReply(interaction, {
        content: 'Hanya Founder/Admin atau staf berwenang yang dapat mengubah status laporan.',
        ephemeral: true,
      });
      return true;
    }

    const [, newStatus, reportId] = id.split(':');
    const updated = updateBugReport(
      reportId,
      { status: newStatus },
      { actorId: interaction.user.id, recordStatusChange: true }
    );
    if (!updated) {
      await safeReply(interaction, { content: 'Laporan tidak ditemukan.', ephemeral: true });
      return true;
    }

    addAuditLog({
      guildId: interaction.guildId,
      action: `BUG_STATUS_${newStatus.toUpperCase()}`,
      actorId: interaction.user.id,
      targetId: updated.id,
      details: `Status diubah menjadi ${newStatus}`,
    });

    const prod = findProduct(updated.productId);

    // Edit embed laporan di channel publik 🐛〢bug-reports (tanpa membuat pesan baru)
    if (updated.publicChannelId && updated.publicMessageId) {
      const pubCh = await interaction.guild.channels.fetch(updated.publicChannelId).catch(() => null);
      const pubMsg = pubCh ? await pubCh.messages.fetch(updated.publicMessageId).catch(() => null) : null;
      if (pubMsg) {
        await pubMsg.edit({
          embeds: [buildPublicBugReportEmbed(updated, prod)],
          components: buildPublicBugReportButtons(),
        }).catch(() => {});
      }
    }

    // Edit embed kartu staf di 📋〢bug-report-logs
    await interaction.update({
      embeds: [buildPublicBugReportEmbed(updated, prod)],
      components: buildStaffBugButtons(updated.id, updated.status),
    });
    return true;
  }

  return false;
}

module.exports = {
  handleBugReportCommand,
  handleBugReportSelect,
  handleBugReportModal,
  handleBugReportButtons,
};
