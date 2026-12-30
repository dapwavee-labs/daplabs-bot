require('dotenv').config();

const { ApplicationFlags, Client, GatewayIntentBits, IntentsBitField, Events, ActivityType } = require('discord.js');
const { registerCommands } = require('./commands');
const { startHttpServer } = require('./server');
const {
  handleSetupWelcome,
  handleTestWelcome,
  sendGreeting,
} = require('./features/welcomeCard');
const { getGreeting } = require('./features/greetings');
const { handleCustomCommand } = require('./features/customCommands');
const { record, startStats } = require('./features/stats');
const { registerDashboardApi } = require('./dashboardApi');
const {
  handleSetupPermissions,
  handlePermissionModalSubmit,
  handleRolePermission,
  handleChannelPermission,
  handleServerLockdown,
} = require('./features/permissions');
const { handleHelp, handleHelpButton } = require('./features/dapcode/help');
const {
  handleProducts,
  handleProductDetail,
  handleProductAutocomplete,
  handleMyProducts,
  handleProductButtons,
} = require('./features/dapcode/products');
const {
  handleSetupDapcode,
  handleVerify,
  handleVerifySelect,
  handleVerifyModalSubmit,
  handleVerifyButtons,
} = require('./features/dapcode/verify');
const {
  handleUpdates,
  handleChangelog,
  handleUpdateButtons,
} = require('./features/dapcode/updates');
const {
  handleSupportCommand,
  handleSupportSelect,
  handleSupportModal,
  handleSupportButtons,
  handleDocumentation,
  handleDownload,
} = require('./features/dapcode/support');
const {
  handleBugReportCommand,
  handleBugReportSelect,
  handleBugReportModal,
  handleBugReportButtons,
} = require('./features/dapcode/bugReports');
const {
  handleSuggest,
  handleSuggestButtons,
  handleFeedback,
} = require('./features/dapcode/community');
const {
  handleAdminCommand,
  handleAdminButtons,
  startDailyBackupScheduler,
} = require('./features/dapcode/admin');
const {
  sendBoostAnnouncement,
  handleSetupBoost,
  handleTestBoost,
  broadcastTakoDonation,
  handleSetupDonation,
  handleTestDonation,
  handleDonationLeaderboard,
  handleDonationLeaderboardPanel,
  handleDonationAdd,
} = require('./features/dapcode/celebrations');
const {
  handleFaqPanel,
  handleFaqSelect,
  handleRolePanel,
  handleSelfRoleButton,
  handleAnnounce,
  handleAnnounceModal,
  handleGiveawayCommand,
  handleGiveawayButton,
  startGiveawayScheduler,
  handleSetupCounter,
  updateServerCounters,
  handleSetupAutoRole,
  applyAutoRole,
  handleSay,
  handleSetupJtc,
  registerVoiceListeners,
  handleSettings,
  handleProdukLink,
  handleIdeaCommand,
  handleIdeaModal,
  handleBuyerRoleAction,
} = require('./features/dapcode/extras');
const {
  handleClear,
  handleWarn,
  handleWarnings,
  handleTimeout,
  handleKick,
  handleBan,
  handleSetupAutoMod,
  handleSetupHoneypot,
  registerModerationListeners,
} = require('./features/dapcode/moderation');
const {
  handlePoll,
  handlePollButton,
  handleSticky,
  registerEngagementListeners,
} = require('./features/dapcode/engagement');
const {
  broadcastLynkOrder,
  handleSetupLynk,
  handleTestLynk,
  handleVerifyPanel,
  handleMarketplaceButtons,
  handleMarketplaceModals,
  handleSetupVouch,
  handleVouch,
  broadcastWebsiteVouch,
  getPublicVouches,
  handleStorePanel,
  handleRulesPanel,
  handleSetupShowcase,
  handleSetupWebsiteNotif,
  broadcastWebsiteNotification,
  registerMarketplaceListeners,
} = require('./features/dapcode/marketplace');
const {
  handleSetupPanels,
  handlePanelButtons,
} = require('./features/dapcode/panels');
const {
  handleRank,
  handleTop,
  handleTopButtons,
  handleTestLevelCards,
  registerLevelingListener,
} = require('./features/dapcode/leveling');

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;

if (!token || !clientId) {
  console.error('[Error] DISCORD_TOKEN dan DISCORD_CLIENT_ID wajib diisi di file .env atau Environment Variable hosting.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

registerModerationListeners(client);
registerEngagementListeners(client);
registerMarketplaceListeners(client);
registerVoiceListeners(client);
registerLevelingListener(client);

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`[Bot] Online sebagai ${readyClient.user.tag}`);

  try {
    const guildIds = [...readyClient.guilds.cache.keys()];
    await registerCommands(token, clientId, guildIds);
  } catch (err) {
    console.error('[Commands] Gagal mendaftarkan slash command:', err);
  }

  startGiveawayScheduler(readyClient);
  startDailyBackupScheduler(readyClient);

  // Rich Rotating Status Bot
  const activities = [
    { name: 'RestoFlow • /products', type: ActivityType.Watching },
    { name: 'DapCode Community', type: ActivityType.Watching },
    { name: '/help • DapCode Assistant', type: ActivityType.Listening },
  ];
  let actIdx = 0;
  const applyPresence = () => {
    readyClient.user.setPresence({
      activities: [activities[actIdx % activities.length]],
      status: 'online',
    });
    actIdx += 1;
  };
  applyPresence();
  setInterval(applyPresence, 2 * 60 * 1000);
});

// Auto Welcome Card, Auto-Role & Live Counter saat member baru bergabung
const nameOf = (member) => member.user.globalName || member.user.username;

startStats();
client.on(Events.MessageCreate, (message) => {
  if (message.guild && !message.author.bot) record(message.guild.id, 'message');
});

client.on(Events.GuildMemberAdd, async (member) => {
  record(member.guild.id, 'join', nameOf(member));
  try {
    applyAutoRole(member).catch(() => {});
    updateServerCounters(member.guild).catch(() => {});
    if (getGreeting(member.guild.id, 'join').enabled) await sendGreeting(member, 'join');
  } catch (err) {
    console.error('[Welcome] Gagal kirim welcome card:', err);
  }
});

client.on(Events.GuildMemberRemove, async (member) => {
  record(member.guild.id, 'leave', nameOf(member));
  updateServerCounters(member.guild).catch(() => {});
  if (getGreeting(member.guild.id, 'leave').enabled) {
    await sendGreeting(member, 'leave').catch((err) => console.error('[Leave] Gagal kirim pesan keluar:', err.message));
  }
});

// Auto Server Boost Card, Membership Screening Auto-Role & Live Counter
client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
  try {
    // Beri role Member setelah menyetujui peraturan bawaan Discord (Membership Screening)
    if (oldMember.pending && !newMember.pending) {
      applyAutoRole(newMember).catch(() => {});
    }
    if (!oldMember.premiumSince && newMember.premiumSince) {
      record(newMember.guild.id, 'boost', nameOf(newMember));
      await sendBoostAnnouncement(newMember);
      updateServerCounters(newMember.guild).catch(() => {});
    }
  } catch (err) {
    console.error('[MemberUpdate] Error:', err);
  }
});

// Handler Slash Commands, Autocomplete, Buttons, Select Menus & Modals
client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isAutocomplete()) {
      const autoCommands = [
        'product',
        'updates',
        'changelog',
        'bugreport',
        'documentation',
        'download',
        'suggest',
        'feedback',
        'admin',
        'test-lynk',
        'verify-panel',
        'vouch',
      ];
      if (autoCommands.includes(interaction.commandName)) {
        await handleProductAutocomplete(interaction);
      }
      return;
    }

    if (interaction.isButton()) {
      if (await handleHelpButton(interaction)) return;
      if (await handleProductButtons(interaction)) return;
      if (await handleVerifyButtons(interaction)) return;
      if (await handleUpdateButtons(interaction)) return;
      if (await handleBugReportButtons(interaction)) return;
      if (await handleSupportButtons(interaction)) return;
      if (await handleSuggestButtons(interaction)) return;
      if (await handleAdminButtons(interaction)) return;
      if (await handleSelfRoleButton(interaction)) return;
      if (await handleGiveawayButton(interaction)) return;
      if (await handlePollButton(interaction)) return;
      if (await handleMarketplaceButtons(interaction)) return;
      if (await handlePanelButtons(interaction)) return;
      if (await handleTopButtons(interaction)) return;
      if (interaction.customId === 'idea_panel_open') {
        await handleIdeaCommand(interaction);
        return;
      }
      return;
    }

    if (interaction.isStringSelectMenu()) {
      if (await handleVerifySelect(interaction)) return;
      if (await handleBugReportSelect(interaction)) return;
      if (await handleSupportSelect(interaction)) return;
      if (await handleFaqSelect(interaction)) return;
      return;
    }

    if (interaction.isModalSubmit()) {
      if (await handlePermissionModalSubmit(interaction)) return;
      if (await handleVerifyModalSubmit(interaction)) return;
      if (await handleBugReportModal(interaction)) return;
      if (await handleSupportModal(interaction)) return;
      if (await handleAnnounceModal(interaction)) return;
      if (await handleIdeaModal(interaction)) return;
      if (await handleMarketplaceModals(interaction)) return;
      return;
    }

    if (!interaction.isChatInputCommand()) return;

    switch (interaction.commandName) {
      case 'ping':
        await interaction.reply({
          content: `Pong! Latency: **${client.ws.ping}ms** | Uptime: **${Math.floor(process.uptime())}s**`,
          ephemeral: true,
        });
        break;
      case 'setup-welcome':
        await handleSetupWelcome(interaction);
        break;
      case 'test-welcome':
        await handleTestWelcome(interaction);
        break;
      case 'setup-permissions':
        await handleSetupPermissions(interaction);
        break;
      case 'role-permission':
        await handleRolePermission(interaction);
        break;
      case 'channel-permission':
        await handleChannelPermission(interaction);
        break;
      case 'server-lockdown':
        await handleServerLockdown(interaction);
        break;
      case 'help':
        await handleHelp(interaction);
        break;
      case 'products':
        await handleProducts(interaction);
        break;
      case 'product':
        await handleProductDetail(interaction);
        break;
      case 'verify':
        await handleVerify(interaction);
        break;
      case 'myproducts':
        await handleMyProducts(interaction);
        break;
      case 'setup-dapcode':
        await handleSetupDapcode(interaction);
        break;
      case 'updates':
        await handleUpdates(interaction);
        break;
      case 'changelog':
        await handleChangelog(interaction);
        break;
      case 'support':
        await handleSupportCommand(interaction);
        break;
      case 'bugreport':
        await handleBugReportCommand(interaction);
        break;
      case 'documentation':
        await handleDocumentation(interaction);
        break;
      case 'download':
        await handleDownload(interaction);
        break;
      case 'suggest':
        await handleSuggest(interaction);
        break;
      case 'feedback':
        await handleFeedback(interaction);
        break;
      case 'admin':
        await handleAdminCommand(interaction);
        break;
      case 'setup-boost':
        await handleSetupBoost(interaction);
        break;
      case 'test-boost':
        await handleTestBoost(interaction);
        break;
      case 'setup-donation':
        await handleSetupDonation(interaction);
        break;
      case 'test-donation':
        await handleTestDonation(interaction);
        break;
      case 'donation-leaderboard':
        await handleDonationLeaderboard(interaction);
        break;
      case 'donation-leaderboard-panel':
        await handleDonationLeaderboardPanel(interaction);
        break;
      case 'donation-add':
        await handleDonationAdd(interaction);
        break;
      case 'faq-panel':
        await handleFaqPanel(interaction);
        break;
      case 'role-panel':
        await handleRolePanel(interaction);
        break;
      case 'announce':
        await handleAnnounce(interaction);
        break;
      case 'giveaway':
        await handleGiveawayCommand(interaction);
        break;
      case 'setup-counter':
        await handleSetupCounter(interaction);
        break;
      case 'setup-autorole':
        await handleSetupAutoRole(interaction);
        break;
      case 'clear':
        await handleClear(interaction);
        break;
      case 'warn':
        await handleWarn(interaction);
        break;
      case 'warnings':
        await handleWarnings(interaction);
        break;
      case 'timeout':
        await handleTimeout(interaction);
        break;
      case 'kick':
        await handleKick(interaction);
        break;
      case 'ban':
        await handleBan(interaction);
        break;
      case 'setup-automod':
        await handleSetupAutoMod(interaction);
        break;
      case 'setup-honeypot':
        await handleSetupHoneypot(interaction);
        break;
      case 'poll':
        await handlePoll(interaction);
        break;
      case 'sticky':
        await handleSticky(interaction);
        break;
      case 'setup-lynk':
        await handleSetupLynk(interaction);
        break;
      case 'test-lynk':
        await handleTestLynk(interaction);
        break;
      case 'verify-panel':
        await handleVerifyPanel(interaction);
        break;
      case 'setup-vouch':
        await handleSetupVouch(interaction);
        break;
      case 'vouch':
        await handleVouch(interaction);
        break;
      case 'store-panel':
        await handleStorePanel(interaction);
        break;
      case 'rules-panel':
        await handleRulesPanel(interaction);
        break;
      case 'setup-showcase':
        await handleSetupShowcase(interaction);
        break;
      case 'setup-website-notif':
        await handleSetupWebsiteNotif(interaction);
        break;
      case 'say':
        await handleSay(interaction);
        break;
      case 'setup-jtc':
        await handleSetupJtc(interaction);
        break;
      case 'settings':
        await handleSettings(interaction);
        break;
      case 'produk':
        await handleProdukLink(interaction);
        break;
      case 'idea':
        await handleIdeaCommand(interaction);
        break;
      case 'beri-pembeli':
        await handleBuyerRoleAction(interaction, 'grant');
        break;
      case 'cabut-pembeli':
        await handleBuyerRoleAction(interaction, 'revoke');
        break;
      case 'setup-panels':
        await handleSetupPanels(interaction);
        break;
      case 'rank':
        await handleRank(interaction);
        break;
      case 'top':
        await handleTop(interaction);
        break;
      case 'test-level-cards':
        await handleTestLevelCards(interaction);
        break;
      default:
        await handleCustomCommand(interaction);
        break;
    }
  } catch (err) {
    if (err?.code === 10062 || err?.code === 40060) return;
    console.error('[Interaction] Error:', err);
    const msg = 'Terjadi kesalahan saat menjalankan command.';
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(msg).catch(() => {});
    } else if (interaction.isRepliable?.()) {
      await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
    }
  }
});

// Jalankan HTTP Server (Health check 24/7 + Webhook Tako.id, Lynk.id, Website Notif & 2-Way Vouch API)
const app = startHttpServer({
  client,
  onTakoDonation: (payload, source) => broadcastTakoDonation(client, payload, source),
  onLynkOrder: (payload) => broadcastLynkOrder(client, payload),
  onWebsiteVouch: (payload) => broadcastWebsiteVouch(client, payload),
  onWebsiteNotification: (payload) => broadcastWebsiteNotification(client, payload),
  getPublicVouches,
});
registerDashboardApi(app, client);

// Kalau penjaganya mati, bot ikut berhenti supaya tidak jalan dobel.
if (process.send) process.on('disconnect', () => process.exit(0));

// Anti link dan anti invite butuh isi pesan. Intent itu hanya diminta kalau sudah dinyalakan di
// Developer Portal, karena meminta intent yang mati membuat bot gagal login.
async function start() {
  try {
    const res = await fetch('https://discord.com/api/v10/applications/@me', { headers: { Authorization: `Bot ${token}` }, signal: AbortSignal.timeout(5000) });
    const { flags = 0 } = res.ok ? await res.json() : {};
    if (flags & (ApplicationFlags.GatewayMessageContent | ApplicationFlags.GatewayMessageContentLimited)) {
      client.options.intents = new IntentsBitField(client.options.intents).add(GatewayIntentBits.MessageContent).freeze();
    }
  } catch (err) {
    console.warn('[Bot] Intent isi pesan tidak bisa dicek:', err.message);
  }
  await client.login(token);
}
start();
