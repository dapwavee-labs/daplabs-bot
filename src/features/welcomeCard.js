const path = require('path');
const fs = require('fs');
const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { getGuildConfig, updateGuildConfig } = require('../configStore');
const { getGuildSettings } = require('../dapcodeStore');

const BG_PATH = path.join(__dirname, '..', '..', 'assets', 'welcome-latar-bot.jpg');
const FONT_PATH = path.join(__dirname, '..', '..', 'assets', 'font', 'Gantari-Variable.ttf');
const DEFAULT_DISCORD_AVATAR = 'https://cdn.discordapp.com/embed/avatars/0.png';

let fontRegistered = false;
function ensureFontRegistered() {
  if (fontRegistered) return;
  if (fs.existsSync(FONT_PATH)) {
    try {
      GlobalFonts.registerFromPath(FONT_PATH, 'Gantari');
      fontRegistered = true;
    } catch (err) {
      console.error('[WelcomeCard] Gagal mendaftarkan font Gantari:', err.message);
    }
  }
}

function fitText(ctx, rawText, maxWidth, maxSize, minSize, weight) {
  const safeText = String(rawText || 'Member').replace(/[\r\n\t]+/g, ' ').trim() || 'Member';
  let fontSize = maxSize;

  while (fontSize >= minSize) {
    ctx.font = `${weight} ${fontSize}px "Gantari", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    if (ctx.measureText(safeText).width <= maxWidth) {
      return { text: safeText, fontSize };
    }
    fontSize -= 1;
  }

  // Potong dengan tanda titik tiga jika masih lebih lebar dari maxWidth pada minSize
  ctx.font = `${weight} ${minSize}px "Gantari", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  const chars = Array.from(safeText); // Unicode-safe untuk emoji & karakter khusus
  let cut = chars.slice();
  while (cut.length > 1 && ctx.measureText(`${cut.join('')}...`).width > maxWidth) {
    cut.pop();
  }
  return { text: `${cut.join('').trimEnd()}...`, fontSize: minSize };
}

async function generateWelcomeCardBuffer({ displayName, avatarUrl, memberCount }) {
  ensureFontRegistered();

  const width = 1024;
  const height = 450;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 1. Background: aset/welcome-latar-bot.jpg
  try {
    const bgImg = await loadImage(BG_PATH);
    ctx.drawImage(bgImg, 0, 0, width, height);
  } catch {
    ctx.fillStyle = '#0f3d2e';
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Foto profil: lingkaran, pusat (512, 150), radius 82, garis tepi 7 px #FFF6E2
  const avatarX = 512;
  const avatarY = 150;
  const avatarRadius = 82;

  let avatarImg = null;
  if (avatarUrl) {
    avatarImg = await loadImage(avatarUrl).catch(() => null);
  }
  if (!avatarImg) {
    avatarImg = await loadImage(DEFAULT_DISCORD_AVATAR).catch(() => null);
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarRadius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (avatarImg) {
    ctx.drawImage(
      avatarImg,
      avatarX - avatarRadius,
      avatarY - avatarRadius,
      avatarRadius * 2,
      avatarRadius * 2
    );
  } else {
    ctx.fillStyle = '#7bb89a';
    ctx.fillRect(avatarX - avatarRadius, avatarY - avatarRadius, avatarRadius * 2, avatarRadius * 2);
  }
  ctx.restore();

  // Garis tepi 7 px warna #FFF6E2
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarRadius, 0, Math.PI * 2);
  ctx.strokeStyle = '#FFF6E2';
  ctx.lineWidth = 7;
  ctx.stroke();

  // 3. Teks tengah
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // "SELAMAT DATANG": tengah x 512, y 292, 46 px, tebal 800, #FFF6E2
  ctx.fillStyle = '#FFF6E2';
  ctx.font = '800 46px "Gantari", sans-serif';
  ctx.fillText('SELAMAT DATANG', 512, 292, 440);

  // Nama member: tengah x 512, y 335, 32 px -> min 20 px, tebal 700, #FFC857, max width 400 px
  const fittedName = fitText(ctx, displayName, 400, 32, 20, 700);
  ctx.fillStyle = '#FFC857';
  ctx.font = `700 ${fittedName.fontSize}px "Gantari", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.fillText(fittedName.text, 512, 335);

  // "Kamu anggota ke-[jumlah] di DapCode": tengah x 512, y 374, 22 px, tebal 500, #CFE5D6
  const subtitleText = `Kamu anggota ke-${memberCount} di DapCode`;
  const fittedSub = fitText(ctx, subtitleText, 400, 22, 16, 500);
  ctx.fillStyle = '#CFE5D6';
  ctx.font = `500 ${fittedSub.fontSize}px "Gantari", sans-serif`;
  ctx.fillText(fittedSub.text, 512, 374);

  return canvas.toBuffer('image/png');
}

function buildWelcomeMessageText(member) {
  const settings = getGuildSettings(member.guild.id);
  const lines = [
    `Halo <@${member.id}>, makasih udah mampir ke DapCode!`,
    'Di sini tempatnya source code website siap pakai, plus ngobrol bareng yang suka bikin web.',
  ];

  const steps = [];
  if (settings.rulesChannelId) steps.push(`1. Baca <#${settings.rulesChannelId}>`);
  if (settings.getRolesChannelId) steps.push(`2. Pilih peran kamu di <#${settings.getRolesChannelId}>`);
  if (settings.newReleasesChannelId) steps.push(`3. Lihat produk terbaru di <#${settings.newReleasesChannelId}>`);
  if (settings.generalChannelId) steps.push(`4. Kenalan di <#${settings.generalChannelId}>, lagi bikin website apa?`);

  if (steps.length > 0) {
    lines.push('', 'Mulai dari sini:', ...steps);
  }
  return lines.join('\n');
}

async function sendWelcomeForMember(member, overrideChannel = null) {
  const settings = getGuildSettings(member.guild.id);
  const legacyCfg = getGuildConfig(member.guild.id).welcome;
  const channelId = overrideChannel ? overrideChannel.id : settings.welcomeChannelId || legacyCfg.channelId;
  if (!channelId) return false;

  const channel = overrideChannel || (await member.guild.channels.fetch(channelId).catch(() => null));
  if (!channel || !channel.isTextBased()) return false;

  const messageText = buildWelcomeMessageText(member);
  const files = [];

  try {
    const buffer = await generateWelcomeCardBuffer({
      displayName: member.user.globalName || member.user.username,
      avatarUrl: member.user.displayAvatarURL({ extension: 'png', size: 256 }),
      memberCount: member.guild.memberCount,
    });
    files.push(new AttachmentBuilder(buffer, { name: 'welcome-dapcode.png' }));
  } catch (err) {
    // Kalau gambar gagal dibuat, tetap kirim pesan teks
    console.error('[WelcomeCard] Gagal membuat gambar, mengirim pesan teks saja:', err.message);
  }

  // Embed hijau #23896F dengan footer standar DapCode
  const embed = new EmbedBuilder()
    .setColor('#23896F')
    .setDescription(messageText)
    .setFooter({ text: 'DapCode • dapcode.pages.dev' });

  if (files.length > 0) {
    embed.setImage('attachment://welcome-dapcode.png');
  }

  await channel.send({
    embeds: [embed],
    files,
    allowedMentions: { users: [member.id] },
  });
  return true;
}

async function handleSetupWelcome(interaction) {
  const channel = interaction.options.getChannel('channel', true);
  const aktif = interaction.options.getBoolean('aktif');
  const enabled = aktif !== null ? aktif : true;

  updateGuildConfig(interaction.guildId, (g) => {
    g.welcome.channelId = channel.id;
    g.welcome.enabled = enabled;
  });

  const embed = new EmbedBuilder()
    .setColor('#22c55e')
    .setTitle('Welcome Card Diatur')
    .addFields(
      { name: 'Channel Welcome', value: `<#${channel.id}>`, inline: true },
      { name: 'Status', value: enabled ? 'Aktif' : 'Nonaktif', inline: true }
    )
    .setFooter({ text: 'Atur channel rules, get-roles, new-releases, & general lewat /settings.' });

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function handleTestWelcome(interaction) {
  const settings = getGuildSettings(interaction.guildId);
  const legacyCfg = getGuildConfig(interaction.guildId).welcome;
  const targetId = settings.welcomeChannelId || legacyCfg.channelId;

  if (!targetId) {
    return interaction.reply({
      content: 'Channel welcome belum diatur. Atur dulu lewat `/settings` atau `/setup-welcome`.',
      ephemeral: true,
    });
  }

  await interaction.deferReply({ ephemeral: true });
  const ok = await sendWelcomeForMember(interaction.member);
  if (!ok) {
    return interaction.editReply('Gagal mengirim Welcome Card. Pastikan bot punya izin kirim pesan & lampiran di channel tujuan.');
  }
  await interaction.editReply(`Contoh Welcome Card berhasil dikirim ke <#${targetId}>!`);
}

module.exports = {
  generateWelcomeCardBuffer,
  handleSetupWelcome,
  handleTestWelcome,
  sendWelcomeForMember,
};
