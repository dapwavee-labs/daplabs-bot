const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { getGuildSettings, updateGuildSettings } = require('../../dapcodeStore');

const CHANNEL_NAMES = {
  HELP_CATEGORY: '🛠️ HELP CENTER',
  BUG_REPORTS: '🐛〢bug-reports',
  OPEN_TICKET: '🎫〢open-ticket',
  FAQ: '❓〢faq',
  STAFF_CATEGORY: '👑 STAFF ONLY',
  BUG_LOGS: '📋〢bug-report-logs',
  TICKET_LOGS: '🎫〢ticket-logs',
};

function findChannelByName(channels, name, type) {
  const target = name.toLowerCase();
  return (
    channels.find((c) => c && c.type === type && c.name.toLowerCase() === target) ||
    null
  );
}

/**
 * Memastikan kategori & channel HELP CENTER dan STAFF ONLY tersedia.
 * Menggunakan channel existing jika sudah ada (tidak membuat duplikat).
 */
async function ensureHelpAndStaffChannels(guild) {
  const allChannels = await guild.channels.fetch();
  const everyoneId = guild.roles.everyone.id;
  const botId = guild.client.user.id;

  // 1. Kategori Publik: 🛠️ HELP CENTER
  let helpCategory = findChannelByName(allChannels, CHANNEL_NAMES.HELP_CATEGORY, ChannelType.GuildCategory);
  if (!helpCategory) {
    helpCategory = await guild.channels.create({
      name: CHANNEL_NAMES.HELP_CATEGORY,
      type: ChannelType.GuildCategory,
    });
  }

  // Channel publik (read-only bagi member agar panel tetap rapi)
  const ensurePublicChannel = async (name) => {
    let ch = findChannelByName(allChannels, name, ChannelType.GuildText);
    if (!ch) {
      ch = await guild.channels.create({
        name,
        type: ChannelType.GuildText,
        parent: helpCategory.id,
        permissionOverwrites: [
          {
            id: everyoneId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
            deny: [PermissionFlagsBits.SendMessages],
          },
          {
            id: botId,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.EmbedLinks,
              PermissionFlagsBits.ManageMessages,
            ],
          },
        ],
      });
    }
    return ch;
  };

  const bugReportsChannel = await ensurePublicChannel(CHANNEL_NAMES.BUG_REPORTS);
  const openTicketChannel = await ensurePublicChannel(CHANNEL_NAMES.OPEN_TICKET);
  const faqChannel = await ensurePublicChannel(CHANNEL_NAMES.FAQ);

  // 2. Kategori Privat: 👑 STAFF ONLY
  let staffCategory = findChannelByName(allChannels, CHANNEL_NAMES.STAFF_CATEGORY, ChannelType.GuildCategory);
  if (!staffCategory) {
    staffCategory = await guild.channels.create({
      name: CHANNEL_NAMES.STAFF_CATEGORY,
      type: ChannelType.GuildCategory,
      permissionOverwrites: [
        { id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: botId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.EmbedLinks,
            PermissionFlagsBits.ManageChannels,
          ],
        },
      ],
    });
  }

  const ensureStaffChannel = async (name) => {
    let ch = findChannelByName(allChannels, name, ChannelType.GuildText);
    if (!ch) {
      ch = await guild.channels.create({
        name,
        type: ChannelType.GuildText,
        parent: staffCategory.id,
        permissionOverwrites: [
          { id: everyoneId, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: botId,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.EmbedLinks,
            ],
          },
        ],
      });
    }
    return ch;
  };

  const bugLogsChannel = await ensureStaffChannel(CHANNEL_NAMES.BUG_LOGS);
  const ticketLogsChannel = await ensureStaffChannel(CHANNEL_NAMES.TICKET_LOGS);

  const current = getGuildSettings(guild.id);
  updateGuildSettings(guild.id, {
    bugPanelChannelId: bugReportsChannel.id,
    bugLogChannelId: bugLogsChannel.id,
    supportPanelChannelId: openTicketChannel.id,
    ticketLogChannelId: ticketLogsChannel.id,
    staffChannelId: current.staffChannelId || bugLogsChannel.id,
  });

  return {
    helpCategory,
    staffCategory,
    bugReportsChannel,
    openTicketChannel,
    faqChannel,
    bugLogsChannel,
    ticketLogsChannel,
  };
}

module.exports = {
  CHANNEL_NAMES,
  ensureHelpAndStaffChannels,
};
