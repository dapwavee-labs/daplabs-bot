const { EmbedBuilder, Events, PermissionFlagsBits } = require('discord.js');
const {
  getGuildSettings,
  updateGuildSettings,
  addWarning,
  listUserWarnings,
  addAuditLog,
} = require('../../dapcodeStore');
const { safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');

const INVITE_REGEX = /(discord\.gg\/|discord\.com\/invite\/|discordapp\.com\/invite\/)/i;
const LINK_REGEX = /https?:\/\/[^\s]+/i;

async function logToModLogs(guild, embed) {
  const settings = getGuildSettings(guild.id);
  const targetId = settings.staffChannelId || settings.modLogChannelId;
  if (!targetId) return;
  const ch = await guild.channels.fetch(targetId).catch(() => null);
  if (ch?.isTextBased()) await ch.send({ embeds: [embed] }).catch(() => {});
}

// === 1. MODERATION COMMANDS ===
async function handleClear(interaction) {
  const amount = interaction.options.getInteger('jumlah', true);
  await interaction.deferReply({ ephemeral: true });

  const deleted = await interaction.channel.bulkDelete(amount, true).catch(() => null);
  if (!deleted) {
    return safeReply(interaction, {
      content: 'Gagal menghapus pesan. Pastikan bot punya izin **Manage Messages** (pesan >14 hari tidak bisa dihapus massal oleh Discord).',
      ephemeral: true,
    });
  }

  addAuditLog({
    guildId: interaction.guildId,
    action: 'MOD_CLEAR',
    actorId: interaction.user.id,
    targetId: interaction.channelId,
    details: `${deleted.size} pesan dihapus`,
  });

  await safeReply(interaction, {
    content: `🧹 Berhasil menghapus **${deleted.size}** pesan di <#${interaction.channelId}>.`,
    ephemeral: true,
  });
}

async function handleWarn(interaction) {
  const target = interaction.options.getUser('user', true);
  const reason = interaction.options.getString('alasan', true).trim();

  const warn = addWarning({
    guildId: interaction.guildId,
    userId: target.id,
    moderatorId: interaction.user.id,
    reason,
  });

  const total = listUserWarnings(interaction.guildId, target.id).length;
  addAuditLog({
    guildId: interaction.guildId,
    action: 'MOD_WARN',
    actorId: interaction.user.id,
    targetId: target.id,
    details: `${warn.id} — ${reason}`,
  });

  const embed = new EmbedBuilder()
    .setColor('#E5484D')
    .setAuthor({ name: target.tag, iconURL: target.displayAvatarURL({ size: 128 }) })
    .setDescription(`## Member Diberi Peringatan (${warn.id})`)
    .setThumbnail(target.displayAvatarURL({ size: 256 }))
    .addFields(
      { name: 'Member', value: `<@${target.id}>`, inline: true },
      { name: 'Moderator', value: `<@${interaction.user.id}>`, inline: true },
      { name: 'Total Warning', value: `${total}x`, inline: true },
      { name: 'Alasan', value: reason }
    )
    .setFooter({ text: 'DapCode • dapcode.pages.dev' })
    .setTimestamp();

  await logToModLogs(interaction.guild, embed);
  await target
    .send(`⚠️ Kamu mendapat peringatan di **${interaction.guild.name}**.\nAlasan: ${reason} (Total: ${total}x)`)
    .catch(() => {});

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function handleWarnings(interaction) {
  const target = interaction.options.getUser('user') || interaction.user;
  const list = listUserWarnings(interaction.guildId, target.id);

  if (list.length === 0) {
    return safeReply(interaction, {
      content: `<@${target.id}> tidak memiliki catatan peringatan.`,
      ephemeral: true,
    });
  }

  const lines = list.slice(0, 15).map((w) => {
    const ts = Math.floor(new Date(w.createdAt).getTime() / 1000);
    return `• \`${w.id}\` — ${w.reason} *(oleh <@${w.moderatorId}>, <t:${ts}:d>)*`;
  });

  const embed = new EmbedBuilder()
    .setColor('#E5484D')
    .setAuthor({ name: target.tag, iconURL: target.displayAvatarURL({ size: 128 }) })
    .setDescription(`## Daftar Warning (${list.length})\n${lines.join('\n')}`)
    .setFooter({ text: 'DapCode • dapcode.pages.dev' })
    .setTimestamp();

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function handleTimeout(interaction) {
  const target = interaction.options.getUser('user', true);
  const minutes = interaction.options.getInteger('durasi_menit', true);
  const reason = interaction.options.getString('alasan') || 'Melanggar aturan server';

  const member = await interaction.guild.members.fetch(target.id).catch(() => null);
  if (!member || !member.moderatable) {
    return safeReply(interaction, { content: 'Tidak bisa melakukan timeout pada member tersebut (cek hierarki role bot).', ephemeral: true });
  }

  await member.timeout(minutes * 60 * 1000, reason);
  addAuditLog({ guildId: interaction.guildId, action: 'MOD_TIMEOUT', actorId: interaction.user.id, targetId: target.id, details: `${minutes}m — ${reason}` });

  await safeReply(interaction, {
    content: `🔇 <@${target.id}> di-timeout selama **${minutes} menit**. Alasan: ${reason}`,
    ephemeral: true,
  });
}

async function handleKick(interaction) {
  const target = interaction.options.getUser('user', true);
  const reason = interaction.options.getString('alasan') || 'Melanggar aturan server';

  const member = await interaction.guild.members.fetch(target.id).catch(() => null);
  if (!member || !member.kickable) {
    return safeReply(interaction, { content: 'Tidak bisa kick member tersebut (cek hierarki role bot).', ephemeral: true });
  }

  await member.kick(reason);
  addAuditLog({ guildId: interaction.guildId, action: 'MOD_KICK', actorId: interaction.user.id, targetId: target.id, details: reason });

  await safeReply(interaction, { content: `👢 **${target.tag}** telah di-kick. Alasan: ${reason}`, ephemeral: true });
}

async function handleBan(interaction) {
  const target = interaction.options.getUser('user', true);
  const reason = interaction.options.getString('alasan') || 'Melanggar aturan server';
  const hapusPesan = interaction.options.getBoolean('hapus_pesan');

  const member = await interaction.guild.members.fetch(target.id).catch(() => null);
  if (member && !member.bannable) {
    return safeReply(interaction, { content: 'Tidak bisa ban member tersebut (cek hierarki role bot).', ephemeral: true });
  }

  await interaction.guild.members.ban(target.id, {
    reason,
    deleteMessageSeconds: hapusPesan !== false ? 604800 : 0, // 7 hari
  });
  addAuditLog({ guildId: interaction.guildId, action: 'MOD_BAN', actorId: interaction.user.id, targetId: target.id, details: reason });

  await safeReply(interaction, {
    content: `🔨 **${target.tag}** telah di-ban${hapusPesan !== false ? ' & semua pesan 7 hari terakhirnya dihapus' : ''}. Alasan: ${reason}`,
    ephemeral: true,
  });
}

// === 2. SETUP AUTOMOD ===
async function handleSetupAutoMod(interaction) {
  const antiInvite = interaction.options.getBoolean('anti_invite');
  const antiLink = interaction.options.getBoolean('anti_link');
  const antiSpamMention = interaction.options.getBoolean('anti_spam_mention');

  const patch = {};
  if (antiInvite !== null) patch.automodAntiInvite = antiInvite;
  if (antiLink !== null) patch.automodAntiLink = antiLink;
  if (antiSpamMention !== null) patch.automodAntiMention = antiSpamMention;

  const updated = updateGuildSettings(interaction.guildId, patch);
  const embed = new EmbedBuilder()
    .setColor('#23896F')
    .setDescription('## Pengaturan Auto-Mod')
    .addFields(
      { name: 'Anti-Invite Discord', value: updated.automodAntiInvite ? 'Aktif' : 'Nonaktif', inline: true },
      { name: 'Anti-Link Umum', value: updated.automodAntiLink ? 'Aktif' : 'Nonaktif', inline: true },
      { name: 'Anti-Spam Mention (5+)', value: updated.automodAntiMention ? 'Aktif' : 'Nonaktif', inline: true }
    )
    .setFooter({ text: 'DapCode • dapcode.pages.dev' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

// === 3. ANTI-SCAM HONEYPOT CHANNEL (/setup-honeypot) ===
async function handleSetupHoneypot(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const aktif = interaction.options.getBoolean('aktif');
  const enabled = aktif !== null ? aktif : true;
  const current = getGuildSettings(interaction.guildId);

  let honeypotMessageId = current.honeypotMessageId || null;

  if (enabled) {
    const warnEmbed = new EmbedBuilder()
      .setColor('#E5484D')
      .setDescription(
        [
          '## Jangan Kirim Pesan di Sini',
          'Channel ini adalah **jebakan anti-spam (honeypot)**.',
          '',
          'Akun yang mengirim pesan di sini dianggap bot spam atau akun yang dibajak, lalu **otomatis di-ban dari server** dan **seluruh pesannya dihapus**.',
          '',
          'Jika akunmu terkena karena dibajak, segera ganti kata sandi & aktifkan 2FA sebelum menghubungi staf **DapCode**.',
        ].join('\n')
      )
      .setFooter({ text: 'DapCode • dapcode.pages.dev' });

    let existingMsg = null;
    if (current.honeypotChannelId === channel.id && current.honeypotMessageId) {
      existingMsg = await channel.messages.fetch(current.honeypotMessageId).catch(() => null);
    }

    if (existingMsg) {
      await existingMsg.edit({ embeds: [warnEmbed] }).catch(() => {});
    } else {
      const sent = await channel.send({ embeds: [warnEmbed] }).catch(() => null);
      if (sent) honeypotMessageId = sent.id;
    }
  }

  updateGuildSettings(interaction.guildId, {
    honeypotChannelId: channel.id,
    honeypotEnabled: enabled,
    honeypotMessageId,
  });

  addAuditLog({
    guildId: interaction.guildId,
    action: 'SETUP_HONEYPOT',
    actorId: interaction.user.id,
    targetId: channel.id,
    details: `enabled=${enabled}`,
  });

  await safeReply(interaction, {
    content: enabled
      ? `✅ **Anti-Scam Honeypot** aktif di <#${channel.id}>! Siapa pun (non-admin) yang chat di sana akan langsung di-ban & semua pesannya di seluruh server dihapus.`
      : `Honeypot di <#${channel.id}> dinonaktifkan.`,
    ephemeral: true,
  });
}

// === MESSAGE LISTENER UNTUK HONEYPOT & AUTOMOD ===
function registerModerationListeners(client) {
  client.on(Events.MessageCreate, async (message) => {
    if (!message.guild || message.author.bot) return;

    const member = message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
    if (isStaffOrAdmin(member)) return; // Admin/staff selalu aman

    const settings = getGuildSettings(message.guild.id);

    // 1. CEK HONEYPOT ANTI-SCAM TERLEBIH DAHULU
    if (settings.honeypotEnabled && settings.honeypotChannelId === message.channelId) {
      const pfp = message.author.displayAvatarURL({ extension: 'png', size: 256 });
      const contentPreview = message.content ? message.content.slice(0, 500) : '*[Lampiran / teks tidak ter-cache]*';

      // Hapus pesan pemicu & langsung BAN + hapus semua pesan 7 hari terakhir di seluruh channel!
      await message.delete().catch(() => {});

      const botMember = await message.guild.members.fetchMe();
      let banStatus = 'Berhasil di-BAN & semua pesan 7 hari terakhir dihapus';

      if (botMember.permissions.has(PermissionFlagsBits.BanMembers) && (!member || member.bannable)) {
        await message.guild.members
          .ban(message.author.id, {
            reason: `Auto-Ban: Mengirim pesan di channel Anti-Scam Honeypot (#${message.channel.name})`,
            deleteMessageSeconds: 604800, // 7 hari penuh di semua channel
          })
          .catch((err) => {
            banStatus = `Gagal ban (${err.message})`;
          });
      } else {
        banStatus = 'Bot tidak punya izin Ban Members atau hierarki role lebih rendah';
      }

      addAuditLog({
        guildId: message.guild.id,
        action: 'HONEYPOT_AUTOBAN',
        actorId: client.user.id,
        targetId: message.author.id,
        details: banStatus,
      });

      const logEmbed = new EmbedBuilder()
        .setColor('#E5484D')
        .setAuthor({ name: message.author.tag, iconURL: pfp })
        .setDescription('## Anti-Scam Honeypot — Auto-Ban')
        .setThumbnail(pfp)
        .addFields(
          { name: 'Pelaku', value: `<@${message.author.id}> (\`${message.author.id}\`)`, inline: true },
          { name: 'Channel Jebakan', value: `<#${message.channelId}>`, inline: true },
          { name: 'Tindakan', value: banStatus, inline: false },
          { name: 'Isi Pesan', value: contentPreview, inline: false }
        )
        .setFooter({ text: 'DapCode • dapcode.pages.dev' })
        .setTimestamp();

      await logToModLogs(message.guild, logEmbed);
      return;
    }

    // 2. CEK AUTOMOD (Anti-Invite, Anti-Link, Anti-Spam Mention)
    let violation = null;
    if (settings.automodAntiInvite && message.content && INVITE_REGEX.test(message.content)) {
      violation = 'Mengirim link invite Discord lain';
    } else if (settings.automodAntiLink && message.content && LINK_REGEX.test(message.content)) {
      violation = 'Mengirim link eksternal yang dilarang';
    } else if (settings.automodAntiMention && message.mentions.users.size >= 5) {
      violation = `Spam mention (${message.mentions.users.size} pengguna)`;
    }

    if (violation) {
      await message.delete().catch(() => {});
      const warnMsg = await message.channel
        .send(`⚠️ <@${message.author.id}>, pesan kamu dihapus otomatis oleh Auto-Mod (**${violation}**).`)
        .catch(() => null);
      if (warnMsg) setTimeout(() => warnMsg.delete().catch(() => {}), 6000);

      const pfp = message.author.displayAvatarURL({ extension: 'png', size: 256 });
      const logEmbed = new EmbedBuilder()
        .setColor('#FFC857')
        .setAuthor({ name: message.author.tag, iconURL: pfp })
        .setDescription('## Auto-Mod Menghapus Pesan')
        .setThumbnail(pfp)
        .addFields(
          { name: 'Member', value: `<@${message.author.id}>`, inline: true },
          { name: 'Channel', value: `<#${message.channelId}>`, inline: true },
          { name: 'Pelanggaran', value: violation }
        )
        .setFooter({ text: 'DapCode • dapcode.pages.dev' })
        .setTimestamp();
      await logToModLogs(message.guild, logEmbed);
    }
  });
}

module.exports = {
  logToModLogs,
  handleClear,
  handleWarn,
  handleWarnings,
  handleTimeout,
  handleKick,
  handleBan,
  handleSetupAutoMod,
  handleSetupHoneypot,
  registerModerationListeners,
};
