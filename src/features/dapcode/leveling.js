const fs = require('fs');
const path = require('path');
const {
  AttachmentBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
} = require('discord.js');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { getBadgeTiers } = require('../../configStore');
const { record } = require('../stats');
const {
  getGuildSettings,
  addUserXp,
  getUserRank,
  getLevelLeaderboard,
} = require('../../dapcodeStore');
const { safeReply } = require('../../utils/rateLimiter');
const { isStaffOrAdmin } = require('./help');

const ROOT_DIR = path.join(__dirname, '..', '..', '..');
const LEVEL_ASSET_DIR = path.join(ROOT_DIR, 'aset', 'level');
const FONT_PATH = path.join(ROOT_DIR, 'assets', 'font', 'Gantari-Variable.ttf');
const DEFAULT_DISCORD_AVATAR = 'https://cdn.discordapp.com/embed/avatars/0.png';

const xpCooldowns = new Map();

let fontRegistered = false;
function ensureFontRegistered() {
  if (fontRegistered) return;
  if (fs.existsSync(FONT_PATH)) {
    try {
      GlobalFonts.registerFromPath(FONT_PATH, 'Gantari');
      fontRegistered = true;
    } catch (err) {
      console.error('[Leveling] Gagal daftar font Gantari:', err.message);
    }
  }
}

function formatNumber(n) {
  return Math.max(0, Math.floor(Number(n) || 0)).toLocaleString('id-ID');
}

function getBadgeForLevel(level) {
  const tiers = getBadgeTiers();
  const lvl = Math.max(1, Number(level) || 1);
  return tiers.find((t) => lvl >= t.minLevel) || tiers[tiers.length - 1];
}

function fitText70(ctx, rawText, maxWidth, baseSize, weight) {
  const safeText = String(rawText || 'Member').replace(/[\r\n\t]+/g, ' ').trim() || 'Member';
  const minSize = Math.max(10, Math.round(baseSize * 0.7));
  let fontSize = baseSize;

  while (fontSize >= minSize) {
    ctx.font = `${weight} ${fontSize}px "Gantari", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
    if (ctx.measureText(safeText).width <= maxWidth) {
      return { text: safeText, fontSize };
    }
    fontSize -= 1;
  }

  ctx.font = `${weight} ${minSize}px "Gantari", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  const chars = Array.from(safeText);
  const cut = chars.slice();
  while (cut.length > 1 && ctx.measureText(`${cut.join('')}...`).width > maxWidth) {
    cut.pop();
  }
  return { text: `${cut.join('').trimEnd()}...`, fontSize: minSize };
}

async function loadAvatarImage(avatarUrl) {
  if (avatarUrl) {
    const img = await loadImage(avatarUrl).catch(() => null);
    if (img) return img;
  }
  return loadImage(DEFAULT_DISCORD_AVATAR).catch(() => null);
}

// ==========================================
// 1. KARTU NAIK LEVEL (480 x 120 px)
// ==========================================
async function generateLevelUpCardBuffer({ displayName, avatarUrl, level }) {
  ensureFontRegistered();

  const width = 480;
  const height = 120;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // Latar 480 x 120
  const bgPath = path.join(LEVEL_ASSET_DIR, 'latar-naik-level.png');
  try {
    const bg = await loadImage(bgPath);
    ctx.drawImage(bg, 0, 0, width, height);
  } catch {
    ctx.fillStyle = '#0f3d2e';
    ctx.fillRect(0, 0, width, height);
  }

  // Foto profil: lingkaran, pusat (58, 56), radius 37, garis tepi 4 px #FFF6E2
  const avatarImg = await loadAvatarImage(avatarUrl);
  ctx.save();
  ctx.beginPath();
  ctx.arc(58, 56, 37, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(avatarImg, 58 - 37, 56 - 37, 74, 74);
  } else {
    ctx.fillStyle = '#7bb89a';
    ctx.fillRect(58 - 37, 56 - 37, 74, 74);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(58, 56, 37, 0, Math.PI * 2);
  ctx.strokeStyle = '#FFF6E2';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Teks kiri
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // "Naik level!": x 112, y 42, 17 px, tebal 700, #FFC857
  ctx.fillStyle = '#FFC857';
  ctx.font = '700 17px "Gantari", sans-serif';
  ctx.fillText('Naik level!', 112, 42);

  // Nama member: x 112, y 69, 25 px, tebal 800, #FFF6E2, lebar maks 170 px
  const fittedName = fitText70(ctx, displayName, 170, 25, 800);
  ctx.fillStyle = '#FFF6E2';
  ctx.font = `800 ${fittedName.fontSize}px "Gantari", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.fillText(fittedName.text, 112, 69);

  // "Sekarang Level X": x 112, y 91, 15 px, tebal 600, #CFE5D6
  ctx.fillStyle = '#CFE5D6';
  ctx.font = '600 15px "Gantari", sans-serif';
  ctx.fillText(`Sekarang Level ${level}`, 112, 91);

  // Lencana: 74 x 74 px, pusat (332, 54)
  const badge = getBadgeForLevel(level);
  const badgePath = path.join(LEVEL_ASSET_DIR, 'lencana', badge.file);
  try {
    const badgeImg = await loadImage(badgePath);
    ctx.drawImage(badgeImg, 332 - 37, 54 - 37, 74, 74);
  } catch (err) {
    console.warn('[Leveling] Lencana tidak ditemukan:', badgePath);
  }

  return canvas.toBuffer('image/png');
}

// ==========================================
// 2. KARTU /rank (1440 x 400 px)
// ==========================================
async function generateRankCardBuffer({ displayName, avatarUrl, level, rank, xp, nextXp }) {
  ensureFontRegistered();

  const width = 1440;
  const height = 400;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // Latar 1440 x 400
  const bgPath = path.join(LEVEL_ASSET_DIR, 'latar-rank.png');
  try {
    const bg = await loadImage(bgPath);
    ctx.drawImage(bg, 0, 0, width, height);
  } catch {
    ctx.fillStyle = '#0f3d2e';
    ctx.fillRect(0, 0, width, height);
  }

  // Foto profil: lingkaran, pusat (184, 200), radius 116, garis tepi 12 px #FFF6E2
  const avatarImg = await loadAvatarImage(avatarUrl);
  ctx.save();
  ctx.beginPath();
  ctx.arc(184, 200, 116, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(avatarImg, 184 - 116, 200 - 116, 232, 232);
  } else {
    ctx.fillStyle = '#7bb89a';
    ctx.fillRect(184 - 116, 200 - 116, 232, 232);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(184, 200, 116, 0, Math.PI * 2);
  ctx.strokeStyle = '#FFF6E2';
  ctx.lineWidth = 12;
  ctx.stroke();

  // Teks kiri
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Nama: x 352, y 116, 68 px, tebal 800, #FFF6E2, lebar maks 760 px
  const fittedName = fitText70(ctx, displayName, 760, 68, 800);
  ctx.fillStyle = '#FFF6E2';
  ctx.font = `800 ${fittedName.fontSize}px "Gantari", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.fillText(fittedName.text, 352, 116);

  // "Level X": x 352, y 176, 44 px, tebal 800, #FFC857
  const safeLevel = Math.max(1, Number(level) || 1);
  const levelLabel = `Level ${safeLevel}`;
  ctx.fillStyle = '#FFC857';
  ctx.font = '800 44px "Gantari", sans-serif';
  ctx.fillText(levelLabel, 352, 176);
  const levelTextWidth = ctx.measureText(levelLabel).width;

  // Lencana 56 x 56 px, pusat y 162, jarak 40 px setelah tulisan level
  const badge = getBadgeForLevel(safeLevel);
  const badgeX = Math.round(352 + levelTextWidth + 40);
  const badgeY = 162 - 28;
  const badgePath = path.join(LEVEL_ASSET_DIR, 'lencana', badge.file);
  try {
    const badgeImg = await loadImage(badgePath);
    ctx.drawImage(badgeImg, badgeX, badgeY, 56, 56);
  } catch (err) {
    console.warn('[Leveling] Lencana tidak ditemukan:', badgePath);
  }

  // Nama lencana: jarak 14 px setelah lencana, y 176, 36 px, tebal 600, #CFE5D6
  ctx.fillStyle = '#CFE5D6';
  ctx.font = '600 36px "Gantari", sans-serif';
  ctx.fillText(badge.name, badgeX + 56 + 14, 176);

  // Peringkat kanan: "#3" rata kanan x 1352, y 116, 68 px, tebal 800, #FFF6E2
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFF6E2';
  ctx.font = '800 68px "Gantari", sans-serif';
  ctx.fillText(`#${rank}`, 1352, 116);

  // "di server": rata kanan x 1352, y 164, 30 px, tebal 600, #CFE5D6
  ctx.fillStyle = '#CFE5D6';
  ctx.font = '600 30px "Gantari", sans-serif';
  ctx.fillText('di server', 1352, 164);

  // Bar XP: x 352, y 264, 1000 x 52 px, sudut 26 px
  const barX = 352;
  const barY = 264;
  const barW = 1000;
  const barH = 52;
  const barR = 26;

  const ratio = nextXp > 0 ? Math.max(0, Math.min(1, xp / nextXp)) : 0;
  const fillW = Math.round(barW * ratio);

  if (fillW > 0) {
    ctx.save();
    // Clip ke wadah rounded pill 1000 x 52
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, barR);
    ctx.closePath();
    ctx.clip();

    // Isi #23896F dengan ujung membulat
    ctx.fillStyle = '#23896F';
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(fillW, barR * 1.2), barH, barR);
    ctx.fill();

    // Clip lagi ke area isi bar agar ombak hanya di dalam isi bar
    ctx.beginPath();
    ctx.roundRect(barX, barY, fillW, barH, barR);
    ctx.closePath();
    ctx.clip();

    // Satu garis ombak tipis #FFF6E2 di dalam isi bar
    ctx.strokeStyle = '#FFF6E2';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const midY = barY + barH / 2 - 2;
    const amp = 5;
    const freq = (Math.PI * 2) / 145;
    for (let x = barX; x <= barX + fillW; x += 4) {
      const y = midY + Math.sin((x - barX) * freq) * amp;
      if (x === barX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Teks XP bawah bar
  ctx.textAlign = 'left';
  ctx.fillStyle = '#CFE5D6';
  ctx.font = '600 32px "Gantari", sans-serif';
  ctx.fillText(`${formatNumber(xp)} dari ${formatNumber(nextXp)} XP`, 352, 366);

  const remaining = Math.max(0, nextXp - xp);
  ctx.textAlign = 'right';
  ctx.fillText(`${formatNumber(remaining)} XP lagi ke Level ${safeLevel + 1}`, 1352, 366);

  // dapi-renang.png: lebar 184 px, y 158, titik tengah X di ujung isi bar, digambar paling akhir & tidak keluar kartu
  const dapiPath = path.join(LEVEL_ASSET_DIR, 'dapi-renang.png');
  try {
    const dapiImg = await loadImage(dapiPath);
    const dapiW = 184;
    const dapiH = Math.round((dapiImg.height / dapiImg.width) * dapiW);
    const fillEndX = barX + fillW;
    const clampedX = Math.max(barX - 16, Math.min(width - dapiW - 12, Math.round(fillEndX - dapiW / 2)));
    ctx.drawImage(dapiImg, clampedX, 158, dapiW, dapiH);
  } catch (err) {
    console.warn('[Leveling] dapi-renang.png tidak ditemukan:', dapiPath);
  }

  return canvas.toBuffer('image/png');
}

// ==========================================
// 3. COMMAND HANDLERS: /rank, /top, /test-level-cards
// ==========================================
async function handleRank(interaction) {
  await interaction.deferReply();
  const target = interaction.options.getUser('user') || interaction.user;
  const data = getUserRank(interaction.guildId, target.id);
  const displayLevel = Math.max(1, data.level || 1);

  const buffer = await generateRankCardBuffer({
    displayName: target.globalName || target.username,
    avatarUrl: target.displayAvatarURL({ extension: 'png', size: 256 }),
    level: displayLevel,
    rank: data.rank,
    xp: data.xp,
    nextXp: data.nextXp,
  });

  // Tanpa embed dan tanpa teks tambahan
  await safeReply(interaction, {
    files: [new AttachmentBuilder(buffer, { name: 'rank-dapcode.png' })],
  });
}

async function buildTopPage(guild, guildId, callerId, pageIndex) {
  const all = getLevelLeaderboard(guildId, 100);
  const settings = getGuildSettings(guildId);
  const generalRef = settings.generalChannelId ? `<#${settings.generalChannelId}>` : '#general';

  if (all.length === 0) {
    const empty = new EmbedBuilder()
      .setColor('#FFC857')
      .setTitle('🏆 Paling aktif di DapCode')
      .setDescription(`Belum ada yang masuk daftar. Mulai ngobrol di ${generalRef}.`)
      .setFooter({ text: 'DapCode • dapcode.pages.dev' });
    return { embed: empty, components: [] };
  }

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
  const safePage = Math.max(0, Math.min(pageIndex, totalPages - 1));
  const slice = all.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const lines = [];
  for (let i = 0; i < slice.length; i += 1) {
    const entry = slice[i];
    const pos = safePage * pageSize + i + 1;
    const member = await guild.members.fetch(entry.userId).catch(() => null);
    const name = member?.user?.globalName || member?.user?.username || `User ${entry.userId.slice(-4)}`;
    const lvl = Math.max(1, entry.level || 1);
    const totalXp = entry.xp + lvl * 100;
    const text = `${pos}. ${name}, Level ${lvl}, ${formatNumber(totalXp)} XP`;
    lines.push(pos <= 3 ? `**${text}**` : `**${pos}.** ${name}, Level ${lvl}, ${formatNumber(totalXp)} XP`);
  }

  const callerIdx = all.findIndex((u) => u.userId === callerId);
  if (callerIdx >= 10) {
    lines.push('', `Kamu ada di peringkat ${callerIdx + 1}.`);
  }

  const embed = new EmbedBuilder()
    .setColor('#FFC857')
    .setTitle('🏆 Paling aktif di DapCode')
    .setDescription(lines.join('\n'))
    .setFooter({ text: `Halaman ${safePage + 1} dari ${totalPages} • DapCode • dapcode.pages.dev` });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`top_page:${safePage - 1}:${callerId}`)
      .setLabel('Sebelumnya')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage === 0),
    new ButtonBuilder()
      .setCustomId(`top_page:${safePage + 1}:${callerId}`)
      .setLabel('Berikutnya')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= totalPages - 1)
  );

  return { embed, components: [row] };
}

async function handleTop(interaction) {
  await interaction.deferReply();
  const { embed, components } = await buildTopPage(interaction.guild, interaction.guildId, interaction.user.id, 0);
  await safeReply(interaction, { embeds: [embed], components });
}

async function handleTopButtons(interaction) {
  if (!interaction.customId.startsWith('top_page:')) return false;
  const [, pageStr, callerId] = interaction.customId.split(':');
  const { embed, components } = await buildTopPage(
    interaction.guild,
    interaction.guildId,
    callerId || interaction.user.id,
    Number(pageStr) || 0
  );
  await interaction.update({ embeds: [embed], components });
  return true;
}

// Command contoh ke bot-setup: naik level (pendek & 32 huruf), /rank (0%, 62%, 100%), dan /top
async function handleTestLevelCards(interaction) {
  if (!isStaffOrAdmin(interaction.member)) {
    return safeReply(interaction, { content: 'Perintah ini khusus admin.', ephemeral: true });
  }

  await interaction.deferReply({ ephemeral: true });
  const settings = getGuildSettings(interaction.guildId);
  const targetId = settings.botSetupChannelId || interaction.channelId;
  const ch = await interaction.guild.channels.fetch(targetId).catch(() => interaction.channel);
  const avatarUrl = interaction.user.displayAvatarURL({ extension: 'png', size: 256 });

  // 1. Naik level — nama pendek + lencana baru
  const lvShort = await generateLevelUpCardBuffer({ displayName: 'Daffa', avatarUrl, level: 5 });
  await ch.send({
    content: `<@${interaction.user.id}> naik ke Level 5 dan dapat lencana Kerang!`,
    files: [new AttachmentBuilder(lvShort, { name: 'naik-level-pendek.png' })],
    allowedMentions: { users: [interaction.user.id] },
  });

  // 2. Naik level — nama 32 huruf
  const lvLong = await generateLevelUpCardBuffer({
    displayName: 'MuhammadDaffaFarzanaDeveloperWeb',
    avatarUrl,
    level: 10,
  });
  await ch.send({
    content: `<@${interaction.user.id}> naik ke Level 10 dan dapat lencana Ikan!`,
    files: [new AttachmentBuilder(lvLong, { name: 'naik-level-32huruf.png' })],
    allowedMentions: { users: [interaction.user.id] },
  });

  // 3. /rank XP 0%, 62%, 100%
  for (const sample of [
    { xp: 0, nextXp: 500, file: 'rank-0pct.png' },
    { xp: 310, nextXp: 500, file: 'rank-62pct.png' },
    { xp: 500, nextXp: 500, file: 'rank-100pct.png' },
  ]) {
    const buf = await generateRankCardBuffer({
      displayName: interaction.user.globalName || interaction.user.username,
      avatarUrl,
      level: 7,
      rank: 3,
      xp: sample.xp,
      nextXp: sample.nextXp,
    });
    await ch.send({ files: [new AttachmentBuilder(buf, { name: sample.file })] });
  }

  // 4. /top
  const { embed, components } = await buildTopPage(interaction.guild, interaction.guildId, interaction.user.id, 0);
  await ch.send({ embeds: [embed], components });

  await safeReply(interaction, {
    content: `Semua contoh kartu (naik level pendek & 32 huruf, /rank 0%/62%/100%, dan /top) berhasil dikirim ke <#${ch.id}>!`,
    ephemeral: true,
  });
}

// ==========================================
// 4. LISTENER XP & NOTIF NAIK LEVEL
// ==========================================
const LEVEL_DEFAULTS = { enabled: true, channelId: null, multiplier: 1, card: true, message: '', roles: [] };

function getLevelConfig(guildId) {
  return { ...LEVEL_DEFAULTS, ...getGuildSettings(guildId).level };
}

async function sendLevelUp(channel, user, level, gotNewBadge, cfg) {
  const badge = getBadgeForLevel(level).name;
  const fallback = gotNewBadge
    ? '{user} naik ke Level {level} dan dapat lencana {badge}!'
    : '{user} naik ke Level {level}. Mantap, lanjut terus!';
  const values = { user: `<@${user.id}>`, username: user.globalName || user.username, level: String(level), badge };
  const content = (cfg.message || fallback).replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all).slice(0, 2000);

  const files = [];
  if (cfg.card) {
    try {
      const buf = await generateLevelUpCardBuffer({
        displayName: user.globalName || user.username,
        avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 }),
        level,
      });
      files.push(new AttachmentBuilder(buf, { name: 'naik-level.png' }));
    } catch (err) {
      console.error('[Leveling] Gagal render kartu naik level:', err.message);
    }
  }
  // Tanpa embed, hanya sebut member
  await channel.send({ content, files, allowedMentions: { users: [user.id] } });
}

function registerLevelingListener(client) {
  client.on(Events.MessageCreate, async (message) => {
    if (!message.guild || message.author.bot) return;
    const cfg = getLevelConfig(message.guild.id);
    if (!cfg.enabled) return;

    const key = `${message.guild.id}:${message.author.id}`;
    const now = Date.now();
    if ((xpCooldowns.get(key) || 0) > now) return;
    xpCooldowns.set(key, now + 45000);

    const beforeBadge = getBadgeForLevel(Math.max(1, getUserRank(message.guild.id, message.author.id).level || 1));
    const gain = Math.round((12 + Math.floor(Math.random() * 9)) * cfg.multiplier);
    const res = addUserXp(message.guild.id, message.author.id, gain);
    if (!res.leveledUp) return;

    const level = Math.max(1, res.level);
    record(message.guild.id, 'level', message.author.globalName || message.author.username);
    const earned = cfg.roles.filter((r) => r.level <= level).map((r) => r.roleId);
    const missing = earned.filter((id) => message.member && !message.member.roles.cache.has(id));
    for (const id of missing) {
      await message.member.roles
        .add(id, `Hadiah Level ${level}`)
        .catch((err) => console.error('[Leveling] Gagal pasang role hadiah:', err.message));
    }

    const channel =
      (cfg.channelId && (await message.guild.channels.fetch(cfg.channelId).catch(() => null))) || message.channel;
    const gotNewBadge = getBadgeForLevel(level).name !== beforeBadge.name;
    await sendLevelUp(channel, message.author, level, gotNewBadge, cfg).catch(() => {});
  });
}

module.exports = {
  ensureFontRegistered,
  fitText70,
  generateLevelUpCardBuffer,
  generateRankCardBuffer,
  handleRank,
  handleTop,
  handleTopButtons,
  handleTestLevelCards,
  registerLevelingListener,
  getLevelConfig,
  sendLevelUp,
};
