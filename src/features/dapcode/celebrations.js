const { EmbedBuilder } = require('discord.js');
const {
  getGuildSettings,
  updateGuildSettings,
  loadDb,
  recordDonation,
  getDonationLeaderboard,
  formatRupiah,
} = require('../../dapcodeStore');
const { safeReply } = require('../../utils/rateLimiter');

// === 1. SERVER BOOST CARD ===
function buildBoostEmbed(member) {
  const guild = member.guild;
  const boostCount = guild.premiumSubscriptionCount || 0;
  const boostTier = guild.premiumTier || 0;

  return new EmbedBuilder()
    .setColor('#f47fff')
    .setTitle('🌟 New Server Boost')
    .setDescription(`<@${member.id}> baru saja boost server — terima kasih banyak! 🌟`)
    .addFields({
      name: 'Boosts',
      value: `Server sekarang memiliki **${boostCount} boosts** · **Level ${boostTier}** 💖`,
    })
    .setThumbnail(member.user.displayAvatarURL({ extension: 'png', size: 256 }))
    .setTimestamp();
}

async function sendBoostAnnouncement(member, overrideChannel = null) {
  const settings = getGuildSettings(member.guild.id);
  const channelId = overrideChannel ? overrideChannel.id : settings.boostChannelId;
  if (!channelId) return false;
  if (!overrideChannel && settings.boostEnabled === false) return false;

  const channel = overrideChannel || (await member.guild.channels.fetch(channelId).catch(() => null));
  if (!channel || !channel.isTextBased()) return false;

  await channel.send({
    content: `Terima kasih <@${member.id}>! 🌟`,
    embeds: [buildBoostEmbed(member)],
  });
  return true;
}

async function handleSetupBoost(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const aktif = interaction.options.getBoolean('aktif');
  const enabled = aktif !== null ? aktif : true;

  updateGuildSettings(interaction.guildId, {
    boostChannelId: channel.id,
    boostEnabled: enabled,
  });

  const embed = new EmbedBuilder()
    .setColor('#f47fff')
    .setTitle('🌟 Server Boost Card Berhasil Diatur')
    .addFields(
      { name: 'Channel', value: `<#${channel.id}>`, inline: true },
      { name: 'Status', value: enabled ? 'Aktif' : 'Nonaktif', inline: true }
    )
    .setFooter({ text: 'Gunakan /test-boost untuk melihat preview kartunya.' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function handleTestBoost(interaction) {
  const settings = getGuildSettings(interaction.guildId);
  if (!settings.boostChannelId) {
    return safeReply(interaction, {
      content: 'Channel Boost belum diatur. Jalankan `/setup-boost` terlebih dahulu.',
      ephemeral: true,
    });
  }

  await interaction.deferReply({ ephemeral: true });
  const ok = await sendBoostAnnouncement(interaction.member);
  await safeReply(interaction, {
    content: ok
      ? `✅ Preview **Server Boost Card** berhasil dikirim ke <#${settings.boostChannelId}>!`
      : 'Gagal mengirim preview. Pastikan bot punya izin kirim pesan di channel tersebut.',
    ephemeral: true,
  });
}

// === 2. BAGIBAGI DONATION CARD ===
function normalizeBagiBagiDonation(raw) {
  const donator = String(
    raw.name || raw.donator_name || raw.donator || raw.supporter || raw.gifter_name || raw.username || 'Seseorang'
  ).trim();
  const rawAmount = raw.amount ?? raw.total ?? raw.nominal ?? 0;
  const numericAmount = Number(String(rawAmount).replace(/[^\d.-]/g, ''));
  const amountText = Number.isFinite(numericAmount) && numericAmount > 0
    ? formatRupiah(numericAmount)
    : String(rawAmount || 'Rp 0');
  const message = String(raw.message || raw.note || raw.comment || '').trim();
  const createdAt = raw.created_at || raw.timestamp || new Date().toISOString();

  return { donator, numericAmount: Number.isFinite(numericAmount) ? numericAmount : 0, amountText, message, createdAt };
}

function buildDonationEmbed(donation) {
  const lines = [
    `💚 **${donation.donator}** baru saja berdonasi **${donation.amountText}** via **BagiBagi**!`,
  ];

  if (donation.message) {
    lines.push(`> *"${donation.message.slice(0, 300)}"*`);
  }

  lines.push(
    '',
    'Terima kasih banyak atas dukungannya! Dukunganmu sangat berarti untuk perkembangan komunitas & produk **DapCode**. 🙏✨'
  );

  return new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('💚 New Donation — BagiBagi')
    .setDescription(lines.join('\n'))
    .setFooter({ text: 'BagiBagi • DapCode Assistant' })
    .setTimestamp(new Date(donation.createdAt));
}

function buildDonationLeaderboardEmbed(guildId, limit = 10) {
  const { entries, totalDonors, grandTotal } = getDonationLeaderboard(guildId, limit);

  if (entries.length === 0) {
    return new EmbedBuilder()
      .setColor('#22c55e')
      .setTitle('🏆 Top Donators — DapCode')
      .setDescription('Belum ada data donasi yang tercatat saat ini.\n\nSetiap donasi masuk dari **BagiBagi** akan otomatis muncul & diurutkan dari yang terbesar di sini!')
      .setFooter({ text: 'Auto-update • DapCode Assistant' })
      .setTimestamp();
  }

  const medals = ['🥇', '🥈', '🥉'];
  const lines = entries.map((e, i) => {
    const rank = medals[i] || `**#${i + 1}**`;
    const times = e.count > 1 ? ` *(${e.count}x)*` : '';
    return `${rank} **${e.donator}** — **${formatRupiah(e.totalAmount)}**${times}`;
  });

  return new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('🏆 Top Donators — DapCode')
    .setDescription(lines.join('\n'))
    .addFields(
      { name: 'Total Donatur', value: `${totalDonors} orang`, inline: true },
      { name: 'Total Terkumpul', value: formatRupiah(grandTotal), inline: true }
    )
    .setFooter({ text: 'Auto-update dari donasi terbesar • BagiBagi' })
    .setTimestamp();
}

async function refreshDonationLeaderboardPanel(client, guildId) {
  const settings = getGuildSettings(guildId);
  if (!settings.donationLeaderboardChannelId || !settings.donationLeaderboardMessageId) return false;

  const ch = await client.channels.fetch(settings.donationLeaderboardChannelId).catch(() => null);
  if (!ch || !ch.isTextBased()) return false;

  const msg = await ch.messages.fetch(settings.donationLeaderboardMessageId).catch(() => null);
  if (!msg) return false;

  await msg.edit({ embeds: [buildDonationLeaderboardEmbed(guildId, 10)] }).catch(() => {});
  return true;
}

async function broadcastTakoDonation(client, rawPayload) {
  const donation = normalizeBagiBagiDonation(rawPayload);
  const db = loadDb();
  let delivered = 0;

  for (const [guildId, settings] of Object.entries(db.guildSettings || {})) {
    if (!settings.donationChannelId || settings.donationEnabled === false) continue;

    const channel = await client.channels.fetch(settings.donationChannelId).catch(() => null);
    if (!channel || !channel.isTextBased()) continue;

    await channel.send({ embeds: [buildDonationEmbed(donation)] });
    if (donation.numericAmount > 0) {
      recordDonation({
        guildId,
        donator: donation.donator,
        amount: donation.numericAmount,
        message: donation.message,
        source: 'bagibagi',
      });
      await refreshDonationLeaderboardPanel(client, guildId);
    }
    delivered += 1;
  }

  return { delivered, donation };
}

async function handleSetupDonation(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const aktif = interaction.options.getBoolean('aktif');
  const enabled = aktif !== null ? aktif : true;

  updateGuildSettings(interaction.guildId, {
    donationChannelId: channel.id,
    donationEnabled: enabled,
  });

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('💚 BagiBagi Donation Card Berhasil Diatur')
    .addFields(
      { name: 'Channel', value: `<#${channel.id}>`, inline: true },
      { name: 'Status', value: enabled ? 'Aktif' : 'Nonaktif', inline: true },
      {
        name: 'Endpoint Webhook BagiBagi',
        value: '`POST https://<CLOUDFLARE-WORKER-KAMU>/webhook/bagibagi`',
        inline: false,
      }
    )
    .setFooter({ text: 'Gunakan /test-donation untuk melihat preview kartunya.' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function handleTestDonation(interaction) {
  const settings = getGuildSettings(interaction.guildId);
  if (!settings.donationChannelId) {
    return safeReply(interaction, {
      content: 'Channel Donation belum diatur. Jalankan `/setup-donation` terlebih dahulu.',
      ephemeral: true,
    });
  }

  await interaction.deferReply({ ephemeral: true });
  const channel = await interaction.guild.channels.fetch(settings.donationChannelId).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    return safeReply(interaction, { content: 'Channel Donation tidak ditemukan.', ephemeral: true });
  }

  const sample = normalizeBagiBagiDonation({
    name: interaction.user.username,
    amount: 100000,
    message: 'Semangat terus ngembangin DapCode!',
  });

  await channel.send({ embeds: [buildDonationEmbed(sample)] });
  await safeReply(interaction, {
    content: `Preview **BagiBagi Donation Card** berhasil dikirim ke <#${settings.donationChannelId}>!`,
    ephemeral: true,
  });
}

async function handleDonationLeaderboard(interaction) {
  const limit = interaction.options.getInteger('jumlah') || 10;
  await safeReply(interaction, { embeds: [buildDonationLeaderboardEmbed(interaction.guildId, limit)] });
}

async function handleDonationLeaderboardPanel(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  await interaction.deferReply({ ephemeral: true });

  const settings = getGuildSettings(interaction.guildId);
  let existingMsg = null;

  if (settings.donationLeaderboardChannelId === channel.id && settings.donationLeaderboardMessageId) {
    existingMsg = await channel.messages.fetch(settings.donationLeaderboardMessageId).catch(() => null);
  }

  const embed = buildDonationLeaderboardEmbed(interaction.guildId, 10);

  if (existingMsg) {
    await existingMsg.edit({ embeds: [embed] });
    return safeReply(interaction, {
      content: `✅ Card **Donation Leaderboard** permanen di <#${channel.id}> berhasil diperbarui!`,
      ephemeral: true,
    });
  }

  const created = await channel.send({ embeds: [embed] });
  updateGuildSettings(interaction.guildId, {
    donationLeaderboardChannelId: channel.id,
    donationLeaderboardMessageId: created.id,
  });

  await safeReply(interaction, {
    content: `✅ Card **Donation Leaderboard** permanen berhasil dipasang di <#${channel.id}>! Setiap ada donasi baru, card ini otomatis ter-update dan yang tertinggi otomatis naik ke atas.`,
    ephemeral: true,
  });
}

async function handleDonationAdd(interaction) {
  const donator = interaction.options.getString('nama', true).trim();
  const amount = interaction.options.getInteger('nominal', true);
  const message = interaction.options.getString('pesan') || '';

  recordDonation({
    guildId: interaction.guildId,
    donator,
    amount,
    message,
    source: 'manual',
  });

  await refreshDonationLeaderboardPanel(interaction.client, interaction.guildId);

  await safeReply(interaction, {
    content: `✅ Donasi **${donator}** sebesar **${formatRupiah(amount)}** dicatat & card leaderboard otomatis diperbarui!`,
    ephemeral: true,
  });
}

module.exports = {
  sendBoostAnnouncement,
  handleSetupBoost,
  handleTestBoost,
  broadcastTakoDonation,
  handleSetupDonation,
  handleTestDonation,
  handleDonationLeaderboard,
  handleDonationLeaderboardPanel,
  handleDonationAdd,
};
