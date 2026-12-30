// Pengumuman dari dashboard: kirim sekarang, dijadwalkan, dan riwayatnya.
const { getGuildSettings, updateGuildSettings } = require('../dapcodeStore');
const { fill, buildEmbed } = require('./greetings');
const { pictureAttachment } = require('./pictures');
const { FieldError } = require('../fieldError');

const MAX_QUEUE = 20;
const MAX_HISTORY = 20;
const LATE_LIMIT = 24 * 60 * 60 * 1000;

const readQueue = (guildId) => getGuildSettings(guildId).announceQueue || [];
const readHistory = (guildId) => getGuildSettings(guildId).announceHistory || [];
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function remember(guildId, entry) {
  const rest = readHistory(guildId).filter((x) => x.id !== entry.id);
  updateGuildSettings(guildId, { announceHistory: [entry, ...rest].slice(0, MAX_HISTORY) });
}

async function post(guild, msg) {
  const me = await guild.members.fetchMe();
  const channel = await guild.channels.fetch(msg.channelId);
  const embed = buildEmbed(msg.embed, me);
  const picture = pictureAttachment(guild.id, msg.picture);
  if (embed && picture && !msg.embed.image) embed.setImage(`attachment://${picture.name}`);
  const content = [msg.mention && `@${msg.mention}`, fill(msg.content, me)].filter(Boolean).join('\n').slice(0, 2000);
  await channel.send({
    content: content || undefined,
    embeds: embed ? [embed] : [],
    files: picture ? [picture] : [],
    allowedMentions: { parse: msg.mention ? ['everyone'] : [] },
  });
}

// Dicatat dulu, baru dikirim. Kalau bot mati di tengah jalan, pesannya tidak terkirim dua kali.
async function sendNow(guild, msg, id = newId()) {
  const entry = { id, at: Date.now(), msg, status: 'gagal', error: 'Bot berhenti saat mengirim.' };
  remember(guild.id, entry);
  try {
    await post(guild, msg);
    remember(guild.id, { id, at: entry.at, msg, status: 'terkirim' });
  } catch (err) {
    remember(guild.id, { ...entry, error: [50001, 50013].includes(err.code) ? 'Bot belum punya izin di channel itu.' : err.message });
    throw err;
  }
}

function schedule(guildId, msg, when) {
  const at = Number(when);
  if (!Number.isFinite(at) || at < Date.now() + 30000) throw new FieldError('Pilih waktu yang belum lewat.', 'waktu');
  if (at > Date.now() + 366 * 24 * 60 * 60 * 1000) throw new FieldError('Paling jauh satu tahun dari sekarang.', 'waktu');
  const queue = readQueue(guildId);
  if (queue.length >= MAX_QUEUE) throw new Error(`Paling banyak ${MAX_QUEUE} jadwal sekaligus.`);
  updateGuildSettings(guildId, { announceQueue: [...queue, { id: newId(), at, msg }].sort((a, b) => a.at - b.at) });
}

const cancel = (guildId, id) => updateGuildSettings(guildId, { announceQueue: readQueue(guildId).filter((x) => x.id !== id) });

async function runDue(client) {
  for (const guild of client.guilds.cache.values()) {
    for (const item of readQueue(guild.id).filter((x) => x.at <= Date.now())) {
      cancel(guild.id, item.id);
      if (Date.now() - item.at > LATE_LIMIT) {
        remember(guild.id, { ...item, status: 'gagal', error: 'Bot mati waktu jadwalnya tiba.' });
        continue;
      }
      await sendNow(guild, item.msg, item.id).catch((err) => console.error('[Jadwal] Gagal kirim:', err.message));
    }
  }
}

function startAnnouncementScheduler(client) {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    await runDue(client).catch((err) => console.error('[Jadwal]', err.message));
    busy = false;
  };
  tick();
  setInterval(tick, 20000).unref();
}

module.exports = { readQueue, readHistory, sendNow, schedule, cancel, runDue, startAnnouncementScheduler };
