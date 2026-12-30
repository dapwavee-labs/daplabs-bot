// Slash command buatan sendiri, diatur dari dashboard.
const { EmbedBuilder } = require('discord.js');
const { getGuildSettings, updateGuildSettings } = require('../dapcodeStore');
const { buildGuildCommands, isBuiltIn } = require('../commands');
const { fill } = require('./greetings');
const { FieldError } = require('../fieldError');

const MAX = 25;
const getCustomCommands = (guildId) => getGuildSettings(guildId).customCommands || [];

function cleanCommands(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, MAX).map((c, i) => {
    const bad = (message, field) => { throw new FieldError(message, `list.${i}.${field}`); };
    const name = String(c.name || '').trim().toLowerCase().replace(/^\//, '');
    const reply = String(c.reply || '').trim().slice(0, 2000);
    if (!/^[a-z0-9_-]{1,32}$/.test(name)) bad(name ? 'Cuma boleh huruf, angka, dan strip.' : 'Namanya masih kosong.', 'name');
    if (isBuiltIn(name)) bad(`/${name} sudah dipakai bot. Pilih nama lain.`, 'name');
    if (seen.has(name)) bad(`/${name} ada dua.`, 'name');
    if (!reply) bad('Balasannya masih kosong.', 'reply');
    seen.add(name);
    return {
      name,
      description: String(c.description || '').trim().slice(0, 100) || `Command ${name}`,
      reply,
      embed: c.embed === true,
      color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#22c55e',
      hidden: c.hidden === true,
    };
  });
}

// Discord didaftari dulu. Kalau ditolak, simpanan lama tidak berubah.
async function saveCustomCommands(guild, list) {
  const commands = cleanCommands(list);
  await guild.commands.set(buildGuildCommands(commands));
  updateGuildSettings(guild.id, { customCommands: commands });
}

const syncCommands = (guild) => guild.commands.set(buildGuildCommands(getCustomCommands(guild.id)));

async function handleCustomCommand(interaction) {
  const cmd = getCustomCommands(interaction.guildId).find((c) => c.name === interaction.commandName);
  if (!cmd) return false;
  const text = fill(cmd.reply, interaction.member);
  await interaction.reply({
    ...(cmd.embed
      ? { embeds: [new EmbedBuilder().setColor(cmd.color).setDescription(text.slice(0, 4096))] }
      : { content: text.slice(0, 2000) }),
    ephemeral: cmd.hidden,
    allowedMentions: { users: [interaction.user.id] },
  });
  return true;
}

module.exports = { getCustomCommands, saveCustomCommands, syncCommands, handleCustomCommand };
