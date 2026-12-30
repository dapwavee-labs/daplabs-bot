// Catatan aktivitas harian untuk grafik di dashboard. Hanya jumlah dan nama, isi pesan tidak disimpan.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', '..', 'data', 'stats.json');
const KEEP_DAYS = 60;
const KEEP_EVENTS = 20;

let data = {};
let dirty = false;
try {
  data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch {
  // Belum ada catatan.
}

const dayOf = (time) => new Date(time).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });

function flush() {
  if (!dirty) return;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(data));
    fs.renameSync(`${FILE}.tmp`, FILE);
    dirty = false;
  } catch (err) {
    console.error('[Stats] Gagal menyimpan:', err.message);
  }
}

// type: join | leave | message | level | boost. Dengan `name`, kejadiannya ikut masuk daftar terbaru.
function record(guildId, type, name) {
  const guild = (data[guildId] ??= { days: {}, events: [] });
  const day = (guild.days[dayOf(Date.now())] ??= {});
  day[type] = (day[type] || 0) + 1;
  if (name) guild.events = [{ type, name: String(name).slice(0, 40), at: Date.now() }, ...guild.events].slice(0, KEEP_EVENTS);
  for (const old of Object.keys(guild.days).sort().slice(0, -KEEP_DAYS)) delete guild.days[old];
  dirty = true;
}

// 60 hari terakhir berurutan, hari kosong ikut diisi nol.
function readStats(guildId) {
  const guild = data[guildId] || { days: {}, events: [] };
  const days = Array.from({ length: KEEP_DAYS }, (_, i) => {
    const date = dayOf(Date.now() - (KEEP_DAYS - 1 - i) * 86400000);
    const { join = 0, leave = 0, message = 0, level = 0 } = guild.days[date] || {};
    return { date, join, leave, message, level };
  });
  return { days, events: guild.events, since: Object.keys(guild.days).sort()[0] || null };
}

function startStats() {
  setInterval(flush, 30000).unref();
  process.on('exit', flush);
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => process.exit(0));
}

module.exports = { record, readStats, startStats };
