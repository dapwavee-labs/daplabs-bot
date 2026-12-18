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

module.exports = {
  handleSetupPermissions,
  handlePermissionModalSubmit,
};
