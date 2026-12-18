require('dotenv').config();

const { Client, GatewayIntentBits, Events } = require('discord.js');
const { registerCommands } = require('./commands');
const { startHttpServer } = require('./server');
const {
  handleSetupWelcome,
  handleTestWelcome,
  sendWelcomeForMember,
} = require('./features/welcomeCard');
const {
  handleSetupPermissions,
  handlePermissionModalSubmit,
  handleRolePermission,
  handleChannelPermission,
  handleServerLockdown,
} = require('./features/permissions');
const {
  broadcastBeliscOrder,
  handleSetupBelisc,
  handleBeliscOrders,
  handleBeliscTest,
  startBeliscPolling,
} = require('./features/belisc');
const { getGuildConfig } = require('./configStore');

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
  ],
});

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`[Bot] Online sebagai ${readyClient.user.tag}`);

  try {
    const guildIds = [...readyClient.guilds.cache.keys()];
    await registerCommands(token, clientId, guildIds);
  } catch (err) {
    console.error('[Commands] Gagal mendaftarkan slash command:', err);
  }

  startBeliscPolling(readyClient);
});

// Auto Welcome Card saat member baru bergabung
client.on(Events.GuildMemberAdd, async (member) => {
  try {
    const cfg = getGuildConfig(member.guild.id).welcome;
    if (!cfg.enabled || !cfg.channelId) return;
    await sendWelcomeForMember(member);
  } catch (err) {
    console.error('[Welcome] Gagal kirim welcome card:', err);
  }
});

// Handler Slash Commands & Modal
client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isModalSubmit()) {
      await handlePermissionModalSubmit(interaction);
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
      case 'setup-belisc':
        await handleSetupBelisc(interaction);
        break;
      case 'belisc-orders':
        await handleBeliscOrders(interaction);
        break;
      case 'belisc-test':
        await handleBeliscTest(interaction);
        break;
      default:
        break;
    }
  } catch (err) {
    console.error('[Interaction] Error:', err);
    const msg = 'Terjadi kesalahan saat menjalankan command.';
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(msg).catch(() => {});
    } else {
      await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
    }
  }
});

// Jalankan HTTP Server (Health check 24/7 + Webhook Belisc)
startHttpServer({
  client,
  onBeliscOrder: (payload) => broadcastBeliscOrder(client, payload),
});

client.login(token);
