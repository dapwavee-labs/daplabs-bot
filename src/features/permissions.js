const {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
} = require('discord.js');

const DEFAULT_RULES = [
  {
    type: 'readonly',
    keywords: [
      'welcome',
      'rules',
      'peraturan',
      'pengumuman',
      'announcement',
      'info',
      'changelog',
      'update',
      'harga',
      'pricelist',
      'faq',
      'belisc',
      'order-log',
      'testimoni',
    ],
  },
  {
    type: 'private',
    keywords: ['staff', 'admin', 'mod', 'log', 'audit', 'internal', 'owner', 'panel', 'private'],
  },
  {
    type: 'public',
    keywords: [
      'general',
      'umum',
      'chat',
      'obrolan',
      'diskusi',
      'lounge',
      'meme',
      'media',
      'bot',
      'command',
      'tanya',
      'support',
      'help',
    ],
  },
];

function classifyChannel(channelName, rules) {
  const normalized = channelName.toLowerCase();
  for (const rule of rules) {
    for (const kw of rule.keywords) {
      if (normalized.includes(kw)) {
        return { type: rule.type, matchedKeyword: kw };
      }
    }
  }
  return null;
}

function parseCustomRules(rawText) {
  const rules = [];
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const [left, right] = line.split('=').map((s) => s?.trim().toLowerCase());
    if (!left || !right) continue;
    if (!['readonly', 'private', 'public'].includes(right)) continue;
    const keywords = left
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (keywords.length > 0) {
      rules.push({ type: right, keywords });
    }
  }
  return rules;
}

async function applyPermissionPreset(guild, rules, { dryRun = false, staffRoleId = null } = {}) {
  const everyoneId = guild.roles.everyone.id;
  const channels = await guild.channels.fetch();
  const report = [];

  for (const [, channel] of channels) {
    if (!channel) continue;
    if (
      channel.type !== ChannelType.GuildText &&
      channel.type !== ChannelType.GuildAnnouncement
    ) {
      continue;
    }

    const match = classifyChannel(channel.name, rules);
    if (!match) continue;

    if (!dryRun) {
      if (match.type === 'readonly') {
        await channel.permissionOverwrites.edit(everyoneId, {
          ViewChannel: true,
          ReadMessageHistory: true,
          SendMessages: false,
          AddReactions: true,
        });
      } else if (match.type === 'private') {
        await channel.permissionOverwrites.edit(everyoneId, {
          ViewChannel: false,
        });
      } else if (match.type === 'public') {
        await channel.permissionOverwrites.edit(everyoneId, {
          ViewChannel: true,
          ReadMessageHistory: true,
          SendMessages: true,
        });
      }

      if (staffRoleId) {
        await channel.permissionOverwrites.edit(staffRoleId, {
          ViewChannel: true,
          SendMessages: true,
          ManageMessages: true,
          ReadMessageHistory: true,
        });
      }
    }

    report.push(`• <#${channel.id}> → **${match.type.toUpperCase()}** (cocok: \`${match.matchedKeyword}\`)`);
  }

  return report;
}

async function handleSetupPermissions(interaction) {
  const mode = interaction.options.getString('mode', true);
  const staffRole = interaction.options.getRole('staff_role');

  if (mode === 'custom') {
    const modal = new ModalBuilder()
      .setCustomId(`perm_modal:${staffRole ? staffRole.id : 'none'}`)
      .setTitle('Aturan Permission Channel');

    const input = new TextInputBuilder()
      .setCustomId('rules_text')
      .setLabel('Format: kata_kunci = readonly|private|public')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder(
        'pengumuman, rules, belisc = readonly\nstaff, admin, log = private\nchat, umum, diskusi = public'
      )
      .setValue(
        'pengumuman, rules, info, belisc = readonly\nstaff, admin, log = private\nchat, umum, diskusi = public'
      )
      .setRequired(true);

    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return interaction.showModal(modal);
  }

  const dryRun = mode === 'dry-run';
  await interaction.deferReply({ ephemeral: true });

  const botMember = await interaction.guild.members.fetchMe();
  if (!dryRun && !botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return interaction.editReply('Bot belum punya izin **Manage Channels** di server ini.');
  }

  const report = await applyPermissionPreset(interaction.guild, DEFAULT_RULES, {
    dryRun,
    staffRoleId: staffRole?.id || null,
  });

  const embed = new EmbedBuilder()
    .setColor(dryRun ? '#f59e0b' : '#22c55e')
    .setTitle(dryRun ? 'Preview Setup Permissions (Dry-Run)' : 'Setup Permissions Selesai')
    .setDescription(
      report.length > 0
        ? report.slice(0, 30).join('\n')
        : 'Tidak ada channel yang cocok dengan kata kunci bawaan. Coba pakai mode **Custom Teks**.'
    )
    .setFooter({
      text: dryRun
        ? 'Belum ada permission yang diubah. Jalankan mode Otomatis untuk menerapkan.'
        : `Total ${report.length} channel berhasil diatur.`,
    });

  await interaction.editReply({ embeds: [embed] });
}

async function handlePermissionModalSubmit(interaction) {
  if (!interaction.customId.startsWith('perm_modal:')) return false;

  const staffRoleId = interaction.customId.split(':')[1];
  const rawText = interaction.fields.getTextInputValue('rules_text');
  const rules = parseCustomRules(rawText);

  if (rules.length === 0) {
    await interaction.reply({
      content: 'Format aturan tidak valid. Contoh yang benar:\n`pengumuman, rules = readonly`\n`staff, log = private`\n`chat, umum = public`',
      ephemeral: true,
    });
    return true;
  }

  await interaction.deferReply({ ephemeral: true });
  const report = await applyPermissionPreset(interaction.guild, rules, {
    dryRun: false,
    staffRoleId: staffRoleId !== 'none' ? staffRoleId : null,
  });

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('Custom Setup Permissions Selesai')
    .setDescription(
      report.length > 0
        ? report.slice(0, 30).join('\n')
        : 'Tidak ada channel yang cocok dengan kata kunci yang kamu masukkan.'
    )
    .setFooter({ text: `Total ${report.length} channel berhasil diperbarui.` });

  await interaction.editReply({ embeds: [embed] });
  return true;
}

const ROLE_PRESETS = {
  admin: {
    label: 'Admin',
    permissions: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.ManageGuild,
      PermissionFlagsBits.ManageChannels,
      PermissionFlagsBits.ManageRoles,
      PermissionFlagsBits.KickMembers,
      PermissionFlagsBits.BanMembers,
      PermissionFlagsBits.ModerateMembers,
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.ManageThreads,
      PermissionFlagsBits.ViewAuditLog,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.AttachFiles,
      PermissionFlagsBits.AddReactions,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
      PermissionFlagsBits.MuteMembers,
      PermissionFlagsBits.MoveMembers,
    ],
  },
  moderator: {
    label: 'Moderator / Staff',
    permissions: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.KickMembers,
      PermissionFlagsBits.ModerateMembers,
      PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.ManageThreads,
      PermissionFlagsBits.ViewAuditLog,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.AttachFiles,
      PermissionFlagsBits.AddReactions,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
      PermissionFlagsBits.MuteMembers,
    ],
  },
  vip: {
    label: 'Customer / VIP',
    permissions: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.AttachFiles,
      PermissionFlagsBits.UseExternalEmojis,
      PermissionFlagsBits.AddReactions,
      PermissionFlagsBits.ChangeNickname,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
      PermissionFlagsBits.Stream,
    ],
  },
  member: {
    label: 'Member Biasa',
    permissions: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.AddReactions,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
    ],
  },
  readonly: {
    label: 'Read-Only',
    permissions: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.AddReactions,
    ],
  },
};

async function handleRolePermission(interaction) {
  const role = interaction.options.getRole('role', true);
  const presetKey = interaction.options.getString('preset', true);

  if (presetKey === 'check') {
    const perms = role.permissions.toArray();
    const embed = new EmbedBuilder()
      .setColor(role.hexColor !== '#000000' ? role.hexColor : '#38bdf8')
      .setTitle(`Permission Role: ${role.name}`)
      .setDescription(
        perms.length > 0
          ? perms.map((p) => `\`${p}\``).join(', ')
          : 'Role ini tidak memiliki permission aktif.'
      )
      .setFooter({ text: `Total ${perms.length} permission aktif` });

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }

  const botMember = await interaction.guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return interaction.reply({
      content: 'Bot belum punya izin **Manage Roles** di server ini.',
      ephemeral: true,
    });
  }

  if (role.position >= botMember.roles.highest.position) {
    return interaction.reply({
      content: `Role **${role.name}** posisinya lebih tinggi atau sejajar dengan role bot. Naikkan posisi role **DapLabs** di *Server Settings → Roles* dulu ya.`,
      ephemeral: true,
    });
  }

  const preset = ROLE_PRESETS[presetKey];
  await role.setPermissions(preset.permissions, `Diatur via /role-permission oleh ${interaction.user.tag}`);

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('Permission Role Berhasil Diperbarui')
    .addFields(
      { name: 'Role', value: `<@&${role.id}>`, inline: true },
      { name: 'Preset', value: preset.label, inline: true },
      { name: 'Jumlah Izin', value: `${preset.permissions.length} permission`, inline: true }
    );

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function handleChannelPermission(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const role = interaction.options.getRole('role', true);
  const akses = interaction.options.getString('akses', true);

  const botMember = await interaction.guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return interaction.reply({
      content: 'Bot belum punya izin **Manage Channels** di server ini.',
      ephemeral: true,
    });
  }

  const overwrites = {
    full: {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      ManageMessages: true,
      EmbedLinks: true,
      AttachFiles: true,
      Connect: true,
      Speak: true,
    },
    chat: {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      ManageMessages: null,
      Connect: true,
      Speak: true,
    },
    readonly: {
      ViewChannel: true,
      ReadMessageHistory: true,
      SendMessages: false,
      AddReactions: true,
      Connect: true,
      Speak: false,
    },
    hidden: {
      ViewChannel: false,
    },
  };

  await channel.permissionOverwrites.edit(role.id, overwrites[akses]);

  const labels = {
    full: 'Full Access',
    chat: 'Bisa Chat',
    readonly: 'Read-Only',
    hidden: 'Private / Sembunyikan',
  };

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('Permission Channel Berhasil Diatur')
    .addFields(
      { name: 'Channel', value: `<#${channel.id}>`, inline: true },
      { name: 'Role', value: `<@&${role.id}>`, inline: true },
      { name: 'Akses', value: labels[akses], inline: true }
    );

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function handleServerLockdown(interaction) {
  const aktif = interaction.options.getBoolean('aktif', true);
  await interaction.deferReply({ ephemeral: true });

  const botMember = await interaction.guild.members.fetchMe();
  if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
    return interaction.editReply('Bot belum punya izin **Manage Channels** di server ini.');
  }

  const everyoneId = interaction.guild.roles.everyone.id;
  const channels = await interaction.guild.channels.fetch();
  let count = 0;

  for (const [, channel] of channels) {
    if (!channel || channel.type !== ChannelType.GuildText) continue;
    const perms = channel.permissionsFor(everyoneId);
    if (!perms || !perms.has(PermissionFlagsBits.ViewChannel)) continue;

    await channel.permissionOverwrites.edit(everyoneId, {
      SendMessages: aktif ? false : null,
    });
    count += 1;
  }

  const embed = new EmbedBuilder()
    .setColor(aktif ? '#ef4444' : '#22c55e')
    .setTitle(aktif ? 'Server Lockdown AKTIF' : 'Server Lockdown DIBUKA')
    .setDescription(
      aktif
        ? `Akses kirim pesan \`@everyone\` dikunci di **${count}** channel teks publik.`
        : `Akses kirim pesan \`@everyone\` dibuka kembali di **${count}** channel teks publik.`
    );

  await interaction.editReply({ embeds: [embed] });
}

module.exports = {
  handleSetupPermissions,
  handlePermissionModalSubmit,
  handleRolePermission,
  handleChannelPermission,
  handleServerLockdown,
};
