// Gambar untuk pesan: banner bawaan (aset/banner) dan gambar unggahan dari dashboard.
const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');

const ROOT = path.join(__dirname, '..', '..');
const UPLOAD_DIR = path.join(ROOT, 'data', 'gambar');
const MAX_UPLOADS = 20;
const MAX_BYTES = 700 * 1024;

const BANNERS = {
  boost: 'Makasih boost-nya',  announcements: 'Ada kabar', rules: 'Peraturan', 'get-roles': 'Pilih peran', donation: 'Dukung DapCode',
  restoflow: 'Produk DapCode', 'new-releases': 'Produk baru', 'public-changelog': 'Apa yang berubah',
  reviews: 'Kata pembeli', general: 'Kenalan', showcase: 'Pamerkan website', 'dev-talk': 'Ngobrol koding',
  suggestions: 'Titip ide', faq: 'Sering ditanya', 'open-ticket': 'Butuh bantuan', 'bug-reports': 'Ketemu bug',
  'dont-chat': 'Jangan chat',
};

const bannerFile = (key) => path.join(ROOT, 'aset', ...(key === 'restoflow' ? [] : ['banner']), `${key}.png`);
const dirOf = (guildId) => path.join(UPLOAD_DIR, String(guildId).replace(/\D/g, ''));

// Jenis file dibaca dari isinya, bukan dari namanya.
function typeOf(buf) {
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function listUploads(guildId) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dirOf(guildId), 'daftar.json'), 'utf8'));
  } catch {
    return [];
  }
}

function saveList(guildId, list) {
  fs.mkdirSync(dirOf(guildId), { recursive: true });
  fs.writeFileSync(path.join(dirOf(guildId), 'daftar.json'), JSON.stringify(list));
}

function addUpload(guildId, { name, data }) {
  const buf = Buffer.from(String(data || '').replace(/^data:[^,]*,/, ''), 'base64');
  const type = typeOf(buf);
  if (!type) throw new Error('File itu bukan gambar PNG, JPG, atau WebP.');
  if (buf.length > MAX_BYTES) throw new Error('Gambarnya terlalu besar. Pakai yang di bawah 700 KB.');
  const list = listUploads(guildId);
  if (list.length >= MAX_UPLOADS) throw new Error(`Paling banyak ${MAX_UPLOADS} gambar. Hapus yang lama dulu.`);
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const item = { id, type, name: String(name || 'Gambar').replace(/\.\w+$/, '').trim().slice(0, 40) || 'Gambar' };
  fs.mkdirSync(dirOf(guildId), { recursive: true });
  fs.writeFileSync(path.join(dirOf(guildId), `${id}.${type}`), buf);
  saveList(guildId, [...list, item]);
  return item;
}

function findUpload(guildId, id) {
  const item = listUploads(guildId).find((x) => x.id === id);
  const file = item && path.join(dirOf(guildId), `${item.id}.${item.type}`);
  return file && fs.existsSync(file) ? { ...item, file } : null;
}

function readUpload(guildId, id) {
  const item = findUpload(guildId, id);
  if (!item) throw new Error('Gambar tidak ditemukan.');
  const mime = item.type === 'jpg' ? 'jpeg' : item.type;
  return { data: `data:image/${mime};base64,${fs.readFileSync(item.file).toString('base64')}` };
}

function removeUpload(guildId, id) {
  const item = findUpload(guildId, id);
  if (item) fs.rmSync(item.file, { force: true });
  saveList(guildId, listUploads(guildId).filter((x) => x.id !== id));
}

// key: nama banner bawaan, atau "img:<id>" untuk unggahan.
function pictureFile(guildId, key) {
  if (!key) return null;
  if (key.startsWith('img:')) return findUpload(guildId, key.slice(4))?.file || null;
  return Object.hasOwn(BANNERS, key) && fs.existsSync(bannerFile(key)) ? bannerFile(key) : null;
}

const isPicture = (guildId, key) => Boolean(pictureFile(guildId, key));

function pictureAttachment(guildId, key) {
  const file = pictureFile(guildId, key);
  return file ? new AttachmentBuilder(file, { name: `gambar${path.extname(file)}` }) : null;
}

module.exports = { BANNERS, listUploads, addUpload, readUpload, removeUpload, pictureFile, isPicture, pictureAttachment };
