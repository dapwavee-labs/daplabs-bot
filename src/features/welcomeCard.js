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
  const height = 320;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  const bgColor = isValidHexColor(welcomeCfg.bgColor) ? welcomeCfg.bgColor : '#052e16';
  const accent = isValidHexColor(welcomeCfg.accentColor) ? welcomeCfg.accentColor : '#22c55e';

  // Background gambar Paw Patrol Lookout Tower (aspect-ratio cover + sedikit blur)
  try {
    const bgImg = await loadImage(BG_PATH);
    const pad = 16; // Sedikit lebih besar agar tepi blur tidak transparan
    const scale = Math.max((width + pad * 2) / bgImg.width, (height + pad * 2) / bgImg.height);
    const drawW = bgImg.width * scale;
    const drawH = bgImg.height * scale;
    const drawX = (width - drawW) / 2;
    const drawY = (height - drawH) / 2;

    ctx.save();
    ctx.filter = 'blur(4px)';
    ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);
    ctx.restore();

    // Overlay hijau gelap lebih pekat agar teks super jelas terbaca
    const scrim = ctx.createLinearGradient(0, 0, width, 0);
    scrim.addColorStop(0, 'rgba(5, 46, 22, 0.90)');
    scrim.addColorStop(0.55, 'rgba(6, 78, 59, 0.74)');
    scrim.addColorStop(1, 'rgba(5, 46, 22, 0.45)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, height);
  } catch {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, bgColor);
    grad.addColorStop(1, '#022c22');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Outer frame border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, width - 28, height - 28);

  // Left accent bar
  ctx.fillStyle = accent;
  ctx.fillRect(14, 14, 8, height - 28);

  // Avatar circle
  const avatarX = 160;
  const avatarY = height / 2;
  const avatarRadius = 86;

  // Accent ring behind avatar
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarRadius + 7, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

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
    ctx.fillStyle = '#1e293b';
    ctx.fill();
  }

  // Text section dengan shadow tipis agar kontras maksimal
  const textX = 290;
  const title = (welcomeCfg.title || 'WELCOME').toUpperCase().slice(0, 32);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;

  ctx.fillStyle = accent;
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(title, textX, 108);

  const displayName = member.user.globalName || member.user.username;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(displayName.slice(0, 22), textX, 168);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '24px sans-serif';
  ctx.fillText(`@${member.user.username}  •  ${member.guild.name}`, textX, 208);
  ctx.restore();

  // Member count pill
  const badgeText = `Member #${member.guild.memberCount}`;
  ctx.font = 'bold 20px sans-serif';
  const badgeWidth = ctx.measureText(badgeText).width + 34;
  ctx.fillStyle = 'rgba(5, 46, 22, 0.72)';
  ctx.fillRect(textX, 232, badgeWidth, 38);
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(textX, 232, badgeWidth, 38);
  ctx.fillStyle = '#dcfce7';
  ctx.fillText(badgeText, textX + 17, 258);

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
    cfg.subtitle || 'Selamat datang {user}! Kamu member ke-{memberCount}.',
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
