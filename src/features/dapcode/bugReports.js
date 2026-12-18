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
const { checkRateLimit, safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');
const { ensureHelpAndStaffChannels } = require('./channels');

const STATUS_STYLE = {
  Open: { color: '#ef4444', label: '🔴 Open' },
  Investigating: { color: '#f59e0b', label: '🟡 Investigating' },
  Fixed: { color: '#22c55e', label: '🟢 Fixed' },
  Closed: { color: '#64748b', label: '⚫ Closed' },
};

function getStatusMeta(status) {
  return STATUS_STYLE[status] || STATUS_STYLE.Open;
}

function buildBugPanelEmbed() {
  return new EmbedBuilder()
    .setColor('#ef4444')
    .setTitle('🐛 Bug Report Center')
    .setDescription(
      [
        'Menemukan masalah atau error pada produk DapCode?',
        '',
        'Laporkan bug melalui tombol di bawah agar tim DapWave dapat memeriksa dan memperbaikinya.',
        '',
        '**Sebelum mengirim laporan:**',
        '1. Pastikan menggunakan versi produk terbaru.',
        '2. Periksa apakah masalah sudah pernah dilaporkan.',
        '3. Jelaskan masalah secara spesifik.',
        '4. Sertakan langkah untuk memunculkan masalah.',
        '5. Lampirkan screenshot jika diperlukan.',
        '6. Jangan membagikan password, token, atau informasi pribadi.',
        '',
        '📌 Semua laporan akan diperiksa oleh tim DapWave.',
      ].join('\n')
    )
    .setFooter({ text: 'DapCode Assistant • Bug Report Center' });
}

function buildBugPanelButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('bug_panel_report')
        .setLabel('🐛 Report a Bug')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId('bug_panel_mine')
        .setLabel('📋 My Reports')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('bug_panel_guide')
        .setLabel('📖 Reporting Guide')
        .setStyle(ButtonStyle.Primary)
    ),
  ];
}

function buildStaffBugCard(report, product) {
  const meta = getStatusMeta(report.status);
  const ts = Math.floor(new Date(report.createdAt).getTime() / 1000);

  const embed = new EmbedBuilder()
    .setColor(meta.color)
    .setTitle(`🐛 Bug Report #${report.id}`)
    .addFields(
      { name: 'Product', value: product ? product.name : report.productId, inline: true },
      { name: 'Reported By', value: `${report.username || `<@${report.userId}>`} (<@${report.userId}>)`, inline: true },
      { name: 'Status', value: meta.label, inline: true },
      { name: 'Bug Title', value: report.title },
      { name: 'Description', value: report.description.slice(0, 1024) },
      { name: 'Steps to Reproduce', value: report.steps.slice(0, 1024) },
      { name: 'Expected Result', value: (report.expected || '—').slice(0, 512), inline: true },
      { name: 'Actual Result', value: (report.actual || '—').slice(0, 512), inline: true },
      { name: 'Reported At', value: `<t:${ts}:F>`, inline: false }
    )
    .setFooter({ text: 'DapCode Assistant • Staff Bug Report Logs' })
    .setTimestamp(new Date(report.updatedAt || report.createdAt));

  if (Array.isArray(report.attachments) && report.attachments.length > 0) {
    embed.addFields({
      name: `Lampiran (${report.attachments.length})`,
      value: report.attachments.map((a, i) => `${i + 1}. [${a.name}](${a.url})`).join('\n').slice(0, 1024),
    });
    const firstImg = report.attachments.find((a) => a.contentType?.startsWith('image/'));
    if (firstImg) embed.setImage(firstImg.url);
  }

  return embed;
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
      { name: 'Product', value: product ? product.name : report.productId, inline: true },
      { name: 'Status', value: meta.label, inline: true },
      { name: 'Bug Title', value: report.title },
      { name: 'Description', value: report.description.slice(0, 1024) },
      { name: 'Steps to Reproduce', value: report.steps.slice(0, 1024) },
      { name: 'Expected Result', value: (report.expected || '—').slice(0, 512), inline: true },
      { name: 'Actual Result', value: (report.actual || '—').slice(0, 512), inline: true },
      { name: 'Created At', value: `<t:${createdTs}:F>`, inline: true },
      { name: 'Last Updated', value: `<t:${updatedTs}:R>`, inline: true }
    )
    .setFooter({ text: 'DapCode Assistant • Gunakan /bugreport attach untuk melampirkan screenshot' });
}

async function openBugProductSelector(interaction) {
  const rl = checkRateLimit(interaction.user.id, 'bugreport_open', 10000);
  if (!rl.allowed) {
    return safeReply(interaction, {
      content: `Tunggu ${rl.retryAfterSec} detik sebelum membuat laporan bug baru.`,
      ephemeral: true,
    });
  }

  const products = listProducts({ includeDisabled: false });
  if (products.length === 0) {
    return safeReply(interaction, {
      content: 'Belum ada produk aktif untuk dilaporkan saat ini.',
      ephemeral: true,
    });
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(`bug_select_prod:${interaction.user.id}`)
    .setPlaceholder('Pilih produk yang mengalami masalah...')
    .addOptions(
      products.slice(0, 25).map((p) => ({
        label: p.name,
        description: `Versi v${p.version}`,
        value: p.id,
      }))
    );

  const embed = new EmbedBuilder()
    .setColor('#ef4444')
    .setTitle('🐛 Pilih Produk')
    .setDescription('Pilih produk DapCode yang mengalami bug untuk membuka formulir laporan.');

  await safeReply(interaction, {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)],
    ephemeral: true,
  });
}

async function sendMyBugReports(interaction) {
  const reports = listUserBugReports(interaction.guildId, interaction.user.id);
  if (reports.length === 0) {
    const empty = new EmbedBuilder()
      .setColor('#64748b')
      .setTitle('📋 Laporan Bug Saya')
      .setDescription('Kamu belum pernah mengirim laporan bug.\n\nKlik tombol di bawah jika menemukan masalah pada produk DapCode.')
      .setFooter({ text: 'DapCode Assistant' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('bug_panel_report')
        .setLabel('🐛 Report a Bug')
        .setStyle(ButtonStyle.Danger)
    );
    return safeReply(interaction, { embeds: [empty], components: [row], ephemeral: true });
  }

  const recent = reports.slice(0, 15);
  const lines = recent.map((r) => {
    const p = findProduct(r.productId);
    const meta = getStatusMeta(r.status);
    const createdTs = Math.floor(new Date(r.createdAt).getTime() / 1000);
    const updatedTs = Math.floor(new Date(r.updatedAt || r.createdAt).getTime() / 1000);
    return `• **${r.id}** — ${p ? p.name : r.productId} | ${meta.label}\n  *${r.title}* • Dibuat <t:${createdTs}:d> • Diperbarui <t:${updatedTs}:R>`;
  });

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle(`📋 Laporan Bug Saya (${reports.length})`)
    .setDescription(lines.join('\n\n').slice(0, 3900))
    .setFooter({ text: 'Pilih laporan di bawah untuk melihat detail lengkap • DapCode Assistant' });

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

async function sendReportingGuide(interaction) {
  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle('📖 How to Report a Bug')
    .setDescription(
      [
        '1. Pilih produk yang mengalami masalah.',
        '2. Tulis judul bug secara singkat.',
        '3. Jelaskan masalah yang ditemukan.',
        '4. Tuliskan langkah-langkah agar bug bisa direproduksi.',
        '5. Jelaskan hasil yang diharapkan dan hasil sebenarnya.',
        '6. Tambahkan screenshot jika diperlukan (gunakan `/bugreport attach`).',
        '7. Kirim laporan dan simpan Report ID.',
      ].join('\n')
    )
    .addFields({
      name: 'Contoh Laporan Baik',
      value: [
        '**Product:** RestoFlow',
        '**Title:** Checkout WhatsApp tidak membuka aplikasi.',
        '**Steps:**',
        '1. Tambahkan produk ke cart.',
        '2. Klik Checkout.',
        '3. Perhatikan hasilnya.',
        '**Expected:** WhatsApp terbuka dengan rincian pesanan.',
        '**Actual:** Tidak terjadi apa-apa.',
      ].join('\n'),
    })
    .setFooter({ text: 'DapCode Assistant • Jangan sertakan password, token, atau data sensitif' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

// === Slash Command Handler: /bugreport ===
async function handleBugReportCommand(interaction) {
  const sub = interaction.options.getSubcommand(true);

  if (sub === 'report') {
    return openBugProductSelector(interaction);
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

    // Perbarui card staf di 📋〢bug-report-logs
    if (updated.staffChannelId && updated.staffMessageId) {
      const ch = await interaction.guild.channels.fetch(updated.staffChannelId).catch(() => null);
      const msg = ch ? await ch.messages.fetch(updated.staffMessageId).catch(() => null) : null;
      if (msg) {
        const prod = findProduct(updated.productId);
        await msg.edit({
          embeds: [buildStaffBugCard(updated, prod)],
          components: buildStaffBugButtons(updated.id, updated.status),
        }).catch(() => {});
      }
    }

    return safeReply(interaction, {
      content: `✅ Lampiran **${file.name}** berhasil ditambahkan secara aman ke laporan \`${report.id}\`.`,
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

  if (id.startsWith('bug_select_prod:')) {
    const ownerId = id.split(':')[1];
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

    const modal = new ModalBuilder()
      .setCustomId(`bug_modal:${product.id}`)
      .setTitle(`Laporan Bug — ${product.name}`.slice(0, 45));

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('bug_title')
          .setLabel('Bug Title (Judul Singkat)')
          .setPlaceholder('Contoh: Tombol Add to Cart tidak merespons')
          .setStyle(TextInputStyle.Short)
          .setMinLength(5)
          .setMaxLength(100)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('bug_desc')
          .setLabel('Description (Jelaskan Masalah)')
          .setStyle(TextInputStyle.Paragraph)
          .setMinLength(10)
          .setMaxLength(800)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('bug_steps')
          .setLabel('Steps to Reproduce (Langkah Memunculkan Bug)')
          .setPlaceholder('1. Buka halaman menu\n2. Pilih varian\n3. Klik Add to Cart')
          .setStyle(TextInputStyle.Paragraph)
          .setMinLength(5)
          .setMaxLength(800)
          .setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('bug_expected')
          .setLabel('Expected Result (Opsional)')
          .setPlaceholder('Apa yang seharusnya terjadi?')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(300)
          .setRequired(false)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('bug_actual')
          .setLabel('Actual Result (Apa yang Terjadi?)')
          .setPlaceholder('Apa yang sebenarnya terjadi?')
          .setStyle(TextInputStyle.Short)
          .setMinLength(3)
          .setMaxLength(300)
          .setRequired(true)
      )
    );

    await interaction.showModal(modal);
    return true;
  }

  if (id.startsWith('bug_mine_view:')) {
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

  return false;
}

async function handleBugReportModal(interaction) {
  if (!interaction.customId.startsWith('bug_modal:')) return false;

  const productId = interaction.customId.split(':')[1];
  const product = findProduct(productId);
  if (!product) {
    await safeReply(interaction, { content: 'Produk tidak valid.', ephemeral: true });
    return true;
  }

  const title = interaction.fields.getTextInputValue('bug_title').trim();
  const description = interaction.fields.getTextInputValue('bug_desc').trim();
  const steps = interaction.fields.getTextInputValue('bug_steps').trim();
  const expected = interaction.fields.getTextInputValue('bug_expected')?.trim() || '—';
  const actual = interaction.fields.getTextInputValue('bug_actual').trim();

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
    actual,
  });

  // Kirim ke channel privat staf 📋〢bug-report-logs
  const settings = getGuildSettings(interaction.guildId);
  let logChannel = settings.bugLogChannelId
    ? await interaction.guild.channels.fetch(settings.bugLogChannelId).catch(() => null)
    : null;
  if (!logChannel) {
    const ensured = await ensureHelpAndStaffChannels(interaction.guild).catch(() => null);
    logChannel = ensured?.bugLogsChannel || null;
  }

  if (logChannel?.isTextBased()) {
    const staffMsg = await logChannel.send({
      embeds: [buildStaffBugCard(report, product)],
      components: buildStaffBugButtons(report.id, report.status),
    });
    updateBugReport(report.id, {
      staffChannelId: logChannel.id,
      staffMessageId: staffMsg.id,
    });
  }

  // Konfirmasi privat ke pelapor
  const confirmEmbed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('✅ Bug Report Submitted')
    .setDescription(
      [
        `**Report ID:** \`${report.id}\``,
        `**Product:** ${product.name}`,
        `**Status:** 🔴 Open`,
        '',
        'Terima kasih telah melaporkan masalah ini.',
        'Tim DapWave akan memeriksa laporan Anda.',
        '',
        `*Ingin melampirkan screenshot? Gunakan \`/bugreport attach report_id:${report.id} screenshot:[file]\`.*`,
      ].join('\n')
    )
    .setFooter({ text: 'DapCode Assistant' })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`bug_view_report:${report.id}`)
      .setLabel('📋 View Report')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('bug_panel_report')
      .setLabel('🐛 Report Another Bug')
      .setStyle(ButtonStyle.Danger)
  );

  await safeReply(interaction, { embeds: [confirmEmbed], components: [row], ephemeral: true });
  return true;
}

async function handleBugReportButtons(interaction) {
  const id = interaction.customId;

  if (id === 'bug_panel_report') {
    await openBugProductSelector(interaction);
    return true;
  }
  if (id === 'bug_panel_mine') {
    await sendMyBugReports(interaction);
    return true;
  }
  if (id === 'bug_panel_guide') {
    await sendReportingGuide(interaction);
    return true;
  }

  if (id.startsWith('bug_view_report:')) {
    const reportId = id.split(':')[1];
    const report = getBugReportById(reportId);
    if (!report) {
      await safeReply(interaction, { content: 'Laporan tidak ditemukan.', ephemeral: true });
      return true;
    }
    if (report.userId !== interaction.user.id && !isStaffOrAdmin(interaction.member)) {
      await safeReply(interaction, { content: 'Kamu tidak memiliki akses ke laporan ini.', ephemeral: true });
      return true;
    }
    const prod = findProduct(report.productId);
    await safeReply(interaction, { embeds: [buildUserReportDetailEmbed(report, prod)], ephemeral: true });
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
    const detailEmbed = new EmbedBuilder()
      .setColor(getStatusMeta(report.status).color)
      .setTitle(`🔍 Riwayat & Detail — ${report.id}`)
      .addFields(
        { name: 'Pelapor', value: `${report.username} (\`${report.userId}\`)`, inline: true },
        { name: 'Status Saat Ini', value: getStatusMeta(report.status).label, inline: true },
        { name: 'Riwayat Status', value: historyLines.join('\n') || '—' }
      )
      .setFooter({ text: 'DapCode Assistant • Staff View' });

    await safeReply(interaction, { embeds: [detailEmbed], ephemeral: true });
    return true;
  }

  if (id.startsWith('bug_staff_status:')) {
    if (!isStaffOrAdmin(interaction.member)) {
      await safeReply(interaction, {
        content: 'Hanya staf berwenang yang dapat mengubah status laporan bug.',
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
    await interaction.update({
      embeds: [buildStaffBugCard(updated, prod)],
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
