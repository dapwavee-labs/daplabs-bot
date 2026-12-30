const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  Events,
  PermissionFlagsBits,
} = require('discord.js');
const {
  loadDb,
  listProducts,
  findProduct,
  hasOwnership,
  grantOwnership,
  getGuildSettings,
  updateGuildSettings,
  recordLynkOrder,
  hasLynkPurchase,
  getEmailClaim,
  claimEmail,
  createVouch,
  getVouchStats,
  addAuditLog,
  formatRupiah,
} = require('../../dapcodeStore');
const { checkRateLimit, safeReply } = require('../../utils/rateLimiter');

// ==========================================
// 1. LYNK.ID WEBHOOK & COMMANDS
// ==========================================
function normalizeLynkPayload(raw) {
  const msgData = raw?.data?.message_data || raw?.message_data || raw?.data || raw || {};
  const email = String(
    msgData.customer?.email || msgData.email || msgData.customer_email || msgData.buyer_email || raw.email || ''
  ).trim().toLowerCase();
  const productName = String(
    msgData.items?.[0]?.title || msgData.product_name || msgData.item_name || msgData.title || raw.product || 'Produk DapCode'
  ).trim();
  const customerName = String(
    msgData.customer?.name || msgData.customer_name || msgData.buyer_name || msgData.name || raw.customer || 'Customer'
  ).trim();
  const rawTotal = msgData.totals?.grandTotal ?? msgData.total ?? msgData.amount ?? raw.amount ?? 0;
  const amount = Number(String(rawTotal).replace(/[^\d.-]/g, '')) || 0;
  const status = String(raw?.data?.message_action || msgData.status || raw.status || 'SUCCESS').toUpperCase();

  const matchedProduct = findProduct(productName);
  return {
    email,
    productId: matchedProduct ? matchedProduct.id : null,
    productName: matchedProduct ? matchedProduct.name : productName,
    customerName,
    amount,
    status,
    refId: msgData.refId ? String(msgData.refId).slice(0, 200) : null,
  };
}

async function broadcastLynkOrder(client, rawPayload) {
  const order = normalizeLynkPayload(rawPayload);
  // Lynk.id bisa mengirim kabar yang sama dua kali. Yang sudah tercatat dilewati.
  if (order.refId && loadDb().lynkOrders.some((o) => o.refId === order.refId)) return { delivered: 0, order };
  if (order.email || order.refId) recordLynkOrder(order);

  const db = loadDb();
  let delivered = 0;

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('Order Baru — Lynk.id')
    .addFields(
      { name: 'Produk', value: order.productName, inline: true },
      { name: 'Pembeli', value: order.customerName, inline: true },
      { name: 'Total', value: order.amount > 0 ? formatRupiah(order.amount) : '—', inline: true },
      { name: 'Status', value: order.status, inline: true }
    )
    .setFooter({ text: 'Lynk.id • DapCode Assistant' })
    .setTimestamp();

  for (const [, settings] of Object.entries(db.guildSettings || {})) {
    if (!settings.lynkChannelId || settings.lynkEnabled === false) continue;
    const ch = await client.channels.fetch(settings.lynkChannelId).catch(() => null);
    if (!ch || !ch.isTextBased()) continue;
    await ch.send({ embeds: [embed] }).catch(() => {});
    delivered += 1;
  }

  return { delivered, order };
}

async function handleSetupLynk(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const aktif = interaction.options.getBoolean('aktif');
  const enabled = aktif !== null ? aktif : true;

  updateGuildSettings(interaction.guildId, {
    lynkChannelId: channel.id,
    lynkEnabled: enabled,
  });

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('Integrasi Lynk.id Disimpan')
    .addFields(
      { name: 'Channel Order', value: `<#${channel.id}>`, inline: true },
      { name: 'Status', value: enabled ? 'Aktif' : 'Nonaktif', inline: true },
      { name: 'Webhook URL', value: '`POST http://<IP:PORT-BOT>/webhook/lynk`' }
    )
    .setFooter({ text: 'Gunakan /test-lynk untuk simulasi order & tes verifikasi email.' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function handleTestLynk(interaction) {
  const email = interaction.options.getString('email', true).trim().toLowerCase();
  const productQuery = interaction.options.getString('product', true);
  const product = findProduct(productQuery);

  if (!product) {
    return safeReply(interaction, { content: `Produk \`${productQuery}\` tidak ditemukan.`, ephemeral: true });
  }

  await interaction.deferReply({ ephemeral: true });
  await broadcastLynkOrder(interaction.client, {
    email,
    product: product.name,
    customer: interaction.user.username,
    amount: product.price,
    status: 'SUCCESS',
  });

  await safeReply(interaction, {
    content: `Simulasi order **${product.name}** untuk email \`${email}\` berhasil dicatat! Sekarang kamu bisa coba klik **Verify Email** dengan email tersebut.`,
    ephemeral: true,
  });
}

// ==========================================
// 2. PRODUCT VERIFY BOX (/verify-panel) + AUTO EMAIL VERIFICATION
// ==========================================
async function checkEmailPurchaseWithWebsiteAndLynk({ email, product, discordUserId }) {
  // 1. Cek API Website eksternal jika WEBSITE_VERIFY_API_URL sudah dikonfigurasi di .env
  const apiUrl = process.env.WEBSITE_VERIFY_API_URL;
  if (apiUrl) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (process.env.WEBSITE_API_KEY) {
        headers['x-api-key'] = process.env.WEBSITE_API_KEY;
      }
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email,
          productId: product.id,
          productName: product.name,
          discordUserId,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.verified === true) {
          return { verified: true, source: 'website' };
        }
      }
    } catch (err) {
      console.error('[Website Verify API] Error:', err.message);
    }
  }

  // 2. Cek database order Lynk.id yang masuk via webhook
  if (hasLynkPurchase(email, product.id, product.name)) {
    return { verified: true, source: 'lynk.id' };
  }

  return { verified: false, source: null };
}

async function handleVerifyPanel(interaction) {
  const productQuery = interaction.options.getString('product', true);
  const channel = interaction.options.getChannel('channel') || interaction.channel;
  const product = findProduct(productQuery);

  if (!product) {
    return safeReply(interaction, { content: `Produk \`${productQuery}\` tidak ditemukan.`, ephemeral: true });
  }

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle(`Verifikasi Pembelian — ${product.name}`)
    .setDescription(
      [
        `Sudah membeli **${product.name}** di **Lynk.id** atau website resmi **DapCode**?`,
        '',
        'Klik tombol **Verify Email** di bawah lalu masukkan alamat email yang digunakan saat pembelian untuk membuka role & akses produk secara otomatis.',
      ].join('\n')
    )
    .setFooter({ text: 'DapCode Assistant • Auto Verification' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ver_email_btn:${product.id}`)
      .setLabel('Verify Email')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setLabel('Buy Now')
      .setStyle(ButtonStyle.Link)
      .setURL(product.marketplaceUrl || 'https://lynk.id')
  );

  await channel.send({ embeds: [embed], components: [row] });
  await safeReply(interaction, {
    content: `Panel **Verify Email** untuk **${product.name}** berhasil dikirim ke <#${channel.id}>!`,
    ephemeral: true,
  });
}

function buildEmailVerifyModal(product) {
  const modal = new ModalBuilder()
    .setCustomId(`ver_email_modal:${product.id}`)
    .setTitle(`Verify ${product.name}`.slice(0, 45));

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('buyer_email')
        .setLabel('Email Pembelian (Lynk.id / Website)')
        .setPlaceholder('contoh: nama@gmail.com')
        .setStyle(TextInputStyle.Short)
        .setMinLength(5)
        .setMaxLength(120)
        .setRequired(true)
    )
  );
  return modal;
}

async function handleMarketplaceButtons(interaction) {
  const id = interaction.customId;

  // Klik tombol Verify Email di box produk atau store panel
  if (id.startsWith('ver_email_btn:')) {
    const rl = checkRateLimit(interaction.user.id, 'verify_email', 8000);
    if (!rl.allowed) {
      await safeReply(interaction, { content: `Tunggu ${rl.retryAfterSec} detik sebelum mencoba lagi.`, ephemeral: true });
      return true;
    }

    const productId = id.split(':')[1];
    const product = findProduct(productId);
    if (!product) {
      await safeReply(interaction, { content: 'Produk tidak ditemukan.', ephemeral: true });
      return true;
    }

    if (hasOwnership(interaction.guildId, interaction.user.id, product.id)) {
      await safeReply(interaction, {
        content: `Kamu sudah terverifikasi sebagai pemilik **${product.name}**. Cek di \`/myproducts\`.`,
        ephemeral: true,
      });
      return true;
    }

    await interaction.showModal(buildEmailVerifyModal(product));
    return true;
  }

  // Klik tombol Setuju & Masuk Server di Rules Gate
  if (id.startsWith('rules_accept:')) {
    const roleId = id.split(':')[1];
    const member = interaction.member;
    if (member.roles.cache.has(roleId)) {
      await safeReply(interaction, { content: 'Kamu sudah terverifikasi sebagai member server ini.', ephemeral: true });
      return true;
    }
    try {
      await member.roles.add(roleId, 'Menyetujui Rules Server');
      await safeReply(interaction, { content: 'Selamat datang! Akses server sudah dibuka untukmu.', ephemeral: true });
    } catch {
      await safeReply(interaction, {
        content: 'Gagal memberikan role member. Pastikan posisi role bot lebih tinggi dari role Member.',
        ephemeral: true,
      });
    }
    return true;
  }

  return false;
}

async function handleMarketplaceModals(interaction) {
  if (!interaction.customId.startsWith('ver_email_modal:')) return false;

  const productId = interaction.customId.split(':')[1];
  const product = findProduct(productId);
  const email = interaction.fields.getTextInputValue('buyer_email').trim().toLowerCase();

  if (!product) {
    await safeReply(interaction, { content: 'Produk tidak ditemukan.', ephemeral: true });
    return true;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    await safeReply(interaction, { content: 'Format email tidak valid. Masukkan alamat email yang benar.', ephemeral: true });
    return true;
  }

  // Anti-sharing: 1 email = 1 akun Discord per produk
  const claimedBy = getEmailClaim(interaction.guildId, product.id, email);
  if (claimedBy && claimedBy !== interaction.user.id) {
    await safeReply(interaction, {
      content: `Email \`${email}\` sudah terhubung ke akun Discord lain untuk produk **${product.name}**. Hubungi staf lewat \`/support create\` jika ini kesalahan.`,
      ephemeral: true,
    });
    return true;
  }

  await interaction.deferReply({ ephemeral: true });

  const check = await checkEmailPurchaseWithWebsiteAndLynk({
    email,
    product,
    discordUserId: interaction.user.id,
  });

  if (!check.verified) {
    const failEmbed = new EmbedBuilder()
      .setColor('#ef4444')
      .setTitle(`Verifikasi Gagal — ${product.name}`)
      .setDescription(
        `Email \`${email}\` belum terdaftar sebagai pembeli **${product.name}**.\n\nPastikan kamu memasukkan email yang sama persis dengan saat checkout di **Lynk.id** / website resmi **DapCode**.`
      )
      .setFooter({ text: 'Role produk tidak diberikan sebelum pembelian terverifikasi.' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel('Beli Sekarang')
        .setStyle(ButtonStyle.Link)
        .setURL(product.marketplaceUrl || 'https://lynk.id')
    );

    await safeReply(interaction, { embeds: [failEmbed], components: [row], ephemeral: true });
    return true;
  }

  // Verified! Simpan kepemilikan, kunci email, dan berikan role produk + customer
  claimEmail(interaction.guildId, product.id, email, interaction.user.id);
  grantOwnership({
    guildId: interaction.guildId,
    userId: interaction.user.id,
    productId: product.id,
    orderId: `EMAIL:${email}`,
    grantedBy: `auto:${check.source}`,
  });

  const settings = getGuildSettings(interaction.guildId);
  const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  const botMember = await interaction.guild.members.fetchMe();
  const roleNotes = [];

  if (member && botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
    if (product.roleId) {
      await member.roles.add(product.roleId, `Auto-Verify Email (${check.source})`).catch(() => {
        roleNotes.push(`Gagal pasang role <@&${product.roleId}> (cek hierarki role bot).`);
      });
    }
    if (settings.customerRoleId && !member.roles.cache.has(settings.customerRoleId)) {
      await member.roles.add(settings.customerRoleId, `Customer Terverifikasi (${check.source})`).catch(() => {});
    }
  }

  addAuditLog({
    guildId: interaction.guildId,
    action: 'AUTO_VERIFY_EMAIL',
    actorId: interaction.user.id,
    targetId: product.id,
    details: `source=${check.source}`,
  });

  const okEmbed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle(`Verifikasi Berhasil — ${product.name}`)
    .setDescription(
      `Pembelian **${product.name}** atas email \`${email}\` telah terverifikasi!\nRole akses produk sudah diberikan secara otomatis.${roleNotes.length ? `\n\nCatatan: ${roleNotes.join(' ')}` : ''}`
    )
    .setFooter({ text: 'Gunakan /myproducts untuk melihat produk milikmu • DapCode Assistant' });

  await safeReply(interaction, { embeds: [okEmbed], ephemeral: true });
  return true;
}

// ==========================================
// 3. VOUCH / TESTIMONI TERVERIFIKASI (/setup-vouch, /vouch)
// ==========================================
async function handleSetupVouch(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  updateGuildSettings(interaction.guildId, { vouchChannelId: channel.id });
  await safeReply(interaction, {
    content: `Channel testimoni terverifikasi (\`/vouch\`) berhasil diatur ke <#${channel.id}>!`,
    ephemeral: true,
  });
}

async function handleVouch(interaction) {
  const rl = checkRateLimit(interaction.user.id, 'vouch', 20000);
  if (!rl.allowed) {
    return safeReply(interaction, { content: `Tunggu ${rl.retryAfterSec} detik sebelum mengirim testimoni lagi.`, ephemeral: true });
  }

  const productQuery = interaction.options.getString('product', true);
  const rating = interaction.options.getInteger('rating', true);
  const comment = interaction.options.getString('ulasan', true).trim();
  const product = findProduct(productQuery);

  if (!product) {
    return safeReply(interaction, { content: `Produk \`${productQuery}\` tidak ditemukan.`, ephemeral: true });
  }

  if (!hasOwnership(interaction.guildId, interaction.user.id, product.id)) {
    return safeReply(interaction, {
      content: `Hanya pembeli terverifikasi **${product.name}** yang dapat mengirim testimoni. Klik **Verify Email** terlebih dahulu.`,
      ephemeral: true,
    });
  }

  const vouch = createVouch({
    guildId: interaction.guildId,
    userId: interaction.user.id,
    productId: product.id,
    rating,
    comment,
  });

  // Sync 2 arah: kirim ulasan dari Discord ke API Website jika WEBSITE_VOUCH_WEBHOOK_URL diisi
  if (process.env.WEBSITE_VOUCH_WEBHOOK_URL) {
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.WEBSITE_API_KEY) headers['x-api-key'] = process.env.WEBSITE_API_KEY;
    fetch(process.env.WEBSITE_VOUCH_WEBHOOK_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: vouch.id,
        source: 'discord',
        productId: product.id,
        productName: product.name,
        rating: vouch.rating,
        comment: vouch.comment,
        authorName: interaction.user.globalName || interaction.user.username,
        authorAvatar: interaction.user.displayAvatarURL({ extension: 'png', size: 128 }),
        discordUserId: interaction.user.id,
        createdAt: vouch.createdAt,
      }),
    }).catch((err) => console.error('[Website Vouch Sync] Error:', err.message));
  }

  const stats = getVouchStats(interaction.guildId);
  const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
  const pfp = interaction.user.displayAvatarURL({ extension: 'png', size: 128 });

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setAuthor({ name: `${interaction.user.username} • Verified Buyer`, iconURL: pfp })
    .setTitle(`${stars}  (${rating}/5) — ${product.name}`)
    .setDescription(`"${comment}"`)
    .setThumbnail(pfp)
    .setFooter({ text: `Rata-rata ${stats.avg}/5 dari ${stats.count} testimoni terverifikasi • ${vouch.id}` })
    .setTimestamp();

  const settings = getGuildSettings(interaction.guildId);
  const targetCh = settings.vouchChannelId
    ? await interaction.guild.channels.fetch(settings.vouchChannelId).catch(() => null)
    : interaction.channel;

  if (targetCh?.isTextBased()) {
    await targetCh.send({ embeds: [embed] });
  }

  await safeReply(interaction, {
    content: `Terima kasih atas testimoninya! Ulasan kamu sudah tampil di <#${targetCh?.id || interaction.channelId}>.`,
    ephemeral: true,
  });
}

// Terima ulasan dari Website -> simpan & tampilkan di channel #testimoni Discord
async function broadcastWebsiteVouch(client, rawPayload) {
  const authorName = String(rawPayload.authorName || rawPayload.name || rawPayload.customer || 'Pembeli Website').trim();
  const productQuery = String(rawPayload.productId || rawPayload.productName || rawPayload.product || 'restoflow').trim();
  const product = findProduct(productQuery);
  const productId = product ? product.id : productQuery;
  const productName = product ? product.name : productQuery;
  const rating = Math.max(1, Math.min(5, Number(rawPayload.rating) || 5));
  const comment = String(rawPayload.comment || rawPayload.ulasan || rawPayload.review || '').trim();

  if (!comment) {
    return { delivered: 0, error: 'Comment is required' };
  }

  const db = loadDb();
  let delivered = 0;
  const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);

  for (const [guildId, settings] of Object.entries(db.guildSettings || {})) {
    if (!settings.vouchChannelId) continue;

    const vouch = createVouch({
      guildId,
      userId: `web:${authorName}`,
      productId,
      rating,
      comment,
    });
    const stats = getVouchStats(guildId);

    const embed = new EmbedBuilder()
      .setColor('#38bdf8')
      .setAuthor({ name: `${authorName} • Verified Buyer (Website)` })
      .setTitle(`${stars}  (${rating}/5) — ${productName}`)
      .setDescription(`"${comment.slice(0, 1000)}"`)
      .setFooter({ text: `Rata-rata ${stats.avg}/5 dari ${stats.count} testimoni • ${vouch.id}` })
      .setTimestamp();

    const ch = await client.channels.fetch(settings.vouchChannelId).catch(() => null);
    if (ch?.isTextBased()) {
      await ch.send({ embeds: [embed] }).catch(() => {});
      delivered += 1;
    }
  }

  return { delivered };
}

// Public API untuk Website mengambil daftar ulasan dari Discord
function getPublicVouches(productQuery = null) {
  const db = loadDb();
  let list = [...(db.vouches || [])].reverse();
  if (productQuery) {
    const q = String(productQuery).trim().toLowerCase();
    list = list.filter((v) => String(v.productId || '').toLowerCase() === q);
  }
  const count = list.length;
  const avg = count > 0 ? Number((list.reduce((s, v) => s + v.rating, 0) / count).toFixed(1)) : 0;
  return {
    stats: { count, avg },
    vouches: list.slice(0, 50).map((v) => {
      const prod = findProduct(v.productId);
      return {
        id: v.id,
        source: String(v.userId || '').startsWith('web:') ? 'website' : 'discord',
        authorName: String(v.userId || '').startsWith('web:') ? v.userId.slice(4) : `Discord User`,
        productId: v.productId,
        productName: prod ? prod.name : v.productId,
        rating: v.rating,
        comment: v.comment,
        createdAt: v.createdAt,
      };
    }),
  };
}

// ==========================================
// 4. ETALASE PRODUK PERMANEN (/store-panel)
// ==========================================
async function handleStorePanel(interaction) {
  const channel = interaction.options.getChannel('channel') || interaction.channel;
  const products = listProducts({ includeDisabled: false });

  if (products.length === 0) {
    return safeReply(interaction, { content: 'Belum ada produk aktif di database.', ephemeral: true });
  }

  const product = products[0];
  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle(`DapCode Store — ${product.name}`)
    .setDescription(product.description)
    .addFields(
      { name: 'Harga', value: formatRupiah(product.price), inline: true },
      { name: 'Versi', value: `v${product.version}`, inline: true },
      {
        name: 'Fitur Utama',
        value: (product.features || []).map((f) => `• ${f}`).join('\n') || '—',
      }
    )
    .setFooter({ text: 'DapCode Assistant • Official Store' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('Buy Now')
      .setStyle(ButtonStyle.Link)
      .setURL(product.marketplaceUrl || 'https://lynk.id'),
    new ButtonBuilder()
      .setCustomId(`ver_email_btn:${product.id}`)
      .setLabel('Verify Email')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`prod_view:${product.id}`)
      .setLabel('Detail Produk')
      .setStyle(ButtonStyle.Secondary)
  );

  await channel.send({ embeds: [embed], components: [row] });
  await safeReply(interaction, { content: `Etalase produk permanen berhasil dikirim ke <#${channel.id}>!`, ephemeral: true });
}

// ==========================================
// 5. RULES GATE (/rules-panel) & SHOWCASE AUTO-THREAD (/setup-showcase)
// ==========================================
async function handleRulesPanel(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const memberRole = interaction.options.getRole('member_role', true);

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('Aturan Komunitas DapCode')
    .setDescription(
      [
        '1. Hormati sesama member dan staf.',
        '2. Dilarang spam, promosi tanpa izin, atau menyebarkan link mencurigakan.',
        '3. Dilarang membagikan ulang atau menjual kembali source code resmi DapCode.',
        '4. Gunakan channel sesuai topik dan jaga privasi data pribadi.',
        '',
        'Klik tombol di bawah untuk menyetujui aturan dan membuka akses server.',
      ].join('\n')
    )
    .setFooter({ text: 'DapCode Assistant • Community Rules' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`rules_accept:${memberRole.id}`)
      .setLabel('Setuju & Masuk Server')
      .setStyle(ButtonStyle.Success)
  );

  await channel.send({ embeds: [embed], components: [row] });
  await safeReply(interaction, { content: `Panel Rules berhasil dikirim ke <#${channel.id}>!`, ephemeral: true });
}

async function handleSetupShowcase(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const aktif = interaction.options.getBoolean('aktif');
  const enabled = aktif !== null ? aktif : true;

  updateGuildSettings(interaction.guildId, {
    showcaseChannelId: channel.id,
    showcaseEnabled: enabled,
  });

  await safeReply(interaction, {
    content: enabled
      ? `Showcase Auto-Thread aktif di <#${channel.id}>! Setiap kiriman baru akan otomatis dibuatkan thread diskusi.`
      : `Showcase Auto-Thread di <#${channel.id}> dinonaktifkan.`,
    ephemeral: true,
  });
}

function registerMarketplaceListeners(client) {
  client.on(Events.MessageCreate, async (message) => {
    if (!message.guild || message.author.bot) return;
    const settings = getGuildSettings(message.guild.id);
    if (!settings.showcaseEnabled || settings.showcaseChannelId !== message.channelId) return;

    await message.react('👍').catch(() => {});
    const threadName = `Diskusi — ${message.author.username}`.slice(0, 90);
    await message.startThread({ name: threadName, autoArchiveDuration: 1440 }).catch(() => {});
  });
}

// ==========================================
// 6. WEBSITE ADMIN PANEL NOTIFICATIONS (/setup-website-notif & POST /webhook/website)
// ==========================================
async function handleSetupWebsiteNotif(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const aktif = interaction.options.getBoolean('aktif');
  const enabled = aktif !== null ? aktif : true;

  updateGuildSettings(interaction.guildId, {
    websiteNotifChannelId: channel.id,
    websiteNotifEnabled: enabled,
  });

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle('Notifikasi Website Admin Panel Disimpan')
    .addFields(
      { name: 'Channel Tujuan', value: `<#${channel.id}>`, inline: true },
      { name: 'Status', value: enabled ? 'Aktif' : 'Nonaktif', inline: true },
      { name: 'Endpoint Webhook', value: '`POST https://<CLOUDFLARE-WORKER-KAMU>/webhook/website`' }
    )
    .setFooter({ text: 'DapCode Assistant • Website Notifications' });

  await safeReply(interaction, { embeds: [embed], ephemeral: true });
}

async function broadcastWebsiteNotification(client, rawPayload) {
  const title = String(rawPayload.title || rawPayload.event || 'Notifikasi Website DapCode').slice(0, 200);
  const message = String(rawPayload.message || rawPayload.description || rawPayload.content || '').slice(0, 3500);
  const colorRaw = String(rawPayload.color || '#38bdf8').trim();
  const color = /^#[0-9a-fA-F]{6}$/.test(colorRaw) ? colorRaw : '#38bdf8';
  const url = typeof rawPayload.url === 'string' && rawPayload.url.startsWith('http') ? rawPayload.url : null;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setFooter({ text: 'DapCode Website • Admin Panel' })
    .setTimestamp();

  if (message) embed.setDescription(message);
  if (url) embed.setURL(url);
  if (Array.isArray(rawPayload.fields)) {
    const safeFields = rawPayload.fields
      .filter((f) => f && f.name && f.value)
      .slice(0, 10)
      .map((f) => ({ name: String(f.name).slice(0, 200), value: String(f.value).slice(0, 1000), inline: Boolean(f.inline) }));
    if (safeFields.length > 0) embed.addFields(safeFields);
  }

  // Jika payload mencantumkan channelId khusus, kirim langsung ke channel itu
  if (rawPayload.channelId) {
    const ch = await client.channels.fetch(String(rawPayload.channelId)).catch(() => null);
    if (ch?.isTextBased()) {
      await ch.send({ embeds: [embed] }).catch(() => {});
      return { delivered: 1 };
    }
  }

  const db = loadDb();
  let delivered = 0;
  for (const [, settings] of Object.entries(db.guildSettings || {})) {
    if (!settings.websiteNotifChannelId || settings.websiteNotifEnabled === false) continue;
    const ch = await client.channels.fetch(settings.websiteNotifChannelId).catch(() => null);
    if (!ch || !ch.isTextBased()) continue;
    await ch.send({ embeds: [embed] }).catch(() => {});
    delivered += 1;
  }

  return { delivered };
}

module.exports = {
  broadcastLynkOrder,
  handleSetupLynk,
  handleTestLynk,
  handleVerifyPanel,
  handleMarketplaceButtons,
  handleMarketplaceModals,
  handleSetupVouch,
  handleVouch,
  broadcastWebsiteVouch,
  getPublicVouches,
  handleStorePanel,
  handleRulesPanel,
  handleSetupShowcase,
  handleSetupWebsiteNotif,
  broadcastWebsiteNotification,
  registerMarketplaceListeners,
};
