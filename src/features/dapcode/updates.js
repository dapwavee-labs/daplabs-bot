const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const { findProduct, listReleases } = require('../../dapcodeStore');
const { safeReply } = require('../../utils/rateLimiter');

const BRAND_COLOR = '#22c55e';

function buildChangelogPage(product, releases, pageIndex, ownerId) {
  const total = releases.length;
  const idx = Math.max(0, Math.min(pageIndex, total - 1));
  const rel = releases[idx];

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(`Changelog ${product.name} — v${rel.version}`)
    .addFields(
      { name: 'Release Type', value: rel.releaseType || 'Minor', inline: true },
      {
        name: 'Release Date',
        value: `<t:${Math.floor(new Date(rel.releasedAt).getTime() / 1000)}:D>`,
        inline: true,
      }
    )
    .setFooter({ text: `Rilis ${idx + 1} dari ${total} • Semantic Versioning` })
    .setTimestamp(new Date(rel.releasedAt));

  if (rel.added) embed.addFields({ name: 'Added', value: rel.added });
  if (rel.changed) embed.addFields({ name: 'Changed', value: rel.changed });
  if (rel.fixed) embed.addFields({ name: 'Fixed', value: rel.fixed });
  if (rel.removed) embed.addFields({ name: 'Removed', value: rel.removed });
  if (rel.notes) embed.addFields({ name: 'Release Notes', value: rel.notes });

  const components = [];
  if (total > 1) {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`chg_page:${product.id}:${idx - 1}:${ownerId}`)
          .setLabel('Lebih Baru')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(idx === 0),
        new ButtonBuilder()
          .setCustomId(`chg_page:${product.id}:${idx + 1}:${ownerId}`)
          .setLabel('Lebih Lama')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(idx >= total - 1)
      )
    );
  }

  return { embed, components };
}

async function handleUpdates(interaction) {
  const productQuery = interaction.options.getString('product');
  let product = null;

  if (productQuery) {
    product = findProduct(productQuery);
    if (!product) {
      return safeReply(interaction, {
        content: `Produk \`${productQuery}\` tidak ditemukan.`,
        ephemeral: true,
      });
    }
  }

  const releases = listReleases({ productId: product ? product.id : null });
  if (releases.length === 0) {
    const empty = new EmbedBuilder()
      .setColor('#64748b')
      .setTitle(product ? `Pembaruan ${product.name}` : 'Pembaruan Produk DapCode')
      .setDescription(
        product
          ? `Belum ada catatan pembaruan untuk **${product.name}** (versi saat ini: **v${product.version}**).`
          : 'Belum ada pembaruan produk yang dipublikasikan saat ini.'
      );
    return safeReply(interaction, { embeds: [empty], ephemeral: true });
  }

  const latest = releases[0];
  const latestProduct = product || findProduct(latest.productId);
  const summaryParts = [];
  if (latest.added) summaryParts.push(`**Added:** ${latest.added}`);
  if (latest.changed) summaryParts.push(`**Changed:** ${latest.changed}`);
  if (latest.fixed) summaryParts.push(`**Fixed:** ${latest.fixed}`);
  if (latest.notes) summaryParts.push(latest.notes);

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(`Update Terbaru — ${latestProduct ? latestProduct.name : latest.productId}`)
    .setDescription(summaryParts.join('\n').slice(0, 1500) || 'Pembaruan versi terbaru.')
    .addFields(
      { name: 'Version Number', value: `v${latest.version}`, inline: true },
      { name: 'Release Type', value: latest.releaseType, inline: true },
      {
        name: 'Release Date',
        value: `<t:${Math.floor(new Date(latest.releasedAt).getTime() / 1000)}:D>`,
        inline: true,
      }
    )
    .setFooter({ text: 'DapCode Assistant • Product Updates' })
    .setTimestamp(new Date(latest.releasedAt));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`open_changelog:${latest.productId}:${interaction.user.id}`)
      .setLabel('Full Changelog')
      .setStyle(ButtonStyle.Primary)
  );

  await safeReply(interaction, { embeds: [embed], components: [row] });
}

async function handleChangelog(interaction) {
  const query = interaction.options.getString('product', true);
  const product = findProduct(query);
  if (!product) {
    return safeReply(interaction, {
      content: `Produk \`${query}\` tidak ditemukan.`,
      ephemeral: true,
    });
  }

  const releases = listReleases({ productId: product.id });
  if (releases.length === 0) {
    const empty = new EmbedBuilder()
      .setColor('#64748b')
      .setTitle(`Changelog — ${product.name}`)
      .setDescription(`Belum ada riwayat changelog untuk **${product.name}** (versi aktif: **v${product.version}**).`);
    return safeReply(interaction, { embeds: [empty], ephemeral: true });
  }

  const { embed, components } = buildChangelogPage(product, releases, 0, interaction.user.id);
  await safeReply(interaction, { embeds: [embed], components });
}

async function handleUpdateButtons(interaction) {
  const id = interaction.customId;

  if (id.startsWith('open_changelog:')) {
    const [, productId, ownerId] = id.split(':');
    const product = findProduct(productId);
    const releases = listReleases({ productId });
    if (!product || releases.length === 0) {
      await safeReply(interaction, { content: 'Belum ada changelog untuk produk ini.', ephemeral: true });
      return true;
    }
    const { embed, components } = buildChangelogPage(product, releases, 0, ownerId || interaction.user.id);
    await safeReply(interaction, { embeds: [embed], components, ephemeral: true });
    return true;
  }

  if (id.startsWith('chg_page:')) {
    const [, productId, pageStr, ownerId] = id.split(':');
    if (ownerId && interaction.user.id !== ownerId) {
      await safeReply(interaction, { content: 'Jalankan `/changelog` sendiri untuk menavigasi riwayat.', ephemeral: true });
      return true;
    }
    const product = findProduct(productId);
    const releases = listReleases({ productId });
    if (!product || releases.length === 0) {
      await safeReply(interaction, { content: 'Changelog tidak ditemukan.', ephemeral: true });
      return true;
    }
    const { embed, components } = buildChangelogPage(product, releases, Number(pageStr) || 0, ownerId);
    await interaction.update({ embeds: [embed], components });
    return true;
  }

  return false;
}

module.exports = {
  handleUpdates,
  handleChangelog,
  handleUpdateButtons,
};
