const { EmbedBuilder, Events } = require('discord.js');
const { getGuildSettings, updateGuildSettings } = require('../../dapcodeStore');
const { safeReply } = require('../../utils/rateLimiter');

async function sendModLog(guild, embed) {
  if (!guild) return false;
  const settings = getGuildSettings(guild.id);
  if (!settings.modLogChannelId || settings.modLogEnabled === false) return false;

  const ch = await guild.channels.fetch(settings.modLogChannelId).catch(() => null);
  if (!ch || !ch.isTextBased()) return false;

  await ch.send({ embeds: [embed] }).catch(() => {});
  return true;
}

function userAvatar(user) {
  return user?.displayAvatarURL({ extension: 'png', size: 256 }) || undefined;
}

async function handleSetupModLogs(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const aktif = interaction.options.getBoolean('aktif');
  const enabled = aktif !== null ? aktif : true;

  updateGuildSettings(interaction.guildId, {
    modLogChannelId: channel.id,
    modLogEnabled: enabled,
  });

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle('📋 Mod Logs Berhasil Diatur')
    .addFields(
      { name: 'Channel Log', value: `<#${channel.id}>`, inline: true },
      { name: 'Status', value: enabled ? 'Aktif' : 'Nonaktif', inline: true },
      {
        name: 'Aktivitas yang Dicatat',
        value: '• Member Join & Leave\n• Perubahan Role & Nickname\n• Ban & Unban\n• Pesan Dihapus & Diedit\n• Channel Dibuat & Dihapus',
      }
    )
    .setFooter({ text: 'Gunakan /test-modlogs untuk melihat contoh tampilan log.' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function handleTestModLogs(interaction) {
  const settings = getGuildSettings(interaction.guildId);
  if (!settings.modLogChannelId) {
    return safeReply(interaction, {
      content: 'Channel Mod Logs belum diatur. Jalankan `/setup-modlogs` dulu ya.',
      ephemeral: true,
    });
  }

  const pfp = userAvatar(interaction.user);
  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setAuthor({ name: `${interaction.user.tag} • Test Mod Log`, iconURL: pfp })
    .setTitle('📋 Mod Logs Aktif')
    .setDescription(`Semua aktivitas server akan tercatat rapi di <#${settings.modLogChannelId}> lengkap dengan foto profil (PFP) pengguna.`)
    .setThumbnail(pfp)
    .addFields(
      { name: 'Diaktifkan Oleh', value: `<@${interaction.user.id}>`, inline: true },
      { name: 'User ID', value: `\`${interaction.user.id}\``, inline: true }
    )
    .setFooter({ text: 'DapCode Assistant • Mod Logs' })
    .setTimestamp();

  await sendModLog(interaction.guild, embed);
  await safeReply(interaction, {
    content: `✅ Contoh Mod Log berhasil dikirim ke <#${settings.modLogChannelId}>!`,
    ephemeral: true,
  });
}

function registerModLogListeners(client) {
  // 1. Member Join
  client.on(Events.GuildMemberAdd, async (member) => {
    const pfp = userAvatar(member.user);
    const createdTs = Math.floor(member.user.createdTimestamp / 1000);
    const embed = new EmbedBuilder()
      .setColor('#22c55e')
      .setAuthor({ name: member.user.tag, iconURL: pfp })
      .setTitle('👋 Member Bergabung')
      .setDescription(`<@${member.id}> bergabung ke server.`)
      .setThumbnail(pfp)
      .addFields(
        { name: 'User ID', value: `\`${member.id}\``, inline: true },
        { name: 'Akun Dibuat', value: `<t:${createdTs}:R>`, inline: true },
        { name: 'Total Member', value: `${member.guild.memberCount}`, inline: true }
      )
      .setFooter({ text: 'DapCode Assistant • Mod Logs' })
      .setTimestamp();

    await sendModLog(member.guild, embed);
  });

  // 2. Member Leave
  client.on(Events.GuildMemberRemove, async (member) => {
    const user = member.user;
    const pfp = userAvatar(user);
    const roles = member.roles?.cache
      ? member.roles.cache.filter((r) => r.id !== member.guild.id).map((r) => `<@&${r.id}>`).slice(0, 10)
      : [];

    const embed = new EmbedBuilder()
      .setColor('#ef4444')
      .setAuthor({ name: user?.tag || 'Member', iconURL: pfp })
      .setTitle('🚪 Member Keluar')
      .setDescription(`<@${member.id}> meninggalkan server.`)
      .setThumbnail(pfp)
      .addFields(
        { name: 'User ID', value: `\`${member.id}\``, inline: true },
        { name: 'Total Member', value: `${member.guild.memberCount}`, inline: true },
        { name: 'Roles Sebelumnya', value: roles.length > 0 ? roles.join(', ') : 'Tidak ada' }
      )
      .setFooter({ text: 'DapCode Assistant • Mod Logs' })
      .setTimestamp();

    await sendModLog(member.guild, embed);
  });

  // 3. Member Update (Nickname & Roles)
  client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
    const pfp = userAvatar(newMember.user);

    // Nickname berubah
    if (oldMember.nickname !== newMember.nickname) {
      const embed = new EmbedBuilder()
        .setColor('#38bdf8')
        .setAuthor({ name: newMember.user.tag, iconURL: pfp })
        .setTitle('🏷️ Nickname Diubah')
        .setThumbnail(pfp)
        .addFields(
          { name: 'Member', value: `<@${newMember.id}>`, inline: true },
          { name: 'Sebelum', value: oldMember.nickname || newMember.user.username, inline: true },
          { name: 'Sesudah', value: newMember.nickname || newMember.user.username, inline: true }
        )
        .setFooter({ text: 'DapCode Assistant • Mod Logs' })
        .setTimestamp();
      await sendModLog(newMember.guild, embed);
    }

    // Role ditambah / dihapus
    const addedRoles = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
    const removedRoles = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));

    if (addedRoles.size > 0 || removedRoles.size > 0) {
      const fields = [{ name: 'Member', value: `<@${newMember.id}> (\`${newMember.id}\`)`, inline: false }];
      if (addedRoles.size > 0) {
        fields.push({ name: '➕ Role Ditambahkan', value: addedRoles.map((r) => `<@&${r.id}>`).join(', '), inline: true });
      }
      if (removedRoles.size > 0) {
        fields.push({ name: '➖ Role Dihapus', value: removedRoles.map((r) => `<@&${r.id}>`).join(', '), inline: true });
      }

      const embed = new EmbedBuilder()
        .setColor('#a855f7')
        .setAuthor({ name: newMember.user.tag, iconURL: pfp })
        .setTitle('🛡️ Perubahan Role Member')
        .setThumbnail(pfp)
        .addFields(fields)
        .setFooter({ text: 'DapCode Assistant • Mod Logs' })
        .setTimestamp();
      await sendModLog(newMember.guild, embed);
    }
  });

  // 4. Ban & Unban
  client.on(Events.GuildBanAdd, async (ban) => {
    const pfp = userAvatar(ban.user);
    const embed = new EmbedBuilder()
      .setColor('#dc2626')
      .setAuthor({ name: ban.user.tag, iconURL: pfp })
      .setTitle('🔨 Member Di-Ban')
      .setThumbnail(pfp)
      .addFields(
        { name: 'User', value: `<@${ban.user.id}> (\`${ban.user.id}\`)`, inline: true },
        { name: 'Alasan', value: ban.reason || 'Tidak dicantumkan', inline: true }
      )
      .setFooter({ text: 'DapCode Assistant • Mod Logs' })
      .setTimestamp();
    await sendModLog(ban.guild, embed);
  });

  client.on(Events.GuildBanRemove, async (ban) => {
    const pfp = userAvatar(ban.user);
    const embed = new EmbedBuilder()
      .setColor('#22c55e')
      .setAuthor({ name: ban.user.tag, iconURL: pfp })
      .setTitle('🔓 Member Di-Unban')
      .setThumbnail(pfp)
      .addFields({ name: 'User', value: `<@${ban.user.id}> (\`${ban.user.id}\`)` })
      .setFooter({ text: 'DapCode Assistant • Mod Logs' })
      .setTimestamp();
    await sendModLog(ban.guild, embed);
  });

  // 5. Message Deleted
  client.on(Events.MessageDelete, async (message) => {
    if (!message.guild || message.author?.bot) return;
    const pfp = userAvatar(message.author);
    const embed = new EmbedBuilder()
      .setColor('#f59e0b')
      .setAuthor({ name: message.author?.tag || 'Pengguna', iconURL: pfp })
      .setTitle('🗑️ Pesan Dihapus')
      .setThumbnail(pfp)
      .addFields(
        { name: 'Pengirim', value: message.author ? `<@${message.author.id}>` : 'Tidak diketahui', inline: true },
        { name: 'Channel', value: `<#${message.channelId}>`, inline: true },
        { name: 'Isi Pesan', value: message.content ? message.content.slice(0, 1000) : '*[Lampiran / tidak ter-cache]*' }
      )
      .setFooter({ text: 'DapCode Assistant • Mod Logs' })
      .setTimestamp();
    await sendModLog(message.guild, embed);
  });

  // 6. Message Edited
  client.on(Events.MessageUpdate, async (oldMsg, newMsg) => {
    if (!newMsg.guild || newMsg.author?.bot) return;
    if (!oldMsg.content && !newMsg.content) return;
    if (oldMsg.content === newMsg.content) return;

    const pfp = userAvatar(newMsg.author);
    const embed = new EmbedBuilder()
      .setColor('#38bdf8')
      .setAuthor({ name: newMsg.author.tag, iconURL: pfp })
      .setTitle('✏️ Pesan Diedit')
      .setThumbnail(pfp)
      .addFields(
        { name: 'Pengirim', value: `<@${newMsg.author.id}>`, inline: true },
        { name: 'Channel', value: `<#${newMsg.channelId}>`, inline: true },
        { name: 'Sebelum', value: (oldMsg.content || '*[Kosong]*').slice(0, 500) },
        { name: 'Sesudah', value: (newMsg.content || '*[Kosong]*').slice(0, 500) }
      )
      .setFooter({ text: 'DapCode Assistant • Mod Logs' })
      .setTimestamp();
    await sendModLog(newMsg.guild, embed);
  });

  // 7. Channel Created & Deleted
  client.on(Events.ChannelCreate, async (channel) => {
    if (!channel.guild) return;
    const icon = channel.guild.iconURL({ size: 128 }) || undefined;
    const embed = new EmbedBuilder()
      .setColor('#22c55e')
      .setTitle('📁 Channel Dibuat')
      .setThumbnail(icon)
      .addFields(
        { name: 'Channel', value: `<#${channel.id}> (\`${channel.name}\`)`, inline: true },
        { name: 'ID', value: `\`${channel.id}\``, inline: true }
      )
      .setFooter({ text: 'DapCode Assistant • Mod Logs' })
      .setTimestamp();
    await sendModLog(channel.guild, embed);
  });

  client.on(Events.ChannelDelete, async (channel) => {
    if (!channel.guild) return;
    const icon = channel.guild.iconURL({ size: 128 }) || undefined;
    const embed = new EmbedBuilder()
      .setColor('#ef4444')
      .setTitle('🗑️ Channel Dihapus')
      .setThumbnail(icon)
      .addFields(
        { name: 'Nama Channel', value: `\`${channel.name}\``, inline: true },
        { name: 'ID', value: `\`${channel.id}\``, inline: true }
      )
      .setFooter({ text: 'DapCode Assistant • Mod Logs' })
      .setTimestamp();
    await sendModLog(channel.guild, embed);
  });
}

module.exports = {
  handleSetupModLogs,
  handleTestModLogs,
  registerModLogListeners,
};
