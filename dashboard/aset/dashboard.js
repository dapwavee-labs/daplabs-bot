
const $ = (s) => document.querySelector(s);
const fields = [...document.querySelectorAll('[data-f]')];
let key = '', data = null;
try { key = sessionStorage.getItem('k') || ''; } catch {}

async function api(path, method = 'GET', body) {
  const r = await fetch('/api/bot?path=' + encodeURIComponent(path), {
    method, headers: { 'x-dashboard-key': key, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const json = await r.json().catch(() => ({ error: 'Server tidak merespons.' }));
  if (!r.ok) throw new Error(json.error || 'Gagal.');
  return json;
}

async function login() {
  const s = await api('status');
  try { sessionStorage.setItem('k', key); } catch {}
  $('#status').textContent = (s.online ? '🟢 Online · ' : '🔴 Offline · ') + s.bot;
  $('#guild').replaceChildren(...s.guilds.map((g) => new Option(g.name, g.id)));
  $('.muka').hidden = true; $('#dash').hidden = $('#keluar').hidden = false;
  await loadGuild();
  masuk();
}

async function loadGuild() {
  data = await api('guilds/' + $('#guild').value);
  $('[data-f=channelId]').replaceChildren(new Option('— pilih channel —', ''), ...data.channels.map((c) => new Option('#' + c.name, c.id)));
  fill();
}

function fill() {
  const cfg = data[$('#type').value];
  for (const el of fields) {
    const v = el.dataset.f.split('.').reduce((o, k) => o?.[k], cfg);
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v || '';
  }
  $('#msg').textContent = '';
  preview();
}

function read() {
  const out = { embed: {} };
  for (const el of fields) {
    const [a, b] = el.dataset.f.split('.');
    const v = el.type === 'checkbox' ? el.checked : el.value;
    if (b) out[a][b] = v; else out[a] = v;
  }
  return out;
}

function node(tag, text, cls) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
const img = (src, cls) => { const n = node('img', '', cls); n.src = src; n.alt = ''; return n; };

function preview() {
  const c = read(), e = c.embed;
  const guild = $('#guild').selectedOptions[0]?.text || 'Server';
  const sample = { user: '@member', username: 'member', server: guild, memberCount: '100', rules: '#rules', roles: '#get-roles', releases: '#new-releases', general: '#general' };
  const t = (s) => s.replace(/\{(\w+)\}/g, (all, k) => sample[k] ?? all);
  const box = $('#preview');
  box.replaceChildren(node('div', t(c.content)));
  if (e.enabled) {
    const m = node('div', '', 'embed');
    m.style.borderColor = e.color;
    const line = (text, icon, tag) => { if (!text) return; const d = node('div'); if (icon.startsWith('https://')) d.append(img(icon, 'icon')); d.append(node(tag, t(text))); m.append(d); };
    line(e.authorName, e.authorIcon, 'small');
    line(e.title, '', 'strong');
    line(e.description, '', 'span');
    if (e.thumbnail) m.append(node('small', '[avatar member]'));
    if (e.image.startsWith('https://')) m.append(img(e.image, 'big'));
    line(e.footerText, e.footerIcon, 'small');
    box.append(m);
  }
  if (c.card) box.append(node('div', (c.cardTitle || 'SELAMAT DATANG') + ' · member', 'cardbox'));
}

async function run(test) {
  const path = 'guilds/' + $('#guild').value + '/' + $('#type').value;
  $('#msg').textContent = 'Menyimpan…';
  try {
    data[$('#type').value] = await api(path, 'PUT', read());
    if (test) await api(path + '/test', 'POST');
    $('#msg').textContent = test ? 'Tersimpan, contoh sudah dikirim.' : 'Tersimpan.';
  } catch (err) { $('#msg').textContent = err.message; }
}

const fail = (err) => { $('#loginmsg').textContent = $('#msg').textContent = err.message; };
$('#login').onsubmit = (ev) => { ev.preventDefault(); key = $('#key').value; login().catch(fail); };
$('#guild').onchange = () => loadGuild().catch(fail);
$('#type').onchange = fill;
$('#editor').oninput = $('#editor').onchange = preview;
$('#save').onclick = () => run(false);
$('#test').onclick = () => run(true);

document.querySelectorAll('[data-jenis]').forEach((b) => {
  b.onclick = () => {
    $('#type').value = b.dataset.jenis;
    document.querySelectorAll('[data-jenis]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    fill();
    if (motion) gsap.from('#editor .kotak, aside .kotak', { y: 30, opacity: 0, stagger: 0.06, duration: 0.4 });
  };
});
$('#keluar').onclick = () => { try { sessionStorage.removeItem('k'); } catch {} location.reload(); };
$('#tema').onclick = () => {
  const root = document.documentElement;
  if (root.dataset.tema === 'gelap') delete root.dataset.tema; else root.dataset.tema = 'gelap';
};

// Animasi: kalau CDN gagal atau pengguna minta gerak minimal, halaman tetap jalan.
const motion = window.gsap && window.ScrollTrigger && window.Lenis && !matchMedia('(prefers-reduced-motion: reduce)').matches;
if (motion) {
  gsap.registerPlugin(ScrollTrigger);
  const lenis = new Lenis();
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  if (!$('.muka').hidden) {
    gsap.from('.muka-isi > *', { y: 40, opacity: 0, stagger: 0.09, duration: 0.7, ease: 'back.out(1.5)' });
    gsap.from('.tokoh', { yPercent: 40, opacity: 0, duration: 1, ease: 'back.out(1.4)', clearProps: 'all' });
    gsap.from('.balon', { scale: 0, delay: 0.7, duration: 0.5, ease: 'back.out(1.8)' });
  }
  gsap.from('.raksasa span', { yPercent: 110, rotation: (i) => (i % 2 ? 12 : -12), duration: 0.9, stagger: 0.06, ease: 'back.out(1.5)', scrollTrigger: { trigger: '.kaki', start: 'top 92%' } });
}
function masuk() {
  if (!motion) return;
  gsap.from('.judul-dash > *:not(select)', { y: -30, opacity: 0, stagger: 0.08, ease: 'back.out(1.7)' });
  gsap.from('#editor .kotak, aside .kotak', { y: 80, opacity: 0, stagger: 0.1, duration: 0.6, ease: 'back.out(1.4)' });
  gsap.from('.ngintip', { y: 90, opacity: 0, delay: 0.5, ease: 'back.out(2)' });
  ScrollTrigger.refresh();
}
if (key) login().catch(fail);
