const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const {
  findProduct,
  hasOwnership,
  getGuildSettings,
  createSuggestion,
  toggleSuggestionUpvote,
  createFeedback,
} = require('../../dapcodeStore');
const { checkRateLimit, safeReply } = require('../../utils/rateLimiter');

// === 9. /suggest ===
async function handleSuggest(interaction) {
  const rl = checkRateLimit(interaction.user.id, 'suggest', 15000);
  if (!rl.allowed) {
    return safeReply(interaction, { content: `Tunggu ${rl.retryAfterSec} detik sebelum mengirim saran lagi.`, ephemeral: true });
  }

  const category = interaction.options.getString('category', true);
  const productQuery = interaction.options.getString('product');
  const title = interaction.options.getString('title', true).trim();
  const description = interaction.options.getString('description', true).trim();

  const product = productQuery ? findProduct(productQuery) : null;
  const suggestion = createSuggestion({
    guildId: interaction.guildId,
    userId: interaction.user.id,
    category,
    productId: product ? product.id : null,
    title,
    description,
  });

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle(`Saran Baru — ${suggestion.title}`)
    .setDescription(suggestion.description)
    .addFields(
      { name: 'Kategori', value: category, inline: true },
      { name: 'Produk', value: product ? product.name : 'Umum / Server', inline: true },
      { name: 'Pengusul', value: `<@${interaction.user.id}>`, inline: true },
      { name: 'Upvotes', value: '0', inline: true }
    )
    .setFooter({ text: `ID: ${suggestion.id} • DapCode Assistant` })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sug_upvote:${suggestion.id}`)
      .setLabel('Upvote (0)')
      .setStyle(ButtonStyle.Success)
  );

  const settings = getGuildSettings(interaction.guildId);
  const targetChannel = settings.suggestionsChannelId
    ? await interaction.guild.channels.fetch(settings.suggestionsChannelId).catch(() => null)
    : interaction.channel;

  if (targetChannel?.isTextBased()) {
    await targetChannel.send({ embeds: [embed], components: [row] });
  }

  await safeReply(interaction, {
    content: `Saran kamu (\`${suggestion.id}\`) berhasil dipublikasikan${targetChannel ? ` di <#${targetChannel.id}>` : ''}!`,
    ephemeral: true,
  });
}

async function handleSuggestButtons(interaction) {
  if (!interaction.customId.startsWith('sug_upvote:')) return false;

  const suggestionId = interaction.customId.split(':')[1];
  const res = toggleSuggestionUpvote(suggestionId, interaction.user.id);
  if (!res) {
    await safeReply(interaction, { content: 'Saran tidak ditemukan.', ephemeral: true });
    return true;
  }

  if (res.alreadyVoted) {
    await safeReply(interaction, { content: 'Kamu sudah memberikan Upvote untuk saran ini (maksimal 1 vote per pengguna).', ephemeral: true });
    return true;
  }

  const count = res.suggestion.upvotes.length;
  const oldEmbed = interaction.message.embeds[0];
  const updatedEmbed = EmbedBuilder.from(oldEmbed);
  const fields = updatedEmbed.data.fields || [];
  const voteIdx = fields.findIndex((f) => f.name === 'Upvotes');
  if (voteIdx !== -1) {
    fields[voteIdx].value = String(count);
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sug_upvote:${suggestionId}`)
      .setLabel(`Upvote (${count})`)
      .setStyle(ButtonStyle.Success)
  );

  await interaction.update({ embeds: [updatedEmbed], components: [row] });
  return true;
}

// === 13. /feedback ===
async function handleFeedback(interaction) {
  const rl = checkRateLimit(interaction.user.id, 'feedback', 15000);
  if (!rl.allowed) {
    return safeReply(interaction, { content: `Tunggu ${rl.retryAfterSec} detik sebelum mengirim feedback lagi.`, ephemeral: true });
  }

  const productQuery = interaction.options.getString('product', true);
  const rating = interaction.options.getInteger('rating', true);
  const feedbackText = interaction.options.getString('feedback', true).trim();
  const featureRequest = interaction.options.getString('feature_request')?.trim() || null;

  const product = findProduct(productQuery);
  if (!product) {
    return safeReply(interaction, { content: `Produk \`${productQuery}\` tidak ditemukan.`, ephemeral: true });
  }

  if (!hasOwnership(interaction.guildId, interaction.user.id, product.id)) {
    return safeReply(interaction, {
      content: `Hanya pemilik terverifikasi **${product.name}** yang dapat memberikan penilaian untuk produk ini. Jalankan \`/verify\` jika kamu sudah membelinya.`,
      ephemeral: true,
    });
  }

  const record = createFeedback({
    guildId: interaction.guildId,
    userId: interaction.user.id,
    productId: product.id,
    rating,
    feedback: feedbackText,
    featureRequest,
  });

  const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle(`Terima Kasih atas Penilaian Kamu!`)
    .addFields(
      { name: 'Produk', value: product.name, inline: true },
      { name: 'Rating', value: `${stars} (${rating}/5)`, inline: true },
      { name: 'Feedback', value: feedbackText }
    )
    .setFooter({ text: `ID: ${record.id} • DapCode Assistant` });

  if (featureRequest) {
    embed.addFields({ name: 'Feature Request', value: featureRequest });
  }

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

module.exports = {
  handleSuggest,
  handleSuggestButtons,
  handleFeedback,
};
