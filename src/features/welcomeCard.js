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
  const width = 960;
  const height = 300;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  const bgColor = isValidHexColor(welcomeCfg.bgColor) ? welcomeCfg.bgColor : '#052e16';
  const accent = isValidHexColor(welcomeCfg.accentColor) ? welcomeCfg.accentColor : '#22c55e';

  // Background gambar dengan blur halus & scrim gelap elegan
  try {
    const bgImg = await loadImage(BG_PATH);
    const pad = 20;
    const scale = Math.max((width + pad * 2) / bgImg.width, (height + pad * 2) / bgImg.height);
    const drawW = bgImg.width * scale;
    const drawH = bgImg.height * scale;
    const drawX = (width - drawW) / 2;
    const drawY = (height - drawH) / 2;

    ctx.save();
    ctx.filter = 'blur(6px)';
    ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);
    ctx.restore();

    const scrim = ctx.createLinearGradient(0, 0, width, height);
    scrim.addColorStop(0, 'rgba(2, 24, 15, 0.92)');
    scrim.addColorStop(0.6, 'rgba(4, 47, 30, 0.80)');
    scrim.addColorStop(1, 'rgba(2, 24, 15, 0.62)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  } catch {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, bgColor);
    grad.addColorStop(1, '#02180f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Bingkai tipis minimalis
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(16, 16, width - 32, height - 32, 18);
  ctx.stroke();

  // Avatar circle (ring tipis & elegan)
  const avatarX = 148;
  const avatarY = height / 2;
  const avatarRadius = 76;

  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarRadius + 4, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3.5;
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

  // Typography minimal & bersih
  const textX = 264;
  const title = (welcomeCfg.title || 'WELCOME').toUpperCase().slice(0, 28);
  const displayName = member.user.globalName || member.user.username;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 2;

  // Label kecil di atas
  ctx.fillStyle = accent;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(title, textX, 108);

  // Nama utama
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText(displayName.slice(0, 22), textX, 162);

  // Subteks bersih
  ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.font = '20px sans-serif';
  ctx.fillText(`${member.guild.name}  ·  Member #${member.guild.memberCount}`, textX, 202);
  ctx.restore();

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
  const accent = isValidHexColor(cfg.accentColor) ? cfg.accentColor : '#22c55e';
  const messageText = formatTemplate(
    cfg.subtitle || 'Selamat datang di **{server}**, {user}.',
    member
  );

  const embed = new EmbedBuilder()
    .setColor(accent)
    .setDescription(messageText)
    .setImage('attachment://welcome-card.png')
    .setFooter({ text: `${member.guild.name} • Member #${member.guild.memberCount}` });

  await channel.send({
    content: `<@${member.id}>`,
    embeds: [embed],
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
