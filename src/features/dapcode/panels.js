const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const { getGuildSettings, updateGuildSettings, addAuditLog } = require('../../dapcodeStore');
const { safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');

const COLORS = {
  INFO: '#23896F',
  PRODUCT: '#F07A24',
  DONATION: '#FFC857',
  WARNING: '#E5484D',
};

const FOOTER_TEXT = 'DapCode • dapcode.pages.dev';

function chMention(id, fallbackName) {
  return id ? `<#${id}>` : `#${fallbackName}`;
}

function buildRulesPanel(settings) {
  const dontChatRef = chMention(settings.honeypotChannelId || settings.dontChatChannelId, 'dont-chat');
  const embed = new EmbedBuilder()
    .setColor(COLORS.INFO)
    .setTitle('📜 Peraturan DapCode')
    .setDescription(
      [
        '1. Saling sopan. Tanpa SARA, hinaan, dan konten dewasa.',
        '2. Jangan spam atau promosi tanpa izin admin.',
        '3. ZIP yang dibeli boleh dipakai untuk usaha sendiri atau proyek klien, tapi tidak boleh dijual ulang atau dibagikan sebagai source code.',
        '4. Jangan kirim password, kode OTP, token, atau data kartu ke siapa pun, termasuk admin.',
        '5. Beli hanya lewat dapcode.pages.dev atau lynk.id/dapwave.',
        `6. Jangan menulis apa pun di ${dontChatRef}. Akunmu akan otomatis di-ban.`,
        '',
        'Melanggar bisa kena peringatan, timeout, atau ban.',
      ].join('\n')
    )
    .setFooter({ text: FOOTER_TEXT });

  return { embeds: [embed], components: [] };
}

function buildFaqPanel(settings) {
  const openTicketRef = chMention(settings.openTicketChannelId || settings.supportPanelChannelId, 'open-ticket');
  const embed = new EmbedBuilder()
    .setColor(COLORS.INFO)
    .setTitle('❓ Yang sering ditanya')
    .setDescription(
      [
        '**Apa yang saya dapat?**',
        'File ZIP berisi source code dan panduan pemasangan.',
        '',
        '**Bayarnya lewat mana?**',
        'Lewat Lynk.id, dari tombol beli di dapcode.pages.dev.',
        '',
        '**Boleh dipakai untuk klien?**',
        'Boleh. Yang tidak boleh adalah menjual ulang atau membagikan source code-nya.',
        '',
        '**Bisa refund?**',
        'Tidak, karena produknya digital. Cek demo dan detailnya dulu sebelum membeli.',
        '',
        '**Dibuat pakai AI?**',
        'Ada bagian yang dibantu AI.',
        '',
        '**Ada masalah setelah beli?**',
        `Buat tiket di ${openTicketRef}.`,
      ].join('\n')
    )
    .setFooter({ text: FOOTER_TEXT });

  return { embeds: [embed], components: [] };
}

function buildOpenTicketPanel(settings) {
  const faqRef = chMention(settings.faqChannelId, 'faq');
  const embed = new EmbedBuilder()
    .setColor(COLORS.INFO)
    .setTitle('🎫 Butuh bantuan?')
    .setDescription(
      `Buat tiket privat untuk pertanyaan pembelian, pemasangan, atau produk DapCode. Siapkan nama produk dan jelaskan masalahnya. Cek ${faqRef} dulu, siapa tahu jawabannya sudah ada.`
    )
    .setFooter({ text: FOOTER_TEXT });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('sup_panel_create')
      .setLabel('Buat tiket')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('sup_panel_mine')
      .setLabel('Tiket saya')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('sup_panel_guide')
      .setLabel('Panduan')
      .setStyle(ButtonStyle.Primary)
  );

  return { embeds: [embed], components: [row] };
}

const PANEL_BUILDERS = {
  rules: {
    label: 'rules',
    channelKey: 'rulesChannelId',
    msgKey: 'rulesPanelMessageId',
    build: buildRulesPanel,
  },
  faq: {
    label: 'faq',
    channelKey: 'faqChannelId',
    msgKey: 'faqMessageId',
    build: buildFaqPanel,
  },
  'open-ticket': {
    label: 'open-ticket',
    channelKey: 'openTicketChannelId',
    msgKey: 'supportPanelMessageId',
    build: buildOpenTicketPanel,
  },
};

async function upsertPanelToChannel(guild, guildId, panelKey, targetChannel, saveMessageId = true) {
  const def = PANEL_BUILDERS[panelKey];
  if (!def) return { ok: false, error: 'Panel tidak dikenal.' };

  const settings = getGuildSettings(guildId);
  const payload = def.build(settings);

  if (saveMessageId && settings[def.msgKey]) {
    const existing = await targetChannel.messages.fetch(settings[def.msgKey]).catch(() => null);
    if (existing) {
      await existing.edit(payload);
      return { ok: true, action: 'edited', channelId: targetChannel.id };
    }
  }

  const sent = await targetChannel.send(payload);
  if (saveMessageId) {
    updateGuildSettings(guildId, {
      [def.channelKey]: targetChannel.id,
      [def.msgKey]: sent.id,
    });
  }
  return { ok: true, action: 'sent', channelId: targetChannel.id };
}

async function handleSetupPanels(interaction) {
  if (!isStaffOrAdmin(interaction.member)) {
    return safeReply(interaction, { content: 'Perintah `/setup-panels` khusus untuk admin.', ephemeral: true });
  }

  const target = interaction.options.getString('target', true);
  const settings = getGuildSettings(interaction.guildId);

  const keys = target === 'batch1' ? ['rules', 'faq', 'open-ticket'] : [target];
  const previewEmbeds = keys.map((k) => PANEL_BUILDERS[k].build(settings).embeds[0]);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`panel_pub:live:${target}:${interaction.user.id}`)
      .setLabel('Kirim ke Channel Asli')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`panel_pub:preview:${target}:${interaction.user.id}`)
      .setLabel('Kirim Contoh ke bot-setup')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`panel_pub:cancel:${target}:${interaction.user.id}`)
      .setLabel('Batal')
      .setStyle(ButtonStyle.Secondary)
  );

  await safeReply(interaction, {
    content: `**Pratinjau Panel (${keys.join(', ')})** — Hanya terlihat oleh admin. Pilih tujuan pengiriman di bawah:`,
    embeds: previewEmbeds,
    components: [row],
    ephemeral: true,
  });
}

async function handlePanelButtons(interaction) {
  if (!interaction.customId.startsWith('panel_pub:')) return false;

  const [, mode, target, actorId] = interaction.customId.split(':');
  if (!isStaffOrAdmin(interaction.member) || interaction.user.id !== actorId) {
    await safeReply(interaction, { content: 'Pratinjau ini hanya dapat dikonfirmasi oleh admin yang membukanya.', ephemeral: true });
    return true;
  }

  if (mode === 'cancel') {
    await interaction.update({ content: 'Pengiriman panel dibatalkan.', embeds: [], components: [] });
    return true;
  }

  await interaction.deferUpdate();
  const settings = getGuildSettings(interaction.guildId);
  const keys = target === 'batch1' ? ['rules', 'faq', 'open-ticket'] : [target];
  const results = [];

  for (const key of keys) {
    const def = PANEL_BUILDERS[key];
    let targetChannel = null;

    if (mode === 'preview') {
      const botSetupId = settings.botSetupChannelId || interaction.channelId;
      targetChannel = await interaction.guild.channels.fetch(botSetupId).catch(() => interaction.channel);
    } else {
      const configuredId = settings[def.channelKey] || (key === 'open-ticket' ? settings.supportPanelChannelId : null);
      if (!configuredId) {
        results.push(`• **${def.label}**: gagal (channel belum diatur di \`/settings\`)`);
        continue;
      }
      targetChannel = await interaction.guild.channels.fetch(configuredId).catch(() => null);
    }

    if (!targetChannel?.isTextBased()) {
      results.push(`• **${def.label}**: gagal (channel tidak ditemukan)`);
      continue;
    }

    const res = await upsertPanelToChannel(
      interaction.guild,
      interaction.guildId,
      key,
      targetChannel,
      mode === 'live'
    );
    results.push(
      `• **${def.label}**: ${res.action === 'edited' ? 'diperbarui (edit)' : 'dikirim'} ke <#${res.channelId}>`
    );
  }

  addAuditLog({
    guildId: interaction.guildId,
    action: `SETUP_PANELS_${mode.toUpperCase()}`,
    actorId: interaction.user.id,
    targetId: target,
    details: results.join(' | '),
  });

  await interaction.editReply({
    content: `**Hasil Pengiriman Panel:**\n${results.join('\n')}`,
    embeds: [],
    components: [],
  });
  return true;
}

module.exports = {
  COLORS,
  FOOTER_TEXT,
  buildRulesPanel,
  buildFaqPanel,
  buildOpenTicketPanel,
  handleSetupPanels,
  handlePanelButtons,
};
