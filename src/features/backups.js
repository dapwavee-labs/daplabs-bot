// Cadangan pengaturan server. Isinya hanya pengaturan, tanpa token atau kunci.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', '..', 'data', 'cadangan');
const KEEP = 10;
const FORMAT = 'dapcode-bot';

const dirOf = (guildId) => path.join(DIR, String(guildId).replace(/\D/g, ''));
const pack = (guild, data) => ({ format: FORMAT, version: 1, guildId: guild.id, guildName: guild.name, createdAt: Date.now(), ...data });

function listBackups(guildId) {
  try {
    return fs
      .readdirSync(dirOf(guildId))
      .map((f) => /^(\d+)-(harian|manual|sebelum-pulih)\.json$/.exec(f))
      .filter(Boolean)
      .map(([, at, reason]) => ({ id: `${at}-${reason}`, at: Number(at), reason }))
      .sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

function saveBackup(guild, data, reason) {
  fs.mkdirSync(dirOf(guild.id), { recursive: true });
  fs.writeFileSync(path.join(dirOf(guild.id), `${Date.now()}-${reason}.json`), JSON.stringify(pack(guild, data)));
  for (const old of listBackups(guild.id).slice(KEEP)) fs.rmSync(path.join(dirOf(guild.id), `${old.id}.json`), { force: true });
}

function readBackup(guildId, id) {
  if (!listBackups(guildId).some((b) => b.id === id)) throw new Error('Cadangan itu tidak ditemukan.');
  return JSON.parse(fs.readFileSync(path.join(dirOf(guildId), `${id}.json`), 'utf8'));
}

function checkBackup(guildId, file) {
  if (file?.format !== FORMAT || !file.modules || typeof file.modules !== 'object') throw new Error('File itu bukan cadangan dashboard DapCode.');
  if (file.guildId !== guildId) throw new Error(`Cadangan itu milik server lain (${String(file.guildName).slice(0, 60)}).`);
  return file;
}

function startDailyBackup(client, collect) {
  const run = () => {
    for (const guild of client.guilds.cache.values()) {
      const last = listBackups(guild.id).find((b) => b.reason === 'harian');
      if (last && Date.now() - last.at < 23 * 60 * 60 * 1000) continue;
      try {
        saveBackup(guild, collect(guild.id), 'harian');
      } catch (err) {
        console.error('[Cadangan] Gagal:', err.message);
      }
    }
  };
  run();
  setInterval(run, 60 * 60 * 1000).unref();
}

module.exports = { pack, listBackups, saveBackup, readBackup, checkBackup, startDailyBackup };
