// Kartu ucapan donasi 480 x 120 px, mengikuti aset/kartu/latar-donasi.png.
const path = require('path');
const { AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown } = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { ensureFontRegistered, fitText70 } = require('./leveling');

const BACKGROUND = path.join(__dirname, '..', '..', '..', 'aset', 'kartu', 'latar-donasi.png');

async function drawCard({ donator, amountText, source }) {
  ensureFontRegistered();
  const canvas = createCanvas(480, 120);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(await loadImage(BACKGROUND), 0, 0, 480, 120);
  ctx.fillStyle = '#FFC857';
  ctx.font = '700 17px "Gantari", sans-serif';
  ctx.fillText('Makasih!', 24, 42);
  const name = fitText70(ctx, donator, 240, 25, 800);
  ctx.fillStyle = '#FFF6E2';
  ctx.font = `800 ${name.fontSize}px "Gantari", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.fillText(name.text, 24, 69);
  ctx.fillStyle = '#E3F3E8';
  ctx.font = '600 15px "Gantari", sans-serif';
  ctx.fillText(`${amountText} lewat ${source}`, 24, 91, 240);
  return new AttachmentBuilder(canvas.toBuffer('image/png'), { name: 'donasi.png' });
}

async function buildDonationMessage(donation, { source = 'BagiBagi', link = '', test = false } = {}) {
  const note = escapeMarkdown(donation.message.replace(/\s+/g, ' ').slice(0, 300));
  const thanks = `**${escapeMarkdown(donation.donator.slice(0, 80))}** baru aja dukung DapCode. Makasih banyak!`;
  const card = await drawCard({ ...donation, source }).catch((err) => {
    console.error('[Donasi] Gagal membuat kartu:', err.message);
    return null;
  });
  const row = /^https:\/\/\S+$/.test(link)
    ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel('Ikut dukung').setStyle(ButtonStyle.Link).setURL(link))]
    : [];
  return {
    content: [test && '**TES**', thanks, note && `> ${note}`].filter(Boolean).join('\n'),
    files: card ? [card] : [],
    components: row,
    allowedMentions: { parse: [] },
  };
}

module.exports = { buildDonationMessage };
