const path = require('path');
const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { getGuildConfig, updateGuildConfig } = require('../configStore');

const MASCOT_PATH = path.join(__dirname, '..', '..', 'assets', 'mascot.png');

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

  // Background gradient bernuansa hijau gelap elegan
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, bgColor);
  grad.addColorStop(0.55, '#064e3b');
  grad.addColorStop(1, '#022c22');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Decorative green glow circles
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(width - 115, height / 2, 165, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.14;
  ctx.beginPath();
  ctx.arc(130, height - 30, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle green grid accent lines
  ctx.save();
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 40; x < width; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 14);
    ctx.lineTo(x, height - 14);
    ctx.stroke();
  }
  ctx.restore();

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

  // Text section
  const textX = 290;
  const title = (welcomeCfg.title || 'WELCOME').toUpperCase().slice(0, 32);

  ctx.fillStyle = accent;
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(title, textX, 108);

  const displayName = member.user.globalName || member.user.username;
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(displayName.slice(0, 22), textX, 168);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '24px sans-serif';
  ctx.fillText(`@${member.user.username}  •  ${member.guild.name}`, textX, 208);

  // Member count pill
  const badgeText = `Member #${member.guild.memberCount}`;
  ctx.font = 'bold 20px sans-serif';
  const badgeWidth = ctx.measureText(badgeText).width + 34;
  ctx.fillStyle = 'rgba(34, 197, 94, 0.22)';
  ctx.fillRect(textX, 232, badgeWidth, 38);
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(textX, 232, badgeWidth, 38);
  ctx.fillStyle = '#dcfce7';
  ctx.fillText(badgeText, textX + 17, 258);

  // Mascot Paw Patrol ijo (Rocky) di sisi kanan
  try {
    const mascotImg = await loadImage(MASCOT_PATH);
    const mascotX = width - 125;
    const mascotY = height / 2;
    const mascotR = 82;

    // Outer green glow ring
    ctx.beginPath();
    ctx.arc(mascotX, mascotY, mascotR + 6, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(mascotX, mascotY, mascotR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(
      mascotImg,
      mascotX - mascotR,
      mascotY - mascotR,
      mascotR * 2,
      mascotR * 2
    );
    ctx.restore();
  } catch {
    // Abaikan jika file mascot tidak ditemukan
  }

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
