const path = require('path');
const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { getGuildConfig, updateGuildConfig } = require('../configStore');

const BG_PATH = path.join(__dirname, '..', '..', 'assets', 'welcome-bg.jpg');

function isValidHexColor(hex) {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim());
}

function formatTemplate(text, member) {
  return text
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{username}', member.user.username)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{memberCount}', String(member.guild.memberCount));
}

async function generateWelcomeCardBuffer(member, welcomeCfg) {
  const width = 900;
  const height = 250;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  const bgColor = isValidHexColor(welcomeCfg.bgColor) ? welcomeCfg.bgColor : '#052e16';
  const accent = isValidHexColor(welcomeCfg.accentColor) ? welcomeCfg.accentColor : '#22c55e';

  // Background halus & gelap agar super clean
  try {
    const bgImg = await loadImage(BG_PATH);
    const pad = 24;
    const scale = Math.max((width + pad * 2) / bgImg.width, (height + pad * 2) / bgImg.height);
    const drawW = bgImg.width * scale;
    const drawH = bgImg.height * scale;
    const drawX = (width - drawW) / 2;
    const drawY = (height - drawH) / 2;

    ctx.save();
    ctx.filter = 'blur(8px)';
    ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);
    ctx.restore();

    ctx.fillStyle = 'rgba(2, 20, 12, 0.82)';
    ctx.fillRect(0, 0, width, height);
  } catch {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);
  }

  // Avatar bulat minimalis
  const avatarX = 128;
  const avatarY = height / 2;
  const avatarRadius = 66;

  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarRadius + 3, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  try {
    const avatarUrl = member.user.displayAvatarURL({ extension: 'png', size: 256 });
    const avatarImg = await loadImage(avatarUrl);
    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarX, avatarY, avatarRadius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(
      avatarImg,
      avatarX - avatarRadius,
      avatarY - avatarRadius,
      avatarRadius * 2,
      avatarRadius * 2
    );
    ctx.restore();
  } catch {
    ctx.beginPath();
    ctx.arc(avatarX, avatarY, avatarRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#0f291e';
    ctx.fill();
  }

  // 2 baris teks saja — super simple & elegan
  const textX = 230;
  const displayName = member.user.globalName || member.user.username;

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(`Welcome, ${displayName.slice(0, 20)}`, textX, 118);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.font = '20px sans-serif';
  ctx.fillText(`${member.guild.name}  ·  #${member.guild.memberCount}`, textX, 156);

  return canvas.toBuffer('image/png');
}

async function sendWelcomeForMember(member, overrideChannel = null) {
  const cfg = getGuildConfig(member.guild.id).welcome;
  const channelId = overrideChannel ? overrideChannel.id : cfg.channelId;
  if (!channelId) return false;

  const channel = overrideChannel || member.guild.channels.cache.get(channelId);
  if (!channel || !channel.isTextBased()) return false;

  const buffer = await generateWelcomeCardBuffer(member, cfg);
  const attachment = new AttachmentBuilder(buffer, { name: 'welcome-card.png' });
  const messageText = formatTemplate(
    cfg.subtitle || 'Selamat datang di **{server}**, {user}.',
    member
  );

  await channel.send({
    content: messageText,
    files: [attachment],
  });
  return true;
}

async function handleSetupWelcome(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const judul = interaction.options.getString('judul');
  const pesan = interaction.options.getString('pesan');
  const warna = interaction.options.getString('warna');
  const aktif = interaction.options.getBoolean('aktif');

  if (warna && !isValidHexColor(warna)) {
    return interaction.reply({
      content: 'Format warna harus hex 6 digit, contoh: `#38bdf8` atau `#f43f5e`.',
      ephemeral: true,
    });
  }

  const updated = updateGuildConfig(interaction.guildId, (g) => {
    g.welcome.channelId = channel.id;
    g.welcome.enabled = aktif !== null ? aktif : true;
    if (judul) g.welcome.title = judul.trim();
    if (pesan) g.welcome.subtitle = pesan.trim();
    if (warna) g.welcome.accentColor = warna.trim();
  });

  const embed = new EmbedBuilder()
    .setColor(updated.welcome.accentColor || '#38bdf8')
    .setTitle('Welcome Card Berhasil Diatur')
    .addFields(
      { name: 'Status', value: updated.welcome.enabled ? 'Aktif' : 'Nonaktif', inline: true },
      { name: 'Channel', value: `<#${updated.welcome.channelId}>`, inline: true },
      { name: 'Warna Aksen', value: updated.welcome.accentColor, inline: true },
      { name: 'Judul Kartu', value: updated.welcome.title },
      { name: 'Pesan Sambutan', value: updated.welcome.subtitle }
    )
    .setFooter({ text: 'Gunakan /test-welcome untuk melihat preview kartunya.' });

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function handleTestWelcome(interaction) {
  const cfg = getGuildConfig(interaction.guildId).welcome;
  if (!cfg.channelId) {
    return interaction.reply({
      content: 'Welcome Card belum diatur. Jalankan `/setup-welcome` dulu ya.',
      ephemeral: true,
    });
  }

  await interaction.deferReply({ ephemeral: true });
  const ok = await sendWelcomeForMember(interaction.member);
  if (!ok) {
    return interaction.editReply('Gagal mengirim Welcome Card. Pastikan bot punya izin kirim pesan & lampiran di channel tujuan.');
  }
  await interaction.editReply(`Preview Welcome Card berhasil dikirim ke <#${cfg.channelId}>!`);
}

module.exports = {
  handleSetupWelcome,
  handleTestWelcome,
  sendWelcomeForMember,
};
