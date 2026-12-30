// Penjaga bot. Menjalankan src/bot.js, menyalakannya lagi kalau mati,
// dan menarik versi baru dari GitHub tanpa perlu pull atau restart manual.
require('dotenv').config();
const path = require('path');
const { fork, execFile } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CHECK_MS = 5 * 60 * 1000;
const FAILED_FAST_MS = 60 * 1000;
const AUTO = process.env.AUTO_UPDATE !== '0';

let child = null;
let startedAt = 0;
let crashes = 0;
let previous = null; // commit sebelum update terakhir, untuk mundur kalau versi baru rusak
let badCommit = null;
let busy = false;
let stopping = false;

const log = (text) => console.log(`[Penjaga] ${text}`);
const run = (cmd, args) =>
  new Promise((resolve, reject) => {
    const options = { cwd: ROOT, timeout: 5 * 60 * 1000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, shell: process.platform === 'win32' };
    execFile(cmd, args, options, (err, out, errOut) => (err ? reject(new Error((errOut || err.message).trim().split('\n').pop())) : resolve(out.trim())));
  });
const git = (...args) => run('git', args);
const install = () => run('npm', ['install', '--omit=dev', '--no-audit', '--no-fund']);
const lockChanged = async (from, to) => Boolean(await git('diff', '--name-only', from, to, '--', 'package.json', 'package-lock.json'));

function start() {
  startedAt = Date.now();
  child = fork(path.join(__dirname, 'bot.js'), { cwd: ROOT });
  child.on('message', async (msg) => {
    if (msg !== 'update') return;
    const result = await update().catch((err) => ({ error: err.message }));
    if (child?.connected) child.send(result);
    if (result.updated) setTimeout(restart, 1000); // beri waktu untuk membalas dashboard
  });
  child.on('exit', onExit);
}

async function onExit(code) {
  child = null;
  if (stopping) return process.exit(0);
  const lived = Date.now() - startedAt;
  if (previous && code && lived < FAILED_FAST_MS) await rollback();
  crashes = lived < FAILED_FAST_MS && code ? crashes + 1 : 0;
  const wait = Math.min(5 * 60, 2 ** Math.min(crashes, 9)) * 1000;
  log(`Bot berhenti (kode ${code}). Menyala lagi dalam ${wait / 1000} detik.`);
  setTimeout(start, wait);
}

const restart = () => child?.kill();

// Mengembalikan { updated, version }. Tidak menyentuh folder data/ dan file .env.
async function update() {
  if (busy) return { updated: false, error: 'Update masih berjalan.' };
  busy = true;
  try {
    const before = await git('rev-parse', 'HEAD');
    await git('fetch', '--quiet');
    const latest = await git('rev-parse', '@{u}');
    if (before === latest || latest === badCommit) return { updated: false, version: before.slice(0, 7) };
    // npm install di hosting sering mengubah dua file ini dan menggagalkan update.
    await git('checkout', 'HEAD', '--', 'package.json', 'package-lock.json');
    await git('merge', '--ff-only', '--quiet', latest);
    const after = await git('rev-parse', 'HEAD');
    if (after === before) return { updated: false, version: before.slice(0, 7) };
    previous = before;
    if (await lockChanged(before, after)) await install();
    log(`Versi baru ${after.slice(0, 7)} terpasang.`);
    return { updated: true, version: after.slice(0, 7) };
  } finally {
    busy = false;
  }
}

async function rollback() {
  const target = previous;
  previous = null;
  try {
    badCommit = await git('rev-parse', 'HEAD');
    await git('reset', '--keep', target);
    if (await lockChanged(target, badCommit)) await install();
    log(`Versi ${badCommit.slice(0, 7)} rusak, kembali ke ${target.slice(0, 7)}.`);
  } catch (err) {
    log(`Gagal kembali ke versi lama: ${err.message}`);
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopping = true;
    if (child) child.kill(signal);
    else process.exit(0);
  });
}

start();
if (AUTO) {
  git('rev-parse', '@{u}').then(
    () => {
      log('Update otomatis dari GitHub aktif, dicek tiap 5 menit.');
      setInterval(() => {
        update()
          .then((r) => r.updated && restart())
          .catch((err) => log(`Gagal cek update: ${err.message}`));
      }, CHECK_MS);
    },
    () => log('Update otomatis nonaktif: folder ini bukan hasil clone dari GitHub.')
  );
}
