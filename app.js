import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY, ICE_SERVERS } from './config.js';

/* ============================================================
   Yaklaşım
   - Giriş: Supabase Auth (e-posta + şifre). Tüm tablolar ve ses kanalları
     yalnızca giriş yapmış kullanıcıya açık (schema.sql).
   - Ses: tarayıcılar arası doğrudan WebRTC (mesh). Supabase Realtime yalnızca
     bağlantı kurma mesajlarını (SDP/ICE) taşır. Her oda ayrı bir kanaldır; bir
     odadan çıkınca tüm bağlantılar kapanır, bu yüzden odalar birbirini duymaz.
   - Yazılı sohbet: messages tablosu + Realtime (oda başına filtreli).
   ============================================================ */

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/* ---------- İkonlar ---------- */
const ICONS = {
  logo: '<circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="9.8" opacity=".5"/>',
  mic: '<path d="M12 3.5a3 3 0 0 0-3 3V12a3 3 0 0 0 6 0V6.5a3 3 0 0 0-3-3z"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  'mic-off': '<path d="M15 9.5V6.5a3 3 0 0 0-5.7-1.3M9 9v3a3 3 0 0 0 4.8 2.4"/><path d="M5.5 11a6.5 6.5 0 0 0 10.2 5.3M18.5 11a6.4 6.4 0 0 1-.6 2.7M12 17.5V21M3 3l18 18"/>',
  headphones: '<path d="M4 16v-3.5a8 8 0 0 1 16 0V16"/><rect x="3" y="14" width="4.2" height="6.5" rx="1.6"/><rect x="16.8" y="14" width="4.2" height="6.5" rx="1.6"/>',
  'headphones-off': '<path d="M4 16v-3.5a8 8 0 0 1 12.5-6.6M20 12.5V16"/><rect x="3" y="14" width="4.2" height="6.5" rx="1.6"/><rect x="16.8" y="14" width="4.2" height="6.5" rx="1.6"/><path d="M3 3l18 18"/>',
  hangup: '<path d="M3.5 14.5c5-4.6 12-4.6 17 0l-2 3.2-3.4-1.6v-2.6a8.6 8.6 0 0 0-6.2 0v2.6l-3.4 1.6z"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  send: '<path d="M4 12l16-8-6 16-3-7z"/>',
  logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h10"/>',
  volume: '<path d="M4 10v4h3.5L12 18V6L7.5 10z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  screen: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8 20h8M12 16.5V20M12 13V8M9.5 10.5L12 8l2.5 2.5"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
};
const svg = (n) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const paintIcons = (root = document) =>
  root.querySelectorAll('[data-icon]').forEach((e) => { e.innerHTML = svg(e.dataset.icon); });
paintIcons();

/* ---------- Yardımcılar ---------- */
const GRADS = [
  ['#FF8A5B', '#FF4F7B'], ['#FFC247', '#FF8A3D'], ['#5EE6C8', '#2BA7D9'], ['#B79CFF', '#8A7CFF'],
  ['#7DD3FC', '#6366F1'], ['#F9A8D4', '#C084FC'], ['#BEF264', '#34D399'], ['#FDBA74', '#F43F5E'],
];
function grad(key) {
  let h = 0;
  for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GRADS[h % GRADS.length];
}
function avatarEl(name, cls = 'avatar') {
  const d = el('div', cls);
  const [a, b] = grad(name || '?');
  d.style.background = `linear-gradient(145deg, ${a}, ${b})`;
  d.textContent = (name || '?').trim().charAt(0).toLocaleUpperCase('tr-TR') || '?';
  return d;
}
function toast(msg, isError = false) {
  const t = el('div', 'toast' + (isError ? ' is-error' : ''), msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 4500);
}

/* ---------- Ayarlar ---------- */
const MODES = {
  normal: { bitrate: 128000, stereo: false },
  studio: { bitrate: 256000, stereo: true },
};
const settings = Object.assign(
  { mode: 'normal', micId: '', speakerId: '', echo: true, noise: true, agc: true, level: 100, shareRes: '720', shareFps: 30 },
  JSON.parse(localStorage.getItem('yanki-settings') || '{}'),
);
const saveSettings = () => localStorage.setItem('yanki-settings', JSON.stringify(settings));

/* ---------- Durum ---------- */
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
if (!sessionStorage.getItem('yanki-tab')) sessionStorage.setItem('yanki-tab', crypto.randomUUID());
const me = { tab: sessionStorage.getItem('yanki-tab'), uid: null, name: '' };

let rooms = [];
let lobbyUsers = new Map();        // roomId -> [{ tab, name }]
let current = null;                // girilen oda
let joining = false;
let lobbyCh = null, roomsCh = null, voiceCh = null, chatCh = null;
let localStream = null;
let muted = false, deafened = false, premute = false;
let joinedAt = 0;
const peers = new Map();           // tab -> { pc, audio, state, pending, remoteSet }
const earlyIce = new Map();
const participants = new Map();    // tab -> { name, muted, deafened, joinedAt }
const volumes = new Map();
let inviteRoomId = new URLSearchParams(location.search).get('oda');
let screenStream = null;           // kendi ekran paylaşımımız
const shareEls = new Map();        // katılımcı -> <video>

/* ============================================================
   Giriş / kayıt
   ============================================================ */
let authMode = 'login';
function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === 'signup';
  $('#tabLogin').setAttribute('aria-selected', String(!signup));
  $('#tabSignup').setAttribute('aria-selected', String(signup));
  $('#nameField').hidden = !signup;
  $('#authSubmit').textContent = signup ? 'Hesap oluştur' : 'Giriş yap';
  $('#authPass').autocomplete = signup ? 'new-password' : 'current-password';
  authMessage('');
}
function authMessage(text, info = false) {
  const m = $('#authMsg');
  m.hidden = !text;
  m.textContent = text;
  m.classList.toggle('is-info', info);
}
function authError(err) {
  const msg = (err && err.message) || '';
  if (/invalid login/i.test(msg)) return 'E-posta veya şifre hatalı.';
  if (/already registered|already been registered/i.test(msg)) return 'Bu e-posta zaten kayıtlı. Giriş yapmayı dene.';
  if (/password/i.test(msg) && /(least|short|weak)/i.test(msg)) return 'Şifre en az 6 karakter olmalı.';
  if (/email/i.test(msg) && /(invalid|valid)/i.test(msg)) return 'Geçerli bir e-posta yaz.';
  if (/not confirmed/i.test(msg)) return 'E-postanı henüz onaylamadın. Gelen kutundaki bağlantıya tıkla.';
  if (/rate limit/i.test(msg)) return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.';
  if (/fetch|network/i.test(msg)) return 'Sunucuya ulaşılamadı. config.js içindeki adresi ve internetini kontrol et.';
  return msg || 'Bir şey ters gitti. Tekrar dene.';
}

$('#tabLogin').onclick = () => setAuthMode('login');
$('#tabSignup').onclick = () => setAuthMode('signup');
if ($('#setLevel')) $('#setLevel').addEventListener('input', (e) => { $('#levelVal').textContent = e.target.value; });
$('#authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#authEmail').value.trim();
  const password = $('#authPass').value;
  const username = $('#authName').value.trim();
  if (!email || !password) return authMessage('E-posta ve şifreyi yaz.');
  if (authMode === 'signup' && username.length < 2) return authMessage('Kullanıcı adı en az 2 karakter olmalı.');
  if (password.length < 6) return authMessage('Şifre en az 6 karakter olmalı.');

  const btn = $('#authSubmit');
  btn.disabled = true;
  authMessage('');
  try {
    if (authMode === 'signup') {
      const { data, error } = await sb.auth.signUp({
        email, password,
        options: { data: { username }, emailRedirectTo: location.origin + location.pathname },
      });
      if (error) throw error;
      if (!data.session) {
        authMessage('Hesabın oluşturuldu. E-postana gelen bağlantıyla onayla, sonra giriş yap.', true);
        setAuthMode('login');
        authMessage('Hesabın oluşturuldu. E-postana gelen bağlantıyla onayla, sonra giriş yap.', true);
      }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (err) {
    authMessage(authError(err));
  } finally {
    btn.disabled = false;
  }
});

$('#logout').onclick = async () => {
  await leaveRoom();
  await sb.auth.signOut();
};

let appUserId = null;
sb.auth.onAuthStateChange((event, session) => {
  // Callback içinde başka Supabase çağrısı beklemiyoruz (kilitlenmeyi önlemek için)
  setTimeout(() => {
    if (session?.user) {
      if (appUserId !== session.user.id) enterApp(session.user);
    } else if (appUserId) {
      exitApp();
    } else {
      $('#auth').hidden = false;
    }
  }, 0);
});
setAuthMode('login');
$('#auth').hidden = false;

async function enterApp(user) {
  appUserId = user.id;
  me.uid = user.id;
  me.name =
    (user.user_metadata && user.user_metadata.username) || (user.email || 'kullanıcı').split('@')[0];
  $('#auth').hidden = true;
  $('#app').hidden = false;
  $('#meName').textContent = me.name;
  $('#meAvatar').replaceWith(Object.assign(avatarEl(me.name, 'avatar avatar-sm'), { id: 'meAvatar' }));

  try { await sb.realtime.setAuth(); } catch { /* yoksay */ }
  await loadRooms();
  startRoomsFeed();
  startLobby();
  showInvite();
}

function exitApp() {
  appUserId = null;
  for (const ch of [lobbyCh, roomsCh]) if (ch) sb.removeChannel(ch);
  lobbyCh = roomsCh = null;
  rooms = [];
  lobbyUsers = new Map();
  $('#app').hidden = true;
  $('#auth').hidden = false;
  $('#authPass').value = '';
  setAuthMode('login');
}

/* ============================================================
   Odalar
   ============================================================ */
async function loadRooms() {
  const { data, error } = await sb.from('rooms').select('*').order('created_at', { ascending: true });
  if (error) {
    toast('Odalar yüklenemedi. schema.sql dosyasını çalıştırdın mı?', true);
    return;
  }
  rooms = data;
  renderRooms();
}

function startRoomsFeed() {
  roomsCh = sb
    .channel('rooms-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, (p) => {
      if (p.eventType === 'INSERT') {
        if (!rooms.some((r) => r.id === p.new.id)) rooms.push(p.new);
      } else if (p.eventType === 'DELETE') {
        rooms = rooms.filter((r) => r.id !== p.old.id);
        if (current && current.id === p.old.id) {
          toast('Bu oda silindi.');
          leaveRoom();
        }
      }
      renderRooms();
      showInvite();
    })
    .subscribe();
}

/* Lobi: kim hangi odada, herkes görür */
function startLobby() {
  lobbyCh = sb.channel('lobby', { config: { private: true, presence: { key: me.tab } } });
  lobbyCh.on('presence', { event: 'sync' }, () => {
    const map = new Map();
    for (const metas of Object.values(lobbyCh.presenceState())) {
      const m = metas[metas.length - 1];
      if (!m || !m.roomId) continue;
      if (!map.has(m.roomId)) map.set(m.roomId, []);
      map.get(m.roomId).push({ tab: m.tab, name: m.name });
    }
    lobbyUsers = map;
    renderRooms();
  });
  lobbyCh.subscribe((status) => {
    if (status === 'SUBSCRIBED') trackLobby();
  });
}
const trackLobby = () =>
  lobbyCh && lobbyCh.track({ tab: me.tab, name: me.name, roomId: current ? current.id : null });

function renderRooms() {
  const list = $('#roomList');
  list.replaceChildren();
  if (!rooms.length) {
    list.append(el('p', 'rooms-empty', 'Henüz oda yok. Üstteki + ile ilk odayı aç.'));
    return;
  }
  for (const r of rooms) {
    const users = lobbyUsers.get(r.id) || [];
    const item = el('div', 'room-item' + (current && current.id === r.id ? ' is-active' : ''));

    const btn = el('button', 'room-btn');
    btn.type = 'button';
    const ic = el('span');
    ic.innerHTML = svg('volume');
    btn.append(ic, el('span', 'room-name', r.name), el('span', 'room-count', `${users.length}/${r.max_users}`));
    btn.onclick = () => (current && current.id === r.id ? null : joinRoom(r));
    item.append(btn);

    if (r.created_by === me.uid && users.length === 0) {
      const del = el('button', 'icon-btn room-del');
      del.type = 'button';
      del.title = 'Odayı sil';
      del.setAttribute('aria-label', `${r.name} odasını sil`);
      del.innerHTML = svg('trash');
      del.onclick = async (e) => {
        e.stopPropagation();
        if (!confirm(`"${r.name}" odası ve mesajları silinsin mi?`)) return;
        const { error } = await sb.from('rooms').delete().eq('id', r.id);
        if (error) toast('Oda silinemedi.', true);
      };
      item.append(del);
    }

    if (users.length) {
      const ul = el('div', 'room-users');
      for (const u of users) {
        const row = el('div', 'room-user');
        row.append(avatarEl(u.name), el('span', '', u.name));
        ul.append(row);
      }
      item.append(ul);
    }
    list.append(item);
  }
  $('#meState').textContent = current ? `Bağlısın · ${current.name}` : 'Çevrimiçi';
}

/* Oda oluştur */
const createDlg = $('#createDlg');
const openCreate = () => { $('#roomName').value = ''; createDlg.showModal(); $('#roomName').focus(); };
$('#newRoom').onclick = openCreate;
$('#homeNew').onclick = openCreate;
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
$('#createForm').addEventListener('submit', async (e) => {
  const name = $('#roomName').value.trim();
  if (!name) return;
  e.preventDefault();
  const { data, error } = await sb
    .from('rooms')
    .insert({ name, max_users: Number($('#roomMax').value) })
    .select()
    .single();
  if (error) return toast('Oda açılamadı: ' + error.message, true);
  createDlg.close();
  if (!rooms.some((r) => r.id === data.id)) rooms.push(data);
  renderRooms();
  joinRoom(data);
});

/* Davet bağlantısı */
function showInvite() {
  const box = $('#invite');
  const r = inviteRoomId && rooms.find((x) => x.id === inviteRoomId);
  box.hidden = !r || !!current;
  if (r) {
    $('#inviteName').textContent = r.name;
    $('#inviteJoin').onclick = () => { history.replaceState(null, '', location.pathname); inviteRoomId = null; joinRoom(r); };
  }
}
$('#copyInvite').onclick = async () => {
  if (!current) return;
  const url = `${location.origin}${location.pathname}?oda=${current.id}`;
  try { await navigator.clipboard.writeText(url); toast('Davet bağlantısı kopyalandı.'); }
  catch { prompt('Davet bağlantısı:', url); }
};

/* ============================================================
   Ses işleme: seviye ölçümü ve dairesel ekolayzır
   ============================================================ */
let actx = null;
function audioCtx() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    // 'interactive' = en düşük ses gecikmesi
    try { actx = new AC({ latencyHint: 'interactive', sampleRate: 48000 }); } catch { actx = new AC(); }
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
const analysers = new Map();
function watchStream(id, stream) {
  unwatch(id);
  try {
    const a = audioCtx().createAnalyser();
    a.fftSize = 256;
    a.smoothingTimeConstant = 0.55;
    const src = audioCtx().createMediaStreamSource(stream);
    src.connect(a);
    analysers.set(id, { a, src, data: new Uint8Array(a.frequencyBinCount) });
  } catch { /* yoksay */ }
}
function unwatch(id) {
  const w = analysers.get(id);
  if (w) { try { w.src.disconnect(); } catch { /* yoksay */ } analysers.delete(id); }
}

const BARS = 48;
const canvases = new Map();
const levels = new Map();

function drawRing(id, c) {
  const k = c.clientWidth / 224;
  if (!k) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const px = Math.round(c.clientWidth * dpr);
  if (c.width !== px) { c.width = px; c.height = px; }
  const g = c.getContext('2d');
  g.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
  g.clearRect(0, 0, 224, 224);

  const w = analysers.get(id);
  let lv = levels.get(id);
  if (!lv) { lv = new Float32Array(BARS); levels.set(id, lv); }
  const silent = id === me.tab && muted;
  if (w && !silent) w.a.getByteFrequencyData(w.data);

  let sum = 0;
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  for (let i = 0; i < BARS; i++) {
    const j = i < 24 ? i : 47 - i;               // simetrik: alçak sesler üstte
    const raw = w && !silent ? w.data[1 + j] / 255 : 0;
    const target = Math.pow(raw, 1.4) * 40;
    lv[i] += (target - lv[i]) * 0.35;
    sum += lv[i];
    const ang = (i / BARS) * Math.PI * 2 - Math.PI / 2;
    const r0 = 62, len = 2.5 + lv[i];
    g.beginPath();
    g.moveTo(112 + Math.cos(ang) * r0, 112 + Math.sin(ang) * r0);
    g.lineTo(112 + Math.cos(ang) * (r0 + len), 112 + Math.sin(ang) * (r0 + len));
    g.strokeStyle = lv[i] > 4
      ? `rgba(255,194,71,${Math.min(1, 0.45 + lv[i] / 40)})`
      : 'rgba(190,175,255,.22)';
    g.stroke();
  }
  c.parentElement.classList.toggle('speaking', sum / BARS > 3.2);
}
(function frame() {
  for (const [id, c] of canvases) drawRing(id, c);
  requestAnimationFrame(frame);
})();

/* ============================================================
   Mikrofon
   ============================================================ */
async function getMic() {
  const studio = settings.mode === 'studio';
  const raw = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: settings.micId ? { exact: settings.micId } : undefined,
      echoCancellation: studio ? false : settings.echo,
      noiseSuppression: studio ? false : settings.noise,
      autoGainControl: studio ? false : settings.agc,
      channelCount: studio ? 2 : 1,
      sampleRate: 48000,
      sampleSize: 16,
      // Chrome/Edge/Brave'e özel ek bastırma (desteklemeyenler yok sayar)
      advanced: studio ? [] : [{
        googHighpassFilter: true,
        googNoiseSuppression: settings.noise,
        googNoiseSuppression2: settings.noise,
        googEchoCancellation: settings.echo,
        googAutoGainControl: settings.agc,
      }],
    },
  });
  // Stüdyo modunda ses olduğu gibi gider
  if (studio) return raw;
  try { return processMic(raw); } catch { return raw; }
}

/* Konuşma modu: alçak frekans (uğultu/dip ses) filtresi + gürültü kapısı.
   Sen konuşmuyorken mikrofon sessize alınır, konuşunca anında açılır. */
/* Gürültü engelleme seviyesi (0-100). 100 = en sert, 0 = kapı kapalı (yalnızca filtre).
   Seviye yükseldikçe: eşik artar (daha az arka plan sesi), alçak ses kesimi yükselir. */
const lerp = (a, b, t) => a + (b - a) * t;
const lvl = () => Math.min(100, Math.max(0, Number(settings.level ?? 100))) / 100;
const gateOpen = () => lerp(0.004, 0.045, lvl());
const gateClose = () => gateOpen() * 0.6;
const gateHold = () => lerp(450, 220, lvl());
const cutoff = () => lerp(80, 200, lvl());
function processMic(raw) {
  const ctx = audioCtx();
  const src = ctx.createMediaStreamSource(raw);

  const hp = ctx.createBiquadFilter();     // seviyeye göre 80-200 Hz altını kes (uğultu, masa/klavye gümbürtüsü)
  hp.type = 'highpass'; hp.frequency.value = cutoff(); hp.Q.value = 0.8;
  const hp2 = ctx.createBiquadFilter();    // ikinci kat: daha dik kesim
  hp2.type = 'highpass'; hp2.frequency.value = cutoff(); hp2.Q.value = 0.8;
  const lp = ctx.createBiquadFilter();     // 12 kHz üstündeki tıslamayı kes
  lp.type = 'lowpass'; lp.frequency.value = 12000;

  const gate = ctx.createGain();
  const meter = ctx.createAnalyser();
  meter.fftSize = 512;
  const dest = ctx.createMediaStreamDestination();

  src.connect(hp); hp.connect(hp2); hp2.connect(lp);
  lp.connect(meter);
  if (lvl() > 0) { lp.connect(gate); gate.connect(dest); } else { lp.connect(dest); }

  const buf = new Float32Array(meter.fftSize);
  let open = false, lastLoud = 0;
  const timer = setInterval(() => {
    if (lvl() === 0) return;
    meter.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const now = performance.now();
    if (rms > (open ? gateClose() : gateOpen())) { lastLoud = now; }
    const shouldOpen = now - lastLoud < gateHold();
    if (shouldOpen !== open) {
      open = shouldOpen;
      gate.gain.setTargetAtTime(open ? 1 : 0, ctx.currentTime, open ? 0.01 : 0.08);
    }
  }, 10);
  gate.gain.value = 0;

  const out = dest.stream;
  out._cleanup = () => {
    clearInterval(timer);
    try { src.disconnect(); hp.disconnect(); hp2.disconnect(); lp.disconnect(); gate.disconnect(); } catch { /* yoksay */ }
    raw.getTracks().forEach((t) => t.stop());
  };
  return out;
}

/* Opus ayarları: yüksek bitrate, FEC açık, DTX kapalı, isteğe bağlı stereo */
function tuneOpus(sdp) {
  const { bitrate, stereo } = MODES[settings.mode];
  const m = sdp.match(/a=rtpmap:(\d+) opus\/48000\/2/);
  if (!m) return sdp;
  const pt = m[1];
  const params =
    `minptime=10;useinbandfec=1;usedtx=0;stereo=${+stereo};sprop-stereo=${+stereo};` +
    `maxaveragebitrate=${bitrate};maxplaybackrate=48000;cbr=0`;
  const re = new RegExp(`a=fmtp:${pt} [^\\r\\n]*`);
  if (re.test(sdp)) return sdp.replace(re, `a=fmtp:${pt} ${params}`);
  return sdp.replace(m[0], `${m[0]}\r\na=fmtp:${pt} ${params}`);
}
async function tuneSenders(pc) {
  const br = MODES[settings.mode].bitrate;
  for (const s of pc.getSenders()) {
    if (!s.track || s.track.kind !== 'audio') continue;
    const p = s.getParameters();
    if (!p.encodings || !p.encodings.length) p.encodings = [{}];
    p.encodings[0].maxBitrate = br;
    p.encodings[0].priority = 'high';
    p.encodings[0].networkPriority = 'high';
    try { await s.setParameters(p); } catch { /* yoksay */ }
  }
}

/* ============================================================
   WebRTC
   ============================================================ */
// Alıcı ses tamponu (ms). 0 = en düşük gecikme. Ses cızırdıyorsa 30-60 yap.
const JITTER_MS = 0;

const signal = (to, kind, data) =>
  voiceCh && voiceCh.send({ type: 'broadcast', event: 'signal', payload: { from: me.tab, to, kind, data } });

function createPeer(id) {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, bundlePolicy: 'max-bundle' });
  const audio = new Audio();
  audio.autoplay = true;
  audio.muted = deafened;
  audio.volume = volumes.get(id) ?? 1;
  if (settings.speakerId && audio.setSinkId) audio.setSinkId(settings.speakerId).catch(() => {});
  $('#audioSink').append(audio);

  const peer = { id, pc, audio, state: 'new', pending: [], remoteSet: false };
  for (const t of localStream.getAudioTracks()) pc.addTrack(t, localStream);
  // Ekran paylaşımı için baştan bir video kanalı açık tutulur; yeniden pazarlık gerekmez
  const vt = pc.addTransceiver('video', { direction: 'sendrecv' });
  peer.vsender = vt.sender;
  peer.videoStream = null;

  pc.onicecandidate = (e) => { if (e.candidate) signal(id, 'ice', e.candidate.toJSON()); };
  pc.ontrack = (e) => {
    if (e.track.kind === 'video') {
      peer.videoStream = new MediaStream([e.track]);
      renderShares();
      return;
    }
    // Gecikme: alıcı tamponunu olabildiğince küçük tut
    try { e.receiver.jitterBufferTarget = JITTER_MS; } catch { /* yoksay */ }
    try { e.receiver.playoutDelayHint = JITTER_MS / 1000; } catch { /* yoksay */ }
    audio.srcObject = e.streams[0];
    audio.play().catch(() => {});
    watchStream(id, e.streams[0]);
  };
  pc.onconnectionstatechange = () => {
    peer.state = pc.connectionState;
    if (peer.state === 'connected') { tuneSenders(pc); if (screenStream) applyVideoParams(peer); }
    if ((peer.state === 'failed' || peer.state === 'closed') && peers.get(id) === peer) {
      closePeer(id);
      setTimeout(() => {
        if (current && participants.has(id) && !peers.has(id) && me.tab > id) startCall(id);
      }, 1500);
    }
    if (current) renderGrid();
  };
  peers.set(id, peer);
  if (screenStream) attachVideo(peer);
  return peer;
}

function closePeer(id) {
  const p = peers.get(id);
  if (!p) return;
  peers.delete(id);
  try { p.pc.close(); } catch { /* yoksay */ }
  p.audio.srcObject = null;
  p.audio.remove();
  unwatch(id);
  renderShares();
}

async function startCall(id) {
  const peer = createPeer(id);
  try {
    const offer = await peer.pc.createOffer();
    offer.sdp = tuneOpus(offer.sdp);
    await peer.pc.setLocalDescription(offer);
    signal(id, 'offer', { sdp: offer.sdp });
  } catch (err) { console.warn('offer hatası', err); closePeer(id); }
}

async function flushIce(peer) {
  peer.remoteSet = true;
  for (const c of peer.pending.splice(0)) { try { await peer.pc.addIceCandidate(c); } catch { /* yoksay */ } }
}

async function onSignal({ from, to, kind, data }) {
  if (to !== me.tab || !current) return;
  try {
    if (kind === 'offer') {
      if (peers.has(from)) closePeer(from);
      const peer = createPeer(from);
      await peer.pc.setRemoteDescription({ type: 'offer', sdp: tuneOpus(data.sdp) });
      for (const c of earlyIce.get(from) || []) peer.pending.push(c);
      earlyIce.delete(from);
      await flushIce(peer);
      const answer = await peer.pc.createAnswer();
      answer.sdp = tuneOpus(answer.sdp);
      await peer.pc.setLocalDescription(answer);
      signal(from, 'answer', { sdp: answer.sdp });
    } else if (kind === 'answer') {
      const peer = peers.get(from);
      if (!peer) return;
      await peer.pc.setRemoteDescription({ type: 'answer', sdp: tuneOpus(data.sdp) });
      await flushIce(peer);
    } else if (kind === 'ice') {
      const peer = peers.get(from);
      if (!peer) {
        if (!earlyIce.has(from)) earlyIce.set(from, []);
        earlyIce.get(from).push(data);
      } else if (peer.remoteSet) {
        await peer.pc.addIceCandidate(data).catch(() => {});
      } else peer.pending.push(data);
    }
  } catch (err) { console.warn('sinyal hatası', kind, err); }
}

/* ============================================================
   Odaya gir / çık
   ============================================================ */
const meta = () => ({ name: me.name, muted, deafened, joinedAt, uid: me.uid, sharing: !!screenStream });

async function joinRoom(room) {
  if (joining) return;
  joining = true;
  try {
    if (current) await leaveRoom();
    try {
      localStream = await getMic();
    } catch (err) {
      toast('Mikrofona erişilemedi. Tarayıcıda mikrofon iznini açıp tekrar dene.', true);
      return;
    }
    audioCtx();
    current = room;
    joinedAt = Date.now();
    muted = false; deafened = false; premute = false;
    participants.clear();
    watchStream(me.tab, localStream);

    $('#home').hidden = true;
    $('#room').hidden = false;
    $('#roomTitle').textContent = room.name;
    $('#chatRoom').textContent = room.name;
    updateDock();
    renderRooms();
    trackLobby();
    startChat(room);

    voiceCh = sb.channel(`voice:${room.id}`, {
      config: { private: true, broadcast: { self: false }, presence: { key: me.tab } },
    });
    voiceCh.on('broadcast', { event: 'signal' }, ({ payload }) => onSignal(payload));
    voiceCh.on('presence', { event: 'sync' }, onSync);
    voiceCh.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await voiceCh.track(meta());
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        if (current && current.id === room.id) {
          toast('Ses kanalına bağlanılamadı. schema.sql içindeki Realtime politikalarını çalıştırdın mı?', true);
          leaveRoom();
        }
      }
    });
  } finally {
    joining = false;
  }
}

function onSync() {
  if (!current || !voiceCh) return;
  participants.clear();
  for (const [key, metas] of Object.entries(voiceCh.presenceState())) {
    participants.set(key, metas[metas.length - 1]);
  }
  // Oda doluysa en geç gelen çıkar
  const order = [...participants].sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  const idx = order.findIndex(([id]) => id === me.tab);
  if (idx >= current.max_users) {
    toast('Oda dolu. Biraz sonra tekrar dene.', true);
    leaveRoom();
    return;
  }
  for (const id of [...peers.keys()]) if (!participants.has(id)) closePeer(id);
  // Teklifi her çiftte kimliği büyük olan başlatır; iki taraf aynı anda teklif göndermez
  for (const id of participants.keys()) {
    if (id !== me.tab && !peers.has(id) && me.tab > id) startCall(id);
  }
  renderGrid();
  renderShares();
}

async function leaveRoom() {
  if (!current && !voiceCh && !localStream) return;
  stopShare(false);
  for (const id of [...peers.keys()]) closePeer(id);
  earlyIce.clear();
  if (voiceCh) { try { await voiceCh.untrack(); } catch { /* yoksay */ } sb.removeChannel(voiceCh); voiceCh = null; }
  if (chatCh) { sb.removeChannel(chatCh); chatCh = null; }
  if (localStream) { if (localStream._cleanup) localStream._cleanup(); localStream.getTracks().forEach((t) => t.stop()); localStream = null; }
  unwatch(me.tab);
  canvases.clear();
  levels.clear();
  participants.clear();
  current = null;
  $('#grid').replaceChildren();
  $('#shares').replaceChildren();
  $('#shares').hidden = true;
  shareEls.clear();
  $('#msgs').replaceChildren();
  $('#room').hidden = true;
  $('#home').hidden = false;
  trackLobby();
  renderRooms();
  showInvite();
}

/* ---------- Katılımcı kartları ---------- */
function renderGrid() {
  if (!current) return;
  const grid = $('#grid');
  grid.replaceChildren();
  canvases.clear();
  const list = [...participants].sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  for (const [id, m] of list) {
    const tile = el('div', 'tile');
    const ring = el('div', 'ring');
    const cv = document.createElement('canvas');
    cv.className = 'ring-canvas';
    cv.setAttribute('aria-hidden', 'true');
    ring.append(cv, avatarEl(m.name));
    if (m.deafened || m.muted) {
      const b = el('span', 'badge');
      b.innerHTML = svg(m.deafened ? 'headphones-off' : 'mic-off');
      b.title = m.deafened ? 'Sesi kapalı' : 'Mikrofonu kapalı';
      ring.append(b);
    }
    canvases.set(id, cv);
    tile.append(ring, el('div', 'tile-name', m.name + (id === me.tab ? ' (sen)' : '')));

    if (id !== me.tab) {
      const st = peers.get(id) && peers.get(id).state;
      if (st && st !== 'connected') tile.append(el('div', 'tile-state', 'bağlanıyor…'));
      const vol = document.createElement('input');
      vol.type = 'range'; vol.min = '0'; vol.max = '1'; vol.step = '0.05';
      vol.value = String(volumes.get(id) ?? 1);
      vol.className = 'vol';
      vol.setAttribute('aria-label', `${m.name} ses seviyesi`);
      vol.oninput = () => {
        volumes.set(id, Number(vol.value));
        const p = peers.get(id);
        if (p) p.audio.volume = Number(vol.value);
      };
      tile.append(vol);
    }
    grid.append(tile);
  }
  $('#roomMeta').textContent = `${participants.size}/${current.max_users} kişi`;
}

/* ---------- Kontrol çubuğu ---------- */
function applyAudioState() {
  if (localStream) localStream.getAudioTracks().forEach((t) => (t.enabled = !muted));
  peers.forEach((p) => (p.audio.muted = deafened));
  updateDock();
  if (voiceCh) voiceCh.track(meta());
}
function updateDock() {
  const bm = $('#btnMute'), bd = $('#btnDeafen');
  bm.classList.toggle('is-off', muted);
  bm.firstElementChild.innerHTML = svg(muted ? 'mic-off' : 'mic');
  bm.setAttribute('aria-label', muted ? 'Mikrofonu aç' : 'Mikrofonu kapat');
  bm.setAttribute('aria-pressed', String(muted));
  bd.classList.toggle('is-off', deafened);
  bd.firstElementChild.innerHTML = svg(deafened ? 'headphones-off' : 'headphones');
  bd.setAttribute('aria-label', deafened ? 'Sesi aç' : 'Sesi kapat');
  bd.setAttribute('aria-pressed', String(deafened));
  const bs = $('#btnShare');
  if (bs) {
    bs.classList.toggle('is-live', !!screenStream);
    bs.setAttribute('aria-label', screenStream ? 'Ekran paylaşımını durdur' : 'Ekran paylaş');
    bs.title = screenStream ? 'Paylaşımı durdur' : 'Ekran paylaş';
    bs.setAttribute('aria-pressed', String(!!screenStream));
  }
}
$('#btnMute').onclick = () => {
  muted = !muted;
  if (!muted && deafened) deafened = false;
  applyAudioState();
};
$('#btnDeafen').onclick = () => {
  deafened = !deafened;
  if (deafened) { premute = muted; muted = true; } else { muted = premute; }
  applyAudioState();
};

/* ============================================================
   Ekran paylaşımı (480p / 720p HD / 1080p)
   Hangi ekranın/pencerenin/sekmenin paylaşılacağını tarayıcının kendi
   penceresi sorar (Tüm ekran · Pencere · Sekme).
   ============================================================ */
const SHARE_RES = { 480: { w: 854, h: 480 }, 720: { w: 1280, h: 720 }, 1080: { w: 1920, h: 1080 } };
// Hedef bitrate (kbps): [çözünürlük][kare hızı]
const SHARE_KBPS = {
  480: { 15: 600, 30: 900, 60: 1400 },
  720: { 15: 1200, 30: 2500, 60: 4000 },
  1080: { 15: 2000, 30: 4500, 60: 7000 },
};
const shareDlg = $('#shareDlg');
const canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
if (!canShare) $('#btnShare').hidden = true;

async function applyVideoParams(peer) {
  if (!screenStream || !peer.vsender) return;
  const track = screenStream.getVideoTracks()[0];
  if (!track) return;
  const res = String(settings.shareRes), fps = Number(settings.shareFps);
  const q = SHARE_RES[res];
  const srcH = (track.getSettings && track.getSettings().height) || q.h;
  const p = peer.vsender.getParameters();
  if (!p.encodings || !p.encodings.length) p.encodings = [{}];
  const e = p.encodings[0];
  e.maxBitrate = SHARE_KBPS[res][fps] * 1000;
  e.maxFramerate = fps;
  e.scaleResolutionDownBy = Math.max(1, srcH / q.h);
  p.degradationPreference = fps >= 30 ? 'maintain-framerate' : 'maintain-resolution';
  try { await peer.vsender.setParameters(p); } catch {
    delete p.degradationPreference;
    try { await peer.vsender.setParameters(p); } catch { /* yoksay */ }
  }
}
async function attachVideo(peer) {
  if (!peer.vsender) return;
  const track = screenStream ? screenStream.getVideoTracks()[0] : null;
  try { await peer.vsender.replaceTrack(track); } catch { return; }
  if (track) applyVideoParams(peer);
}
function pushPresence() { if (voiceCh) voiceCh.track(meta()); }

async function startShare(res, fps) {
  if (!current || !localStream) return;
  const q = SHARE_RES[res];
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: q.w }, height: { ideal: q.h }, frameRate: { ideal: fps, max: fps } },
      audio: false,
    });
  } catch (err) {
    if (err && err.name !== 'NotAllowedError' && err.name !== 'AbortError') toast('Ekran paylaşımı başlatılamadı.', true);
    return;
  }
  if (screenStream) stopShare(false);
  screenStream = stream;
  settings.shareRes = res; settings.shareFps = fps; saveSettings();
  const track = stream.getVideoTracks()[0];
  try { track.contentHint = fps >= 30 ? 'motion' : 'detail'; } catch { /* yoksay */ }
  track.onended = () => stopShare(true);   // tarayıcının "Paylaşımı durdur" düğmesi
  peers.forEach((p) => attachVideo(p));
  pushPresence();
  renderShares();
  updateDock();
}
function stopShare(notify = true) {
  if (!screenStream) return;
  const s = screenStream;
  screenStream = null;
  s.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  peers.forEach((p) => attachVideo(p));
  if (notify) { pushPresence(); renderShares(); updateDock(); }
}

function renderShares() {
  const box = $('#shares');
  if (!box) return;
  const items = [];
  for (const [id, m] of participants) {
    if (!m.sharing) continue;
    if (id === me.tab) { items.push([id, m, null]); continue; }
    const p = peers.get(id);
    if (p && p.videoStream) items.push([id, m, p.videoStream]);
  }
  const keep = new Set(items.map((i) => i[0]));
  for (const [id, v] of shareEls) if (!keep.has(id)) { v.srcObject = null; shareEls.delete(id); }
  box.replaceChildren();
  for (const [id, m, stream] of items) {
    if (!stream) {                                  // kendi paylaşımımız: önizleme yerine küçük bilgi çubuğu
      const bar = el('div', 'share-self');
      const q = `${settings.shareRes}p · ${settings.shareFps} fps`;
      bar.append(el('span', null, `Ekranını paylaşıyorsun · ${q}`));
      const stop = el('button', 'btn btn-ghost', 'Durdur');
      stop.type = 'button';
      stop.onclick = () => stopShare(true);
      bar.append(stop);
      box.append(bar);
      continue;
    }
    let v = shareEls.get(id);
    if (!v) {
      v = document.createElement('video');
      v.autoplay = true; v.playsInline = true; v.muted = true;
      shareEls.set(id, v);
    }
    if (v.srcObject !== stream) v.srcObject = stream;
    v.play().catch(() => {});
    const card = el('figure', 'share');
    const fs = el('button', 'icon-btn share-fs');
    fs.type = 'button'; fs.title = 'Tam ekran'; fs.setAttribute('aria-label', 'Tam ekran');
    fs.innerHTML = svg('expand');
    fs.onclick = () => { if (v.requestFullscreen) v.requestFullscreen(); };
    v.ondblclick = fs.onclick;
    card.append(v, el('figcaption', 'share-cap', `${m.name} ekran paylaşıyor`), fs);
    box.append(card);
  }
  box.hidden = items.length === 0;
}

$('#btnShare').onclick = () => {
  if (screenStream) { stopShare(true); return; }
  if (!current) return;
  document.querySelector(`input[name="res"][value="${settings.shareRes}"]`).checked = true;
  $('#shareFps').value = String(settings.shareFps);
  shareDlg.showModal();
};
$('#shareForm').addEventListener('submit', () => {
  const res = document.querySelector('input[name="res"]:checked').value;
  const fps = Number($('#shareFps').value);
  startShare(res, fps);
});

$('#btnLeave').onclick = () => leaveRoom();

/* ============================================================
   Yazılı sohbet (oda başına)
   ============================================================ */
const seen = new Set();
let lastMsg = null; // { uid, time, body }

function startChat(room) {
  seen.clear();
  lastMsg = null;
  const box = $('#msgs');
  box.replaceChildren(el('p', 'msgs-empty', 'Mesajlar yükleniyor…'));

  chatCh = sb
    .channel(`chat:${room.id}`)
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${room.id}` },
      (p) => { if (current && current.id === room.id) addMessage(p.new); })
    .subscribe();

  sb.from('messages')
    .select('*')
    .eq('room_id', room.id)
    .order('created_at', { ascending: false })
    .limit(80)
    .then(({ data, error }) => {
      if (!current || current.id !== room.id) return;
      box.replaceChildren();
      lastMsg = null;
      if (error) { toast('Mesajlar yüklenemedi.', true); return; }
      const rows = (data || []).reverse();
      rows.forEach((m) => addMessage(m));
      if (!rows.length && !box.children.length) {
        box.append(el('p', 'msgs-empty', 'Henüz mesaj yok. İlk mesajı sen yaz.'));
      }
      box.scrollTop = box.scrollHeight;
    });
}

function addMessage(m) {
  if (seen.has(m.id)) return;
  seen.add(m.id);
  const box = $('#msgs');
  const empty = box.querySelector('.msgs-empty');
  if (empty) empty.remove();
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
  const t = new Date(m.created_at);

  if (lastMsg && lastMsg.uid === m.user_id && t - lastMsg.time < 5 * 60 * 1000) {
    lastMsg.body.append(el('p', 'msg-line', m.body));
    lastMsg.time = t;
  } else {
    const row = el('div', 'msg' + (m.user_id === me.uid ? ' is-me' : ''));
    const body = el('div', 'msg-body');
    const head = el('div', 'msg-head');
    const time = el('time', '', t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
    time.dateTime = t.toISOString();
    head.append(el('strong', '', m.username), time);
    body.append(head, el('p', 'msg-line', m.body));
    row.append(avatarEl(m.username), body);
    box.append(row);
    lastMsg = { uid: m.user_id, time: t, body };
  }
  if (near || m.user_id === me.uid) box.scrollTop = box.scrollHeight;
}

const chatInput = $('#chatInput');
chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 140) + 'px';
});
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $('#chatForm').requestSubmit();
  }
});
$('#chatForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = chatInput.value.trim();
  if (!body || !current) return;
  chatInput.value = '';
  chatInput.style.height = 'auto';
  const { data, error } = await sb
    .from('messages')
    .insert({ room_id: current.id, body })
    .select()
    .single();
  if (error) {
    chatInput.value = body;
    return toast('Mesaj gönderilemedi.', true);
  }
  addMessage(data);
});

/* ============================================================
   Ses ayarları penceresi
   ============================================================ */
const settingsDlg = $('#settingsDlg');
function fillSelect(sel, devices, value, fallback) {
  sel.replaceChildren(new Option(fallback, ''));
  devices.forEach((d, i) => sel.append(new Option(d.label || `${fallback} ${i + 1}`, d.deviceId)));
  sel.value = devices.some((d) => d.deviceId === value) ? value : '';
}
$('#openSettings').onclick = async () => {
  let devs = [];
  try { devs = await navigator.mediaDevices.enumerateDevices(); } catch { /* yoksay */ }
  fillSelect($('#setMic'), devs.filter((d) => d.kind === 'audioinput'), settings.micId, 'Varsayılan mikrofon');
  fillSelect($('#setSpk'), devs.filter((d) => d.kind === 'audiooutput'), settings.speakerId, 'Varsayılan hoparlör');
  $('#setSpk').disabled = !('setSinkId' in HTMLAudioElement.prototype);
  document.querySelector(`input[name="mode"][value="${settings.mode}"]`).checked = true;
  $('#setEcho').checked = settings.echo;
  $('#setNoise').checked = settings.noise;
  $('#setAgc').checked = settings.agc;
  if ($('#setLevel')) { $('#setLevel').value = settings.level; $('#levelVal').textContent = settings.level; }
  settingsDlg.showModal();
};
$('#settingsForm').addEventListener('submit', async () => {
  settings.mode = document.querySelector('input[name="mode"]:checked').value;
  settings.micId = $('#setMic').value;
  settings.speakerId = $('#setSpk').value;
  settings.echo = $('#setEcho').checked;
  settings.noise = $('#setNoise').checked;
  settings.agc = $('#setAgc').checked;
  if ($('#setLevel')) settings.level = Number($('#setLevel').value);
  saveSettings();
  if (current) {
    const r = current;
    await leaveRoom();
    joinRoom(r);
  }
});

window.addEventListener('beforeunload', () => {
  if (voiceCh) try { voiceCh.untrack(); } catch { /* yoksay */ }
});
