const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
} = require('discord.js');
const {
  getGuildSettings,
  updateGuildSettings,
  addUserXp,
  getUserRank,
  getLevelLeaderboard,
  createPoll,
  votePoll,
  setSticky,
  getSticky,
} = require('../../dapcodeStore');
const { safeReply } = require('../../utils/rateLimiter');

const xpCooldowns = new Map();
const stickyCooldowns = new Map();

// === 1. INTERACTIVE POLL (/poll) ===
function buildPollEmbed(poll) {
  const totalVotes = poll.options.reduce((sum, o) => sum + o.votes.length, 0);
  const lines = poll.options.map((opt, i) => {
    const count = opt.votes.length;
    const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
    const filled = Math.round(pct / 10);
    const bar = '🟩'.repeat(filled) + '⬛'.repeat(10 - filled);
    return `**${i + 1}. ${opt.label}**\n${bar} **${pct}%** (${count} suara)`;
  });

  return new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle(`📊 ${poll.question}`)
    .setDescription(lines.join('\n\n'))
    .setFooter({ text: `Total ${totalVotes} suara • ID: ${poll.id} • DapCode Assistant` })
    .setTimestamp();
}

function buildPollButtons(poll) {
  return [
    new ActionRowBuilder().addComponents(
      poll.options.map((opt, i) =>
        new ButtonBuilder()
          .setCustomId(`poll_vote:${poll.id}:${i}`)
          .setLabel(`${i + 1}. ${opt.label.slice(0, 60)}`)
          .setStyle(ButtonStyle.Secondary)
      )
    ),
  ];
}

async function handlePoll(interaction) {
  const question = interaction.options.getString('pertanyaan', true).trim();
  const options = [
    interaction.options.getString('opsi1', true).trim(),
    interaction.options.getString('opsi2', true).trim(),
    interaction.options.getString('opsi3')?.trim(),
    interaction.options.getString('opsi4')?.trim(),
  ].filter(Boolean);

  const poll = createPoll({
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    messageId: 'pending',
    question,
    options,
    createdBy: interaction.user.id,
  });

  await safeReply(interaction, {
    embeds: [buildPollEmbed(poll)],
    components: buildPollButtons(poll),
  });
}

async function handlePollButton(interaction) {
  if (!interaction.customId.startsWith('poll_vote:')) return false;
  const [, pollId, idxStr] = interaction.customId.split(':');
  const updated = votePoll(pollId, Number(idxStr), interaction.user.id);
  if (!updated) {
    await safeReply(interaction, { content: 'Polling tidak ditemukan.', ephemeral: true });
    return true;
  }

  await interaction.update({
    embeds: [buildPollEmbed(updated)],
    components: buildPollButtons(updated),
  });
  return true;
}

// === 2. LEVELING & RANK (/rank, /leaderboard-level) ===
async function handleRank(interaction) {
  const target = interaction.options.getUser('user') || interaction.user;
  const data = getUserRank(interaction.guildId, target.id);
  const pct = Math.min(100, Math.round((data.xp / data.nextXp) * 100));
  const filled = Math.round(pct / 10);
  const bar = '🟩'.repeat(filled) + '⬛'.repeat(10 - filled);

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setAuthor({ name: target.tag, iconURL: target.displayAvatarURL({ size: 128 }) })
    .setTitle(`⭐ Level & Rank`)
    .setThumbnail(target.displayAvatarURL({ size: 256 }))
    .addFields(
      { name: 'Rank', value: `#${data.rank}`, inline: true },
      { name: 'Level', value: `${data.level}`, inline: true },
      { name: 'Total Pesan', value: `${data.messages}`, inline: true },
      { name: `Progress XP (${data.xp} / ${data.nextXp})`, value: `${bar} **${pct}%**` }
    )
    .setFooter({ text: 'DapCode Assistant • Activity Leveling' });

  await safeReply(interaction, { embeds: [embed] });
}

async function handleLevelLeaderboard(interaction) {
  const list = getLevelLeaderboard(interaction.guildId, 10);
  if (list.length === 0) {
    return safeReply(interaction, { content: 'Belum ada data XP member di server ini.', ephemeral: true });
  }

  const medals = ['🥇', '🥈', '🥉'];
  const lines = list.map((u, i) => {
    const rank = medals[i] || `**#${i + 1}**`;
    return `${rank} <@${u.userId}> — **Level ${u.level}** (${u.xp} XP · ${u.messages} pesan)`;
  });

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('🏆 Leaderboard Member Teraktif')
    .setDescription(lines.join('\n'))
    .setFooter({ text: 'DapCode Assistant • Activity Leveling' })
    .setTimestamp();

  await safeReply(interaction, { embeds: [embed] });
}

const DEFAULT_LEVEL_TIERS = [
  { level: 5, name: 'Level 5 • Active', color: '#94a3b8' },
  { level: 10, name: 'Level 10 • Regular', color: '#38bdf8' },
  { level: 20, name: 'Level 20 • Veteran', color: '#22c55e' },
  { level: 35, name: 'Level 35 • Elite', color: '#a855f7' },
  { level: 50, name: 'Level 50 • Legend', color: '#f59e0b' },
];

async function handleSetupLevelRoles(interaction) {
  await interaction.deferReply({ ephemeral: true });
  const guild = interaction.guild;
  const existingRoles = await guild.roles.fetch();
  const levelRoles = {};
  const lines = [];

  for (const tier of DEFAULT_LEVEL_TIERS) {
    let role = existingRoles.find((r) => r.name.toLowerCase() === tier.name.toLowerCase());
    if (!role) {
      role = await guild.roles.create({
        name: tier.name,
        color: tier.color,
        reason: 'Auto-create Level Roles via /setup-level-roles',
      });
    }
    levelRoles[String(tier.level)] = role.id;
    lines.push(`• **Level ${tier.level}** → <@&${role.id}>`);
  }

  updateGuildSettings(guild.id, { levelRoles });

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('🏅 Level Roles Berhasil Dibuat & Dihubungkan')
    .setDescription(lines.join('\n'))
    .setFooter({ text: 'Member yang mencapai level tersebut akan otomatis menerima rolenya.' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

// === 3. STICKY MESSAGE (/sticky) ===
async function handleSticky(interaction) {
  const sub = interaction.options.getSubcommand(true);

  if (sub === 'remove') {
    const existing = getSticky(interaction.channelId);
    if (existing?.lastMessageId) {
      const oldMsg = await interaction.channel.messages.fetch(existing.lastMessageId).catch(() => null);
      if (oldMsg) await oldMsg.delete().catch(() => {});
    }
    setSticky(interaction.channelId, null);
    return safeReply(interaction, { content: '✅ Sticky message di channel ini telah dihapus.', ephemeral: true });
  }

  if (sub === 'set') {
    const pesan = interaction.options.getString('pesan', true).trim();
    const existing = getSticky(interaction.channelId);
    if (existing?.lastMessageId) {
      const oldMsg = await interaction.channel.messages.fetch(existing.lastMessageId).catch(() => null);
      if (oldMsg) await oldMsg.delete().catch(() => {});
    }

    const embed = new EmbedBuilder()
      .setColor('#38bdf8')
      .setDescription(`📌 ${pesan}`)
      .setFooter({ text: 'Sticky Message • DapCode Assistant' });

    const sent = await interaction.channel.send({ embeds: [embed] });
    setSticky(interaction.channelId, {
      guildId: interaction.guildId,
      content: pesan,
      lastMessageId: sent.id,
    });

    return safeReply(interaction, { content: '✅ Sticky message berhasil dipasang di channel ini!', ephemeral: true });
  }
}

function registerEngagementListeners(client) {
  client.on(Events.MessageCreate, async (message) => {
    if (!message.guild || message.author.bot) return;

    // 1. XP Leveling (cooldown 45 detik per user) + Embed Notif Naik Level + Auto Level Role
    const xpKey = `${message.guild.id}:${message.author.id}`;
    const now = Date.now();
    if ((xpCooldowns.get(xpKey) || 0) <= now) {
      xpCooldowns.set(xpKey, now + 45000);
      const gain = 10 + Math.floor(Math.random() * 11); // 10–20 XP
      const res = addUserXp(message.guild.id, message.author.id, gain);

      if (res.leveledUp) {
        const settings = getGuildSettings(message.guild.id);
        const levelRoles = settings.levelRoles || {};
        let unlockedRoleId = null;

        // Cek apakah ada role level yang terbuka
        const member = message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
        if (member) {
          for (const [lvlStr, roleId] of Object.entries(levelRoles)) {
            if (res.level >= Number(lvlStr) && !member.roles.cache.has(roleId)) {
              const ok = await member.roles.add(roleId, `Mencapai Level ${res.level}`).then(() => true).catch(() => false);
              if (ok && res.level === Number(lvlStr)) unlockedRoleId = roleId;
            }
          }
        }

        const pfp = message.author.displayAvatarURL({ extension: 'png', size: 256 });
        const lvlEmbed = new EmbedBuilder()
          .setColor('#22c55e')
          .setAuthor({ name: message.author.tag, iconURL: pfp })
          .setTitle('🎉 Level Up!')
          .setDescription(
            `Selamat <@${message.author.id}>! Kamu baru saja naik ke **Level ${res.level}**!${unlockedRoleId ? `\n\n🏅 Role baru terbuka: <@&${unlockedRoleId}>` : ''}`
          )
          .setThumbnail(pfp)
          .setFooter({ text: 'DapCode Assistant • Activity Leveling' })
          .setTimestamp();

        await message.channel.send({ embeds: [lvlEmbed] }).catch(() => {});
      }
    }

    // 2. Sticky Message auto-repost (cooldown 8 detik per channel agar tidak spam)
    const sticky = getSticky(message.channelId);
    if (sticky && (stickyCooldowns.get(message.channelId) || 0) <= now) {
      stickyCooldowns.set(message.channelId, now + 8000);
      if (sticky.lastMessageId) {
        const oldMsg = await message.channel.messages.fetch(sticky.lastMessageId).catch(() => null);
        if (oldMsg) await oldMsg.delete().catch(() => {});
      }
      const embed = new EmbedBuilder()
        .setColor('#38bdf8')
        .setDescription(`📌 ${sticky.content}`)
        .setFooter({ text: 'Sticky Message • DapCode Assistant' });
      const sent = await message.channel.send({ embeds: [embed] }).catch(() => null);
      if (sent) {
        setSticky(message.channelId, { ...sticky, lastMessageId: sent.id });
      }
    }
  });
}

module.exports = {
  handlePoll,
  handlePollButton,
  handleRank,
  handleLevelLeaderboard,
  handleSetupLevelRoles,
  handleSticky,
  registerEngagementListeners,
};
