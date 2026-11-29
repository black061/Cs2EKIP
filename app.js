import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
/* config.js bozuksa sayfa boş kalmasın: nedenini ekrana yaz */
let CONFIG = {};
// ?t= : tarayıcı önbelleğindeki eski config.js kullanılmasın
try { CONFIG = await import('./config.js?t=' + Date.now()); }
catch (err) {
  const box = document.createElement('pre');
  box.style.cssText = 'margin:24px;padding:16px;border-radius:12px;background:#2a0f1c;color:#ffb4c4;font:14px/1.6 monospace;white-space:pre-wrap';
  box.textContent = 'config.js okunamadı: ' + ((err && err.message) || err) +
    '\n\nconfig.js şu üç şeyi dışa aktarmalı ve JavaScript yazım hatası içermemeli:\n  export const SUPABASE_URL = "https://xxxx.supabase.co";\n  export const SUPABASE_ANON_KEY = "...";\n  export const ICE_SERVERS = [ ... ];';
  document.body.append(box);
  throw err;
}
const { SUPABASE_URL, SUPABASE_ANON_KEY } = CONFIG;
const ICE_SERVERS = CONFIG.ICE_SERVERS;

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
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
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
const savedSettings = JSON.parse(localStorage.getItem('yanki-settings') || '{}');
const settings = Object.assign(
  { mode: 'normal', micId: '', speakerId: '', echo: true, noise: true, agc: true, level: 90, smartGate: true,
    jitter: 0, ultra: false, shareFocus: 'motion', shareSurface: 'monitor', shareAudio: false,
    micGain: 100, master: 100, streamVol: 100, shareKbps: 128, ptt: false, pttKey: 'KeyV' },
  savedSettings,
);
const saveSettings = () => localStorage.setItem('yanki-settings', JSON.stringify(settings));
// v3: gürültü kapısı eski varsayılanda (90) kısık konuşmayı ve cümle sonlarını kesiyordu → bir kereliğine düşür
if (!settings.v3) { settings.level = Math.min(Number(settings.level ?? 90), 40); settings.v3 = true; try { saveSettings(); } catch { /* yoksay */ } }

/* ---------- Durum ---------- */
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
// Her açılışa ayrı kimlik: aynı hesapla 3-4 tarayıcı/sekme açılsa da her biri ayrı katılımcı olur
const me = { tab: crypto.randomUUID(), uid: null, name: '' };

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
// config.js'teki sunuculara ek olarak herkese açık STUN eklenir (TURN'ü config.js'e kendin yaz)
const ICE_LIST = [...(Array.isArray(ICE_SERVERS) ? ICE_SERVERS : []), { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const urlParams = new URLSearchParams(location.search);
let inviteRoomId = urlParams.get('oda');
const inviteToken = urlParams.get('davet');   // tek kullanımlık misafir daveti
let pendingRedeem = null;                       // misafir girişi sürerken enterApp bunu bekler
let screenStream = null;           // kendi ekran paylaşımımız
const shareEls = new Map();        // katılımcı -> <video>
const watching = new Set();        // izlediğim yayınların sahipleri (tab)
let focusId = null;                // büyütülen yayın
const localMuted = new Set();      // yalnızca benim tarafımda susturduğum kişiler (tab)
let whisperWith = null;            // özel aramadaki kişi (tab)
let whisperCalling = null;         // aradığım, henüz cevap vermeyen kişi
let shareTo = null;                // özel ekran paylaşımının hedefi (tab); null = herkese açık
let pendingShareTo = null;
const redoCount = new Map();       // bağlantı yenileme denemeleri
const missingSince = new Map();    // bağlantısı hiç kurulmayan katılımcılar
const hearMuted = (id) => deafened || localMuted.has(id) || (!!whisperWith && whisperWith !== id);
const shareOk = (id) => !shareTo || shareTo === id;
let myProfile = null;              // { is_admin, banned, roles: {name,color,perms,position} }
let myPerms = new Set(['share']);
let siteSettings = {};
let actionsCh = null, siteCh = null, dmCh = null;
const can = (p) => !!(myProfile && (myProfile.is_admin || myPerms.has(p)));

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

/* Bağlantı sorunu teşhisi: config.js'i denetler, sunucuya gerçekten istek atıp neyin yanlış olduğunu söyler */
function configProblem() {
  const u = String(SUPABASE_URL || ''), k = String(SUPABASE_ANON_KEY || '');
  if (!u || !k) return 'config.js içinde SUPABASE_URL veya SUPABASE_ANON_KEY boş.';
  if (!/^https:\/\//i.test(u)) return `SUPABASE_URL "https://" ile başlamalı. Şu an: ${u}`;
  if (/\/(rest|auth)\/v1/i.test(u) || /\.supabase\.co\/.+/i.test(u)) return `SUPABASE_URL yalnızca ana adres olmalı (https://xxxx.supabase.co), sonuna bir şey ekleme. Şu an: ${u}`;
  if (k.length < 20 || /\s/.test(k)) return 'SUPABASE_ANON_KEY eksik ya da bozuk görünüyor (başı sonu kesilmiş olabilir).';
  try {
    const role = JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role;
    if (role === 'service_role') return 'config.js içine service_role anahtarı konmuş. Bunu hemen Supabase\'den yenile ve yerine "anon public" anahtarını koy.';
  } catch { /* yeni biçimli anahtar olabilir, yoksay */ }
  return '';
}
async function networkHelp() {
  const bad = configProblem();
  if (bad) return bad;
  const host = String(SUPABASE_URL).replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (navigator.onLine === false) return 'İnternet bağlantın yok görünüyor.';
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`${String(SUPABASE_URL).replace(/\/$/, '')}/auth/v1/health`, { headers: { apikey: SUPABASE_ANON_KEY }, signal: ctl.signal });
    clearTimeout(t);
    if (r.status === 401 || r.status === 403) return `${host} açılıyor ama ANON anahtarı reddedildi. config.js içindeki SUPABASE_ANON_KEY yanlış ya da başka projeye ait.`;
    if (r.status === 404) return `${host} adresinde Supabase projesi bulunamadı. SUPABASE_URL yanlış.`;
    if (r.status >= 500) return `${host} hata veriyor (${r.status}). Proje duraklatılmış olabilir; Supabase panelinden "Restore project" ile aç.`;
    return `${host} ve anahtar çalışıyor (${r.status}). Sorun anlık bir bağlantı kesintisi olabilir; sayfayı Ctrl+F5 ile yenileyip tekrar dene.`;
  } catch (e) {
    return `Tarayıcı ${host} adresine hiç ulaşamıyor (${e && e.name === 'AbortError' ? 'zaman aşımı' : 'bağlantı reddedildi/çözülemedi'}). Adres yanlış yazılmış olabilir ya da internet sağlayıcın / VPN / reklam engelleyici engelliyor. VPN'i açıp ya da gizli pencerede dene.`;
  }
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
    const shown = authError(err);
    authMessage(shown);
    if (/ulaşılamadı/.test(shown)) {          // sunucuya ulaşılamadıysa nedenini bul ve yaz
      authMessage(`${shown}\n\nTeşhis: kontrol ediliyor…`);
      authMessage(`${shown}\n\nTeşhis: ${await networkHelp()}\nHata: ${(err && err.message) || err}`);
    }
  } finally {
    btn.disabled = false;
  }
});

$('#logout').onclick = async () => {
  await leaveRoom();
  await sb.auth.signOut();
};

/* ---------- Misafir girişi (davet bağlantısıyla, kayıtsız) ---------- */
function guestMessage(t) { const m = $('#guestMsg'); m.textContent = t; m.hidden = !t; }
function showGuestForm(on) {
  $('#guestForm').hidden = !on;
  $('#authForm').hidden = on;
  $('#authSeg').hidden = on;
}
$('#guestToLogin').onclick = () => showGuestForm(false);
$('#guestForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('#guestName').value.trim();
  if (name.length < 2) return guestMessage('Adın en az 2 karakter olmalı.');
  const btn = $('#guestSubmit');
  btn.disabled = true; guestMessage('');
  pendingRedeem = (async () => {
    try {
      const { error } = await sb.auth.signInAnonymously({ options: { data: { username: name } } });
      if (error) {
        if (/anonymous/i.test(error.message || '')) throw new Error('Misafir girişi kapalı. Yönetici Supabase’de "Allow anonymous sign-ins" ayarını açmalı.');
        throw error;
      }
      const { data: room, error: e2 } = await sb.rpc('redeem_invite', { tok: inviteToken, uname: name });
      if (e2) throw e2;
      if (room) inviteRoomId = room;
      history.replaceState(null, '', location.pathname);
      return true;
    } catch (err) {
      await sb.auth.signOut().catch(() => {});
      guestMessage((err && err.message) || 'Katılınamadı.');
      return false;
    } finally { btn.disabled = false; }
  })();
});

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
if (inviteToken) showGuestForm(true);

async function enterApp(user) {
  if (pendingRedeem) {
    appUserId = user.id;
    const ok = await pendingRedeem; pendingRedeem = null;
    if (!ok) { appUserId = null; return; }
  }
  appUserId = user.id;
  me.isGuest = !!user.is_anonymous;
  me.uid = user.id;
  me.name =
    (user.user_metadata && user.user_metadata.username) || (user.email || 'kullanıcı').split('@')[0];
  $('#auth').hidden = true;
  $('#app').hidden = false;
  $('#meName').textContent = me.name;
  $('#meAvatar').replaceWith(Object.assign(avatarEl(me.name, 'avatar avatar-sm'), { id: 'meAvatar' }));

  try { await sb.realtime.setAuth(); } catch { /* yoksay */ }
  if (!(await loadProfile(user))) return;
  await loadSiteSettings();
  startModFeeds();
  await loadRooms();
  startRoomsFeed();
  startLobby();
  showInvite();
}

/* ---------- Profil, rol ve site ayarları ---------- */
async function loadProfile(user) {
  const { data, error } = await sb
    .from('profiles')
    .select('is_admin, banned, ban_reason, roles(name, color, perms, position)')
    .eq('id', user.id)
    .maybeSingle();
  if (error || !data) {
    // admin.sql çalıştırılmadıysa: yalnızca temel yetkiler
    myProfile = { is_admin: false, banned: false, roles: null };
    myPerms = new Set(['share']);
  } else {
    myProfile = data;
    myPerms = new Set((data.roles && data.roles.perms) || []);
  }
  if (myProfile.banned) {
    appUserId = null;
    await sb.auth.signOut();
    authMessage('Hesabın banlandı' + (myProfile.ban_reason ? `: ${myProfile.ban_reason}` : '.'));
    return false;
  }
  $('#copyInvite').hidden = !!me.isGuest;     // misafir davet oluşturamaz
  const ab = $('#openAdmin');
  if (ab) ab.hidden = !myProfile.is_admin;
  return true;
}
async function loadSiteSettings() {
  const { data } = await sb.from('site_settings').select('*');
  siteSettings = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
  if (savedSettings.level === undefined && siteSettings.noise_default != null) {
    settings.level = Number(siteSettings.noise_default);
  }
}
/* Atılma / susturulma / ban olayları ve site ayarı değişiklikleri anında gelir */
function startModFeeds() {
  actionsCh = sb
    .channel('mod-actions')
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'admin_actions', filter: `target_uid=eq.${me.uid}` },
      (p) => onModAction(p.new))
    .subscribe();
  startDmFeed();
  siteCh = sb
    .channel('site-settings')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'site_settings' }, (p) => {
      if (p.new && p.new.key) siteSettings[p.new.key] = p.new.value;
      if (current && siteSettings.share_enabled === false && !(myProfile && myProfile.is_admin)) stopShare(true);
    })
    .subscribe();
}
async function onModAction(a) {
  if (a.action === 'kick') {
    if (current && (!a.room_id || a.room_id === current.id)) {
      await leaveRoom();
      toast('Bir yetkili seni odadan çıkardı.', true);
    }
  } else if (a.action === 'mute') {
    if (current) { muted = true; applyAudioState(); }
    toast('Bir yetkili seni susturdu.', true);
  } else if (a.action === 'unmute') {
    toast('Susturman kaldırıldı. Mikrofonu açabilirsin.');
  } else if (a.action === 'move') {
    const dest = rooms.find((r) => r.id === a.room_id);
    if (dest && !(current && current.id === dest.id)) {
      toast(`Bir yetkili seni “${dest.name}” odasına taşıdı.`);
      await joinRoom(dest);
    }
  } else if (a.action === 'ban') {
    await leaveRoom();
    await sb.auth.signOut();
    setTimeout(() => authMessage('Hesabın banlandı' + (a.reason ? `: ${a.reason}` : '.')), 300);
  }
}

function exitApp() {
  appUserId = null;
  for (const ch of [lobbyCh, roomsCh, actionsCh, siteCh, dmCh]) if (ch) sb.removeChannel(ch);
  lobbyCh = roomsCh = actionsCh = siteCh = dmCh = null;
  myProfile = null; myPerms = new Set(['share']);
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
      map.get(m.roomId).push({ tab: m.tab, name: m.name, uid: m.uid, muted: !!m.muted, deafened: !!m.deafened });
    }
    lobbyUsers = map;
    renderRooms();
  });
  lobbyCh.subscribe((status) => {
    if (status === 'SUBSCRIBED') trackLobby();
  });
}
const lobbyMuted = () => deafened || (muted && !settings.ptt);   // bas-konuş açıkken susturulmuş sayılmaz
let lobbyKey = '';
function syncLobbyState() {
  const k = `${current ? current.id : ''}|${lobbyMuted()}|${deafened}`;
  if (k === lobbyKey) return;
  lobbyKey = k;
  trackLobby();
}
const trackLobby = () =>
  lobbyCh && lobbyCh.track({ tab: me.tab, name: me.name, uid: me.uid, roomId: current ? current.id : null, muted: !!current && lobbyMuted(), deafened: !!current && deafened });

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
    item.dataset.roomId = r.id;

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
        if (u.deafened || u.muted) {
          const bd = el('span', 'room-user-badge');
          bd.innerHTML = svg(u.deafened ? 'headphones-off' : 'mic-off');
          bd.title = u.deafened ? 'Sesi kapalı' : 'Mikrofonu kapalı';
          row.append(bd);
        }
        bindUserMenu(row, u.tab, r);
        bindUserDrag(row, () => ({ tab: u.tab, uid: u.uid, name: u.name, roomId: r.id }));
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
  const { data: tok, error } = await sb.rpc('create_invite', { room: current.id });
  if (error || !tok) return toast(/Could not find|does not exist/i.test((error && error.message) || '') ? 'Davet sistemi kurulu değil: davet.sql dosyasını Supabase’de çalıştır.' : ((error && error.message) || 'Davet oluşturulamadı.'), true);
  const url = `${location.origin}${location.pathname}?oda=${current.id}&davet=${tok}`;
  try { await navigator.clipboard.writeText(url); toast('Tek kullanımlık davet kopyalandı. Bir kişi kullanınca geçersiz olur.'); }
  catch { prompt('Tek kullanımlık davet bağlantısı:', url); }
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
  // Stüdyo veya ultra düşük gecikme modunda ses işleme zinciri yok: ses mikrofondan doğrudan gider
  if (studio || settings.ultra) {
    try { raw.getAudioTracks()[0].contentHint = 'speech'; } catch { /* yoksay */ }
    return raw;
  }
  try { return processMic(raw); } catch { return raw; }
}

/* Konuşma modu: ses bandı filtresi + AKILLI gürültü kapısı.
   Kapı, ortamın sürekli sesini (fan, klavye, TV, uğultu) kendisi öğrenir ve eşiği
   onun üstüne koyar; sen konuşmuyorken mikrofon kapanır, konuşunca anında açılır.
   Seviye 0-100: yükseldikçe eşik artar, alçak/yüksek frekans kesimi sertleşir. */
const lerp = (a, b, t) => a + (b - a) * t;
const lvl = () => Math.min(100, Math.max(0, Number(settings.level ?? 90))) / 100;
const gateOpen = () => lerp(0.004, 0.05, lvl());          // en düşük açılma eşiği (mutlak)
const gateClose = () => gateOpen() * 0.6;
const gateHold = () => lerp(420, 160, lvl());              // konuşma bitince kapı kaç ms açık kalsın
const cutoff = () => lerp(80, 260, lvl());                 // alçak ses kesimi (Hz)
const hiCut = () => lerp(12000, 6500, lvl());              // yüksek ses kesimi (Hz)
const floorMult = () => lerp(1.8, 5.5, lvl());             // ortam gürültüsünün kaç katı = konuşma
const closedGain = () => (lvl() >= 0.6 ? 0 : 0.12);        // kapalıyken kalan ses
function processMic(raw) {
  const ctx = audioCtx();
  const src = ctx.createMediaStreamSource(raw);
  const pre = ctx.createGain(); pre.gain.value = Number(settings.micGain ?? 100) / 100;

  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.Q.value = 0.8;
  const hp2 = ctx.createBiquadFilter(); hp2.type = 'highpass'; hp2.Q.value = 0.8;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
  const gate = ctx.createGain();
  const meter = ctx.createAnalyser(); meter.fftSize = 512;
  const dest = ctx.createMediaStreamDestination();
  const tune = () => { hp.frequency.value = cutoff(); hp2.frequency.value = cutoff(); lp.frequency.value = hiCut(); };
  tune();

  src.connect(pre); pre.connect(hp); hp.connect(hp2); hp2.connect(lp);
  lp.connect(meter);
  lp.connect(gate); gate.connect(dest);       // kapı her zaman bağlı; seviye 0 ise hiç kapanmaz
  gate.gain.value = lvl() === 0 ? 1 : 0;

  const buf = new Float32Array(meter.fftSize);
  let open = lvl() === 0, lastLoud = 0, floor = 0.004;
  const timer = setInterval(() => {
    if (lvl() === 0) {
      if (!open) { open = true; gate.gain.setTargetAtTime(1, ctx.currentTime, 0.01); }
      return;
    }
    meter.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const now = performance.now();

    // Ortam gürültüsü tahmini: sessizken yavaşça yukarı, düşüşte hızlıca aşağı
    if (rms < floor) floor += (rms - floor) * 0.25;
    else if (!open) floor += (rms - floor) * 0.004;
    floor = Math.min(floor, 0.06);

    let openTh = gateOpen(), closeTh = gateClose();
    if (settings.smartGate !== false) {
      openTh = Math.max(openTh, floor * floorMult());
      closeTh = Math.max(closeTh, floor * floorMult() * 0.65);
    }
    if (rms > (open ? closeTh : openTh)) lastLoud = now;
    const shouldOpen = now - lastLoud < gateHold();
    if (shouldOpen !== open) {
      open = shouldOpen;
      gate.gain.setTargetAtTime(open ? 1 : closedGain(), ctx.currentTime, open ? 0.008 : 0.05);
    }
  }, 10);

  const out = dest.stream;
  out._rawTrack = raw.getAudioTracks()[0];
  try { out.getAudioTracks()[0].contentHint = 'speech'; } catch { /* yoksay */ }
  out._update = () => {                         // ayar değişince bağlantıyı yenilemeden uygula
    tune();
    pre.gain.setTargetAtTime(Number(settings.micGain ?? 100) / 100, ctx.currentTime, 0.01);
    if (lvl() === 0) gate.gain.setTargetAtTime(1, ctx.currentTime, 0.01);
  };
  out._cleanup = () => {
    clearInterval(timer);
    try { src.disconnect(); pre.disconnect(); hp.disconnect(); hp2.disconnect(); lp.disconnect(); gate.disconnect(); } catch { /* yoksay */ }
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
  // Her ses bölümü (mikrofon + ekran sesi) için ayrı ayrı uygula
  sdp = sdp.replace(/a=ptime:\d+\r\n/g, '').replace(/a=maxptime:\d+\r\n/g, '');
  const re = new RegExp(`a=fmtp:${pt} [^\\r\\n]*`, 'g');
  if (re.test(sdp)) sdp = sdp.replace(re, `a=fmtp:${pt} ${params}`);
  else sdp = sdp.replace(new RegExp(`a=rtpmap:${pt} opus/48000/2`, 'g'), (x) => `${x}\r\na=fmtp:${pt} ${params}`);
  // 10 ms'lik küçük paketler = daha düşük gecikme
  return sdp.replace(new RegExp(`a=rtpmap:${pt} opus/48000/2`, 'g'), (x) => `${x}\r\na=ptime:10\r\na=maxptime:20`);
}
function tuneVideo(sdp) {
  const start = 'x-google-start-bitrate=1800;x-google-min-bitrate=300;x-google-max-bitrate=12000';
  const re = /a=rtpmap:(\d+) (VP8|VP9|H264|AV1)\/90000/g;
  const pts = [];
  let m;
  while ((m = re.exec(sdp))) pts.push(m[1]);
  for (const pt of pts) {
    const fm = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
    if (fm.test(sdp)) {
      if (!/x-google-start-bitrate/.test(sdp.match(fm)[0])) sdp = sdp.replace(fm, (x) => `${x};${start}`);
    } else {
      sdp = sdp.replace(new RegExp(`a=rtpmap:${pt} (?:VP8|VP9|H264|AV1)/90000`), (x) => `${x}\r\na=fmtp:${pt} ${start}`);
    }
  }
  return sdp;
}
const tuneSdp = (sdp) => tuneVideo(tuneOpus(sdp));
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
const jitterMs = () => Number(settings.jitter || 0);
// Kişi sesi = kişinin kendi kaydırıcısı x genel seviye. Yayın sesi = yayının kaydırıcısı x yayın seviyesi.
const streamVolumes = new Map();
function peerVol(id) { return (volumes.get(id) ?? 1) * (Number(settings.master ?? 100) / 100); }
function sVol(id) { return (streamVolumes.get(id) ?? 1) * (Number(settings.streamVol ?? 100) / 100); }

const signal = (to, kind, data) =>
  voiceCh && voiceCh.send({ type: 'broadcast', event: 'signal', payload: { from: me.tab, to, kind, data } });

function createPeer(id, offerer = true) {
  const pc = new RTCPeerConnection({ iceServers: ICE_LIST, bundlePolicy: 'max-bundle', iceCandidatePoolSize: 4 });
  const audio = new Audio();
  audio.autoplay = true;
  audio.muted = hearMuted(id);
  audio.volume = peerVol(id);
  if (settings.speakerId && audio.setSinkId) audio.setSinkId(settings.speakerId).catch(() => {});
  $('#audioSink').append(audio);

  const peer = { id, pc, audio, state: 'new', pending: [], remoteSet: false, watching: false, sAudio: null, mic: null, micTrack: null, created: Date.now() };
  for (const t of localStream.getAudioTracks()) { peer.mic = pc.addTrack(t, localStream); peer.micTrack = t; }
  // Ekran paylaşımı için baştan bir ses + video kanalı açık tutulur; yeniden pazarlık gerekmez
  // Not: Tarayıcı, cevaplayan tarafın addTransceiver ile açtığı kanalları teklifle eşleştirmez.
  // Bu yüzden kanalları yalnızca teklifi başlatan taraf açar; cevaplayan taraf teklif geldikten
  // sonra bindAnswerer() ile kendi kanallarını bulur. (Aksi halde izleyici bağlantıyı başlatınca
  // video hiç gelmez: "Yayın bağlanıyor…" ekranında kalır.)
  peer.sa = null;
  peer.vsender = null;
  if (offerer) {
    peer.sa = pc.addTransceiver('audio', { direction: 'sendrecv' });
    const vt = pc.addTransceiver('video', { direction: 'sendrecv' });
    preferLowLatencyCodec(vt);
    peer.vsender = vt.sender;
  }
  peer.videoStream = null;

  peer.cands = new Set();
  pc.onicecandidate = (e) => {
    if (!e.candidate) return;
    peer.cands.add(e.candidate.type || 'host');
    signal(id, 'ice', e.candidate.toJSON());
  };
  pc.onicecandidateerror = (e) => {
    if (e.errorCode >= 300) { peer.iceErr = `${e.errorCode} ${String(e.url || '').replace(/\?.*/, '')}`; console.warn('[yanki] ICE sunucu hatası', e.errorCode, e.errorText, e.url); if (current) renderGrid(); }
  };
  pc.ontrack = (e) => {
    if (e.track.kind === 'video') {
      peer.videoStream = new MediaStream([e.track]);
      try { e.receiver.jitterBufferTarget = 0; } catch { /* yoksay */ }
      try { e.receiver.playoutDelayHint = 0; } catch { /* yoksay */ }
      renderShares();
      return;
    }
    if (e.streams.length === 0) {             // karşı tarafın ekran sesi (mikrofon sesi her zaman bir akışla gelir)
      if (!peer.sAudio) {
        peer.sAudio = new Audio();
        peer.sAudio.autoplay = true;
        peer.sAudio.volume = sVol(id);
        if (settings.speakerId && peer.sAudio.setSinkId) peer.sAudio.setSinkId(settings.speakerId).catch(() => {});
        $('#audioSink').append(peer.sAudio);
      }
      peer.sAudio.srcObject = new MediaStream([e.track]);
      peer.sAudio.muted = deafened || !watching.has(id);
      peer.sAudio.play().catch(() => {});
      return;
    }
    // Gecikme: alıcı tamponunu olabildiğince küçük tut
    setReceiverDelay(e.receiver);
    audio.srcObject = e.streams[0];
    audio.play().catch(() => {});
    watchStream(id, e.streams[0]);
  };
  pc.oniceconnectionstatechange = () => { console.info('[yanki] ICE', id.slice(0, 6), pc.iceConnectionState); if (current) renderGrid(); };
  pc.onconnectionstatechange = () => {
    peer.state = pc.connectionState;
    console.info('[yanki] bağlantı', id.slice(0, 6), peer.state);
    if (peer.state === 'connected') {
      clearTimeout(peer.dcTimer); redoCount.delete(id); missingSince.delete(id);
      tuneSenders(pc);
      if (screenStream) applyVideoParams(peer);
      if (watching.has(id)) signal(id, 'watch', { on: true });   // yeniden bağlanınca izlemeye devam
    }
    if (peer.state === 'disconnected') {
      clearTimeout(peer.dcTimer);
      peer.dcTimer = setTimeout(() => { if (peers.get(id) === peer && peer.pc.connectionState !== 'connected') redoPeer(id, peer); }, 6000);
    }
    if ((peer.state === 'failed' || peer.state === 'closed') && peers.get(id) === peer) redoPeer(id, peer);
    if (current) renderGrid();
  };
  peers.set(id, peer);
  if (screenStream) attachVideo(peer);
  applyAudioGate(peer);
  return peer;
}

/* Her bağlantının gerçek gecikmesi (ping) ve yolu: doğrudan mı, aktarma sunucusu (TURN) üzerinden mi */
let statsTimer = null;
function pingText(p) {
  if (p.rtt == null) return '';
  return `${p.rtt} ms · ${p.relay ? 'aktarmalı' : 'doğrudan'}`;
}
function paintPing(id, p) {
  const n = document.querySelector(`[data-ping="${CSS.escape(id)}"]`);
  if (!n) return;
  n.textContent = pingText(p);
  n.dataset.q = p.rtt == null ? '' : p.rtt <= 60 && !p.relay ? 'good' : p.rtt <= 130 ? 'mid' : 'bad';
}
async function pollStats() {
  if (current) {
    for (const id of participants.keys()) {          // hiç bağlantısı olmayan katılımcı (kayıp teklif) → yeniden dene
      if (id === me.tab || peers.has(id)) { missingSince.delete(id); continue; }
      const t0 = missingSince.get(id) || Date.now();
      missingSince.set(id, t0);
      if (Date.now() - t0 > 8000) { missingSince.set(id, Date.now()); if (me.tab > id) startCall(id); else signal(id, 'redo', {}); }
    }
  }
  for (const [id, p] of peers) {
    if (p.state !== 'connected') {                   // uzun süre bağlanamayan bağlantıyı baştan kur
      const n = redoCount.get(id) || 0;
      if (Date.now() - p.created > 18000 && n < 4) { redoCount.set(id, n + 1); redoPeer(id, p); }
      continue;
    }
    try {
      const rep = await p.pc.getStats();
      let pair = null;
      const locals = new Map();
      rep.forEach((r) => {
        if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.selected)) pair = r;
        if (r.type === 'local-candidate') locals.set(r.id, r);
        if (r.type === 'inbound-rtp' && (r.kind || r.mediaType) === 'video') p.vin = { w: r.frameWidth, h: r.frameHeight, fps: r.framesPerSecond };
        if (r.type === 'remote-inbound-rtp' && (r.kind || r.mediaType) === 'video') p.vloss = r.fractionLost;
        if (r.type === 'outbound-rtp' && (r.kind || r.mediaType) === 'video' && r.bytesSent > 0) p.vout = { w: r.frameWidth, h: r.frameHeight, fps: r.framesPerSecond };
      });
      if (pair && pair.currentRoundTripTime != null) {
        const rawRtt = pair.currentRoundTripTime * 1000;
        p.rttMin = p.rttMin == null ? rawRtt : Math.min(rawRtt, p.rttMin + 0.5);   // taban gecikme
        p.rttEma = p.rttEma == null ? rawRtt : p.rttEma * 0.6 + rawRtt * 0.4;      // zıplamayı yumuşat
        p.rtt = Math.round(p.rttEma);
        const lc = locals.get(pair.localCandidateId);
        p.relay = !!(lc && lc.candidateType === 'relay');
      }
      if (screenStream && p.watching && p.vloss != null) {
        const sc = p.brScale || 1;
        let ns = sc;
        const bloat = p.rtt != null && p.rttMin != null && p.rtt > p.rttMin + 45;   // yükleme hattı doldu: ping şişiyor
        if (p.vloss > 0.02 || bloat || (p.rtt != null && p.rtt > 200)) { ns = Math.max(0.2, sc * 0.8); p.calm = 0; }
        else if (p.vloss < 0.005 && (p.calm = (p.calm || 0) + 1) >= 4) { ns = Math.min(1, sc * 1.08); p.calm = 0; }
        if (Math.abs(ns - sc) > 0.01) { p.brScale = ns; applyVideoParams(p); }
      }
      paintPing(id, p);
    } catch { /* yoksay */ }
  }
  paintShareStats();
}

function setReceiverDelay(r) {
  try { r.jitterBufferTarget = jitterMs(); } catch { /* yoksay */ }
  try { r.playoutDelayHint = jitterMs() / 1000; } catch { /* yoksay */ }
}

/* Bağlantıyı yeniden kur. Teklifi kimliği büyük olan başlatır; küçük taraf büyüğe “yeniden bağlan” der.
   (Eskiden yalnızca büyük taraf toparlıyordu; küçük taraf koptuğunu görürse ses sonsuza dek giderdi.) */
function redoPeer(id, peer) {
  if (peers.get(id) !== peer) return;
  clearTimeout(peer.dcTimer);
  closePeer(id);
  setTimeout(() => {
    if (!current || !participants.has(id) || peers.has(id)) return;
    if (me.tab > id) startCall(id); else signal(id, 'redo', {});
  }, 1200);
}

/* Mikrofon hangi bağlantıya gidiyor: özel aramada yalnızca karşıdaki kişiye */
async function applyAudioGate(p) {
  if (!p.mic || !localStream) return;
  const t = localStream.getAudioTracks()[0] || null;
  const want = whisperWith && whisperWith !== p.id ? null : t;
  if (p.micTrack === want) return;
  const prev = p.micTrack;
  p.micTrack = want;
  try { await p.mic.replaceTrack(want); } catch { p.micTrack = prev; }
}

/* Mikrofon cihazı koparsa (Bluetooth, USB, uyku) yeniden aç ve bağlantılara tak */
let micRecovering = false;
function watchMic(stream) {
  const rt = stream && (stream._rawTrack || stream.getAudioTracks()[0]);
  if (rt) rt.onended = () => { if (localStream === stream) recoverMic(); };
}
function micCheck() {
  audioCtx();
  const rt = localStream && (localStream._rawTrack || localStream.getAudioTracks()[0]);
  if (rt && rt.readyState === 'ended') recoverMic();
}
async function recoverMic() {
  if (micRecovering || !current) return;
  micRecovering = true;
  try {
    const old = localStream;
    const fresh = await getMic();
    localStream = fresh;
    fresh.getAudioTracks().forEach((t) => (t.enabled = !muted));
    watchStream(me.tab, fresh);
    watchMic(fresh);
    for (const p of peers.values()) { p.micTrack = undefined; await applyAudioGate(p); }
    if (old) { if (old._cleanup) old._cleanup(); old.getTracks().forEach((t) => t.stop()); }
    toast('Mikrofon yeniden bağlandı.');
  } catch { toast('Mikrofona erişilemedi. İzni ve cihazı kontrol et.', true); }
  finally { micRecovering = false; }
}

function closePeer(id) {
  const p = peers.get(id);
  if (!p) return;
  peers.delete(id);
  clearTimeout(p.dcTimer);
  try { p.pc.close(); } catch { /* yoksay */ }
  p.audio.srcObject = null;
  p.audio.remove();
  if (p.sAudio) { p.sAudio.srcObject = null; p.sAudio.remove(); }
  unwatch(id);
  renderShares();
}

async function startCall(id) {
  const peer = createPeer(id);
  try {
    const offer = await peer.pc.createOffer();
    offer.sdp = tuneSdp(offer.sdp);
    await peer.pc.setLocalDescription(offer);
    signal(id, 'offer', { sdp: offer.sdp });
  } catch (err) { console.warn('[yanki] teklif hatası', err); closePeer(id); }
}

function bindAnswerer(peer) {
  const ts = peer.pc.getTransceivers();
  const audios = ts.filter((t) => t.receiver.track.kind === 'audio');
  const video = ts.find((t) => t.receiver.track.kind === 'video');
  if (audios[1]) { audios[1].direction = 'sendrecv'; peer.sa = audios[1]; }   // [0] = mikrofon
  if (video) { video.direction = 'sendrecv'; peer.vsender = video.sender; }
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
      const peer = createPeer(from, false);
      await peer.pc.setRemoteDescription({ type: 'offer', sdp: tuneSdp(data.sdp) });
      bindAnswerer(peer);
      if (screenStream) await attachVideo(peer);
      for (const c of earlyIce.get(from) || []) peer.pending.push(c);
      earlyIce.delete(from);
      await flushIce(peer);
      const answer = await peer.pc.createAnswer();
      answer.sdp = tuneSdp(answer.sdp);
      await peer.pc.setLocalDescription(answer);
      signal(from, 'answer', { sdp: answer.sdp });
    } else if (kind === 'answer') {
      const peer = peers.get(from);
      if (!peer) return;
      await peer.pc.setRemoteDescription({ type: 'answer', sdp: tuneSdp(data.sdp) });
      await flushIce(peer);
    } else if (kind === 'ice') {
      const peer = peers.get(from);
      if (!peer) {
        if (!earlyIce.has(from)) earlyIce.set(from, []);
        earlyIce.get(from).push(data);
      } else if (peer.remoteSet) {
        await peer.pc.addIceCandidate(data).catch(() => {});
      } else peer.pending.push(data);
    } else if (kind === 'watch') {
      // Karşı taraf yayınımı izlemeye başladı / bıraktı: izlemeyen (ya da izni olmayan) kişiye veri göndermiyoruz
      const peer = peers.get(from);
      if (peer) { peer.watching = !!data.on && shareOk(from); applyVideoParams(peer); renderShares(); }
    } else if (kind === 'redo') {
      if (me.tab > from) { if (peers.has(from)) closePeer(from); startCall(from); }
    } else if (kind === 'whisper') {
      onWhisper(from, data || {});
    } else if (kind === 'pshare') {
      toast(`${(data && data.name) || 'Biri'} sana özel ekran paylaşıyor. “Yayını izle” düğmesine bas.`);
    }
  } catch (err) { console.warn('sinyal hatası', kind, err); }
}

/* ============================================================
   Odaya gir / çık
   ============================================================ */
const meta = () => ({
  name: me.name, muted, deafened, joinedAt, uid: me.uid, sharing: !!screenStream, shareTo, whisper: whisperWith,
  role: myProfile && myProfile.roles ? myProfile.roles.name : null,
  color: myProfile && myProfile.roles ? myProfile.roles.color : null,
  admin: !!(myProfile && myProfile.is_admin),
});

async function joinRoom(room) {
  if (joining) return;
  joining = true;
  try {
    if (current) await leaveRoom();
    try {
      localStream = await getMic();
      watchMic(localStream);
    } catch (err) {
      toast('Mikrofona erişilemedi. Tarayıcıda mikrofon iznini açıp tekrar dene.', true);
      return;
    }
    audioCtx();
    current = room;
    joinedAt = Date.now();
    clearInterval(statsTimer);
    statsTimer = setInterval(pollStats, 2000);
    muted = false; deafened = false; premute = false;
    pttHeld = false;
    if (settings.ptt) { muted = true; localStream.getAudioTracks().forEach((t) => (t.enabled = false)); }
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
  if (whisperWith && !participants.has(whisperWith)) endWhisper(false);
  if (shareTo && !participants.has(shareTo)) stopShare(true);
  for (const id of [...watching]) if (!participants.has(id)) watching.delete(id);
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
  whisperWith = null; whisperCalling = null; closeCallBanner(); paintWhisperBar();
  redoCount.clear(); missingSince.clear();
  clearInterval(statsTimer); statsTimer = null;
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
  watching.clear();
  focusId = null;
  closeMenu();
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
    const label = id === me.tab ? ' (sen)' : (m.uid && m.uid === me.uid ? ' (diğer oturumun)' : '');
    tile.append(ring, el('div', 'tile-name', m.name + label));
    if (m.role) {
      const rl = el('div', 'tile-role', m.role);
      if (m.color) rl.style.setProperty('--role', m.color);
      tile.append(rl);
    }
    if (id !== me.tab) {
      const mb = el('button', 'icon-btn tile-menu');
      mb.type = 'button'; mb.title = 'Kullanıcı işlemleri'; mb.setAttribute('aria-label', `${m.name} için işlemler`);
      mb.innerHTML = svg('more');
      mb.onclick = (ev) => { ev.stopPropagation(); openUserMenu(id, null, mb); };
      ring.append(mb);
    }
    bindUserMenu(tile, id);
    bindUserDrag(tile, () => ({ tab: id, uid: m.uid, name: m.name, roomId: current && current.id }));
    if (m.whisper) tile.append(el('div', 'tile-whisper', whisperWith === id ? '🔒 seninle özel konuşuyor' : '🔒 özel konuşmada'));
    if (localMuted.has(id)) tile.append(el('div', 'tile-whisper', 'sesi sende kapalı'));

    if (id !== me.tab) {
      const st = peers.get(id) && peers.get(id).state;
      if (st && st !== 'connected') {
        const ice = peers.get(id).pc.iceConnectionState;
        const pr = peers.get(id);
        const relay = pr.cands && pr.cands.has('relay');
        const why = pr.iceErr ? ` · TURN hatası ${pr.iceErr}` : (pr.cands && pr.cands.size && !relay ? ' · TURN adayı yok' : '');
        tile.append(el('div', 'tile-state', (ice === 'failed' || st === 'failed' ? 'bağlanamadı' : `bağlanıyor… (${ice})`) + why));
      }
      const pg = el('div', 'tile-ping');
      pg.dataset.ping = id;
      tile.append(pg);
      if (peers.get(id)) paintPing(id, peers.get(id));
      const vol = document.createElement('input');
      vol.type = 'range'; vol.min = '0'; vol.max = '1'; vol.step = '0.05';
      vol.value = String(volumes.get(id) ?? 1);
      vol.className = 'vol';
      vol.setAttribute('aria-label', `${m.name} ses seviyesi`);
      vol.oninput = () => {
        volumes.set(id, Number(vol.value));
        const p = peers.get(id);
        if (p) p.audio.volume = peerVol(id);
      };
      tile.append(vol);
    }
    grid.append(tile);
    const pe = peers.get(id);
    if (pe) paintPing(id, pe);
  }
  $('#roomMeta').textContent = `${participants.size}/${current.max_users} kişi`;
}

/* ---------- Kontrol çubuğu ---------- */
function applyAudioState() {
  syncLobbyState();
  if (!muted) audioCtx();                               // askıya alınmış ses bağlamı susturmayı kaldırınca sessiz kalmasın
  if (localStream) localStream.getAudioTracks().forEach((t) => (t.enabled = !muted));
  peers.forEach((p) => { p.audio.muted = hearMuted(p.id); if (p.sAudio) p.sAudio.muted = deafened || !watching.has(p.id); applyAudioGate(p); });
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
  if (!muted) micCheck();
};
$('#btnDeafen').onclick = () => {
  deafened = !deafened;
  if (deafened) { premute = muted; muted = true; } else { muted = premute; }
  applyAudioState();
};

/* ============================================================
   Ekran paylaşımı: otomatik kalite (çözünürlük seçimi yok)
   Hangi ekranın/pencerenin/sekmenin paylaşılacağını tarayıcının kendi
   penceresi sorar (Tüm ekran · Pencere · Sekme).
   ============================================================ */
const shareDlg = $('#shareDlg');
const canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
if (!canShare) $('#btnShare').hidden = true;

const isAdmin = () => !!(myProfile && myProfile.is_admin);
const shareAllowed = () => siteSettings.share_enabled !== false || isAdmin();
const maxRes = () => Number(siteSettings.max_share_res || 1080);

/* Herkes aynı anda yayın açabilir. Her yayıncı, yalnızca onu İZLEYEN kişilere veri gönderir
   (izleyici "İzle" deyince 'watch' sinyali gider). Böylece 5 kişi yayın açsa bile kimse
   izlemediği yayının yükünü taşımaz. */
async function applyVideoParams(peer) {
  if (!screenStream || !peer.vsender) return;
  const track = screenStream.getVideoTracks()[0];
  if (!track) return;
  const motion = settings.shareFocus !== 'detail';
  const fps = motion ? 60 : 30;
  const st = (track.getSettings && track.getSettings()) || {};
  const srcW = st.width || 1920, srcH = st.height || 1080;
  const capH = maxRes();                                   // yönetici tavanı (yoksa 1080)
  const scale = srcH > capH ? srcH / capH : 1;
  // Hedef bitrate ekran boyutuna ve kare hızına göre otomatik; ağ yetmezse tarayıcı kendisi düşürür
  const base = ((srcW / scale) * (srcH / scale) * fps * (motion ? 0.085 : 0.12)) / 1000;
  const kbps = Math.round(Math.min(16000, Math.max(300, base * (peer.brScale || 1))));
  const p = peer.vsender.getParameters();
  if (!p.encodings || !p.encodings.length) p.encodings = [{}];
  const e = p.encodings[0];
  e.active = !!peer.watching && shareOk(peer.id);
  e.priority = 'high';
  e.networkPriority = 'high';
  e.maxBitrate = kbps * 1000;
  e.maxFramerate = fps;
  e.scaleResolutionDownBy = scale;
  p.degradationPreference = motion ? 'maintain-framerate' : 'maintain-resolution';
  try { await peer.vsender.setParameters(p); } catch {
    delete p.degradationPreference;
    try { await peer.vsender.setParameters(p); } catch { /* yoksay */ }
  }
  const as = peer.sa && peer.sa.sender;
  if (as && as.track) {
    const ap = as.getParameters();
    if (!ap.encodings || !ap.encodings.length) ap.encodings = [{}];
    ap.encodings[0].active = !!peer.watching && shareOk(peer.id);
    ap.encodings[0].maxBitrate = Number(settings.shareKbps || 128) * 1000;
    ap.encodings[0].priority = 'high';
    try { await as.setParameters(ap); } catch { /* yoksay */ }
  }
}
async function attachVideo(peer) {
  if (!peer.vsender) return;
  const track = screenStream ? screenStream.getVideoTracks()[0] : null;
  try { await peer.vsender.replaceTrack(track); } catch { return; }
  const at = screenStream ? screenStream.getAudioTracks()[0] || null : null;
  if (peer.sa) { try { await peer.sa.sender.replaceTrack(at); } catch { /* yoksay */ } }
  if (track) applyVideoParams(peer);
}
function preferLowLatencyCodec(tr) {
  try {
    const caps = RTCRtpSender.getCapabilities('video');
    if (!caps || !tr.setCodecPreferences) return;
    const rank = (c) => ({ 'video/H264': 0, 'video/VP8': 1, 'video/VP9': 2, 'video/AV1': 3 }[c.mimeType] ?? 9);
    const codecs = caps.codecs.filter((c) => rank(c) < 9).sort((a, b) => rank(a) - rank(b));
    if (codecs.length) tr.setCodecPreferences([...codecs, ...caps.codecs.filter((c) => rank(c) === 9)]);
  } catch { /* yoksay */ }
}
function pushPresence() { if (voiceCh) voiceCh.track(meta()); }

async function startShare(focus, withAudio, surface = 'monitor', to = null) {
  if (!current || !localStream) return;
  if (!shareAllowed()) return toast('Ekran paylaşımı şu an yönetici tarafından kapatıldı.', true);
  if (!can('share')) return toast('Ekran paylaşma yetkin yok.', true);
  const motion = focus !== 'detail';
  const fps = motion ? 60 : 30;
  const capH = maxRes();
  let stream;
  const vid = {
    width: { ideal: Math.round((capH * 16) / 9) }, height: { ideal: capH },
    frameRate: { ideal: fps, max: fps },
    cursor: 'always',                 // imleç görüntünün içinde gider (hareket akıcı görünür)
  };
  const aud = withAudio
    ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2, sampleRate: 48000, suppressLocalAudioPlayback: true }
    : false;
  const attempts = [
    // Seçilen yüzey ipucu olarak verilir; "Tüm ekran" için sekme zorlaması olmaz
    { video: { ...vid, displaySurface: surface }, audio: aud, selfBrowserSurface: 'exclude', surfaceSwitching: 'include', monitorTypeSurfaces: 'include', systemAudio: 'include' },
    { video: vid, audio: aud },
    { video: true, audio: aud },
  ];
  let lastErr;
  for (const opts of attempts) {
    try { stream = await navigator.mediaDevices.getDisplayMedia(opts); break; }
    catch (err) {
      lastErr = err;
      if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) return;   // kullanıcı vazgeçti
    }
  }
  if (!stream) { toast('Ekran paylaşımı başlatılamadı.', true); console.warn(lastErr); return; }
  try {
    const got = stream.getVideoTracks()[0].getSettings().displaySurface;
    if (surface === 'monitor' && got && got !== 'monitor') toast('Tüm ekran yerine "' + (got === 'browser' ? 'sekme' : 'pencere') + '" seçtin. Tüm ekran için pencerede üstteki "Tüm ekran" sekmesinden ekranı seç.');
  } catch { /* yoksay */ }
  if (withAudio && !stream.getAudioTracks().length) {
    toast('Ses paylaşılamadı. Pencere seçerken "Sistem sesini / sekme sesini paylaş" kutusunu işaretle (Chrome, Edge).');
  }
  if (screenStream) stopShare(false);
  screenStream = stream;
  shareTo = to;
  settings.shareFocus = motion ? 'motion' : 'detail'; settings.shareSurface = surface; settings.shareAudio = !!withAudio; saveSettings();
  const track = stream.getVideoTracks()[0];
  try { track.contentHint = motion ? 'motion' : 'detail'; } catch { /* yoksay */ }
  try { const at = stream.getAudioTracks()[0]; if (at) at.contentHint = 'music'; } catch { /* yoksay */ }
  track.onended = () => stopShare(true);   // tarayıcının "Paylaşımı durdur" düğmesi
  peers.forEach((p) => attachVideo(p));
  pushPresence();
  if (to) signal(to, 'pshare', { name: me.name });
  renderShares();
  updateDock();
}
function stopShare(notify = true) {
  if (!screenStream) return;
  const st = screenStream;
  screenStream = null;
  shareTo = null;
  if (selfPreview) selfPreview.srcObject = null;
  st.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  peers.forEach((p) => attachVideo(p));
  if (notify) { pushPresence(); renderShares(); updateDock(); }
}

function setWatching(id, on) {
  if (on) watching.add(id);
  else { watching.delete(id); if (focusId === id) focusId = null; }
  signal(id, 'watch', { on });
  renderShares();
}

let selfPreview = null;
function renderShares() {
  const box = $('#shares');
  if (!box) return;
  const items = [];
  for (const [id, m] of participants) {
    if (!m.sharing) { watching.delete(id); continue; }
    if (m.shareTo && m.shareTo !== me.tab && id !== me.tab) { watching.delete(id); continue; }   // başkasına özel yayın
    items.push({ id, m, self: id === me.tab, p: peers.get(id) });
  }
  const live = new Set(items.map((i) => i.id));
  for (const [id, v] of shareEls) {
    if (!live.has(id) || !watching.has(id)) { v.srcObject = null; shareEls.delete(id); }
  }
  if (focusId && !(live.has(focusId) && watching.has(focusId))) focusId = null;
  peers.forEach((p) => {
    if (!p.sAudio) return;
    p.sAudio.muted = deafened || !watching.has(p.id);
    p.sAudio.volume = sVol(p.id);
  });

  const others = items.filter((i) => !i.self);
  const watched = others.filter((i) => watching.has(i.id));
  const idle = others.filter((i) => !watching.has(i.id));
  box.replaceChildren();
  box.classList.toggle('has-focus', !!focusId);
  box.dataset.watch = String(watched.length);

  const mine = items.find((i) => i.self);
  if (mine) {                                        // kendi yayınımız: bilgi çubuğu
    const viewers = [...peers.values()].filter((p) => p.watching).length;
    const bar = el('div', 'share-self');
    const info = el('span', null, `${shareTo ? `Ekranını yalnızca ${whisperName(shareTo)} ile paylaşıyorsun` : 'Ekranını paylaşıyorsun'} · otomatik kalite · ${settings.shareFocus === 'detail' ? 'netlik' : 'akıcılık'} · ${viewers} izleyici`);
    const live2 = el('small', 'share-stat'); live2.dataset.selfstat = '1';
    info.append(document.createElement('br'), live2);
    const stop = el('button', 'btn btn-ghost', 'Durdur');
    stop.type = 'button';
    stop.onclick = () => stopShare(true);
    const pv = el('button', 'btn btn-ghost', settings.sharePreview === false ? 'Önizlemeyi aç' : 'Önizlemeyi gizle');
    pv.type = 'button';
    pv.onclick = () => { settings.sharePreview = settings.sharePreview === false; saveSettings(); renderShares(); };
    bar.append(info, pv, stop);
    box.append(bar);
    if (screenStream && settings.sharePreview !== false) {   // kendi yayınımı izle (sessiz, yerel)
      if (!selfPreview) { selfPreview = document.createElement('video'); selfPreview.autoplay = true; selfPreview.playsInline = true; selfPreview.muted = true; }
      if (selfPreview.srcObject !== screenStream) selfPreview.srcObject = screenStream;
      selfPreview.play().catch(() => {});
      const pc2 = el('figure', 'share');
      const hide = el('button', 'btn btn-ghost btn-xs', 'Gizle'); hide.type = 'button';
      hide.onclick = () => { settings.sharePreview = false; saveSettings(); renderShares(); };
      const ctl = el('div', 'share-ctrl'); ctl.append(hide);
      pc2.append(selfPreview, ctl, el('figcaption', 'share-cap', 'Senin yayının (önizleme)'));
      box.append(pc2);
    }
  }

  for (const it of watched) {                        // izlenen yayınlar: aynı anda birden fazla, yan yana
    const { id, m } = it;
    const card = el('figure', 'share' + (id === focusId ? ' is-focus' : ''));
    let v = shareEls.get(id);
    if (!v) {
      v = document.createElement('video');
      v.autoplay = true; v.playsInline = true; v.muted = true;
      shareEls.set(id, v);
    }
    const stream = it.p && it.p.videoStream;
    if (stream && v.srcObject !== stream) v.srcObject = stream;
    v.disablePictureInPicture = true; v.disableRemotePlayback = true;
    if (it.p && it.p.pc) for (const r of it.p.pc.getReceivers()) { if (r.track && r.track.kind === 'video') { try { r.jitterBufferTarget = 0; } catch { /* yoksay */ } try { r.playoutDelayHint = 0; } catch { /* yoksay */ } } }
    v.play().catch(() => {});
    const fs = el('button', 'icon-btn'); fs.type = 'button'; fs.title = 'Tam ekran'; fs.setAttribute('aria-label', 'Tam ekran');
    fs.innerHTML = svg('expand');
    fs.onclick = () => { if (v.requestFullscreen) v.requestFullscreen(); };
    const foc = el('button', 'btn btn-ghost btn-xs', id === focusId ? 'Küçült' : 'Büyüt'); foc.type = 'button';
    foc.onclick = () => { focusId = id === focusId ? null : id; renderShares(); };
    const stop = el('button', 'btn btn-ghost btn-xs', 'İzlemeyi bırak'); stop.type = 'button';
    stop.onclick = () => setWatching(id, false);
    const ctrl = el('div', 'share-ctrl'); ctrl.append(foc, stop, fs);
    v.ondblclick = fs.onclick;

    const vol = document.createElement('input');    // bu yayının sesi
    vol.type = 'range'; vol.min = '0'; vol.max = '1'; vol.step = '0.05';
    vol.value = String(streamVolumes.get(id) ?? 1);
    vol.className = 'vol share-vol';
    vol.title = 'Yayın sesi';
    vol.setAttribute('aria-label', `${m.name} yayın sesi`);
    vol.oninput = () => {
      streamVolumes.set(id, Number(vol.value));
      const pe = peers.get(id);
      if (pe && pe.sAudio) pe.sAudio.volume = sVol(id);
    };
    const cap = el('figcaption', 'share-cap');
    const stat = el('small', 'share-stat'); stat.dataset.vstat = id;
    cap.append(document.createTextNode(`${m.name} · ekran `), stat);
    card.append(v, cap, ctrl, vol);
    bindUserMenu(card, id);
    if (!stream) card.append(el('div', 'share-wait', 'Yayın bağlanıyor…'));
    box.append(card);
  }

  const mkIdle = (it, compact) => {                  // henüz izlenmeyen yayın: "İzle" kartı
    const { id, m } = it;
    const card = el('figure', 'share is-idle' + (compact ? ' is-compact' : ''));
    const box2 = el('div', 'share-idle');
    box2.append(avatarEl(m.name, compact ? 'avatar avatar-sm' : 'avatar'));
    box2.append(el('strong', null, compact ? m.name : `${m.name} ekran paylaşıyor`));
    if (compact) box2.append(el('small', null, 'Birden fazla yayın izlemeye başla'));
    const b = el('button', compact ? 'btn btn-ghost btn-xs' : 'btn btn-primary');
    b.type = 'button';
    if (compact) b.title = 'Birden fazla yayın izlemeye başla';
    if (!compact) { const ic = el('span'); ic.innerHTML = svg('eye'); b.append(ic); }
    b.append(document.createTextNode(compact ? 'İzle' : 'Yayını izle'));
    b.onclick = () => setWatching(id, true);
    box2.append(b);
    card.append(box2);
    bindUserMenu(card, id);
    return card;
  };
  if (watched.length) {
    if (idle.length) {                               // alttaki şerit: ikinci/üçüncü yayını da ekle
      const strip = el('div', 'share-strip');
      idle.forEach((it) => strip.append(mkIdle(it, true)));
      box.append(strip);
    }
  } else {
    idle.forEach((it) => box.append(mkIdle(it, false)));
  }
  box.hidden = items.length === 0;
  paintShareStats();
}

/* İzlenen yayının gerçek çözünürlüğü / kare hızı / ağ gecikmesi (2 sn'de bir güncellenir) */
function paintShareStats() {
  document.querySelectorAll('[data-vstat]').forEach((n) => {
    const p = peers.get(n.dataset.vstat);
    const v = p && p.vin;
    n.textContent = v && v.w ? `${v.w}×${v.h} · ${Math.round(v.fps || 0)} fps${p.rtt != null ? ` · ${p.rtt} ms` : ''}` : '';
  });
  const me2 = document.querySelector('[data-selfstat]');
  if (me2) {
    let best = null;
    peers.forEach((p) => { if (p.vout && (!best || p.vout.w * p.vout.h > best.w * best.h)) best = p.vout; });
    me2.textContent = best ? `Gönderilen: ${best.w}×${best.h} · ${Math.round(best.fps || 0)} fps` : '';
  }
}

$('#btnShare').onclick = (ev) => {
  if (ev && ev.isTrusted) pendingShareTo = null;
  if (screenStream) { stopShare(true); return; }
  if (!current) return;
  if (!shareAllowed()) return toast('Ekran paylaşımı şu an yönetici tarafından kapatıldı.', true);
  if (!can('share')) return toast('Ekran paylaşma yetkin yok.', true);
  document.querySelector(`input[name="focus"][value="${settings.shareFocus === 'detail' ? 'detail' : 'motion'}"]`).checked = true;
  $('#shareAudio').checked = !!settings.shareAudio;
  const sf = document.querySelector(`input[name="surface"][value="${settings.shareSurface || 'monitor'}"]`);
  if (sf) sf.checked = true;
  $('#shareDlg h2').textContent = pendingShareTo ? `Özel ekran paylaş · ${whisperName(pendingShareTo)}` : 'Ekran paylaş';
  shareDlg.showModal();
};
$('#shareForm').addEventListener('submit', () => {
  const focus = document.querySelector('input[name="focus"]:checked').value;
  const surface = document.querySelector('input[name="surface"]:checked').value;
  const to = pendingShareTo; pendingShareTo = null;
  startShare(focus, $('#shareAudio').checked, surface, to);
});
shareDlg.addEventListener('close', () => { pendingShareTo = null; });
function startPrivateShare(id) {
  if (!current) return;
  if (screenStream) stopShare(true);
  pendingShareTo = id;
  $('#btnShare').onclick();
}

/* ============================================================
   Üye işlemleri (rol yetkilerine göre): sustur · odadan at · banla
   Yetkiler sunucuda (mod_action) doğrulanır; menü yalnızca kolaylık.
   ============================================================ */
function closeMenu() { const m = document.getElementById('memberMenu'); if (m) m.remove(); }
document.addEventListener('click', closeMenu);
document.addEventListener('contextmenu', closeMenu);
window.addEventListener('resize', closeMenu);

async function modAction(target, act, reason, roomOverride) {
  const { error } = await sb.rpc('mod_action', { target, act, room: roomOverride || (current ? current.id : null), reason: reason || null });
  if (error) return toast(error.message || 'İşlem yapılamadı.', true);
  toast({ kick: 'Üye odadan çıkarıldı.', mute: 'Üyenin mikrofonu kapatıldı.', unmute: 'Susturma kaldırıldı.', ban: 'Üye banlandı.', move: 'Üye taşındı.', unban: 'Ban kaldırıldı.' }[act] || 'Tamam.');
}
const nameOf = (id) => { const m = participants.get(id); return (m && m.name) || 'Biri'; };
function whisperName(id) { return nameOf(id); }

function setLocalMute(id, on) {
  if (on) localMuted.add(id); else localMuted.delete(id);
  const p = peers.get(id);
  if (p) p.audio.muted = hearMuted(id);
  toast(on ? `${nameOf(id)} yalnızca sende susturuldu.` : `${nameOf(id)} için ses açıldı.`);
  renderGrid();
}

/* ---------- Özel arama: odadaki iki kişi yalnızca birbirini duyar ---------- */
function askWhisper(id) {
  if (!current || id === me.tab) return;
  if (whisperWith) return toast('Zaten bir özel aramadasın. Önce onu bitir.', true);
  whisperCalling = id;
  signal(id, 'whisper', { op: 'ask', name: me.name });
  toast(`${nameOf(id)} özel aramaya çağrıldı…`);
  setTimeout(() => { if (whisperCalling === id) { whisperCalling = null; toast(`${nameOf(id)} cevap vermedi.`, true); } }, 30000);
}
function onWhisper(from, d) {
  if (d.op === 'ask') {
    if (whisperWith) return signal(from, 'whisper', { op: 'busy' });
    showCallBanner(from, d.name);
  } else if (d.op === 'accept') {
    if (whisperCalling === from) startWhisper(from);
  } else if (d.op === 'decline') {
    if (whisperCalling === from) { whisperCalling = null; toast(`${nameOf(from)} özel aramayı kabul etmedi.`, true); }
  } else if (d.op === 'busy') {
    if (whisperCalling === from) { whisperCalling = null; toast(`${nameOf(from)} şu an başka bir özel aramada.`, true); }
  } else if (d.op === 'end') {
    if (whisperWith === from) endWhisper(false, true);
  }
}
function startWhisper(id) {
  whisperWith = id; whisperCalling = null;
  closeCallBanner();
  applyAudioState();
  paintWhisperBar();
  renderGrid();
}
function endWhisper(notify = true, remote = false) {
  const id = whisperWith;
  if (!id) return;
  whisperWith = null;
  if (notify) signal(id, 'whisper', { op: 'end' });
  applyAudioState();
  paintWhisperBar();
  renderGrid();
  if (remote) toast(`${nameOf(id)} özel aramayı bitirdi.`);
}
let callBannerEl = null, callBannerTimer = null;
function closeCallBanner() { clearTimeout(callBannerTimer); if (callBannerEl) { callBannerEl.remove(); callBannerEl = null; } }
function showCallBanner(from, name) {
  closeCallBanner();
  const b = el('div', 'call-banner');
  b.setAttribute('role', 'alertdialog');
  b.append(el('strong', null, `${name || 'Biri'} seni özel aramaya çağırıyor`),
    el('small', null, 'Kabul edersen yalnızca birbirinizi duyarsınız; odadaki diğerleri sizi duymaz.'));
  const ok = el('button', 'btn btn-primary btn-xs', 'Kabul et'); ok.type = 'button';
  ok.onclick = () => { signal(from, 'whisper', { op: 'accept' }); startWhisper(from); };
  const no = el('button', 'btn btn-ghost btn-xs', 'Reddet'); no.type = 'button';
  no.onclick = () => { signal(from, 'whisper', { op: 'decline' }); closeCallBanner(); };
  const row = el('div', 'call-actions'); row.append(ok, no);
  b.append(row);
  document.body.append(b);
  callBannerEl = b;
  callBannerTimer = setTimeout(() => { signal(from, 'whisper', { op: 'decline' }); closeCallBanner(); }, 30000);
}
function paintWhisperBar() {
  let bar = document.getElementById('whisperBar');
  if (!whisperWith) { if (bar) bar.remove(); return; }
  if (!bar) { bar = el('div', 'whisper-bar'); bar.id = 'whisperBar'; document.body.append(bar); }
  bar.replaceChildren();
  bar.append(el('span', null, `🔒 ${nameOf(whisperWith)} ile özel konuşuyorsun`));
  const end = el('button', 'btn btn-ghost btn-xs', 'Bitir'); end.type = 'button';
  end.onclick = () => endWhisper(true);
  bar.append(end);
}

/* ---------- Sohbet temizleme ---------- */
const CLEAR_KEY = 'yanki-cleared';
function getCleared(roomId) { try { return Number(JSON.parse(localStorage.getItem(CLEAR_KEY) || '{}')[roomId]) || 0; } catch { return 0; } }
function setCleared(roomId) {
  try { const o = JSON.parse(localStorage.getItem(CLEAR_KEY) || '{}'); o[roomId] = Date.now(); localStorage.setItem(CLEAR_KEY, JSON.stringify(o)); } catch { /* yoksay */ }
}
function clearChatView(remote = false, by = '') {
  $('#msgs').replaceChildren(el('p', 'msgs-empty', remote ? `${by || 'Bir yetkili'} sohbeti temizledi.` : 'Sohbet temizlendi.'));
  lastMsg = null;
  if (current && !remote) setCleared(current.id);       // yenilesen de eski mesajlar geri gelmez (yalnızca bu cihazda)
}
async function clearChatAll() {
  if (!current) return;
  if (!can('delete_messages')) return toast('Sohbeti herkes için temizleme yetkin yok.', true);
  if (!confirm('Bu odadaki tüm mesajlar herkes için kalıcı olarak silinsin mi?')) return;
  const { error, count } = await sb.from('messages').delete({ count: 'exact' }).eq('room_id', current.id);
  if (error) return toast(error.message || 'Sohbet temizlenemedi.', true);
  if (!count) return toast('Silinecek mesaj yok ya da silme izni verilmedi.', true);
  clearChatView(false);
  try { if (chatCh) chatCh.send({ type: 'broadcast', event: 'clear', payload: { by: me.name } }); } catch { /* yoksay */ }
  toast('Sohbet herkes için temizlendi.');
}



/* ============================================================
   Sürükle-bırak: kullanıcıyı basılı tutup başka odaya taşı (Discord gibi)
   Fare: basılı tutup sürükle · Dokunmatik: yarım saniye basılı tut, sonra sürükle
   ============================================================ */
let dragState = null, suppressCtx = 0;

function dropUser(info, room) {
  if (!info || !room) return;
  if (info.tab === me.tab) {                              // kendini taşı = o odaya katıl
    if (current && current.id === room.id) return;
    return joinRoom(room);
  }
  if (info.roomId === room.id) return;
  if (!can('move')) return toast('Kullanıcıları taşıma yetkin yok.', true);
  if (!info.uid) return toast('Bu kullanıcı taşınamıyor (eski sürüm). Sayfayı yenilemesini iste.', true);
  const n = (lobbyUsers.get(room.id) || []).length;
  if (n >= room.max_users) return toast(`“${room.name}” odası dolu.`, true);
  modAction(info.uid, 'move', null, room.id);
}

function bindUserDrag(node, getInfo) {
  if (!node) return;
  node.classList.add('is-draggable');
  node.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (ev.target.closest && ev.target.closest('input,button,a')) return;
    const info = getInfo();
    if (!info) return;
    const touch = ev.pointerType !== 'mouse';
    const st = { info, x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY, active: false, ghost: null, over: null, timer: null, touch };
    dragState = st;
    if (touch) st.timer = setTimeout(() => { if (dragState === st) beginDrag(st); }, 450);
  });
}

function beginDrag(st) {
  clearTimeout(st.timer);
  st.active = true;
  suppressCtx = Date.now() + 800;
  st.ghost = el('div', 'drag-ghost', st.info.name);
  document.body.append(st.ghost);
  document.body.classList.add('is-dragging');
  closeMenu();
  moveGhost(st);
}
function moveGhost(st) {
  if (!st.ghost) return;
  st.ghost.style.left = st.x + 14 + 'px';
  st.ghost.style.top = st.y + 14 + 'px';
  const item = document.elementFromPoint(st.x, st.y);
  const target = item && item.closest ? item.closest('.room-item') : null;
  const room = target ? rooms.find((r) => r.id === target.dataset.roomId) : null;
  const ok = room && !(st.info.roomId === room.id);
  if (st.over && st.over !== target) st.over.classList.remove('drop-target');
  st.over = ok ? target : null;
  if (st.over) st.over.classList.add('drop-target');
  st.ghost.textContent = ok ? `${st.info.name} → ${room.name}` : st.info.name;
}
function endDrag(drop) {
  const st = dragState;
  dragState = null;
  if (!st) return;
  clearTimeout(st.timer);
  if (st.over) st.over.classList.remove('drop-target');
  if (st.ghost) st.ghost.remove();
  document.body.classList.remove('is-dragging');
  if (st.active) {
    suppressCtx = Date.now() + 400;
    if (drop && st.over) dropUser(st.info, rooms.find((r) => r.id === st.over.dataset.roomId));
  }
}
document.addEventListener('pointermove', (ev) => {
  const st = dragState;
  if (!st) return;
  st.x = ev.clientX; st.y = ev.clientY;
  if (!st.active) {
    const d = Math.hypot(st.x - st.sx, st.y - st.sy);
    if (!st.touch && d > 6) beginDrag(st);
    else if (st.touch && d > 12) { clearTimeout(st.timer); dragState = null; }   // kaydırma: sürükleme değil
    return;
  }
  moveGhost(st);
});
document.addEventListener('pointerup', () => endDrag(true));
document.addEventListener('pointercancel', () => endDrag(false));
document.addEventListener('touchmove', (ev) => { if (dragState && dragState.active) ev.preventDefault(); }, { passive: false });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') endDrag(false); });


/* ============================================================
   Özel mesaj (DM): odada olmasanız da iki kişi birbirine yazabilir
   ============================================================ */
let dmPeer = null;                                   // { uid, name }
const dmDlg = $('#dmDlg');
function dmRow(m) {
  const mine = m.sender_uid === me.uid;
  const name = mine ? me.name : (m.sender_name || (dmPeer && dmPeer.name) || 'Biri');
  const row = el('div', 'msg' + (mine ? ' is-me' : ''));
  const body = el('div', 'msg-body');
  const head = el('div', 'msg-head');
  const t = new Date(m.created_at);
  head.append(el('strong', '', name), el('time', '', t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })));
  body.append(head, lineEl(m.body));
  row.append(avatarEl(name), body);
  return row;
}
function dmAppend(m) {
  const box = $('#dmMsgs');
  const empty = box.querySelector('.msgs-empty');
  if (empty) empty.remove();
  if (box.querySelector(`[data-id="${m.id}"]`)) return;
  const row = dmRow(m);
  row.dataset.id = m.id;
  box.append(row);
  box.scrollTop = box.scrollHeight;
}
async function openDM(uid, name) {
  if (!uid || uid === me.uid) return;
  dmPeer = { uid, name: name || 'Kullanıcı' };
  $('#dmTitle').textContent = `${dmPeer.name} · özel mesaj`;
  const box = $('#dmMsgs');
  box.replaceChildren(el('p', 'msgs-empty', 'Mesajlar yükleniyor…'));
  if (!dmDlg.open) dmDlg.showModal();
  $('#dmInput').focus();
  const { data, error } = await sb.from('dm_messages').select('*')
    .or(`and(sender_uid.eq.${me.uid},recipient_uid.eq.${uid}),and(sender_uid.eq.${uid},recipient_uid.eq.${me.uid})`)
    .order('created_at', { ascending: false }).limit(100);
  if (!dmPeer || dmPeer.uid !== uid) return;
  if (error) { box.replaceChildren(el('p', 'msgs-empty', 'Mesajlar yüklenemedi. ozelmesaj.sql dosyasını çalıştırdın mı?')); return; }
  box.replaceChildren();
  if (!data.length) box.append(el('p', 'msgs-empty', 'Henüz mesaj yok. İlk mesajı sen yaz.'));
  data.reverse().forEach(dmAppend);
}
dmDlg.addEventListener('close', () => { dmPeer = null; });
const dmInput = $('#dmInput');
dmInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#dmForm').requestSubmit(); }
});
$('#dmForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = dmInput.value.trim();
  if (!body || !dmPeer) return;
  dmInput.value = '';
  const to = dmPeer.uid;
  const { data, error } = await sb.from('dm_messages').insert({ recipient_uid: to, body }).select().single();
  if (error) { dmInput.value = body; return toast('Mesaj gönderilemedi.', true); }
  if (dmPeer && dmPeer.uid === to) dmAppend(data);
});
function startDmFeed() {
  dmCh = sb.channel('dm-feed')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_messages', filter: `recipient_uid=eq.${me.uid}` }, (p) => onDm(p.new))
    .subscribe();
}
function onDm(m) {
  if (dmDlg.open && dmPeer && dmPeer.uid === m.sender_uid) return dmAppend(m);
  const t = el('div', 'toast dm-toast');
  t.append(el('strong', '', `${m.sender_name || 'Biri'} sana özel mesaj gönderdi`), el('small', '', m.body.length > 80 ? m.body.slice(0, 80) + '…' : m.body));
  t.onclick = () => { t.remove(); openDM(m.sender_uid, m.sender_name); };
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 9000);
}

/* Ortak menü yerleştirme */
function placeMenu(menu, pt) {
  document.body.append(menu);
  const x = Math.max(8, Math.min(pt.x, window.innerWidth - menu.offsetWidth - 8));
  const y = Math.max(8, Math.min(pt.y, window.innerHeight - menu.offsetHeight - 8));
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
}
function newMenu(title) {
  closeMenu();
  const menu = el('div', 'menu');
  menu.id = 'memberMenu';
  menu.setAttribute('role', 'menu');
  menu.append(el('div', 'menu-title', title));
  const add = (label, fn, danger) => {
    const b = el('button', 'menu-item' + (danger ? ' is-danger' : ''), label);
    b.type = 'button'; b.setAttribute('role', 'menuitem');
    b.onclick = (e) => { e.stopPropagation(); closeMenu(); fn(); };
    menu.append(b);
  };
  return { menu, add };
}

/* Kendi adına sağ tık: mikrofon / sağır / ekran paylaşımı */
function openSelfMenu(pt) {
  const { menu, add } = newMenu(`${me.name} (sen)`);
  if (current) {
    add(muted ? 'Mikrofonu aç' : 'Mikrofonu kapat', () => $('#btnMute').click());
    add(deafened ? 'Sesi aç (sağırlaştırmayı kaldır)' : 'Sesi kapat (sağırlaştır)', () => $('#btnDeafen').click());
    add(screenStream ? 'Ekran paylaşımını durdur' : 'Ekran paylaş', () => { pendingShareTo = null; $('#btnShare').onclick(); });
  } else {
    menu.append(el('div', 'menu-title', 'Bir odaya katılınca işlemler burada görünür'));
  }
  placeMenu(menu, pt);
}

/* Başka bir odadaki kişi: odaya katıl */
function openLobbyUserMenu(u, room, pt) {
  const { menu, add } = newMenu(u.name);
  if (u.uid) add('Özel mesaj gönder', () => openDM(u.uid, u.name));
  add(`“${room.name}” odasına katıl`, () => joinRoom(room));
  menu.append(el('div', 'menu-title', 'Sustur, ses seviyesi, özel arama ve özel ekran için aynı odada olmanız gerekir'));
  placeMenu(menu, pt);
}

/* Herhangi bir öğeye (kart, yan listedeki isim, yayın kartı) kullanıcı sağ tık menüsünü bağlar */
function bindUserMenu(node, id, room) {
  if (!node || !id) return;
  node.addEventListener('contextmenu', (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    if (Date.now() < suppressCtx) return;
    const pt = { x: ev.clientX, y: ev.clientY };
    if (id === me.tab) return openSelfMenu(pt);
    if (room && !(current && current.id === room.id)) {
      const u = (lobbyUsers.get(room.id) || []).find((x) => x.tab === id) || { name: 'Kullanıcı' };
      return openLobbyUserMenu(u, room, pt);
    }
    openUserMenu(id, pt);
  });
}

/* ---------- Sağ tık menüsü: kullanıcı işlemleri + sohbet işlemleri ---------- */
function openUserMenu(id, pt, btn, chat = false, ctx = null) {
  closeMenu();
  const m = id ? participants.get(id) : null;
  if (id && (!m || id === me.tab)) id = null;
  const menu = el('div', 'menu');
  menu.id = 'memberMenu';
  menu.setAttribute('role', 'menu');
  const add = (label, fn, danger) => {
    const b = el('button', 'menu-item' + (danger ? ' is-danger' : ''), label);
    b.type = 'button'; b.setAttribute('role', 'menuitem');
    b.onclick = (e) => { e.stopPropagation(); closeMenu(); fn(); };
    menu.append(b);
  };
  const sep = () => menu.append(el('div', 'menu-sep'));
  menu.append(el('div', 'menu-title', id ? m.name : (ctx && ctx.name ? ctx.name : 'Sohbet')));

  if (id) {
    if (localMuted.has(id)) add('Susturmayı kaldır (sesini aç)', () => setLocalMute(id, false));
    else add('Sustur (yalnızca sen duymazsın)', () => setLocalMute(id, true));
    const row = el('label', 'menu-vol');
    row.append(el('span', null, 'Ses seviyesi'));
    const r = document.createElement('input');
    r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '0.05'; r.value = String(volumes.get(id) ?? 1);
    r.oninput = () => { volumes.set(id, Number(r.value)); const p = peers.get(id); if (p) p.audio.volume = peerVol(id); };
    row.append(r);
    row.onclick = (e) => e.stopPropagation();
    menu.append(row);
    sep();
    if (m.uid) add('Özel mesaj gönder', () => openDM(m.uid, m.name));
    if (whisperWith === id) add('Özel aramayı bitir', () => endWhisper(true));
    else add('Özel arama (yalnızca ikiniz konuşursunuz)', () => askWhisper(id));
    if (screenStream && shareTo === id) add('Özel ekran paylaşımını durdur', () => stopShare(true));
    else if (can('share') && shareAllowed()) add('Özel ekran paylaş (yalnızca bu kişi görür)', () => startPrivateShare(id));
    const mod = m.uid && m.uid !== me.uid && !m.admin;
    if (mod && (can('kick') || can('mute') || can('ban'))) {
      sep();
      if (can('mute')) add('Mikrofonunu kapat (herkes için sustur)', () => modAction(m.uid, 'mute'));
      if (can('mute')) add('Mikrofon susturmasını kaldır', () => modAction(m.uid, 'unmute'));
      if (can('move')) for (const rm of rooms) if (!current || rm.id !== current.id) add(`Taşı → ${rm.name}`, () => dropUser({ tab: id, uid: m.uid, name: m.name, roomId: current && current.id }, rm));
      if (can('kick')) add('Odadan at', () => modAction(m.uid, 'kick'));
      if (can('ban')) add('Banla…', () => {
        const reason = prompt(`${m.name} neden banlanıyor? (isteğe bağlı)`, '');
        if (reason === null) return;
        modAction(m.uid, 'ban', reason.trim());
      }, true);
    }
  }
  /* Sohbetteki bir mesajın sahibi (odada olmasa bile) */
  if (ctx && ctx.uid && ctx.uid !== me.uid && !id) {
    add('Özel mesaj gönder', () => openDM(ctx.uid, ctx.name));
    const loc = findUserRoom(ctx.uid);
    if (loc) add(`Sesli konuşmak için “${loc.name}” odasına katıl`, () => joinRoom(loc));
    else menu.append(el('div', 'menu-title', 'Şu an hiçbir odada değil'));
    if (can('ban')) {
      sep();
      add('Banla…', () => banPrompt(ctx.uid, ctx.name), true);
      add('Banı kaldır', () => modAction(ctx.uid, 'unban'));
    }
  }
  if (chat && ctx && ctx.mid && (ctx.uid === me.uid || can('delete_messages'))) {
    sep();
    add('Bu mesajı sil', () => deleteMessage(ctx.mid), true);
  }
  if (chat) {
    if (id || (ctx && ctx.uid)) sep();
    if (can('ban')) add('Banı kaldır (kullanıcı adı yaz)…', unbanPrompt);
    add('Sohbeti temizle (yalnızca bende)', () => clearChatView(false));
    if (can('delete_messages')) add('Sohbeti herkes için temizle…', clearChatAll, true);
  }
  document.body.append(menu);
  const r = pt ? { left: pt.x, bottom: pt.y } : btn.getBoundingClientRect();
  menu.style.top = Math.max(8, Math.min(r.bottom + (pt ? 0 : 6), window.innerHeight - menu.offsetHeight - 8)) + 'px';
  menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)) + 'px';
}


/* ---------- Sohbet menüsü yardımcıları ---------- */
function findUserRoom(uid) {
  for (const [roomId, list] of lobbyUsers) {
    if (list.some((u) => u.uid === uid)) return rooms.find((r) => r.id === roomId) || null;
  }
  return null;
}
function banPrompt(uid, name) {
  const reason = prompt(`${name} neden banlanıyor? (isteğe bağlı)`, '');
  if (reason === null) return;
  modAction(uid, 'ban', reason.trim());
}
async function unbanPrompt() {
  const { data: banned, error } = await sb.from('public_profiles').select('id,username').eq('banned', true).order('username');
  const list = !error && banned ? banned : null;
  if (list && !list.length) return toast('Şu an banlı kullanıcı yok.');
  const hint = list ? `Banlı kullanıcılar: ${list.map((b) => b.username).join(', ')}\n\n` : '';
  const name = prompt(`${hint}Banı kaldırılacak kullanıcı adı:`, '');
  if (!name || !name.trim()) return;
  const wanted = name.trim();
  let target = list && list.find((b) => b.username.toLowerCase() === wanted.toLowerCase());
  if (!target) {
    const { data } = await sb.from('public_profiles').select('id,username,banned').ilike('username', wanted.replace(/[\\%_]/g, '\\$&')).limit(1);
    target = data && data[0];
    if (target && !target.banned) return toast(`${target.username} zaten banlı değil.`, true);
  }
  if (!target) return toast('Bu adla bir kullanıcı bulunamadı.', true);
  modAction(target.id, 'unban');
}
function removeMsgEl(mid) {
  if (mid === undefined || mid === null) return;
  const line = document.querySelector(`#msgs .msg-line[data-mid="${mid}"]`);
  if (!line) return;
  const body = line.parentElement;
  line.remove();
  if (body && body.classList.contains('msg-body') && !body.querySelector('.msg-line')) {
    const row = body.closest('.msg');
    if (lastMsg && lastMsg.body === body) lastMsg = null;
    if (row) row.remove();
  }
}
async function deleteMessage(mid) {
  const { error, count } = await sb.from('messages').delete({ count: 'exact' }).eq('id', mid);
  if (error) return toast(error.message || 'Mesaj silinemedi.', true);
  if (!count) return toast('Mesaj silinemedi (silme izni yok).', true);
  removeMsgEl(mid);
  try { if (chatCh) chatCh.send({ type: 'broadcast', event: 'delmsg', payload: { id: mid } }); } catch { /* yoksay */ }
  toast('Mesaj silindi.');
}

/* Sohbet alanında sağ tık: mesaj sahibine ait işlemler + temizleme */
function openMsgMenu(target, pt) {
  const row = target.closest && target.closest('.msg');
  let ctx = null, id = null;
  if (row && row.dataset.uid) {
    const line = target.closest('.msg-line');
    ctx = { uid: row.dataset.uid, name: row.dataset.name, mid: line ? line.dataset.mid : null };
    if (ctx.uid !== me.uid) {
      for (const [tab, pm] of participants) { if (pm.uid === ctx.uid && tab !== me.tab) { id = tab; break; } }
    }
  }
  openUserMenu(id, pt, null, true, ctx);
}
$('#msgs').addEventListener('contextmenu', (ev) => {
  ev.preventDefault(); ev.stopPropagation();
  openMsgMenu(ev.target, { x: ev.clientX, y: ev.clientY });
});
/* İsme ya da avatara sol tık: aynı menü */
$('#msgs').addEventListener('click', (ev) => {
  const hit = ev.target.closest && ev.target.closest('.msg-head strong, .msg > .avatar');
  if (!hit) return;
  ev.stopPropagation();
  openMsgMenu(hit, { x: ev.clientX, y: ev.clientY });
});
$('#btnClearChat').onclick = (ev) => { ev.stopPropagation(); openUserMenu(null, null, ev.currentTarget, true); };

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
      (p) => { if (current && current.id === room.id) addMessage(p.new, true); })
    .on('broadcast', { event: 'clear' }, (p) => { if (current && current.id === room.id) clearChatView(true, p.payload && p.payload.by); })
    .on('broadcast', { event: 'delmsg' }, (p) => { if (current && current.id === room.id && p.payload) removeMsgEl(p.payload.id); })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (p) => { if (current && current.id === room.id && p.old) removeMsgEl(p.old.id); })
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
      const cut = getCleared(room.id);
      const rows = (data || []).filter((m) => !cut || new Date(m.created_at).getTime() > cut).reverse();
      rows.forEach((m) => addMessage(m, false));
      if (!rows.length && !box.children.length) {
        box.append(el('p', 'msgs-empty', 'Henüz mesaj yok. İlk mesajı sen yaz.'));
      }
      box.scrollTop = box.scrollHeight;
    });
}

/* ---------- @etiket ---------- */
const knownNames = new Set();
const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mentionsMe = (body) => {
  if (/(^|\s)@(herkes|everyone)(?![\p{L}\p{N}_])/iu.test(body)) return true;
  return !!me.name && new RegExp(`(^|\\s)@${escRe(me.name)}(?![\\p{L}\\p{N}_])`, 'iu').test(body);
};
function lineEl(body, mid) {
  const p = el('p', 'msg-line');
  if (mid !== undefined && mid !== null) p.dataset.mid = mid;
  participants.forEach((p) => { if (p.name) knownNames.add(p.name); });
  const names = [...knownNames, 'herkes', 'everyone'].filter(Boolean).sort((a, b) => b.length - a.length);
  const re = names.length ? new RegExp(`(^|\\s)(@(?:${names.map(escRe).join('|')}))(?![\\p{L}\\p{N}_])`, 'giu') : null;
  let i = 0;
  if (re) {
    for (const mt of body.matchAll(re)) {
      const start = mt.index + mt[1].length;
      if (start > i) p.append(document.createTextNode(body.slice(i, start)));
      const tag = el('span', 'mention' + (mt[2].slice(1).toLowerCase() === (me.name || '').toLowerCase() || /^@(herkes|everyone)$/i.test(mt[2]) ? ' is-me' : ''), mt[2]);
      p.append(tag);
      i = start + mt[2].length;
    }
  }
  if (i < body.length) p.append(document.createTextNode(body.slice(i)));
  if (mentionsMe(body)) p.classList.add('is-mention');
  return p;
}

function addMessage(m, live = false) {
  if (seen.has(m.id)) return;
  seen.add(m.id);
  const box = $('#msgs');
  const empty = box.querySelector('.msgs-empty');
  if (empty) empty.remove();
  const near = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
  const t = new Date(m.created_at);
  knownNames.add(m.username);
  if (live && m.user_id !== me.uid && mentionsMe(m.body)) toast(`${m.username} seni etiketledi`);

  if (lastMsg && lastMsg.uid === m.user_id && t - lastMsg.time < 5 * 60 * 1000) {
    lastMsg.body.append(lineEl(m.body, m.id));
    lastMsg.time = t;
  } else {
    const row = el('div', 'msg' + (m.user_id === me.uid ? ' is-me' : ''));
    row.dataset.uid = m.user_id; row.dataset.name = m.username;
    const body = el('div', 'msg-body');
    const head = el('div', 'msg-head');
    const time = el('time', '', t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
    time.dateTime = t.toISOString();
    head.append(el('strong', '', m.username), time);
    body.append(head, lineEl(m.body, m.id));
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
/* @ yazınca odadaki kişileri öner */
const mentionBox = el('div', 'mention-list'); mentionBox.hidden = true; mentionBox.setAttribute('role', 'listbox');
$('#chatForm').append(mentionBox);
let mentionItems = [], mentionIdx = 0, mentionAt = -1;
function mentionClose() { mentionBox.hidden = true; mentionItems = []; mentionAt = -1; }
function mentionPick(name) {
  const v = chatInput.value, caret = chatInput.selectionStart;
  chatInput.value = v.slice(0, mentionAt) + '@' + name + ' ' + v.slice(caret);
  const pos = mentionAt + name.length + 2;
  chatInput.setSelectionRange(pos, pos);
  mentionClose();
  chatInput.focus();
}
function mentionUpdate() {
  const caret = chatInput.selectionStart;
  const mt = /(^|\s)@([^\s@]*)$/.exec(chatInput.value.slice(0, caret));
  if (!mt) return mentionClose();
  const q = mt[2].toLowerCase();
  const names = new Set();
  participants.forEach((p) => { if (p.name && p.uid !== me.uid) names.add(p.name); });
  const all = ['herkes', ...names];
  mentionItems = all.filter((n) => n.toLowerCase().startsWith(q) || n.toLowerCase().includes(q)).slice(0, 6);
  if (!mentionItems.length) return mentionClose();
  mentionAt = caret - mt[2].length - 1;
  mentionIdx = Math.min(mentionIdx, mentionItems.length - 1);
  mentionBox.replaceChildren();
  mentionItems.forEach((n, i) => {
    const b = el('button', 'mention-item' + (i === mentionIdx ? ' is-active' : ''), '@' + n);
    b.type = 'button'; b.setAttribute('role', 'option');
    b.onmousedown = (ev) => { ev.preventDefault(); mentionPick(n); };
    mentionBox.append(b);
  });
  mentionBox.hidden = false;
}
chatInput.addEventListener('input', () => { mentionIdx = 0; mentionUpdate(); });
chatInput.addEventListener('click', mentionUpdate);
chatInput.addEventListener('blur', () => setTimeout(mentionClose, 120));
chatInput.addEventListener('keydown', (e) => {
  if (mentionBox.hidden) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    mentionIdx = (mentionIdx + (e.key === 'ArrowDown' ? 1 : -1) + mentionItems.length) % mentionItems.length;
    mentionUpdate();
  } else if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault(); e.stopImmediatePropagation();
    mentionPick(mentionItems[mentionIdx]);
  } else if (e.key === 'Escape') { mentionClose(); }
}, true);
$('#chatForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = chatInput.value.trim();
  if (!body || !current) return;
  mentionClose();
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
  $('#setSmart').checked = settings.smartGate !== false;
  $('#setUltra').checked = !!settings.ultra;
  $('#setJitter').value = String(settings.jitter || 0);
  $('#setMicGain').value = settings.micGain; $('#micGainVal').textContent = settings.micGain;
  $('#setMaster').value = settings.master; $('#masterVal').textContent = settings.master;
  $('#setStreamVol').value = settings.streamVol; $('#streamVolVal').textContent = settings.streamVol;
  $('#setShareKbps').value = String(settings.shareKbps);
  $('#setPtt').checked = !!settings.ptt;
  pendingPttKey = settings.pttKey;
  $('#setPttKey').textContent = `Tuş: ${keyLabel(pendingPttKey)}`;
  settingsDlg.showModal();
  startMicTest();
};
$('#settingsForm').addEventListener('submit', async () => {
  const prev = { mode: settings.mode, micId: settings.micId, speakerId: settings.speakerId, echo: settings.echo, noise: settings.noise, agc: settings.agc, ultra: settings.ultra };
  settings.mode = document.querySelector('input[name="mode"]:checked').value;
  settings.micId = $('#setMic').value;
  settings.speakerId = $('#setSpk').value;
  settings.echo = $('#setEcho').checked;
  settings.noise = $('#setNoise').checked;
  settings.agc = $('#setAgc').checked;
  settings.smartGate = $('#setSmart').checked;
  settings.ultra = $('#setUltra').checked;
  settings.jitter = Number($('#setJitter').value);
  settings.level = Number($('#setLevel').value);
  settings.micGain = Number($('#setMicGain').value);
  settings.master = Number($('#setMaster').value);
  settings.streamVol = Number($('#setStreamVol').value);
  settings.shareKbps = Number($('#setShareKbps').value);
  const pttWas = settings.ptt;
  settings.ptt = $('#setPtt').checked;
  settings.pttKey = pendingPttKey;
  saveSettings();
  if (!current) return;
  const needRejoin = Object.keys(prev).some((k) => prev[k] !== settings[k]);
  if (needRejoin) {
    const r = current;
    await leaveRoom();
    joinRoom(r);
  } else {
    // Gürültü seviyesi ve gecikme ayarı odadan çıkmadan anında uygulanır
    if (localStream && localStream._update) localStream._update();
    peers.forEach((p) => p.pc.getReceivers().forEach(setReceiverDelay));
    peers.forEach((p) => { p.audio.volume = peerVol(p.id); applyVideoParams(p); });
    renderShares();
    if (settings.ptt !== pttWas) { pttHeld = false; muted = settings.ptt; applyAudioState(); }
    toast('Ayarlar uygulandı.');
  }
});

/* Ses seviyesi kaydırıcılarının yanındaki yüzde değerleri */
for (const [inp, out] of [['#setMicGain', '#micGainVal'], ['#setMaster', '#masterVal'], ['#setStreamVol', '#streamVolVal']]) {
  $(inp).addEventListener('input', (e) => { $(out).textContent = e.target.value; });
}

/* Mikrofon testi: pencere açıkken canlı seviye çubuğu (kazanç kaydırıcısını da yansıtır) */
let micTest = null;
function stopMicTest() {
  if (!micTest) return;
  clearInterval(micTest.timer);
  try { micTest.src.disconnect(); } catch { /* yoksay */ }
  micTest.stream.getTracks().forEach((t) => t.stop());
  micTest = null;
  const bar = $('#micMeter');
  if (bar) { bar.style.width = '0%'; bar.classList.remove('hot'); }
}
async function startMicTest() {
  stopMicTest();
  let stream;
  try {
    const id = $('#setMic').value;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch { return; }
  if (!settingsDlg.open) { stream.getTracks().forEach((t) => t.stop()); return; }
  const ctx = audioCtx();
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser(); an.fftSize = 1024;
  src.connect(an);
  const buf = new Float32Array(an.fftSize);
  const bar = $('#micMeter');
  const timer = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const gain = Number($('#setMicGain').value) / 100;
    const db = 20 * Math.log10(Math.max(1e-5, Math.sqrt(sum / buf.length) * gain));
    const pct = Math.min(1, Math.max(0, (db + 60) / 60));
    bar.style.width = `${Math.round(pct * 100)}%`;
    bar.classList.toggle('hot', pct > 0.92);
  }, 50);
  micTest = { stream, src, timer };
}
$('#setMic').addEventListener('change', startMicTest);
settingsDlg.addEventListener('close', stopMicTest);

/* Bas-konuş: tuşa basılıyken mikrofon açık, bırakınca kapanır */
let pttHeld = false;
let pendingPttKey = settings.pttKey;
let capturingKey = false;
const keyLabel = (code) => String(code || '').replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ').replace('Backquote', '`') || '?';
$('#setPttKey').onclick = () => {
  capturingKey = true;
  $('#setPttKey').textContent = 'Bir tuşa bas… (Esc: iptal)';
};
const isTyping = (t) => !!(t && t.closest && t.closest('input:not([type=range]), textarea, select, [contenteditable]'));
document.addEventListener('keydown', (e) => {
  if (capturingKey) {
    e.preventDefault(); e.stopPropagation();
    capturingKey = false;
    if (e.code !== 'Escape') pendingPttKey = e.code;
    $('#setPttKey').textContent = `Tuş: ${keyLabel(pendingPttKey)}`;
    return;
  }
  if (!settings.ptt || !current || e.repeat || e.code !== settings.pttKey || isTyping(e.target) || settingsDlg.open) return;
  if (deafened) return;
  pttHeld = true; muted = false; applyAudioState();
}, true);
document.addEventListener('keyup', (e) => {
  if (!settings.ptt || !current || e.code !== settings.pttKey || !pttHeld) return;
  pttHeld = false; muted = true; applyAudioState();
}, true);
window.addEventListener('blur', () => {
  if (settings.ptt && current && pttHeld) { pttHeld = false; muted = true; applyAudioState(); }
});

window.addEventListener('beforeunload', () => {
  if (voiceCh) try { voiceCh.untrack(); } catch { /* yoksay */ }
});
