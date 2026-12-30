const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'dapcode.json');

const DEFAULT_PRODUCTS = [
  {
    id: 'restoflow',
    name: 'RestoFlow',
    shortDescription: 'Sistem manajemen restoran, POS kasir, dapur (KDS), dan laporan penjualan modern.',
    description:
      'RestoFlow adalah source code aplikasi manajemen restoran lengkap untuk operasional kasir (POS), pesanan meja/QR, kitchen display, manajemen stok, hingga laporan keuangan harian secara real-time.',
    price: 250000,
    currency: 'IDR',
    version: '1.0.0',
    status: 'active', // active | disabled | coming_soon
    features: [
      'POS Kasir & Multi-Payment (QRIS, Tunai, Transfer)',
      'Manajemen Meja & Order Dapur Real-Time',
      'Laporan Penjualan & Rekap Shift Otomatis',
      'Manajemen Role Staff (Owner, Kasir, Kitchen)',
    ],
    techStack: ['Node.js', 'React / Next.js', 'Tailwind CSS', 'PostgreSQL / MySQL'],
    marketplaceUrl: 'https://lynk.id/dapwave/471jgg8pdn3r',
    docsUrl: null,
    roleId: null,
    categoryId: null,
    channelId: null,
    docsRestricted: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

function createEmptyDb() {
  return {
    products: DEFAULT_PRODUCTS,
    ownerships: [], // { id, guildId, userId, productId, orderId, verifiedAt, grantedBy }
    verifications: [], // { id, guildId, userId, username, productId, orderId, status, submittedAt, processedBy, processedAt, reason }
    releases: [], // { id, productId, version, releaseType, added, changed, fixed, removed, notes, releasedAt, releasedBy }
    tickets: [],
    suggestions: [],
    bugReports: [],
    feedbacks: [],
    donations: [], // { id, guildId, donator, amount, message, source, createdAt }
    giveaways: [], // { id, guildId, channelId, messageId, prize, winnerCount, participants, endsAt, ended, winners, hostId }
    warnings: [], // { id, guildId, userId, moderatorId, reason, createdAt }
    levels: {}, // { [`${guildId}:${userId}`]: { xp, level, messages } }
    polls: [], // { id, guildId, channelId, messageId, question, options: [{ label, votes: [] }], createdBy }
    stickies: {}, // { [channelId]: { guildId, content, lastMessageId } }
    lynkOrders: [], // { id, email, productId, productName, customerName, amount, status, createdAt }
    emailClaims: {}, // { [`${guildId}:${productId}:${email}`]: userId }
    vouches: [], // { id, guildId, userId, productId, rating, comment, createdAt }
    auditLogs: [], // { id, guildId, action, actorId, targetId, details, timestamp }
    counters: { bug: 0, ticket: 0 },
    guildSettings: {}, // { [guildId]: { staffChannelId, customerRoleId, suggestionsChannelId, changelogChannelId, ticketCategoryId, bugPanelChannelId, bugPanelMessageId, bugLogChannelId, supportPanelChannelId, supportPanelMessageId, ticketLogChannelId } }
  };
}

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(createEmptyDb(), null, 2), 'utf8');
  }
}

function loadDb() {
  ensureDb();
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const base = createEmptyDb();
    return {
      ...base,
      ...parsed,
      products: Array.isArray(parsed.products) && parsed.products.length > 0 ? parsed.products : base.products,
      ownerships: Array.isArray(parsed.ownerships) ? parsed.ownerships : [],
      verifications: Array.isArray(parsed.verifications) ? parsed.verifications : [],
      releases: Array.isArray(parsed.releases) ? parsed.releases : [],
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
      bugReports: Array.isArray(parsed.bugReports) ? parsed.bugReports : [],
      feedbacks: Array.isArray(parsed.feedbacks) ? parsed.feedbacks : [],
      donations: Array.isArray(parsed.donations) ? parsed.donations : [],
      giveaways: Array.isArray(parsed.giveaways) ? parsed.giveaways : [],
      warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
      polls: Array.isArray(parsed.polls) ? parsed.polls : [],
      stickies: parsed.stickies && typeof parsed.stickies === 'object' ? parsed.stickies : {},
      lynkOrders: Array.isArray(parsed.lynkOrders) ? parsed.lynkOrders : [],
      emailClaims: parsed.emailClaims && typeof parsed.emailClaims === 'object' ? parsed.emailClaims : {},
      vouches: Array.isArray(parsed.vouches) ? parsed.vouches : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      counters: parsed.counters && typeof parsed.counters === 'object' ? { bug: Number(parsed.counters.bug) || 0, ticket: Number(parsed.counters.ticket) || 0 } : { bug: 0, ticket: 0 },
      guildSettings: parsed.guildSettings && typeof parsed.guildSettings === 'object' ? parsed.guildSettings : {},
    };
  } catch {
    return createEmptyDb();
  }
}

function saveDb(db) {
  ensureDb();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function generateId(prefix) {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${ts}${rand}`;
}

function getGuildSettings(guildId) {
  const db = loadDb();
  return (
    db.guildSettings[guildId] || {
      staffChannelId: null,
      customerRoleId: null,
      suggestionsChannelId: null,
      changelogChannelId: null,
      ticketCategoryId: null,
    }
  );
}

function updateGuildSettings(guildId, patch) {
  const db = loadDb();
  const current = db.guildSettings[guildId] || {
    staffChannelId: null,
    customerRoleId: null,
    suggestionsChannelId: null,
    changelogChannelId: null,
    ticketCategoryId: null,
  };
  db.guildSettings[guildId] = { ...current, ...patch };
  saveDb(db);
  return db.guildSettings[guildId];
}

function listProducts({ includeDisabled = false } = {}) {
  const db = loadDb();
  return includeDisabled
    ? db.products
    : db.products.filter((p) => p.status !== 'disabled');
}

function findProduct(query) {
  if (!query) return null;
  const q = String(query).trim().toLowerCase();
  const db = loadDb();
  return (
    db.products.find((p) => p.id.toLowerCase() === q) ||
    db.products.find((p) => p.name.toLowerCase() === q) ||
    db.products.find((p) => p.name.toLowerCase().includes(q)) ||
    null
  );
}

function getUserOwnerships(guildId, userId) {
  const db = loadDb();
  return db.ownerships.filter((o) => o.guildId === guildId && o.userId === userId);
}

function hasOwnership(guildId, userId, productId) {
  return getUserOwnerships(guildId, userId).some((o) => o.productId === productId);
}

function grantOwnership({ guildId, userId, productId, orderId = null, grantedBy = 'system' }) {
  const db = loadDb();
  const existing = db.ownerships.find(
    (o) => o.guildId === guildId && o.userId === userId && o.productId === productId
  );
  if (existing) return existing;

  const record = {
    id: generateId('OWN'),
    guildId,
    userId,
    productId,
    orderId,
    verifiedAt: new Date().toISOString(),
    grantedBy,
  };
  db.ownerships.push(record);
  saveDb(db);
  return record;
}

function findOrderUsage(orderId) {
  const normalized = String(orderId).trim().toUpperCase();
  const db = loadDb();
  return db.verifications.find(
    (v) =>
      v.orderId.toUpperCase() === normalized &&
      (v.status === 'Pending' || v.status === 'Approved')
  );
}

function createVerification({ guildId, userId, username, productId, orderId }) {
  const db = loadDb();
  const normalizedOrder = String(orderId).trim();
  const record = {
    id: generateId('VER'),
    guildId,
    userId,
    username,
    productId,
    orderId: normalizedOrder,
    status: 'Pending',
    submittedAt: new Date().toISOString(),
    processedBy: null,
    processedAt: null,
    reason: null,
  };
  db.verifications.push(record);
  saveDb(db);
  return record;
}

function getVerificationById(verificationId) {
  const db = loadDb();
  return db.verifications.find((v) => v.id === verificationId) || null;
}

function updateVerificationStatus(verificationId, { status, processedBy, reason = null }) {
  const db = loadDb();
  const idx = db.verifications.findIndex((v) => v.id === verificationId);
  if (idx === -1) return { ok: false, error: 'NOT_FOUND' };
  if (db.verifications[idx].status !== 'Pending') {
    return { ok: false, error: 'ALREADY_PROCESSED', record: db.verifications[idx] };
  }

  db.verifications[idx] = {
    ...db.verifications[idx],
    status,
    processedBy,
    processedAt: new Date().toISOString(),
    reason,
  };
  saveDb(db);
  return { ok: true, record: db.verifications[idx] };
}

function addAuditLog({ guildId, action, actorId, targetId = null, details = '' }) {
  const db = loadDb();
  db.auditLogs.push({
    id: generateId('AUD'),
    guildId,
    action,
    actorId,
    targetId,
    details,
    timestamp: new Date().toISOString(),
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(-500);
  }
  saveDb(db);
}

function formatRupiah(amount) {
  if (typeof amount !== 'number') return String(amount || '—');
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function addProduct(productData) {
  const db = loadDb();
  const id = String(productData.id || productData.name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (db.products.some((p) => p.id === id)) {
    return { ok: false, error: 'DUPLICATE_ID' };
  }

  const now = new Date().toISOString();
  const product = {
    id,
    name: productData.name.trim(),
    shortDescription: productData.shortDescription || productData.description || 'Produk digital DapCode.',
    description: productData.description || productData.shortDescription || 'Produk digital DapCode.',
    price: Number(productData.price) || 0,
    currency: 'IDR',
    version: productData.version || '1.0.0',
    status: 'active',
    features: Array.isArray(productData.features) ? productData.features : [],
    techStack: Array.isArray(productData.techStack) ? productData.techStack : [],
    marketplaceUrl: productData.marketplaceUrl || 'https://dapcode.pages.dev',
    docsUrl: productData.docsUrl || null,
    roleId: productData.roleId || null,
    categoryId: productData.categoryId || null,
    channelId: productData.channelId || null,
    docsRestricted: productData.docsRestricted !== false,
    createdAt: now,
    updatedAt: now,
  };
  db.products.push(product);
  saveDb(db);
  return { ok: true, product };
}

function editProduct(productId, patch) {
  const db = loadDb();
  const idx = db.products.findIndex((p) => p.id === productId);
  if (idx === -1) return { ok: false, error: 'NOT_FOUND' };
  db.products[idx] = {
    ...db.products[idx],
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  saveDb(db);
  return { ok: true, product: db.products[idx] };
}

function revokeOwnership(guildId, userId, productId) {
  const db = loadDb();
  const before = db.ownerships.length;
  db.ownerships = db.ownerships.filter(
    (o) => !(o.guildId === guildId && o.userId === userId && o.productId === productId)
  );
  if (db.ownerships.length === before) return false;
  saveDb(db);
  return true;
}

function listVerifications(guildId, { status = null, limit = 15 } = {}) {
  const db = loadDb();
  let list = db.verifications.filter((v) => v.guildId === guildId);
  if (status) list = list.filter((v) => v.status === status);
  return list.slice(-limit).reverse();
}

function createRelease(releaseData) {
  const db = loadDb();
  const record = {
    id: generateId('REL'),
    productId: releaseData.productId,
    version: releaseData.version,
    releaseType: releaseData.releaseType || 'Minor',
    added: releaseData.added || '',
    changed: releaseData.changed || '',
    fixed: releaseData.fixed || '',
    removed: releaseData.removed || '',
    notes: releaseData.notes || '',
    releasedAt: new Date().toISOString(),
    releasedBy: releaseData.releasedBy,
  };
  db.releases.push(record);

  const pIdx = db.products.findIndex((p) => p.id === releaseData.productId);
  if (pIdx !== -1) {
    db.products[pIdx].version = releaseData.version;
    db.products[pIdx].updatedAt = record.releasedAt;
  }

  saveDb(db);
  return record;
}

function listReleases({ productId = null } = {}) {
  const db = loadDb();
  let list = db.releases;
  if (productId) list = list.filter((r) => r.productId === productId);
  return [...list].reverse();
}

function createTicket({ guildId, channelId, userId, username = '', category, productId = null, subject, description }) {
  const db = loadDb();
  const nextNum = Math.max(db.counters.ticket || 0, db.tickets.length) + 1;
  db.counters.ticket = nextNum;
  const id = `TICKET-${String(nextNum).padStart(4, '0')}`;
  const now = new Date().toISOString();

  const record = {
    id,
    guildId,
    channelId,
    userId,
    username,
    category,
    productId,
    subject,
    description,
    status: 'Open', // Open | Claimed | Closed
    assignedStaffId: null,
    createdAt: now,
    updatedAt: now,
    closedAt: null,
    closedBy: null,
    statusHistory: [{ status: 'Open', by: userId, at: now }],
  };
  db.tickets.push(record);
  saveDb(db);
  return record;
}

function getTicketById(ticketId) {
  const db = loadDb();
  return db.tickets.find((t) => t.id === ticketId) || null;
}

function getTicketByChannel(channelId) {
  const db = loadDb();
  return db.tickets.find((t) => t.channelId === channelId) || null;
}

function getUserOpenTickets(guildId, userId) {
  const db = loadDb();
  return db.tickets.filter(
    (t) => t.guildId === guildId && t.userId === userId && t.status !== 'Closed'
  );
}

function updateTicket(ticketId, patch) {
  const db = loadDb();
  const idx = db.tickets.findIndex((t) => t.id === ticketId);
  if (idx === -1) return null;
  db.tickets[idx] = { ...db.tickets[idx], ...patch };
  saveDb(db);
  return db.tickets[idx];
}

function listTickets(guildId, { status = null } = {}) {
  const db = loadDb();
  let list = db.tickets.filter((t) => t.guildId === guildId);
  if (status) list = list.filter((t) => t.status === status);
  return list.reverse();
}

function createBugReport({ guildId, userId, username = '', productId, title, description, steps, expected = '', actual = '' }) {
  const db = loadDb();
  const nextNum = Math.max(db.counters.bug || 0, db.bugReports.length) + 1;
  db.counters.bug = nextNum;
  const id = `BUG-${String(nextNum).padStart(4, '0')}`;
  const now = new Date().toISOString();

  const record = {
    id,
    guildId,
    userId,
    username,
    productId,
    title,
    description,
    steps,
    expected: expected || '—',
    actual: actual || '—',
    status: 'Open', // Open | Investigating | Fixed | Closed
    attachments: [],
    staffChannelId: null,
    staffMessageId: null,
    createdAt: now,
    updatedAt: now,
    statusHistory: [{ status: 'Open', by: userId, at: now }],
  };
  db.bugReports.push(record);
  saveDb(db);
  return record;
}

function getBugReportById(reportId) {
  const db = loadDb();
  const q = String(reportId || '').trim().toUpperCase();
  return db.bugReports.find((b) => b.id.toUpperCase() === q) || null;
}

function listUserBugReports(guildId, userId) {
  const db = loadDb();
  return db.bugReports
    .filter((b) => b.guildId === guildId && b.userId === userId)
    .reverse();
}

function updateBugReport(reportId, patch, { actorId = null, recordStatusChange = false } = {}) {
  const db = loadDb();
  const q = String(reportId || '').trim().toUpperCase();
  const idx = db.bugReports.findIndex((b) => b.id.toUpperCase() === q);
  if (idx === -1) return null;

  const now = new Date().toISOString();
  const current = db.bugReports[idx];
  const history = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  if (recordStatusChange && patch.status && patch.status !== current.status) {
    history.push({ status: patch.status, by: actorId || 'system', at: now });
  }

  db.bugReports[idx] = {
    ...current,
    ...patch,
    updatedAt: now,
    statusHistory: history,
  };
  saveDb(db);
  return db.bugReports[idx];
}

function listUserTickets(guildId, userId) {
  const db = loadDb();
  return db.tickets
    .filter((t) => t.guildId === guildId && t.userId === userId)
    .reverse();
}

function createSuggestion({ guildId, userId, category, productId = null, title, description }) {
  const db = loadDb();
  const record = {
    id: generateId('SUG'),
    guildId,
    userId,
    category,
    productId,
    title,
    description,
    upvotes: [],
    createdAt: new Date().toISOString(),
  };
  db.suggestions.push(record);
  saveDb(db);
  return record;
}

function toggleSuggestionUpvote(suggestionId, userId) {
  const db = loadDb();
  const idx = db.suggestions.findIndex((s) => s.id === suggestionId);
  if (idx === -1) return null;
  const votes = db.suggestions[idx].upvotes || [];
  const hasVoted = votes.includes(userId);
  if (hasVoted) {
    return { alreadyVoted: true, suggestion: db.suggestions[idx] };
  }
  votes.push(userId);
  db.suggestions[idx].upvotes = votes;
  saveDb(db);
  return { alreadyVoted: false, suggestion: db.suggestions[idx] };
}

const SUGGESTION_KEEP = 300;

function updateSuggestion(id, patch) {
  const db = loadDb();
  const idx = db.suggestions.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  db.suggestions[idx] = { ...db.suggestions[idx], ...patch };
  db.suggestions = db.suggestions.slice(-SUGGESTION_KEEP);
  saveDb(db);
  return { ...db.suggestions.find((s) => s.id === id) };
}

function removeRecord(table, guildId, id) {
  const db = loadDb();
  const found = db[table].find((x) => x.id === id && x.guildId === guildId);
  if (!found) return null;
  db[table] = db[table].filter((x) => x !== found);
  saveDb(db);
  return found;
}

const removeBugReport = (guildId, id) => removeRecord('bugReports', guildId, id);
const removeSuggestion = (guildId, id) => removeRecord('suggestions', guildId, id);
const listSuggestions = (guildId) => loadDb().suggestions.filter((s) => s.guildId === guildId).reverse();
const listBugReports = (guildId) => loadDb().bugReports.filter((b) => b.guildId === guildId).reverse();
const listWarnings = (guildId) => loadDb().warnings.filter((w) => w.guildId === guildId).reverse();
const listAuditLogs = (guildId, prefixes) =>
  loadDb().auditLogs.filter((a) => a.guildId === guildId && prefixes.some((p) => a.action.startsWith(p))).reverse();

function createFeedback({ guildId, userId, productId, rating, feedback, featureRequest = null }) {
  const db = loadDb();
  const record = {
    id: generateId('FBK'),
    guildId,
    userId,
    productId,
    rating,
    feedback,
    featureRequest,
    createdAt: new Date().toISOString(),
  };
  db.feedbacks.push(record);
  saveDb(db);
  return record;
}

function recordDonation({ guildId, donator, amount, message = '', source = 'tako.id' }) {
  const db = loadDb();
  const numericAmount = Number(amount) || 0;
  const record = {
    id: generateId('DON'),
    guildId,
    donator: String(donator || 'Seseorang').trim(),
    amount: numericAmount,
    message,
    source,
    createdAt: new Date().toISOString(),
  };
  db.donations.push(record);
  saveDb(db);
  return record;
}

function getDonationLeaderboard(guildId, limit = 10) {
  const db = loadDb();
  const list = db.donations.filter((d) => d.guildId === guildId && d.amount > 0);
  const map = new Map();

  for (const d of list) {
    const key = d.donator.toLowerCase();
    const prev = map.get(key);
    if (prev) {
      prev.totalAmount += d.amount;
      prev.count += 1;
    } else {
      map.set(key, { donator: d.donator, totalAmount: d.amount, count: 1 });
    }
  }

  const sorted = [...map.values()].sort((a, b) => b.totalAmount - a.totalAmount);
  const grandTotal = sorted.reduce((sum, item) => sum + item.totalAmount, 0);
  return {
    entries: sorted.slice(0, limit),
    totalDonors: sorted.length,
    grandTotal,
  };
}

function createGiveaway({ guildId, channelId, messageId, prize, winnerCount, endsAt, hostId }) {
  const db = loadDb();
  const record = {
    id: generateId('GW'),
    guildId,
    channelId,
    messageId,
    prize,
    winnerCount: Math.max(1, Number(winnerCount) || 1),
    participants: [],
    endsAt,
    ended: false,
    winners: [],
    hostId,
    createdAt: new Date().toISOString(),
  };
  db.giveaways.push(record);
  saveDb(db);
  return record;
}

function getGiveawayById(id) {
  const db = loadDb();
  return db.giveaways.find((g) => g.id.toUpperCase() === String(id || '').toUpperCase()) || null;
}

function toggleGiveawayParticipant(id, userId) {
  const db = loadDb();
  const idx = db.giveaways.findIndex((g) => g.id === id);
  if (idx === -1) return null;
  const g = db.giveaways[idx];
  if (g.ended) return { ended: true, giveaway: g };

  const exists = g.participants.includes(userId);
  if (exists) {
    g.participants = g.participants.filter((u) => u !== userId);
  } else {
    g.participants.push(userId);
  }
  saveDb(db);
  return { joined: !exists, ended: false, giveaway: g };
}

function updateGiveaway(id, patch) {
  const db = loadDb();
  const idx = db.giveaways.findIndex((g) => g.id === id);
  if (idx === -1) return null;
  db.giveaways[idx] = { ...db.giveaways[idx], ...patch };
  saveDb(db);
  return db.giveaways[idx];
}

function listActiveGiveaways() {
  const db = loadDb();
  return db.giveaways.filter((g) => !g.ended);
}

function addWarning({ guildId, userId, moderatorId, reason }) {
  const db = loadDb();
  const record = {
    id: generateId('WRN'),
    guildId,
    userId,
    moderatorId,
    reason,
    createdAt: new Date().toISOString(),
  };
  db.warnings.push(record);
  saveDb(db);
  return record;
}

function listUserWarnings(guildId, userId) {
  const db = loadDb();
  return db.warnings.filter((w) => w.guildId === guildId && w.userId === userId).reverse();
}

function xpForNextLevel(level) {
  return 100 + level * 75;
}

function addUserXp(guildId, userId, amount = 15) {
  const db = loadDb();
  const key = `${guildId}:${userId}`;
  const current = db.levels[key] || { xp: 0, level: 0, messages: 0 };
  current.xp += amount;
  current.messages += 1;

  let leveledUp = false;
  while (current.xp >= xpForNextLevel(current.level)) {
    current.xp -= xpForNextLevel(current.level);
    current.level += 1;
    leveledUp = true;
  }

  db.levels[key] = current;
  saveDb(db);
  return { ...current, leveledUp, nextXp: xpForNextLevel(current.level) };
}

function getUserRank(guildId, userId) {
  const db = loadDb();
  const entries = Object.entries(db.levels)
    .filter(([k]) => k.startsWith(`${guildId}:`))
    .map(([k, v]) => ({ userId: k.split(':')[1], ...v }))
    .sort((a, b) => b.level - a.level || b.xp - a.xp);

  const idx = entries.findIndex((e) => e.userId === userId);
  const data = idx !== -1 ? entries[idx] : { userId, xp: 0, level: 0, messages: 0 };
  return {
    ...data,
    rank: idx !== -1 ? idx + 1 : entries.length + 1,
    nextXp: xpForNextLevel(data.level),
  };
}

function getLevelLeaderboard(guildId, limit = 10) {
  const db = loadDb();
  return Object.entries(db.levels)
    .filter(([k]) => k.startsWith(`${guildId}:`))
    .map(([k, v]) => ({ userId: k.split(':')[1], ...v }))
    .sort((a, b) => b.level - a.level || b.xp - a.xp)
    .slice(0, limit);
}

function createPoll({ guildId, channelId, messageId, question, options, createdBy }) {
  const db = loadDb();
  const record = {
    id: generateId('POL'),
    guildId,
    channelId,
    messageId,
    question,
    options: options.map((label) => ({ label, votes: [] })),
    createdBy,
    createdAt: new Date().toISOString(),
  };
  db.polls.push(record);
  saveDb(db);
  return record;
}

function votePoll(pollId, optionIndex, userId) {
  const db = loadDb();
  const idx = db.polls.findIndex((p) => p.id === pollId);
  if (idx === -1) return null;
  const poll = db.polls[idx];
  if (!poll.options[optionIndex]) return null;

  // Hapus vote lama user jika ganti pilihan
  for (const opt of poll.options) {
    opt.votes = opt.votes.filter((u) => u !== userId);
  }
  poll.options[optionIndex].votes.push(userId);
  saveDb(db);
  return poll;
}

function setSticky(channelId, data) {
  const db = loadDb();
  if (!data) {
    delete db.stickies[channelId];
  } else {
    db.stickies[channelId] = data;
  }
  saveDb(db);
}

function getSticky(channelId) {
  const db = loadDb();
  return db.stickies[channelId] || null;
}

function recordLynkOrder({ email, productId = null, productName = '', customerName = '', amount = 0, status = 'SUCCESS', refId = null }) {
  const db = loadDb();
  const record = {
    id: generateId('LYNK'),
    email: String(email || '').trim().toLowerCase(),
    productId,
    productName: String(productName || '').trim(),
    customerName: String(customerName || 'Customer').trim(),
    amount: Number(amount) || 0,
    status: String(status || 'SUCCESS').toUpperCase(),
    refId,
    createdAt: new Date().toISOString(),
  };
  db.lynkOrders.push(record);
  saveDb(db);
  return record;
}

function hasLynkPurchase(email, productId, productName = '') {
  const db = loadDb();
  const targetEmail = String(email || '').trim().toLowerCase();
  const targetId = String(productId || '').trim().toLowerCase();
  const targetName = String(productName || '').trim().toLowerCase();

  return db.lynkOrders.some((o) => {
    if (o.email !== targetEmail) return false;
    if (o.status && !['SUCCESS', 'PAID', 'SETTLED', 'COMPLETED'].includes(o.status)) return false;
    if (o.productId && o.productId.toLowerCase() === targetId) return true;
    if (targetName && o.productName.toLowerCase().includes(targetName)) return true;
    if (targetId && o.productName.toLowerCase().includes(targetId)) return true;
    return false;
  });
}

function getEmailClaim(guildId, productId, email) {
  const db = loadDb();
  const key = `${guildId}:${String(productId).toLowerCase()}:${String(email).trim().toLowerCase()}`;
  return db.emailClaims[key] || null;
}

function claimEmail(guildId, productId, email, userId) {
  const db = loadDb();
  const key = `${guildId}:${String(productId).toLowerCase()}:${String(email).trim().toLowerCase()}`;
  db.emailClaims[key] = userId;
  saveDb(db);
}

function createVouch({ guildId, userId, productId, rating, comment }) {
  const db = loadDb();
  const record = {
    id: generateId('VCH'),
    guildId,
    userId,
    productId,
    rating: Math.max(1, Math.min(5, Number(rating) || 5)),
    comment: String(comment || '').trim(),
    createdAt: new Date().toISOString(),
  };
  db.vouches.push(record);
  saveDb(db);
  return record;
}

function getVouchStats(guildId) {
  const db = loadDb();
  const list = db.vouches.filter((v) => v.guildId === guildId);
  const count = list.length;
  const avg = count > 0 ? (list.reduce((s, v) => s + v.rating, 0) / count).toFixed(1) : '0.0';
  return { count, avg };
}

module.exports = {
  loadDb,
  saveDb,
  generateId,
  getGuildSettings,
  updateGuildSettings,
  listProducts,
  findProduct,
  addProduct,
  editProduct,
  getUserOwnerships,
  hasOwnership,
  grantOwnership,
  revokeOwnership,
  findOrderUsage,
  createVerification,
  getVerificationById,
  updateVerificationStatus,
  listVerifications,
  createRelease,
  listReleases,
  createTicket,
  getTicketById,
  getTicketByChannel,
  getUserOpenTickets,
  updateTicket,
  listTickets,
  listUserTickets,
  createBugReport,
  getBugReportById,
  listUserBugReports,
  updateBugReport,
  createSuggestion,
  toggleSuggestionUpvote,
  updateSuggestion,
  removeSuggestion,
  removeBugReport,
  listSuggestions,
  listBugReports,
  listWarnings,
  listAuditLogs,
  createFeedback,
  recordDonation,
  getDonationLeaderboard,
  createGiveaway,
  getGiveawayById,
  toggleGiveawayParticipant,
  updateGiveaway,
  listActiveGiveaways,
  addWarning,
  listUserWarnings,
  addUserXp,
  getUserRank,
  getLevelLeaderboard,
  createPoll,
  votePoll,
  setSticky,
  getSticky,
  recordLynkOrder,
  hasLynkPurchase,
  getEmailClaim,
  claimEmail,
  createVouch,
  getVouchStats,
  addAuditLog,
  formatRupiah,
};
