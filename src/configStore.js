const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

const DEFAULT_BADGE_TIERS = [
  { minLevel: 35, file: '5-dapi.png', name: 'Dapi' },
  { minLevel: 20, file: '4-penyu.png', name: 'Penyu' },
  { minLevel: 10, file: '3-ikan.png', name: 'Ikan' },
  { minLevel: 5, file: '2-kerang.png', name: 'Kerang' },
  { minLevel: 1, file: '1-batu.png', name: 'Batu' },
];

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(
      CONFIG_FILE,
      JSON.stringify({ badgeTiers: DEFAULT_BADGE_TIERS, guilds: {} }, null, 2),
      'utf8'
    );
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
    if (!Array.isArray(parsed.badgeTiers) || parsed.badgeTiers.length === 0) {
      parsed.badgeTiers = DEFAULT_BADGE_TIERS;
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(parsed, null, 2), 'utf8');
    }
    return parsed;
  } catch {
    return { badgeTiers: DEFAULT_BADGE_TIERS, guilds: {} };
  }
}

function getBadgeTiers() {
  const data = loadAll();
  return [...data.badgeTiers].sort((a, b) => b.minLevel - a.minLevel);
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
        subtitle: 'Selamat datang di **{server}**, {user}.',
        accentColor: '#22c55e',
        bgColor: '#052e16',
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
  getBadgeTiers,
};
