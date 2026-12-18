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

// === 2. TAKO.ID DONATION CARD ===
function normalizeTakoDonation(raw) {
  const donator = String(
    raw.gifter_name || raw.donator_name || raw.donator || raw.supporter || raw.name || raw.username || 'Seseorang'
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
    `💚 **${donation.donator}** baru saja berdonasi **${donation.amountText}** via **Tako.id**!`,
  ];

  if (donation.message) {
    lines.push(`> *"${donation.message.slice(0, 300)}"*`);
  }

  lines.push(
    '',
    'Terima kasih banyak atas dukungannya! Dukunganmu sangat berarti untuk perkembangan komunitas & produk **DapCode**. 🙏✨'
  );

  return new EmbedBuilder()
    .setColor('#a855f7')
    .setTitle('💜 New Donation')
    .setDescription(lines.join('\n'))
    .setFooter({ text: 'Tako.id • DapCode Assistant' })
    .setTimestamp(new Date(donation.createdAt));
}

async function broadcastTakoDonation(client, rawPayload) {
  const donation = normalizeTakoDonation(rawPayload);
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
        source: 'tako.id',
      });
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
    .setColor('#a855f7')
    .setTitle('💜 Tako.id Donation Card Berhasil Diatur')
    .addFields(
      { name: 'Channel', value: `<#${channel.id}>`, inline: true },
      { name: 'Status', value: enabled ? 'Aktif' : 'Nonaktif', inline: true },
      {
        name: 'Endpoint Webhook Tako.id',
        value: '`POST http://<IP:PORT-BOT>/webhook/tako`',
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

  const sample = normalizeTakoDonation({
    donator: interaction.user.username,
    amount: 100000,
    message: 'Semangat terus ngembangin DapCode!',
  });

  await channel.send({ embeds: [buildDonationEmbed(sample)] });
  await safeReply(interaction, {
    content: `✅ Preview **Tako.id Donation Card** berhasil dikirim ke <#${settings.donationChannelId}>!`,
    ephemeral: true,
  });
}

async function handleDonationLeaderboard(interaction) {
  const limit = interaction.options.getInteger('jumlah') || 10;
  const { entries, totalDonors, grandTotal } = getDonationLeaderboard(interaction.guildId, limit);

  if (entries.length === 0) {
    const empty = new EmbedBuilder()
      .setColor('#64748b')
      .setTitle('🏆 Donation Leaderboard')
      .setDescription('Belum ada data donasi yang tercatat saat ini.\n\nSetiap donasi masuk dari **Tako.id** akan otomatis masuk ke papan peringkat ini!')
      .setFooter({ text: 'DapCode Assistant • Tako.id' });
    return safeReply(interaction, { embeds: [empty] });
  }

  const medals = ['🥇', '🥈', '🥉'];
  const lines = entries.map((e, i) => {
    const rank = medals[i] || `**#${i + 1}**`;
    const times = e.count > 1 ? ` *(${e.count}x)*` : '';
    return `${rank} **${e.donator}** — **${formatRupiah(e.totalAmount)}**${times}`;
  });

  const embed = new EmbedBuilder()
    .setColor('#a855f7')
    .setTitle('🏆 Top Donators — DapCode')
    .setDescription(lines.join('\n'))
    .addFields(
      { name: 'Total Donatur', value: `${totalDonors} orang`, inline: true },
      { name: 'Total Terkumpul', value: formatRupiah(grandTotal), inline: true }
    )
    .setFooter({ text: 'Diurutkan dari donasi terbesar • DapCode Assistant' })
    .setTimestamp();

  await safeReply(interaction, { embeds: [embed] });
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

  await safeReply(interaction, {
    content: `✅ Donasi **${donator}** sebesar **${formatRupiah(amount)}** berhasil dicatat ke leaderboard! Cek dengan \`/donation-leaderboard\`.`,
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
  handleDonationAdd,
};
