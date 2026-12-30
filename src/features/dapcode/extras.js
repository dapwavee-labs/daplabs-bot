const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
  Events,
} = require('discord.js');
const {
  createSuggestion,
  updateSuggestion,
  getGuildSettings,
  updateGuildSettings,
  createGiveaway,
  getGiveawayById,
  toggleGiveawayParticipant,
  updateGiveaway,
  listActiveGiveaways,
  addAuditLog,
} = require('../../dapcodeStore');
const { checkRateLimit, safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');

// ==========================================
// 1. INTERACTIVE FAQ PANEL (/faq-panel)
// ==========================================
const FAQ_ITEMS = [
  {
    id: 'cara_beli',
    label: 'Cara Membeli Produk DapCode',
    desc: 'Langkah pembelian resmi source code DapCode',
    answer:
      '• Lihat katalog produk di **https://dapcode.pages.dev**.\n• Klik tombol beli untuk menuju halaman resmi **Lynk.id**.\n• Selesaikan pembayaran dan simpan email pembelian kamu.',
  },
  {
    id: 'cara_verifikasi',
    label: 'Cara Verifikasi Pembelian',
    desc: 'Membuka role & akses channel produk',
    answer:
      '• Klik tombol verifikasi atau gunakan email yang terdaftar saat membeli di **Lynk.id**.\n• Sistem akan mencocokkan data transaksi dan otomatis memberikan role pembeli.',
  },
  {
    id: 'download_update',
    label: 'Cara Download & Cek Update',
    desc: 'Akses file terbaru & changelog produk',
    answer:
      '• Unduh file ZIP source code resmi langsung dari link **Lynk.id** di email pembelian.\n• Pantau versi terbaru & catatan perubahan di channel **public-changelog**.',
  },
  {
    id: 'lisensi_refund',
    label: 'Ketentuan Lisensi & Refund',
    desc: 'Aturan penggunaan produk digital',
    answer:
      '• Produk digital / source code bersifat **non-refundable** setelah pembelian.\n• Boleh dipakai untuk usaha sendiri atau proyek klien, tapi dilarang dijual ulang atau dibagikan sebagai source code.',
  },
  {
    id: 'bantuan_teknis',
    label: 'Butuh Bantuan Teknis / Lapor Bug?',
    desc: 'Cara menghubungi staf atau melapor bug',
    answer:
      '• Menemukan bug? Klik tombol **Lapor bug** di channel bug-reports.\n• Butuh bantuan instalasi atau pertanyaan lain? Klik tombol **Buat tiket** di channel open-ticket.',
  },
];

async function handleFaqPanel(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const targetChannel = interaction.options.getChannel('channel') || interaction.channel;

  const embed = new EmbedBuilder()
    .setColor('#23896F')
    .setDescription(
      '## Tanya Jawab\nPunya pertanyaan seputar produk, verifikasi, atau bantuan **DapCode**?\nPilih topik di bawah untuk melihat jawabannya secara instan.'
    )
    .setFooter({ text: 'DapCode • dapcode.pages.dev' });

  const select = new StringSelectMenuBuilder()
    .setCustomId('faq_select')
    .setPlaceholder('Pilih pertanyaan...')
    .addOptions(
      FAQ_ITEMS.map((item) => ({
        label: item.label,
        description: item.desc,
        value: item.id,
      }))
    );

  const settings = getGuildSettings(interaction.guildId);
  let existing = null;
  if (settings.faqChannelId === targetChannel.id && settings.faqMessageId) {
    existing = await targetChannel.messages.fetch(settings.faqMessageId).catch(() => null);
  }

  if (existing) {
    await existing.edit({ embeds: [embed], components: [new ActionRowBuilder().addComponents(select)] });
    return safeReply(interaction, { content: `✅ Panel FAQ di <#${targetChannel.id}> diperbarui!`, ephemeral: true });
  }

  const msg = await targetChannel.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(select)] });
  updateGuildSettings(interaction.guildId, { faqChannelId: targetChannel.id, faqMessageId: msg.id });
  return safeReply(interaction, { content: `✅ Panel FAQ berhasil dikirim ke <#${targetChannel.id}>!`, ephemeral: true });
}

async function handleFaqSelect(interaction) {
  if (interaction.customId !== 'faq_select') return false;
  const chosen = FAQ_ITEMS.find((f) => f.id === interaction.values[0]);
  if (!chosen) return true;

  const embed = new EmbedBuilder()
    .setColor('#23896F')
    .setDescription(`## ${chosen.label}\n${chosen.answer}`)
    .setFooter({ text: 'DapCode • dapcode.pages.dev' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
  return true;
}

// ==========================================
// 2. BUTTON SELF-ROLE PANEL (/role-panel)
// ==========================================
async function handleRolePanel(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const title = interaction.options.getString('judul') || '🎭 Ambil Role Kamu';
  const desc =
    interaction.options.getString('deskripsi') ||
    'Klik tombol di bawah untuk mengambil atau melepas role sesuai minatmu.';

  const roles = [
    interaction.options.getRole('role1', true),
    interaction.options.getRole('role2'),
    interaction.options.getRole('role3'),
    interaction.options.getRole('role4'),
  ].filter(Boolean);

  const embed = new EmbedBuilder()
    .setColor('#23896F')
    .setDescription(
      `## ${title.replace(/^🎭\s*/, '')}\n${desc}\n\n${roles.map((r) => `• <@&${r.id}>`).join('\n')}`
    )
    .setFooter({ text: 'DapCode • dapcode.pages.dev' });

  const row = new ActionRowBuilder().addComponents(
    roles.map((r) =>
      new ButtonBuilder()
        .setCustomId(`selfrole:${r.id}`)
        .setLabel(r.name.slice(0, 80))
        .setStyle(ButtonStyle.Secondary)
    )
  );

  await channel.send({ embeds: [embed], components: [row] });
  await safeReply(interaction, { content: `✅ Panel Self-Role berhasil dikirim ke <#${channel.id}>!`, ephemeral: true });
}

async function handleSelfRoleButton(interaction) {
  if (!interaction.customId.startsWith('selfrole:')) return false;

  const roleId = interaction.customId.split(':')[1];
  const role = await interaction.guild.roles.fetch(roleId).catch(() => null);
  if (!role) {
    await safeReply(interaction, { content: 'Role sudah tidak tersedia di server.', ephemeral: true });
    return true;
  }

  const member = interaction.member;
  const hasRole = member.roles.cache.has(roleId);

  try {
    if (hasRole) {
      await member.roles.remove(roleId, 'Self-Role toggle');
      await safeReply(interaction, { content: `➖ Role **${role.name}** berhasil dilepas.`, ephemeral: true });
    } else {
      await member.roles.add(roleId, 'Self-Role toggle');
      await safeReply(interaction, { content: `✅ Role **${role.name}** berhasil ditambahkan!`, ephemeral: true });
    }
  } catch {
    await safeReply(interaction, {
      content: `Gagal mengubah role **${role.name}**. Pastikan posisi role bot lebih tinggi dari role tersebut.`,
      ephemeral: true,
    });
  }
  return true;
}

// ==========================================
// 3. ANNOUNCEMENT BUILDER (/announce)
// ==========================================
async function handleAnnounce(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const color = interaction.options.getString('warna') || '#23896F';

  const modal = new ModalBuilder()
    .setCustomId(`ann_modal:${channel.id}:${color.replace('#', '')}`)
    .setTitle('📢 Buat Pengumuman');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('ann_title')
        .setLabel('Judul Pengumuman')
        .setStyle(TextInputStyle.Short)
        .setMaxLength(150)
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('ann_body')
        .setLabel('Isi Pengumuman')
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(2000)
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('ann_footer')
        .setLabel('Footer (Opsional)')
        .setPlaceholder('Default: DapCode Assistant • Announcement')
        .setStyle(TextInputStyle.Short)
        .setMaxLength(100)
        .setRequired(false)
    )
  );

  await interaction.showModal(modal);
}

async function handleAnnounceModal(interaction) {
  if (!interaction.customId.startsWith('ann_modal:')) return false;

  const [, channelId, hexRaw] = interaction.customId.split(':');
  const color = /^[0-9a-fA-F]{6}$/.test(hexRaw) ? `#${hexRaw}` : '#23896F';
  const title = interaction.fields.getTextInputValue('ann_title').trim();
  const body = interaction.fields.getTextInputValue('ann_body').trim();
  const footer = interaction.fields.getTextInputValue('ann_footer')?.trim() || 'DapCode • dapcode.pages.dev';

  const ch = await interaction.guild.channels.fetch(channelId).catch(() => null);
  if (!ch || !ch.isTextBased()) {
    await safeReply(interaction, { content: 'Channel tujuan tidak ditemukan.', ephemeral: true });
    return true;
  }

  const embed = new EmbedBuilder()
    .setColor(color)
    .setDescription(`## ${title}\n${body}`)
    .setFooter({ text: footer })
    .setTimestamp();

  await ch.send({ embeds: [embed] });
  addAuditLog({ guildId: interaction.guildId, action: 'ANNOUNCE', actorId: interaction.user.id, targetId: channelId, details: title });
  await safeReply(interaction, { content: `✅ Pengumuman berhasil dikirim ke <#${channelId}>!`, ephemeral: true });
  return true;
}

// ==========================================
// 4. GIVEAWAY SYSTEM (/giveaway)
// ==========================================
function pickRandomWinners(participants, count) {
  const pool = [...participants];
  const winners = [];
  while (pool.length > 0 && winners.length < count) {
    const idx = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(idx, 1)[0]);
  }
  return winners;
}

function buildGiveawayEmbed(gw) {
  const endTs = Math.floor(new Date(gw.endsAt).getTime() / 1000);
  if (gw.ended) {
    const winnerText =
      gw.winners.length > 0
        ? gw.winners.map((id) => `<@${id}>`).join(', ')
        : 'Tidak ada peserta yang ikut.';

    return new EmbedBuilder()
      .setColor('#64748b')
      .setTitle(`🎉 Giveaway Selesai — ${gw.prize}`)
      .setDescription(`**Pemenang:** ${winnerText}\n**Total Peserta:** ${gw.participants.length} orang`)
      .setFooter({ text: `ID: ${gw.id} • DapCode Assistant` })
      .setTimestamp();
  }

  return new EmbedBuilder()
    .setColor('#f59e0b')
    .setTitle(`🎉 GIVEAWAY — ${gw.prize}`)
    .setDescription(
      [
        'Klik tombol **🎉 Ikut Giveaway** di bawah untuk berpartisipasi!',
        '',
        `**Berakhir:** <t:${endTs}:R> (<t:${endTs}:f>)`,
        `**Jumlah Pemenang:** ${gw.winnerCount}`,
        `**Peserta:** ${gw.participants.length} orang`,
      ].join('\n')
    )
    .setFooter({ text: `ID: ${gw.id} • Hosted by DapCode` })
    .setTimestamp(new Date(gw.endsAt));
}

function buildGiveawayButtons(gw) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`gw_join:${gw.id}`)
        .setLabel(`🎉 Ikut Giveaway (${gw.participants.length})`)
        .setStyle(ButtonStyle.Primary)
        .setDisabled(gw.ended)
    ),
  ];
}

async function finishGiveaway(client, gw) {
  const winners = pickRandomWinners(gw.participants, gw.winnerCount);
  const updated = updateGiveaway(gw.id, { ended: true, winners });

  const ch = await client.channels.fetch(gw.channelId).catch(() => null);
  if (ch?.isTextBased()) {
    const msg = await ch.messages.fetch(gw.messageId).catch(() => null);
    if (msg) {
      await msg.edit({ embeds: [buildGiveawayEmbed(updated)], components: buildGiveawayButtons(updated) }).catch(() => {});
    }
    if (winners.length > 0) {
      await ch.send(`🎉 Selamat kepada ${winners.map((u) => `<@${u}>`).join(', ')} yang memenangkan **${gw.prize}**! (\`${gw.id}\`)`).catch(() => {});
    } else {
      await ch.send(`Giveaway **${gw.prize}** (\`${gw.id}\`) berakhir tanpa peserta.`).catch(() => {});
    }
  }
}

function startGiveawayScheduler(client) {
  setInterval(async () => {
    const now = Date.now();
    for (const gw of listActiveGiveaways()) {
      if (new Date(gw.endsAt).getTime() <= now) {
        await finishGiveaway(client, gw).catch(() => {});
      }
    }
  }, 20000);
}

async function handleGiveawayCommand(interaction) {
  const sub = interaction.options.getSubcommand(true);

  if (sub === 'start') {
    const prize = interaction.options.getString('hadiah', true).trim();
    const minutes = interaction.options.getInteger('durasi_menit', true);
    const winnerCount = interaction.options.getInteger('pemenang') || 1;
    const channel = interaction.options.getChannel('channel') || interaction.channel;

    const endsAt = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    const tempGw = createGiveaway({
      guildId: interaction.guildId,
      channelId: channel.id,
      messageId: 'pending',
      prize,
      winnerCount,
      endsAt,
      hostId: interaction.user.id,
    });

    const msg = await channel.send({
      embeds: [buildGiveawayEmbed(tempGw)],
      components: buildGiveawayButtons(tempGw),
    });
    updateGiveaway(tempGw.id, { messageId: msg.id });

    return safeReply(interaction, {
      content: `✅ Giveaway **${prize}** (\`${tempGw.id}\`) dimulai di <#${channel.id}> selama **${minutes} menit**!`,
      ephemeral: true,
    });
  }

  if (sub === 'reroll') {
    const gwId = interaction.options.getString('giveaway_id', true).trim().toUpperCase();
    const gw = getGiveawayById(gwId);
    if (!gw || gw.guildId !== interaction.guildId) {
      return safeReply(interaction, { content: `Giveaway \`${gwId}\` tidak ditemukan.`, ephemeral: true });
    }
    if (gw.participants.length === 0) {
      return safeReply(interaction, { content: 'Tidak ada peserta untuk di-reroll.', ephemeral: true });
    }
    const winners = pickRandomWinners(gw.participants, gw.winnerCount);
    updateGiveaway(gw.id, { ended: true, winners });
    return safeReply(interaction, {
      content: `🎉 Pemenang baru (Reroll \`${gw.id}\`) untuk **${gw.prize}**: ${winners.map((u) => `<@${u}>`).join(', ')}!`,
    });
  }
}

async function handleGiveawayButton(interaction) {
  if (!interaction.customId.startsWith('gw_join:')) return false;

  const gwId = interaction.customId.split(':')[1];
  const res = toggleGiveawayParticipant(gwId, interaction.user.id);
  if (!res) {
    await safeReply(interaction, { content: 'Giveaway tidak ditemukan.', ephemeral: true });
    return true;
  }
  if (res.ended) {
    await safeReply(interaction, { content: 'Giveaway ini sudah berakhir.', ephemeral: true });
    return true;
  }

  await interaction.message
    .edit({ embeds: [buildGiveawayEmbed(res.giveaway)], components: buildGiveawayButtons(res.giveaway) })
    .catch(() => {});

  await safeReply(interaction, {
    content: res.joined
      ? `✅ Kamu berhasil terdaftar di giveaway **${res.giveaway.prize}**!`
      : `➖ Kamu keluar dari giveaway **${res.giveaway.prize}**.`,
    ephemeral: true,
  });
  return true;
}

// ==========================================
// 5. LIVE SERVER COUNTER (/setup-counter)
// ==========================================
const lastCounterUpdate = new Map();

async function updateServerCounters(guild, force = false) {
  const settings = getGuildSettings(guild.id);
  if (!settings.counterEnabled) return;

  // Hormati rate limit Discord (maks 2 rename channel per 10 menit)
  const now = Date.now();
  const last = lastCounterUpdate.get(guild.id) || 0;
  if (!force && now - last < 5 * 60 * 1000) return;
  lastCounterUpdate.set(guild.id, now);

  if (settings.counterMembersChannelId) {
    const ch = await guild.channels.fetch(settings.counterMembersChannelId).catch(() => null);
    const targetName = `👥 Members: ${guild.memberCount}`;
    if (ch && ch.name !== targetName) await ch.setName(targetName).catch(() => {});
  }

  if (settings.counterBoostsChannelId) {
    const ch = await guild.channels.fetch(settings.counterBoostsChannelId).catch(() => null);
    const targetName = `🚀 Boosts: ${guild.premiumSubscriptionCount || 0}`;
    if (ch && ch.name !== targetName) await ch.setName(targetName).catch(() => {});
  }
}

async function handleSetupCounter(interaction) {
  const aktif = interaction.options.getBoolean('aktif', true);
  await interaction.deferReply({ ephemeral: true });

  if (!aktif) {
    updateGuildSettings(interaction.guildId, { counterEnabled: false });
    return safeReply(interaction, { content: 'Live Server Counter dinonaktifkan.', ephemeral: true });
  }

  const guild = interaction.guild;
  const everyoneId = guild.roles.everyone.id;
  const settings = getGuildSettings(guild.id);

  let membersCh = settings.counterMembersChannelId
    ? await guild.channels.fetch(settings.counterMembersChannelId).catch(() => null)
    : null;
  let boostsCh = settings.counterBoostsChannelId
    ? await guild.channels.fetch(settings.counterBoostsChannelId).catch(() => null)
    : null;

  if (!membersCh) {
    membersCh = await guild.channels.create({
      name: `👥 Members: ${guild.memberCount}`,
      type: ChannelType.GuildVoice,
      position: 0,
      permissionOverwrites: [
        { id: everyoneId, allow: [PermissionFlagsBits.ViewChannel], deny: [PermissionFlagsBits.Connect] },
      ],
    });
  }

  if (!boostsCh) {
    boostsCh = await guild.channels.create({
      name: `🚀 Boosts: ${guild.premiumSubscriptionCount || 0}`,
      type: ChannelType.GuildVoice,
      position: 1,
      permissionOverwrites: [
        { id: everyoneId, allow: [PermissionFlagsBits.ViewChannel], deny: [PermissionFlagsBits.Connect] },
      ],
    });
  }

  updateGuildSettings(guild.id, {
    counterEnabled: true,
    counterMembersChannelId: membersCh.id,
    counterBoostsChannelId: boostsCh.id,
  });

  await updateServerCounters(guild, true);
  await safeReply(interaction, {
    content: `✅ **Live Server Counter** aktif!\n• <#${membersCh.id}>\n• <#${boostsCh.id}>`,
    ephemeral: true,
  });
}

// ==========================================
// 6. AUTO-ROLE MEMBER BARU (/setup-autorole)
// ==========================================
async function handleSetupAutoRole(interaction) {
  const role = interaction.options.getRole('role');
  const aktif = interaction.options.getBoolean('aktif');
  const current = getGuildSettings(interaction.guildId);

  if (!role && aktif === null) {
    return safeReply(interaction, {
      content: current.autoRoleId
        ? `Auto-Role saat ini: <@&${current.autoRoleId}> (**${current.autoRoleEnabled !== false ? 'Aktif' : 'Nonaktif'}**).`
        : 'Auto-Role belum diatur. Pilih `role` di `/setup-autorole` untuk mengaktifkannya.',
      ephemeral: true,
    });
  }

  const botMember = await interaction.guild.members.fetchMe();
  if (role && role.position >= botMember.roles.highest.position) {
    return safeReply(interaction, {
      content: `Role **${role.name}** posisinya lebih tinggi atau sejajar dengan role bot. Naikkan posisi role bot di *Server Settings → Roles* dulu ya.`,
      ephemeral: true,
    });
  }

  const nextRoleId = role ? role.id : current.autoRoleId;
  const nextEnabled = aktif !== null ? aktif : true;

  updateGuildSettings(interaction.guildId, {
    autoRoleId: nextRoleId,
    autoRoleEnabled: nextEnabled,
  });

  addAuditLog({
    guildId: interaction.guildId,
    action: 'SETUP_AUTOROLE',
    actorId: interaction.user.id,
    targetId: nextRoleId || 'none',
    details: `enabled=${nextEnabled}`,
  });

  const embed = new EmbedBuilder()
    .setColor('#23896F')
    .setDescription('## Auto-Role Member Baru')
    .addFields(
      { name: 'Role Otomatis', value: nextRoleId ? `<@&${nextRoleId}>` : 'Belum diatur', inline: true },
      { name: 'Status', value: nextEnabled ? 'Aktif' : 'Nonaktif', inline: true }
    )
    .setFooter({ text: 'DapCode • dapcode.pages.dev' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function applyAutoRole(member) {
  if (!member || member.user.bot) return;
  // Jika Membership Screening Discord aktif, tunggu sampai member menyetujui peraturan dulu
  if (member.pending) return;

  const settings = getGuildSettings(member.guild.id);
  const roleId = settings.memberRoleId || settings.autoRoleId;
  if (!roleId || settings.autoRoleEnabled === false) return;
  if (member.roles.cache.has(roleId)) return;

  await member.roles.add(roleId, 'Auto-Role member DapCode').catch((err) => {
    console.error('[AutoRole] Gagal pasang auto-role:', err.message);
  });
}

// ==========================================
// 9. /settings, /produk, /idea, /beri-pembeli, /cabut-pembeli
// ==========================================
async function handleSettings(interaction) {
  if (!isStaffOrAdmin(interaction.member)) {
    return safeReply(interaction, { content: 'Perintah `/settings` khusus untuk admin.', ephemeral: true });
  }

  const patch = {};
  const mapChannels = [
    ['welcome', 'welcomeChannelId'],
    ['rules', 'rulesChannelId'],
    ['get_roles', 'getRolesChannelId'],
    ['new_releases', 'newReleasesChannelId'],
    ['general', 'generalChannelId'],
    ['suggestions', 'suggestionsChannelId'],
    ['open_ticket', 'openTicketChannelId'],
    ['faq', 'faqChannelId'],
    ['dont_chat', 'honeypotChannelId'],
    ['bot_setup', 'botSetupChannelId'],
    ['bug_reports', 'bugPanelChannelId'],
    ['reviews', 'reviewsChannelId'],
    ['leaderboard', 'donationLeaderboardChannelId'],
    ['product_showcase', 'productShowcaseChannelId'],
    ['staff_channel', 'staffChannelId'],
  ];

  for (const [optName, key] of mapChannels) {
    const ch = interaction.options.getChannel(optName);
    if (ch) patch[key] = ch.id;
  }

  const memberRole = interaction.options.getRole('member_role');
  const buyerRole = interaction.options.getRole('buyer_role');
  if (memberRole) {
    patch.memberRoleId = memberRole.id;
    patch.autoRoleId = memberRole.id;
    patch.autoRoleEnabled = true;
  }
  if (buyerRole) {
    patch.buyerRoleId = buyerRole.id;
    patch.customerRoleId = buyerRole.id;
  }

  const updated = updateGuildSettings(interaction.guildId, patch);
  addAuditLog({
    guildId: interaction.guildId,
    action: 'SETTINGS_UPDATE',
    actorId: interaction.user.id,
    details: JSON.stringify(patch),
  });

  const fmtCh = (id) => (id ? `<#${id}>` : 'Belum diatur');
  const fmtRole = (id) => (id ? `<@&${id}>` : 'Belum diatur');

  const embed = new EmbedBuilder()
    .setColor('#23896F')
    .setDescription('## Pengaturan Server DapCode')
    .addFields(
      { name: 'Welcome', value: fmtCh(updated.welcomeChannelId), inline: true },
      { name: 'Rules', value: fmtCh(updated.rulesChannelId), inline: true },
      { name: 'Get Roles', value: fmtCh(updated.getRolesChannelId), inline: true },
      { name: 'New Releases', value: fmtCh(updated.newReleasesChannelId), inline: true },
      { name: 'General', value: fmtCh(updated.generalChannelId), inline: true },
      { name: 'Suggestions', value: fmtCh(updated.suggestionsChannelId), inline: true },
      { name: 'Open Ticket', value: fmtCh(updated.openTicketChannelId), inline: true },
      { name: 'FAQ', value: fmtCh(updated.faqChannelId), inline: true },
      { name: 'Dont Chat', value: fmtCh(updated.honeypotChannelId), inline: true },
      { name: 'Bot Setup', value: fmtCh(updated.botSetupChannelId), inline: true },
      { name: 'Bug Reports', value: fmtCh(updated.bugPanelChannelId), inline: true },
      { name: 'Reviews', value: fmtCh(updated.reviewsChannelId), inline: true },
      { name: 'Staff Channel', value: fmtCh(updated.staffChannelId), inline: true },
      { name: 'Role Member', value: fmtRole(updated.memberRoleId || updated.autoRoleId), inline: true },
      { name: 'Role Pembeli', value: fmtRole(updated.buyerRoleId || updated.customerRoleId), inline: true }
    )
    .setFooter({ text: 'DapCode • dapcode.pages.dev' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function handleProdukLink(interaction) {
  const embed = new EmbedBuilder()
    .setColor('#23896F')
    .setDescription('## Katalog Produk DapCode\nLihat semua source code website siap pakai dari **DapCode** di toko resmi kami.\n\n• **https://dapcode.pages.dev**')
    .setFooter({ text: 'DapCode • dapcode.pages.dev' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('Buka Toko')
      .setEmoji('🛍️')
      .setStyle(ButtonStyle.Link)
      .setURL('https://dapcode.pages.dev')
  );

  await safeReply(interaction, { embeds: [embed], components: [row] });
}

async function handleIdeaCommand(interaction) {
  const rl = checkRateLimit(interaction.user.id, 'idea', 30000);
  if (!rl.allowed) {
    return safeReply(interaction, {
      content: `Tunggu ${rl.retryAfterSec} detik sebelum mengirim ide baru ya.`,
      ephemeral: true,
    });
  }

  const modal = new ModalBuilder()
    .setCustomId('idea_modal_submit')
    .setTitle('Titip Ide Website — DapCode');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('idea_name')
        .setLabel('Nama Ide')
        .setPlaceholder('Contoh: Website Booking Barbershop')
        .setStyle(TextInputStyle.Short)
        .setMinLength(3)
        .setMaxLength(100)
        .setRequired(true)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('idea_desc')
        .setLabel('Penjelasan Ide')
        .setPlaceholder('Jelaskan fitur utama dan siapa penggunanya...')
        .setStyle(TextInputStyle.Paragraph)
        .setMinLength(10)
        .setMaxLength(1000)
        .setRequired(true)
    )
  );

  await interaction.showModal(modal);
}

async function handleIdeaModal(interaction) {
  if (interaction.customId !== 'idea_modal_submit') return false;

  const name = interaction.fields.getTextInputValue('idea_name').trim();
  const desc = interaction.fields.getTextInputValue('idea_desc').trim();
  const settings = getGuildSettings(interaction.guildId);

  const targetChannelId = settings.suggestionsChannelId || interaction.channelId;
  const targetCh = await interaction.guild.channels.fetch(targetChannelId).catch(() => interaction.channel);

  if (!targetCh?.isTextBased()) {
    await safeReply(interaction, { content: 'Channel suggestions belum diatur lewat `/settings`.', ephemeral: true });
    return true;
  }

  const pfp = interaction.user.displayAvatarURL({ extension: 'png', size: 128 });
  const displayName = interaction.user.globalName || interaction.user.username;

  const ideaEmbed = new EmbedBuilder()
    .setColor('#23896F')
    .setAuthor({ name: `Ide dari ${displayName}`, iconURL: pfp })
    .setDescription(`## ${name}\n${desc}`)
    .setFooter({ text: 'DapCode • dapcode.pages.dev' })
    .setTimestamp();

  const sent = await targetCh.send({
    embeds: [ideaEmbed],
    allowedMentions: { parse: [] },
  });
  await sent.react('👍').catch(() => {});
  await sent.react('👎').catch(() => {});
  const idea = createSuggestion({ guildId: interaction.guildId, userId: interaction.user.id, category: 'Ide website', title: name, description: desc });
  updateSuggestion(idea.id, { username: displayName, channelId: targetCh.id, messageId: sent.id });

  await safeReply(interaction, {
    content: `Makasih! Ide **${name}** sudah dikirim ke <#${targetCh.id}>.`,
    ephemeral: true,
  });
  return true;
}

async function handleBuyerRoleAction(interaction, action) {
  if (!isStaffOrAdmin(interaction.member)) {
    return safeReply(interaction, { content: 'Perintah ini khusus untuk admin.', ephemeral: true });
  }

  const targetUser = interaction.options.getUser('user', true);
  const settings = getGuildSettings(interaction.guildId);
  const buyerRoleId = settings.buyerRoleId || settings.customerRoleId;

  if (!buyerRoleId) {
    return safeReply(interaction, {
      content: 'Role Pembeli belum diatur. Pilih `buyer_role` di `/settings` dulu ya.',
      ephemeral: true,
    });
  }

  const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
  if (!member) {
    return safeReply(interaction, { content: 'Member tidak ditemukan di server.', ephemeral: true });
  }

  try {
    if (action === 'grant') {
      await member.roles.add(buyerRoleId, `Diberikan oleh ${interaction.user.tag}`);
      addAuditLog({ guildId: interaction.guildId, action: 'GRANT_BUYER', actorId: interaction.user.id, targetId: targetUser.id });
      await safeReply(interaction, {
        content: `Role <@&${buyerRoleId}> berhasil diberikan ke <@${targetUser.id}>.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
    } else {
      await member.roles.remove(buyerRoleId, `Dicabut oleh ${interaction.user.tag}`);
      addAuditLog({ guildId: interaction.guildId, action: 'REVOKE_BUYER', actorId: interaction.user.id, targetId: targetUser.id });
      await safeReply(interaction, {
        content: `Role <@&${buyerRoleId}> berhasil dicabut dari <@${targetUser.id}>.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
    }
  } catch {
    await safeReply(interaction, {
      content: 'Gagal mengubah role Pembeli. Pastikan posisi role bot lebih tinggi dari role Pembeli.',
      ephemeral: true,
    });
  }
}

// ==========================================
// 7. KIRIM PESAN SEBAGAI BOT KE CHANNEL (/say)
// ==========================================
async function handleSay(interaction) {
  const channel = interaction.options.getChannel('channel') || interaction.channel;
  const pesan = interaction.options.getString('pesan', true).trim();
  const judul = interaction.options.getString('judul')?.trim() || null;
  const warnaRaw = interaction.options.getString('warna')?.trim() || '#23896F';
  const color = /^#[0-9a-fA-F]{6}$/.test(warnaRaw) ? warnaRaw : '#23896F';

  if (judul) {
    const embed = new EmbedBuilder()
      .setColor(color)
      .setDescription(`## ${judul}\n${pesan}`)
      .setFooter({ text: 'DapCode • dapcode.pages.dev' })
      .setTimestamp();
    await channel.send({ embeds: [embed] });
  } else {
    await channel.send({ content: pesan });
  }

  addAuditLog({
    guildId: interaction.guildId,
    action: 'BOT_SAY',
    actorId: interaction.user.id,
    targetId: channel.id,
    details: pesan.slice(0, 100),
  });

  await safeReply(interaction, {
    content: `Pesan berhasil dikirim ke <#${channel.id}>!`,
    ephemeral: true,
  });
}

// ==========================================
// 8. JOIN-TO-CREATE VOICE ROOM (/setup-jtc)
// ==========================================
const tempVoiceChannels = new Set();

async function handleSetupJtc(interaction) {
  const aktif = interaction.options.getBoolean('aktif', true);
  await interaction.deferReply({ ephemeral: true });

  if (!aktif) {
    updateGuildSettings(interaction.guildId, { jtcEnabled: false });
    return safeReply(interaction, { content: 'Fitur Join-to-Create Voice Room dinonaktifkan.', ephemeral: true });
  }

  let triggerChannel = interaction.options.getChannel('channel');
  if (!triggerChannel) {
    triggerChannel = await interaction.guild.channels.create({
      name: '➕ Buat Room',
      type: ChannelType.GuildVoice,
    });
  }

  updateGuildSettings(interaction.guildId, {
    jtcEnabled: true,
    jtcChannelId: triggerChannel.id,
  });

  await safeReply(interaction, {
    content: `Join-to-Create Voice Room aktif di <#${triggerChannel.id}>! Member yang masuk channel itu akan otomatis dibuatkan voice room pribadi dan terhapus otomatis saat kosong.`,
    ephemeral: true,
  });
}

function registerVoiceListeners(client) {
  client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
    const guild = newState.guild || oldState.guild;
    if (!guild) return;

    // 1. Buat room baru saat member masuk ke channel pemicu
    const settings = getGuildSettings(guild.id);
    if (
      settings.jtcEnabled &&
      settings.jtcChannelId &&
      newState.channelId === settings.jtcChannelId &&
      newState.member &&
      !newState.member.user.bot
    ) {
      const parentId = newState.channel?.parentId || undefined;
      const displayName = newState.member.displayName.slice(0, 20);
      const room = await guild.channels
        .create({
          name: `🔊 Room ${displayName}`,
          type: ChannelType.GuildVoice,
          parent: parentId,
          permissionOverwrites: [
            {
              id: newState.member.id,
              allow: [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.MoveMembers, PermissionFlagsBits.Connect],
            },
          ],
        })
        .catch(() => null);

      if (room) {
        tempVoiceChannels.add(room.id);
        await newState.setChannel(room).catch(() => {});
      }
    }

    // 2. Hapus otomatis room sementara jika sudah kosong
    if (oldState.channelId && tempVoiceChannels.has(oldState.channelId)) {
      const oldCh = oldState.channel;
      if (oldCh && oldCh.members.size === 0) {
        tempVoiceChannels.delete(oldCh.id);
        await oldCh.delete('Join-to-Create room kosong').catch(() => {});
      }
    }
  });
}

module.exports = {
  handleFaqPanel,
  handleFaqSelect,
  handleRolePanel,
  handleSelfRoleButton,
  handleAnnounce,
  handleAnnounceModal,
  handleGiveawayCommand,
  handleGiveawayButton,
  startGiveawayScheduler,
  handleSetupCounter,
  updateServerCounters,
  handleSetupAutoRole,
  applyAutoRole,
  handleSay,
  handleSetupJtc,
  registerVoiceListeners,
  handleSettings,
  handleProdukLink,
  handleIdeaCommand,
  handleIdeaModal,
  handleBuyerRoleAction,
};
