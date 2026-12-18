const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const {
  listProducts,
  findProduct,
  getUserOwnerships,
  hasOwnership,
  formatRupiah,
} = require('../../dapcodeStore');
const { checkRateLimit, safeReply } = require('../../utils/rateLimiter');

const BRAND_COLOR = '#22c55e';

function statusBadge(status) {
  if (status === 'active') return 'Tersedia';
  if (status === 'coming_soon') return 'Segera Hadir';
  return 'Nonaktif';
}

function buildProductCatalogPage(products, pageIndex, userId) {
  const total = products.length;
  const idx = Math.max(0, Math.min(pageIndex, total - 1));
  const product = products[idx];

  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(`Katalog Produk DapCode — ${product.name}`)
    .setDescription(product.shortDescription || product.description)
    .addFields(
      { name: 'Harga', value: formatRupiah(product.price), inline: true },
      { name: 'Versi Terbaru', value: `v${product.version}`, inline: true },
      { name: 'Status', value: statusBadge(product.status), inline: true }
    )
    .setFooter({ text: `Produk ${idx + 1} dari ${total} • DapCode Assistant` })
    .setTimestamp();

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`prod_view:${product.id}`)
      .setLabel('View Product')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setLabel('Buy Now (BeliSC)')
      .setStyle(ButtonStyle.Link)
      .setURL(product.marketplaceUrl || 'https://belisc.com')
  );

  const components = [actionRow];

  if (total > 1) {
    const navRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`prod_page:${idx - 1}:${userId}`)
        .setLabel('Sebelumnya')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(idx === 0),
      new ButtonBuilder()
        .setCustomId(`prod_page:${idx + 1}:${userId}`)
        .setLabel('Berikutnya')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(idx >= total - 1)
    );
    components.push(navRow);
  }

  return { embed, components };
}

function buildProductDetailEmbed(product, owned) {
  const featuresText =
    Array.isArray(product.features) && product.features.length > 0
      ? product.features.map((f) => `• ${f}`).join('\n')
      : '—';

  const techText =
    Array.isArray(product.techStack) && product.techStack.length > 0
      ? product.techStack.map((t) => `\`${t}\``).join(', ')
      : '—';

  const embed = new EmbedBuilder()
    .setColor(owned ? '#22c55e' : '#38bdf8')
    .setTitle(`${product.name} — v${product.version}`)
    .setDescription(product.description)
    .addFields(
      { name: 'Harga', value: formatRupiah(product.price), inline: true },
      { name: 'Status Produk', value: statusBadge(product.status), inline: true },
      {
        name: 'Status Kepemilikan Kamu',
        value: owned ? 'Terverifikasi (Dimiliki)' : 'Belum Dimiliki',
        inline: true,
      },
      { name: 'Fitur Utama', value: featuresText },
      { name: 'Teknologi', value: techText },
      { name: 'Marketplace', value: product.marketplaceUrl || 'https://belisc.com', inline: true },
      {
        name: 'Dokumentasi',
        value: product.docsUrl ? `[Buka Dokumentasi](${product.docsUrl})` : 'Tersedia untuk pembeli terverifikasi',
        inline: true,
      }
    )
    .setFooter({ text: 'DapCode Assistant • Beli resmi melalui BeliSC lalu gunakan /verify' })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('Buy Now')
      .setStyle(ButtonStyle.Link)
      .setURL(product.marketplaceUrl || 'https://belisc.com'),
    product.docsUrl
      ? new ButtonBuilder()
          .setLabel('Documentation')
          .setStyle(ButtonStyle.Link)
          .setURL(product.docsUrl)
      : new ButtonBuilder()
          .setCustomId(`prod_docs:${product.id}`)
          .setLabel('Documentation')
          .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`prod_updates:${product.id}`)
      .setLabel('View Updates')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embed, components: [row] };
}

async function handleProducts(interaction) {
  const rl = checkRateLimit(interaction.user.id, 'products', 3000);
  if (!rl.allowed) {
    return safeReply(interaction, {
      content: `Tunggu ${rl.retryAfterSec} detik sebelum menjalankan command ini lagi.`,
      ephemeral: true,
    });
  }

  const products = listProducts({ includeDisabled: false });
  if (products.length === 0) {
    const emptyEmbed = new EmbedBuilder()
      .setColor('#64748b')
      .setTitle('Katalog Produk DapCode')
      .setDescription('Belum ada produk aktif saat ini. Pantau terus pengumuman terbaru dari DapCode!');
    return safeReply(interaction, { embeds: [emptyEmbed], ephemeral: true });
  }

  const { embed, components } = buildProductCatalogPage(products, 0, interaction.user.id);
  await safeReply(interaction, { embeds: [embed], components });
}

async function handleProductDetail(interaction) {
  const query = interaction.options.getString('name', true);
  const product = findProduct(query);

  if (!product || product.status === 'disabled') {
    return safeReply(interaction, {
      content: `Produk \`${query}\` tidak ditemukan. Gunakan \`/products\` untuk melihat katalog yang tersedia.`,
      ephemeral: true,
    });
  }

  const owned = hasOwnership(interaction.guildId, interaction.user.id, product.id);
  const { embed, components } = buildProductDetailEmbed(product, owned);
  await safeReply(interaction, { embeds: [embed], components, ephemeral: true });
}

async function handleProductAutocomplete(interaction) {
  const focused = interaction.options.getFocused().toLowerCase();
  const products = listProducts({ includeDisabled: false });

  const choices = products
    .filter((p) => p.name.toLowerCase().includes(focused) || p.id.toLowerCase().includes(focused))
    .slice(0, 25)
    .map((p) => ({ name: `${p.name} (v${p.version})`, value: p.id }));

  await interaction.respond(choices);
}

async function handleMyProducts(interaction) {
  const ownerships = getUserOwnerships(interaction.guildId, interaction.user.id);

  if (ownerships.length === 0) {
    const emptyEmbed = new EmbedBuilder()
      .setColor('#64748b')
      .setTitle('Produk Saya — Belum Ada Produk')
      .setDescription(
        'Kamu belum memiliki produk DapCode yang terverifikasi.\n\nJika sudah membeli melalui **BeliSC**, jalankan `/verify` untuk mengajukan verifikasi pembelian.'
      )
      .setFooter({ text: 'DapCode Assistant' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('browse_products')
        .setLabel('Browse Products')
        .setStyle(ButtonStyle.Primary)
    );

    return safeReply(interaction, { embeds: [emptyEmbed], components: [row], ephemeral: true });
  }

  const fields = ownerships.map((own) => {
    const prod = findProduct(own.productId);
    const name = prod ? prod.name : own.productId;
    const version = prod ? `v${prod.version}` : '—';
    const verifiedDate = `<t:${Math.floor(new Date(own.verifiedAt).getTime() / 1000)}:D>`;
    return {
      name: `${name} (${version})`,
      value: `Status Akses: **Aktif**\nTanggal Verifikasi: ${verifiedDate}`,
      inline: false,
    };
  });

  const firstProductId = ownerships[0].productId;
  const embed = new EmbedBuilder()
    .setColor(BRAND_COLOR)
    .setTitle(`Produk Saya (${ownerships.length})`)
    .setDescription('Daftar produk DapCode yang sudah terverifikasi atas akun Discord kamu.')
    .addFields(fields)
    .setFooter({ text: 'Data kepemilikan ini bersifat privat • DapCode Assistant' })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`prod_docs:${firstProductId}`)
      .setLabel('Documentation')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`prod_updates:${firstProductId}`)
      .setLabel('Product Updates')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('open_support_info')
      .setLabel('Support')
      .setStyle(ButtonStyle.Secondary)
  );

  await safeReply(interaction, { embeds: [embed], components: [row], ephemeral: true });
}

async function handleProductButtons(interaction) {
  const id = interaction.customId;

  if (id === 'browse_products') {
    const products = listProducts({ includeDisabled: false });
    if (products.length === 0) {
      await safeReply(interaction, { content: 'Belum ada produk aktif saat ini.', ephemeral: true });
      return true;
    }
    const { embed, components } = buildProductCatalogPage(products, 0, interaction.user.id);
    await safeReply(interaction, { embeds: [embed], components, ephemeral: true });
    return true;
  }

  if (id.startsWith('prod_page:')) {
    const [, pageStr, ownerId] = id.split(':');
    if (ownerId && interaction.user.id !== ownerId) {
      await safeReply(interaction, {
        content: 'Gunakan `/products` sendiri untuk menavigasi katalog.',
        ephemeral: true,
      });
      return true;
    }
    const products = listProducts({ includeDisabled: false });
    const { embed, components } = buildProductCatalogPage(products, Number(pageStr) || 0, ownerId);
    await interaction.update({ embeds: [embed], components });
    return true;
  }

  if (id.startsWith('prod_view:')) {
    const productId = id.split(':')[1];
    const product = findProduct(productId);
    if (!product) {
      await safeReply(interaction, { content: 'Produk tidak ditemukan.', ephemeral: true });
      return true;
    }
    const owned = hasOwnership(interaction.guildId, interaction.user.id, product.id);
    const { embed, components } = buildProductDetailEmbed(product, owned);
    await safeReply(interaction, { embeds: [embed], components, ephemeral: true });
    return true;
  }

  if (id.startsWith('prod_docs:')) {
    const productId = id.split(':')[1];
    const product = findProduct(productId);
    const owned = product && hasOwnership(interaction.guildId, interaction.user.id, product.id);
    if (product?.docsRestricted && !owned) {
      await safeReply(interaction, {
        content: `Dokumentasi **${product.name}** khusus untuk pembeli terverifikasi. Jalankan \`/verify\` setelah membeli di BeliSC.`,
        ephemeral: true,
      });
      return true;
    }
    await safeReply(interaction, {
      content: product?.docsUrl
        ? `Dokumentasi resmi **${product.name}**: ${product.docsUrl}`
        : `Dokumentasi **${product?.name || productId}** sedang disiapkan. Hubungi staf jika butuh panduan instalasi.`,
      ephemeral: true,
    });
    return true;
  }

  if (id.startsWith('prod_updates:')) {
    const productId = id.split(':')[1];
    const product = findProduct(productId);
    await safeReply(interaction, {
      content: `Versi terbaru **${product?.name || productId}** saat ini adalah **v${product?.version || '1.0.0'}**. Fitur riwayat lengkap \`/updates\` & \`/changelog\` akan aktif di Phase 2.`,
      ephemeral: true,
    });
    return true;
  }

  if (id === 'open_support_info') {
    await safeReply(interaction, {
      content: 'Butuh bantuan? Hubungi staf di channel bantuan atau tunggu sistem tiket `/support` (Phase 3).',
      ephemeral: true,
    });
    return true;
  }

  return false;
}

module.exports = {
  handleProducts,
  handleProductDetail,
  handleProductAutocomplete,
  handleMyProducts,
  handleProductButtons,
};
