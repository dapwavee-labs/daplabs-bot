const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify({ guilds: {} }, null, 2), 'utf8');
  }
}

function loadAll() {
  ensureStore();
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed.guilds || typeof parsed.guilds !== 'object') {
      parsed.guilds = {};
    }
    return parsed;
  } catch {
    return { guilds: {} };
  }
}

function saveAll(data) {
  ensureStore();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function getGuildConfig(guildId) {
  const data = loadAll();
  if (!data.guilds[guildId]) {
    data.guilds[guildId] = {
      welcome: {
        enabled: false,
        channelId: null,
        title: 'WELCOME',
        subtitle: 'Selamat datang {user}! Kamu member ke-{memberCount}.',
        accentColor: '#38bdf8',
        bgColor: '#0f172a',
      },
      belisc: {
        enabled: false,
        channelId: null,
        roleId: null,
        recentOrders: [],
        seenOrderIds: [],
      },
    };
  }
  return data.guilds[guildId];
}

function updateGuildConfig(guildId, updater) {
  const data = loadAll();
  if (!data.guilds[guildId]) {
    data.guilds[guildId] = getGuildConfig(guildId);
  }
  updater(data.guilds[guildId]);
  saveAll(data);
  return data.guilds[guildId];
}

function getAllGuildConfigs() {
  return loadAll().guilds;
}

module.exports = {
  getGuildConfig,
  updateGuildConfig,
  getAllGuildConfigs,
};
