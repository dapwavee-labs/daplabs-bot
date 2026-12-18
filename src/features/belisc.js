const { EmbedBuilder } = require('discord.js');
const { getGuildConfig, updateGuildConfig, getAllGuildConfigs } = require('../configStore');

function normalizeOrder(raw) {
  const id = String(raw.order_id || raw.invoice || raw.id || `ORD-${Date.now()}`);
  const product = String(raw.product || raw.item || raw.title || raw.name || 'Produk Belisc');
  const customer = String(raw.customer || raw.buyer || raw.customer_name || raw.email || 'Customer');
  const amount = raw.total ?? raw.amount ?? raw.price ?? '—';
  const status = String(raw.status || 'PAID').toUpperCase();
  const paymentMethod = String(raw.payment_method || raw.payment || '—');
  const url = raw.url || raw.order_url || null;
  const createdAt = raw.created_at || raw.timestamp || new Date().toISOString();

  return { id, product, customer, amount, status, paymentMethod, url, createdAt };
}

function formatAmount(amount) {
  if (typeof amount === 'number') {
    return `Rp ${amount.toLocaleString('id-ID')}`;
  }
  return String(amount);
}

function buildOrderEmbed(order) {
  const statusColor =
    order.status.includes('PAID') || order.status.includes('SUCCESS') || order.status.includes('DONE')
      ? '#22c55e'
      : order.status.includes('PENDING')
        ? '#f59e0b'
        : '#38bdf8';

  const embed = new EmbedBuilder()
    .setColor(statusColor)
    .setTitle(`Order Baru Belisc — #${order.id}`)
    .addFields(
      { name: 'Produk', value: order.product, inline: false },
      { name: 'Customer', value: order.customer, inline: true },
      { name: 'Total', value: formatAmount(order.amount), inline: true },
      { name: 'Status', value: order.status, inline: true },
      { name: 'Pembayaran', value: order.paymentMethod, inline: true }
    )
    .setTimestamp(new Date(order.createdAt))
    .setFooter({ text: 'Belisc Order Monitor • DapLabsBot' });

  if (order.url) {
    embed.setURL(order.url);
  }
  return embed;
}

async function broadcastBeliscOrder(client, rawOrder) {
  const order = normalizeOrder(rawOrder);
  const allGuilds = getAllGuildConfigs();
  let delivered = 0;

  for (const [guildId, cfg] of Object.entries(allGuilds)) {
    if (!cfg.belisc?.enabled || !cfg.belisc?.channelId) continue;
    if (cfg.belisc.seenOrderIds?.includes(order.id)) continue;

    const channel = await client.channels.fetch(cfg.belisc.channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) continue;

    const mention = cfg.belisc.roleId ? `<@&${cfg.belisc.roleId}>` : undefined;
    await channel.send({
      content: mention,
      embeds: [buildOrderEmbed(order)],
    });

    updateGuildConfig(guildId, (g) => {
      g.belisc.recentOrders = [order, ...(g.belisc.recentOrders || [])].slice(0, 20);
      g.belisc.seenOrderIds = [order.id, ...(g.belisc.seenOrderIds || [])].slice(0, 100);
    });
    delivered += 1;
  }

  return { delivered, order };
}

async function handleSetupBelisc(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const role = interaction.options.getRole('mention_role');
  const aktif = interaction.options.getBoolean('aktif');

  const updated = updateGuildConfig(interaction.guildId, (g) => {
    g.belisc.channelId = channel.id;
    g.belisc.enabled = aktif !== null ? aktif : true;
    g.belisc.roleId = role ? role.id : null;
  });

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle('Integrasi Belisc Berhasil Diatur')
    .addFields(
      { name: 'Status', value: updated.belisc.enabled ? 'Aktif' : 'Nonaktif', inline: true },
      { name: 'Channel Order', value: `<#${updated.belisc.channelId}>`, inline: true },
      {
        name: 'Mention Role',
        value: updated.belisc.roleId ? `<@&${updated.belisc.roleId}>` : 'Tidak ada',
        inline: true,
      }
    )
    .setDescription(
      'Kirim webhook `POST /webhook/belisc` dari website Belisc kamu ke URL hosting bot ini, atau isi `BELISC_API_URL` di `.env` untuk polling otomatis.'
    )
    .setFooter({ text: 'Jalankan /belisc-test untuk simulasi orderan masuk.' });

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function handleBeliscOrders(interaction) {
  const limit = interaction.options.getInteger('jumlah') || 5;
  const cfg = getGuildConfig(interaction.guildId).belisc;
  const orders = (cfg.recentOrders || []).slice(0, limit);

  if (orders.length === 0) {
    return interaction.reply({
      content: 'Belum ada orderan Belisc yang tercatat. Coba `/belisc-test` untuk tes tampilan.',
      ephemeral: true,
    });
  }

  const lines = orders.map(
    (o, i) => `**${i + 1}. #${o.id}** — ${o.product} (${formatAmount(o.amount)}) • \`${o.status}\``
  );

  const embed = new EmbedBuilder()
    .setColor('#38bdf8')
    .setTitle(`Orderan Terbaru Belisc (${orders.length})`)
    .setDescription(lines.join('\n'))
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

async function handleBeliscTest(interaction) {
  const cfg = getGuildConfig(interaction.guildId).belisc;
  if (!cfg.channelId) {
    return interaction.reply({
      content: 'Channel Belisc belum diatur. Jalankan `/setup-belisc` dulu ya.',
      ephemeral: true,
    });
  }

  await interaction.deferReply({ ephemeral: true });
  const sampleOrder = {
    order_id: `TEST-${Math.floor(1000 + Math.random() * 9000)}`,
    product: 'Script Premium Belisc (Simulasi)',
    customer: interaction.user.username,
    total: 75000,
    status: 'PAID',
    payment_method: 'QRIS',
  };

  const result = await broadcastBeliscOrder(interaction.client, sampleOrder);
  await interaction.editReply(
    result.delivered > 0
      ? `Simulasi orderan Belisc berhasil dikirim ke <#${cfg.channelId}>!`
      : 'Gagal mengirim simulasi. Pastikan notifikasi Belisc aktif dan bot punya izin kirim pesan.'
  );
}

function startBeliscPolling(client) {
  const apiUrl = process.env.BELISC_API_URL;
  if (!apiUrl) return;

  const intervalSec = Math.max(15, Number(process.env.BELISC_POLL_INTERVAL_SEC) || 60);
  const apiKey = process.env.BELISC_API_KEY;

  console.log(`[Belisc] Polling API aktif setiap ${intervalSec} detik → ${apiUrl}`);

  const poll = async () => {
    try {
      const headers = { Accept: 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const res = await fetch(apiUrl, { headers });
      if (!res.ok) return;
      const json = await res.json();
      const list = Array.isArray(json) ? json : json.orders || json.data || [];

      for (const item of list.slice(0, 5).reverse()) {
        await broadcastBeliscOrder(client, item);
      }
    } catch (err) {
      console.error('[Belisc] Polling error:', err.message);
    }
  };

  setInterval(poll, intervalSec * 1000);
}

module.exports = {
  broadcastBeliscOrder,
  handleSetupBelisc,
  handleBeliscOrders,
  handleBeliscTest,
  startBeliscPolling,
};
