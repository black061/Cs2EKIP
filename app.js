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
  download: '<path d="M12 4v10M8 10.5l4 4 4-4M5 19h14"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  chat: '<path d="M4 5h16v11H9.5L5 20v-4H4z"/>',
  minimize: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  'screen-off': '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8 20h8M12 16.5V20M3 3l18 18"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2A5 5 0 0 1 21 19"/>',
  userplus: '<circle cx="10" cy="8" r="3.4"/><path d="M3.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/>',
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
  normal: { bitrate: 64000, stereo: false },
  studio: { bitrate: 256000, stereo: true },
};
const savedSettings = JSON.parse(localStorage.getItem('yanki-settings') || '{}');
const settings = Object.assign(
  { mode: 'normal', micId: '', speakerId: '', echo: true, noise: true, agc: true, level: 90, smartGate: true,
    jitter: 0, ultra: false, shareFocus: 'motion', shareSurface: 'monitor', shareAudio: false, shareRes: 1080,
    micGain: 100, master: 100, streamVol: 100, shareKbps: 128, ptt: false, pttKey: 'KeyV' },
  savedSettings,
);
const saveSettings = () => localStorage.setItem('yanki-settings', JSON.stringify(settings));
// v4: sıfır ses tamponu dalgalanmada cızırtı yapıyordu → bir kereliğine 40 ms
if (!settings.v4) { if (!Number(settings.jitter)) settings.jitter = 40; settings.v4 = true; try { saveSettings(); } catch { /* yoksay */ } }
// v5: yayın çözünürlüğü bir kereliğine 1080p'ye alınır (sonra seçimin hatırlanır)
if (!settings.v5) { settings.shareRes = 1080; settings.v5 = true; try { saveSettings(); } catch { /* yoksay */ } }
// v3: gürültü kapısı eski varsayılanda (90) kısık konuşmayı ve cümle sonlarını kesiyordu → bir kereliğine düşür
if (!settings.v3) { settings.level = Math.min(Number(settings.level ?? 90), 40); settings.v3 = true; try { saveSettings(); } catch { /* yoksay */ } }
// v6: "her sesi almasın": kapı seviyesi bir kereliğine en az 60
if (!settings.v6) { settings.level = Math.max(Number(settings.level) || 0, 60); settings.v6 = true; try { saveSettings(); } catch { /* yoksay */ } }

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
const viewQuality = new Map();     // yayıncı (tab) -> benim seçtiğim kalite; 0 = kaynak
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
let actionsCh = null, siteCh = null;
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

  // Önceki oturumdan kalan aynı adlı kanallar varsa temizle (yoksa "cannot add postgres_changes callbacks ... after subscribe()" hatası çıkar)
  for (const ch of sb.getChannels()) {
    if (['mod-actions', 'site-settings', 'rooms-feed', 'lobby', 'dm-feed', 'call-feed'].some((n) => ch.topic === 'realtime:' + n)) sb.removeChannel(ch);
  }
  try { await sb.realtime.setAuth(); } catch { /* yoksay */ }
  if (appUserId !== user.id) return;                 // beklerken çıkış yapıldı
  if (!(await loadProfile(user))) return;
  if (appUserId !== user.id) return;
  await loadSiteSettings();
  if (appUserId !== user.id) return;
  startModFeeds();
  await loadRooms();
  if (appUserId !== user.id) return;
  startRoomsFeed();
  startLobby();
  showInvite();
  initMessaging();
}

/* ---------- Profil, rol ve site ayarları ---------- */
function banMessage(reason, until) {
  return 'Hesabın banlandı' + (reason ? `: ${reason}` : '.') +
    (until ? `\nBan ${new Date(until).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })} tarihinde sona erecek.` : '\nBu ban süresiz.');
}
async function loadProfile(user) {
  try { await sb.rpc('refresh_my_ban'); } catch { /* ban.sql yoksa yoksay */ }
  let { data, error } = await sb
    .from('profiles')
    .select('is_admin, banned, ban_reason, ban_until, roles(name, color, perms, position)')
    .eq('id', user.id)
    .maybeSingle();
  if (error) ({ data, error } = await sb
    .from('profiles')
    .select('is_admin, banned, ban_reason, roles(name, color, perms, position)')
    .eq('id', user.id)
    .maybeSingle());
  if (error || !data) {
    // admin.sql çalıştırılmadıysa: yalnızca temel yetkiler
    myProfile = { is_admin: false, banned: false, roles: null };
    myPerms = new Set(['share']);
  } else {
    myProfile = data;
    myPerms = new Set((data.roles && data.roles.perms) || []);
  }
  if (myProfile.banned && (!myProfile.ban_until || new Date(myProfile.ban_until) > new Date())) {
    appUserId = null;
    await sb.auth.signOut();
    authMessage(banMessage(myProfile.ban_reason, myProfile.ban_until));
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
  siteCh = sb
    .channel('site-settings')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'site_settings' }, (p) => {
      if (p.new && p.new.key) siteSettings[p.new.key] = p.new.value;
      if (current && siteSettings.share_enabled === false && !(myProfile && myProfile.is_admin)) stopShare(true);
    })
    .subscribe();
}
async function onModAction(a) {
  if (a.action === 'move') {
    const room = rooms.find((r) => r.id === a.room_id);
    if (!room || (current && current.id === room.id)) return;
    toast(`Bir yetkili seni “${room.name}” odasına taşıdı.`);
    await joinRoom(room);
  } else if (a.action === 'kick') {
    if (current && (!a.room_id || a.room_id === current.id)) {
      await leaveRoom();
      toast('Bir yetkili seni odadan çıkardı.', true);
    }
  } else if (a.action === 'mute') {
    if (current) { muted = true; applyAudioState(); }
    toast('Bir yetkili seni susturdu.', true);
  } else if (a.action === 'unmute') {
    toast('Susturman kaldırıldı. Mikrofonu açabilirsin.');
  } else if (a.action === 'ban') {
    await leaveRoom();
    await sb.auth.signOut();
    setTimeout(() => authMessage(banMessage(a.reason, a.until_at)), 300);
  }
}

function exitApp() {
  appUserId = null;
  stopMessaging();
  for (const ch of [lobbyCh, roomsCh, actionsCh, siteCh]) if (ch) sb.removeChannel(ch);
  lobbyCh = roomsCh = actionsCh = siteCh = null;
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
    const online = new Set();
    for (const metas of Object.values(lobbyCh.presenceState())) {
      const m = metas[metas.length - 1];
      if (m && m.uid) online.add(m.uid);
      if (!m || !m.roomId) continue;
      if (!map.has(m.roomId)) map.set(m.roomId, []);
      map.get(m.roomId).push({ tab: m.tab, name: m.name, uid: m.uid });
    }
    lobbyUsers = map;
    onlineUids = online;
    renderRooms();
    onPresenceChange();
  });
  lobbyCh.subscribe((status) => {
    if (status === 'SUBSCRIBED') trackLobby();
  });
}
const trackLobby = () =>
  lobbyCh && lobbyCh.track({ tab: me.tab, uid: me.uid, name: me.name, roomId: current ? current.id : null });

let renderPending = false;
function renderRooms() {
  if (typeof dragUser !== 'undefined' && dragUser) { renderPending = true; return; }   // sürüklerken listeyi yeniden çizme
  const list = $('#roomList');
  list.replaceChildren();
  if (!rooms.length) {
    list.append(el('p', 'rooms-empty', 'Henüz oda yok. Üstteki + ile ilk odayı aç.'));
    return;
  }
  for (const r of rooms) {
    const users = lobbyUsers.get(r.id) || [];
    const item = el('div', 'room-item' + (current && current.id === r.id ? ' is-active' : ''));
    bindDrop(item, r);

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
        if (u.uid && u.uid !== me.uid) {
          bindDrag(row, u.uid, u.name, r.id);
          row.classList.add('has-menu');
          row.title = 'Tıkla ya da sağ tıkla: işlemler';
          row.addEventListener('click', (ev) => { ev.stopPropagation(); sideUserMenu(u, { x: ev.clientX, y: ev.clientY }); });
          row.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ev.stopPropagation(); sideUserMenu(u, { x: ev.clientX, y: ev.clientY }); });
          const mb = el('button', 'icon-btn room-user-menu'); mb.type = 'button'; mb.setAttribute('aria-label', `${u.name} için işlemler`);
          mb.innerHTML = svg('more');
          mb.onclick = (ev) => { ev.stopPropagation(); sideUserMenu(u, null, mb); };
          row.append(mb);
        }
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
    // 'balanced' = biraz daha büyük tampon; oyun işlemciyi yorarken cızırtı riski azalır
    try { actx = new AC({ latencyHint: 'balanced', sampleRate: 48000 }); } catch { actx = new AC(); }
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
      voiceIsolation: studio ? false : settings.noise,   // destekleyen cihazlarda konuşmayı ortamdan ayırır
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
  try { await loadGate(audioCtx()); } catch { /* eski tarayıcı: yedek yöntem */ }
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
const gateHold = () => lerp(500, 250, lvl());              // konuşma bitince kapı kaç ms açık kalsın
const cutoff = () => lerp(80, 260, lvl());                 // alçak ses kesimi (Hz)
const hiCut = () => lerp(12000, 6500, lvl());              // yüksek ses kesimi (Hz)
const floorMult = () => lerp(1.8, 5.5, lvl());             // ortam gürültüsünün kaç katı = konuşma
const closedGain = () => (lvl() >= 0.6 ? 0 : 0.12);        // kapalıyken kalan ses
/* Gürültü kapısı ses iş parçacığında çalışır: oyun açıkken / sekme arkadayken zamanlayıcı gibi yavaşlamaz.
   Kısa tıkırtıları (klavye, fare) elemek için sesin ~20 ms sürmesini ister; ses 25 ms geciktirilir,
   böylece kelimenin başı kırpılmaz. */
const GATE_CODE = `
class YankiGate extends AudioWorkletProcessor {
  constructor() {
    super();
    this.c = { off: true };
    this.buf = new Float32Array(Math.round(sampleRate * 0.06));
    this.dec = Math.round(sampleRate / 8000); this.dn = 0; this.ds = 0;
    this.win = new Float32Array(384); this.wi = 0; this.fresh = 0;
    this.voiced = 0; this.since = 1e9;
    this.i = 0; this.g = 0; this.env = 0; this.floor = 0.004;
    this.open = false; this.loud = 0; this.hold = 0; this.alive = true;
    this.port.onmessage = (e) => { if (e.data === 'stop') this.alive = false; else this.c = e.data; };
  }
  // İnsan sesi (ünlüler) düzenli tekrar eder (70-400 Hz); alkış, tuş, öksürük, mikrofona dokunma etmez
  periodicity() {
    const W = 384, N = 192, x = this.x || (this.x = new Float32Array(W));
    for (let k = 0; k < W; k++) x[k] = this.win[(this.wi + k) % W];
    let lo = 1e9, hi = 0;                                  // tuş vuruşu: enerji tek noktada toplanır, ses gibi sürmez
    for (let a = W - 192; a < W; a += 64) {
      let e = 0; for (let k = a; k < a + 64; k++) e += x[k] * x[k];
      lo = Math.min(lo, e); hi = Math.max(hi, e);
    }
    if (lo < hi * 0.08) return 0;
    let dipped = false, best = 0;
    for (let lag = 3; lag <= 114; lag++) {
      let xy = 0, xx = 0, yy = 0;
      for (let k = W - N; k < W; k++) { const p = x[k], q = x[k - lag]; xy += p * q; xx += p * p; yy += q * q; }
      const r = xy / (Math.sqrt(xx * yy) + 1e-12);
      if (r < 0.3) dipped = true;
      else if (dipped && lag >= 20 && r > best) best = r;
    }
    return best;
  }
  process(inputs, outputs) {
    const inp = inputs[0][0], out = outputs[0];
    const n = out[0].length, c = this.c, dt = (n / sampleRate) * 1000;
    let sum = 0;
    if (inp) for (let k = 0; k < n; k++) sum += inp[k] * inp[k];
    const rms = Math.sqrt(sum / n);
    this.env += (rms - this.env) * (rms > this.env ? 0.5 : 0.15);
    if (this.env < this.floor) this.floor += (this.env - this.floor) * 0.07;
    else if (!this.open) this.floor += (this.env - this.floor) * 0.001;
    this.floor = Math.min(this.floor, 0.06);
    let openTh = c.openTh, closeTh = c.closeTh;
    if (c.smart) {
      openTh = Math.max(openTh, this.floor * c.mult);
      closeTh = Math.max(closeTh, this.floor * c.mult * 0.65);
    }
    if (c.voice) {
      if (inp) for (let k = 0; k < n; k++) {
        this.ds += inp[k];
        if (++this.dn === this.dec) { this.win[this.wi] = this.ds / this.dec; this.wi = (this.wi + 1) % 384; this.ds = 0; this.dn = 0; this.fresh++; }
      }
      this.since += dt;
      if (this.fresh >= 80) {                                  // her 10 ms'de bir bak
        this.fresh = 0;
        this.voiced = this.env > openTh * 0.5 && this.periodicity() > 0.45 ? this.voiced + 1 : 0;
        if (this.voiced >= 3) this.since = 0;                  // ~30 ms süren titreşim = konuşma
      }
    }
    // Konuşma modu: açılmak için insan sesi gerekir; 250 ms boyunca duyulmazsa gürültü sürse de kapanır
    const speech = !c.voice || this.since < (this.open ? 250 : 15);
    if (!speech) { this.loud = 0; this.open = false; }
    else if (this.open ? this.env > closeTh : (c.voice ? this.env > openTh * 0.5 : rms > openTh)) {
      this.loud += dt;
      if (this.open || c.voice || this.loud >= c.minMs) { this.open = true; this.hold = c.hold; }
    } else {
      this.loud = 0;
      if (this.open && (this.hold -= dt) <= 0) this.open = false;
    }
    const target = c.off || this.open ? 1 : c.closed;
    const step = 1 - Math.exp(-1 / (sampleRate * (target > this.g ? 0.004 : 0.05)));
    for (let k = 0; k < n; k++) {
      const delayed = this.buf[this.i];
      this.buf[this.i] = inp ? inp[k] : 0;
      this.i = (this.i + 1) % this.buf.length;
      this.g += (target - this.g) * step;
      for (const ch of out) ch[k] = delayed * this.g;
    }
    return this.alive;
  }
}
registerProcessor('yanki-gate', YankiGate);
`;
let gateModule = null, gateReady = false;
function loadGate(ctx) {
  if (!gateModule) {
    gateModule = (async () => {
      const url = URL.createObjectURL(new Blob([GATE_CODE], { type: 'application/javascript' }));
      try { await ctx.audioWorklet.addModule(url); gateReady = true; }
      catch (err) { console.warn('[yanki] gürültü kapısı yedek yönteme geçti', err); }
      finally { URL.revokeObjectURL(url); }
    })();
  }
  return gateModule;
}
const gateConfig = () => ({
  off: lvl() === 0, openTh: gateOpen(), closeTh: gateClose(), hold: gateHold(), mult: floorMult(),
  voice: settings.voiceOnly !== false,
  closed: settings.voiceOnly !== false ? 0 : closedGain(), smart: settings.smartGate !== false, minMs: lerp(8, 28, lvl()),
});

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
  // Sınırlayıcı: ani yüksek sesler patlama / cızırtı yapmasın
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -6; limit.knee.value = 3; limit.ratio.value = 12; limit.attack.value = 0.003; limit.release.value = 0.15;
  let node = null;
  if (gateReady) {
    try {
      node = new AudioWorkletNode(ctx, 'yanki-gate', { outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' });
      node.port.postMessage(gateConfig());
    } catch { node = null; }
  }
  if (node) { lp.connect(node); node.connect(limit); gate.disconnect(); }
  else { lp.connect(gate); gate.connect(limit); }
  limit.connect(dest);
  gate.gain.value = lvl() === 0 ? 1 : 0;

  const buf = new Float32Array(meter.fftSize);
  let open = lvl() === 0, lastLoud = 0, floor = 0.004;
  const timer = node ? null : setInterval(() => {          // yalnızca yedek yöntem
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
    if (node) node.port.postMessage(gateConfig());
    pre.gain.setTargetAtTime(Number(settings.micGain ?? 100) / 100, ctx.currentTime, 0.01);
    if (lvl() === 0) gate.gain.setTargetAtTime(1, ctx.currentTime, 0.01);
  };
  out._cleanup = () => {
    clearInterval(timer);
    if (node) { node.port.postMessage('stop'); node.disconnect(); }
    limit.disconnect();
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
    `minptime=20;useinbandfec=1;usedtx=0;stereo=${+stereo};sprop-stereo=${+stereo};` +
    `maxaveragebitrate=${bitrate};maxplaybackrate=48000;cbr=0`;
  // Her ses bölümü (mikrofon + ekran sesi) için ayrı ayrı uygula
  sdp = sdp.replace(/a=ptime:\d+\r\n/g, '').replace(/a=maxptime:\d+\r\n/g, '');
  const re = new RegExp(`a=fmtp:${pt} [^\\r\\n]*`, 'g');
  if (re.test(sdp)) sdp = sdp.replace(re, `a=fmtp:${pt} ${params}`);
  else sdp = sdp.replace(new RegExp(`a=rtpmap:${pt} opus/48000/2`, 'g'), (x) => `${x}\r\na=fmtp:${pt} ${params}`);
  // 20 ms'lik paketler: yarı yarıya az paket, zayıf hatta daha az kesilme
  return sdp.replace(new RegExp(`a=rtpmap:${pt} opus/48000/2`, 'g'), (x) => `${x}\r\na=ptime:20\r\na=maxptime:40`);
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
      if (watching.has(id)) {                                    // yeniden bağlanınca izlemeye devam
        signal(id, 'watch', { on: true });
        signal(id, 'quality', { q: viewQuality.get(id) || 0 });
      }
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
        p.rttMin = p.rttMin == null ? rawRtt : Math.min(rawRtt, p.rttMin + 0.25);   // taban gecikme
        p.rttEma = p.rttEma == null ? rawRtt : p.rttEma * 0.6 + rawRtt * 0.4;      // zıplamayı yumuşat
        p.rtt = Math.round(p.rttEma);
        const lc = locals.get(pair.localCandidateId);
        p.relay = !!(lc && lc.candidateType === 'relay');
      }
      if (screenStream && p.watching && p.vloss != null) {
        const sc = p.brScale || 1;
        let ns = sc;
        const bloat = p.rttMin != null && pair && pair.currentRoundTripTime * 1000 > p.rttMin + 45;   // yükleme hattı doldu: ping şişiyor
        if (p.vloss > 0.02 || bloat || (p.rtt != null && p.rtt > 200)) { if (Date.now() - (p.lastCut || 0) >= 2000) { ns = Math.max(0.2, sc * 0.75); p.lastCut = Date.now(); } p.calm = 0; }
        else if (p.vloss < 0.005 && (p.calm = (p.calm || 0) + 1) >= 8) { ns = Math.min(1, sc * 1.08); p.calm = 0; }
        if (Math.abs(ns - sc) > 0.01) { p.brScale = ns; applyVideoParams(p); }
      }
      paintPing(id, p);
    } catch { /* yoksay */ }
  }
  paintOwnPing();
  paintShareStats();
}

/* Kendi ms'im: bağlı olduğum kişilerle gecikmenin ortalaması */
let serverRtt = null, serverRttAt = 0;
async function measureServer() {
  if (Date.now() - serverRttAt < 5000) return;               // 5 sn'de bir ölç
  serverRttAt = Date.now();
  const t0 = performance.now();
  try {
    await fetch(`${String(SUPABASE_URL).replace(/\/$/, '')}/auth/v1/health`, { mode: 'no-cors', cache: 'no-store' });
    serverRtt = Math.round(performance.now() - t0);
  } catch { serverRtt = null; }
  if (current) paintOwnPing();
}
function paintOwnPing() {
  if (settings.msInName !== true) return;
  const list = [...peers.values()].filter((p) => p.state === 'connected' && p.rtt != null);
  const rtt = list.length ? Math.round(list.reduce((t, p) => t + p.rtt, 0) / list.length) : null;
  const alone = participants.size <= 1;
  if (alone) measureServer();
  const n = document.querySelector(`[data-ping="${CSS.escape(me.tab)}"]`);
  if (!n) return;
  const value = alone ? serverRtt : rtt;
  if (value == null) { n.textContent = ''; return; }
  n.textContent = ` · ${value} ms${alone ? ' (sunucu)' : ''}`;
  n.dataset.q = value <= 60 ? 'good' : value <= 130 ? 'mid' : 'bad';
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
    } else if (kind === 'quality') {
      // İzleyici yayın açıkken çözünürlük seçti: yalnızca ona giden görüntü değişir
      const peer = peers.get(from);
      const q = Number(data && data.q);
      if (peer) { peer.viewQ = [480, 720, 1080].includes(q) ? q : 0; applyVideoParams(peer); }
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
  if (call) return toast('Aramadayken odaya girilemez. Önce aramayı bitir.', true);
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
    statsTimer = setInterval(pollStats, 1000);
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
  const gone = current;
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
  // Grup araması için açılan geçici oda, herkes çıkınca silinir
  if (gone && /^Arama · /.test(gone.name) && gone.created_by === me.uid) {
    setTimeout(async () => {
      if ((lobbyUsers.get(gone.id) || []).length || (current && current.id === gone.id)) return;
      const { error } = await sb.from('rooms').delete().eq('id', gone.id);
      if (!error) { rooms = rooms.filter((r) => r.id !== gone.id); renderRooms(); }
    }, 4000);
  }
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
      tile.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ev.stopPropagation(); openUserMenu(id, { x: ev.clientX, y: ev.clientY }); });
      bindDrag(tile, m.uid, m.name, current.id);
      for (const part of [ring.querySelector('.avatar'), tile.querySelector('.tile-name')]) {
        if (!part) continue;
        part.style.cursor = 'pointer';
        part.addEventListener('click', (ev) => { ev.stopPropagation(); openUserMenu(id, { x: ev.clientX, y: ev.clientY }); });
      }
    }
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
    if (id === me.tab && settings.msInName === true) {
      const own = el('span', 'tile-ping name-ping');
      own.dataset.ping = id;
      tile.querySelector('.tile-name').append(own);
    }
    grid.append(tile);
    if (id === me.tab) paintOwnPing();
    const pe = peers.get(id);
    if (pe) paintPing(id, pe);
  }
  $('#roomMeta').textContent = `${participants.size}/${current.max_users} kişi`;
}

/* ---------- Kontrol çubuğu ---------- */
function applyAudioState() {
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
   Ekran paylaşımı: çözünürlük seçimi (480p · 720p · 1080p)
   Hangi ekranın/pencerenin/sekmenin paylaşılacağını tarayıcının kendi
   penceresi sorar (Tüm ekran · Pencere · Sekme).
   ============================================================ */
const shareDlg = $('#shareDlg');
const canShare = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
if (!canShare) $('#btnShare').hidden = true;

const isAdmin = () => !!(myProfile && myProfile.is_admin);
const shareAllowed = () => siteSettings.share_enabled !== false || isAdmin();
const maxRes = () => Number(siteSettings.max_share_res || 1080);
let shareRes = 1080;                                      // yayında seçilen çözünürlük (480 / 720 / 1080)
const resCap = (r) => Math.min(maxRes(), Number(r) || 1080);
const resW = (h) => Math.round((h * 16) / 9);
/* Çözünürlük seçeneklerini hazırla: yönetici tavanını aşanlar kapalı, kayıtlı seçim işaretli */
function prepResRadios(name) {
  const radios = [...document.querySelectorAll(`input[name="${name}"]`)];
  const saved = resCap(settings.shareRes);
  let pick = null;
  radios.forEach((r) => {
    r.disabled = Number(r.value) > maxRes();
    if (!r.disabled && Number(r.value) <= saved) pick = r;
  });
  if (!pick) pick = radios.find((r) => !r.disabled) || radios[0];
  if (pick) pick.checked = true;
}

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
  const capH = Math.min(resCap(shareRes), peer.viewQ || Infinity);   // yayıncının seçimi + bu izleyicinin isteği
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
  // 1080p'de çözünürlük korunur (hat yetmezse kare hızı düşer); 720p/480p'de akıcılık korunur
  p.degradationPreference = motion && capH < 1080 ? 'maintain-framerate' : 'maintain-resolution';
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

async function startShare(focus, withAudio, surface = 'monitor', to = null, res = 1080) {
  if (!current || !localStream) return;
  if (!shareAllowed()) return toast('Ekran paylaşımı şu an yönetici tarafından kapatıldı.', true);
  if (!can('share')) return toast('Ekran paylaşma yetkin yok.', true);
  const motion = focus !== 'detail';
  const fps = motion ? 60 : 30;
  const capH = resCap(res);
  let stream;
  const vid = {
    width: { ideal: resW(capH) }, height: { ideal: capH },
    frameRate: { ideal: fps, max: fps },
    cursor: 'always',                 // imleç görüntünün içinde gider (hareket akıcı görünür)
  };
  const aud = withAudio
    ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2, sampleRate: 48000, suppressLocalAudioPlayback: true, restrictOwnAudio: true }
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
  shareRes = capH; settings.shareRes = capH;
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
  if (on) signal(id, 'quality', { q: viewQuality.get(id) || 0 });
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
    const info = el('span', null, `${shareTo ? `Ekranını yalnızca ${whisperName(shareTo)} ile paylaşıyorsun` : 'Ekranını paylaşıyorsun'} · ${shareRes}p · ${settings.shareFocus === 'detail' ? 'netlik' : 'akıcılık'} · ${viewers} izleyici`);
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
      const ctl = el('div', 'share-ctrl');
      const pfs = el('button', 'icon-btn'); pfs.type = 'button'; pfs.title = 'Tam ekran'; pfs.setAttribute('aria-label', 'Tam ekran');
      pfs.innerHTML = svg('expand');
      pfs.onclick = () => { if (selfPreview.requestFullscreen) selfPreview.requestFullscreen().catch(() => {}); };
      ctl.append(hide, pfs);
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
    fs.onclick = () => {                         // kartı tam ekran yap: kalite ve ses ayarı da erişilebilir kalsın
      if (document.fullscreenElement) document.exitFullscreen();
      else if (card.requestFullscreen) card.requestFullscreen().catch(() => {});
      else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
    };
    const foc = el('button', 'btn btn-ghost btn-xs', id === focusId ? 'Küçült' : 'Büyüt'); foc.type = 'button';
    foc.onclick = () => { focusId = id === focusId ? null : id; renderShares(); };
    const stop = el('button', 'btn btn-ghost btn-xs', 'İzlemeyi bırak'); stop.type = 'button';
    stop.onclick = () => setWatching(id, false);
    const q = el('select', 'share-q');
    q.title = 'Yayın kalitesi';
    q.setAttribute('aria-label', `${m.name} yayın kalitesi`);
    for (const [val, text] of [[0, 'Kaynak'], [1080, '1080p'], [720, '720p'], [480, '480p']]) q.add(new Option(text, String(val)));
    q.value = String(viewQuality.get(id) || 0);
    q.onchange = () => { viewQuality.set(id, Number(q.value)); signal(id, 'quality', { q: Number(q.value) }); };
    const ctrl = el('div', 'share-ctrl'); ctrl.append(foc, stop, q, fs);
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
  prepResRadios('res');
  const sf = document.querySelector(`input[name="surface"][value="${settings.shareSurface || 'monitor'}"]`);
  if (sf) sf.checked = true;
  $('#shareDlg h2').textContent = pendingShareTo ? `Özel ekran paylaş · ${whisperName(pendingShareTo)}` : 'Ekran paylaş';
  shareDlg.showModal();
};
$('#shareForm').addEventListener('submit', () => {
  const focus = document.querySelector('input[name="focus"]:checked').value;
  const surface = document.querySelector('input[name="surface"]:checked').value;
  const res = Number(document.querySelector('input[name="res"]:checked').value);
  const to = pendingShareTo; pendingShareTo = null;
  startShare(focus, $('#shareAudio').checked, surface, to, res);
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

function promptBan(uid, name) {
  const reason = prompt(`${name} neden banlanıyor? (isteğe bağlı)`, '');
  if (reason === null) return;
  const hrs = prompt('Kaç saat? (boş bırak = süresiz ban)', '');
  if (hrs === null) return;
  const h = Number(String(hrs).replace(',', '.'));
  const until = hrs.trim() && h > 0 ? new Date(Date.now() + h * 3600e3).toISOString() : null;
  modAction(uid, 'ban', reason.trim(), until);
}
/* Sol liste: aynı odadaysan tam menü (hoparlör, ses seviyesi, özel arama/paylaşım…), değilse kısa menü */
function sideUserMenu(u, pt, btn) {
  if (current && u.tab && u.tab !== me.tab && participants.has(u.tab)) return openUserMenu(u.tab, pt, btn);
  openLobbyMenu(u, pt, btn);
}
/* Sol listedeki (başka odadaki ya da bu odadaki) kullanıcı için menü */
function openLobbyMenu(u, pt, btn, chat = false) {
  closeMenu();
  const menu = el('div', 'menu'); menu.id = 'memberMenu'; menu.setAttribute('role', 'menu');
  const add = (label, fn, danger) => {
    const b = el('button', 'menu-item' + (danger ? ' is-danger' : ''), label);
    b.type = 'button'; b.setAttribute('role', 'menuitem');
    b.onclick = (e) => { e.stopPropagation(); closeMenu(); fn(); };
    menu.append(b);
  };
  menu.append(el('div', 'menu-title', u.name));
  add('Özel mesaj gönder', () => openDm(u.uid, u.name));
  if (can('mute')) add('Mikrofonunu kapat (herkes için sustur)', () => modAction(u.uid, 'mute'));
  if (can('mute')) add('Mikrofon susturmasını kaldır', () => modAction(u.uid, 'unmute'));
  if (can('kick')) add('Odadan at', () => modAction(u.uid, 'kick'));
  if (can('ban')) add('Banla…', () => promptBan(u.uid, u.name), true);
  if (chat) {
    menu.append(el('div', 'menu-sep'));
    add('Sohbeti temizle (yalnızca bende)', () => clearChatView(false));
    if (can('delete_messages')) add('Sohbeti herkes için temizle…', clearChatAll, true);
  }
  document.body.append(menu);
  const r = pt ? { left: pt.x, bottom: pt.y } : btn.getBoundingClientRect();
  menu.style.top = Math.max(8, Math.min(r.bottom + (pt ? 0 : 6), window.innerHeight - menu.offsetHeight - 8)) + 'px';
  menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)) + 'px';
}

/* Sürükle-bırak: kullanıcıyı başka odaya taşı (move yetkisi gerekir) */
let dragUser = null;      // { uid, name, roomId }
const canMove = () => can('move');
function bindDrag(node, uid, name, roomId) {
  if (!canMove() || !uid || uid === me.uid) return;
  node.draggable = true;
  node.addEventListener('dragstart', (ev) => {
    dragUser = { uid, name, roomId };
    ev.dataTransfer.effectAllowed = 'move';
    try { ev.dataTransfer.setData('text/plain', name); } catch { /* yoksay */ }
    document.body.classList.add('is-dragging');
    closeMenu();
  });
  node.addEventListener('dragend', () => { dragUser = null; document.body.classList.remove('is-dragging'); if (renderPending) { renderPending = false; renderRooms(); } document.querySelectorAll('.drop-over').forEach((n) => n.classList.remove('drop-over')); });
}
function bindDrop(node, room) {
  const ok = () => dragUser && dragUser.roomId !== room.id;
  node.addEventListener('dragover', (ev) => { if (!ok()) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; node.classList.add('drop-over'); });
  node.addEventListener('dragleave', (ev) => { if (!node.contains(ev.relatedTarget)) node.classList.remove('drop-over'); });
  node.addEventListener('drop', (ev) => {
    ev.preventDefault(); node.classList.remove('drop-over');
    if (!ok()) return;
    const u = dragUser; dragUser = null;
    moveUser(u.uid, u.name, room);
  });
}
async function moveUser(uid, name, room) {
  const n = (lobbyUsers.get(room.id) || []).length;
  if (n >= room.max_users) return toast(`“${room.name}” odası dolu.`, true);
  const { error } = await sb.rpc('mod_action', { target: uid, act: 'move', room: room.id });
  if (error) {
    const m = error.message || '';
    return toast(/mod_action|function/.test(m) ? 'Taşıma için ban.sql dosyasını yeniden çalıştır.' : (m || 'Taşınamadı.'), true);
  }
  toast(`${name} “${room.name}” odasına taşındı.`);
}

async function modAction(target, act, reason, until) {
  const args = { target, act, room: current ? current.id : null, reason: reason || null };
  if (until) args.until_at = until;
  const { error } = await sb.rpc('mod_action', args);
  if (error) return toast(error.message || 'İşlem yapılamadı.', true);
  toast({ kick: 'Üye odadan çıkarıldı.', mute: 'Üyenin mikrofonu kapatıldı.', unmute: 'Susturma kaldırıldı.', ban: 'Üye banlandı.' }[act] || 'Tamam.');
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

/* ---------- Sağ tık menüsü: kullanıcı işlemleri + sohbet işlemleri ---------- */
function openUserMenu(id, pt, btn, chat = false) {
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
  menu.append(el('div', 'menu-title', id ? m.name : 'Sohbet'));

  if (id) {
    if (localMuted.has(id)) add('Hoparlörü aç (sesini tekrar duy)', () => setLocalMute(id, false));
    else add('Hoparlörü kapat (sesini yalnızca sen duymazsın)', () => setLocalMute(id, true));
    const row = el('label', 'menu-vol');
    row.append(el('span', null, 'Ses seviyesi'));
    const r = document.createElement('input');
    r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '0.05'; r.value = String(volumes.get(id) ?? 1);
    r.oninput = () => { volumes.set(id, Number(r.value)); const p = peers.get(id); if (p) p.audio.volume = peerVol(id); };
    row.append(r);
    row.onclick = (e) => e.stopPropagation();
    menu.append(row);
    sep();
    if (m.uid && m.uid !== me.uid) add('Özel mesaj gönder', () => openDm(m.uid, m.name));
    if (whisperWith === id) add('Özel aramayı bitir', () => endWhisper(true));
    else add('Özel arama (yalnızca ikiniz konuşursunuz)', () => askWhisper(id));
    if (screenStream && shareTo === id) add('Özel ekran paylaşımını durdur', () => stopShare(true));
    else if (can('share') && shareAllowed()) add('Özel ekran paylaş (yalnızca bu kişi görür)', () => startPrivateShare(id));
    const mod = m.uid && m.uid !== me.uid && !m.admin;
    if (mod && (can('kick') || can('mute') || can('ban'))) {
      sep();
      if (can('mute')) add('Mikrofonunu kapat (herkes için sustur)', () => modAction(m.uid, 'mute'));
      if (can('mute')) add('Mikrofon susturmasını kaldır', () => modAction(m.uid, 'unmute'));
      if (can('kick')) add('Odadan at', () => modAction(m.uid, 'kick'));
      if (can('ban')) add('Banla…', () => promptBan(m.uid, m.name), true);
    }
  }
  if (chat) {
    if (id) sep();
    add('Sohbeti temizle (yalnızca bende)', () => clearChatView(false));
    if (can('delete_messages')) add('Sohbeti herkes için temizle…', clearChatAll, true);
  }
  document.body.append(menu);
  const r = pt ? { left: pt.x, bottom: pt.y } : btn.getBoundingClientRect();
  menu.style.top = Math.max(8, Math.min(r.bottom + (pt ? 0 : 6), window.innerHeight - menu.offsetHeight - 8)) + 'px';
  menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)) + 'px';
}

/* Sohbet alanında sağ tık / ad ya da avatara tık: kişinin işlem menüsü (odadaki kartıyla aynı) */
function chatUserMenu(row, pt, btn) {
  let id = null;
  const uid = row && row.dataset.uid;
  if (uid) for (const [tab, pm] of participants) { if (pm.uid === uid && tab !== me.tab) { id = tab; break; } }
  if (!id && row && row.dataset.name) {      // uid eşleşmediyse ada göre bul (kullanıcı odada ama kimliği farklı gelmiş olabilir)
    for (const [tab, pm] of participants) { if (tab !== me.tab && pm.name === row.dataset.name && pm.uid !== me.uid) { id = tab; break; } }
  }
  if (id) return openUserMenu(id, pt, btn, true);                       // odadaysa tam menü (hoparlör, ses seviyesi…)
  if (uid && uid !== me.uid) return openLobbyMenu({ uid, name: row.dataset.name || 'Kullanıcı' }, pt, btn, true);   // odada değilse
  openUserMenu(null, pt, btn, true);
}
$('#msgs').addEventListener('contextmenu', (ev) => {
  ev.preventDefault(); ev.stopPropagation();
  chatUserMenu(ev.target.closest && ev.target.closest('.msg'), { x: ev.clientX, y: ev.clientY });
});
$('#msgs').addEventListener('click', (ev) => {
  const hit = ev.target.closest && ev.target.closest('.msg .avatar, .msg-head strong');
  if (!hit) return;
  ev.stopPropagation();
  chatUserMenu(hit.closest('.msg'), { x: ev.clientX, y: ev.clientY });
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
function lineEl(body) {
  const p = el('p', 'msg-line');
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
    lastMsg.body.append(lineEl(m.body));
    lastMsg.time = t;
  } else {
    const row = el('div', 'msg' + (m.user_id === me.uid ? ' is-me' : ''));
    row.dataset.uid = m.user_id; row.dataset.name = m.username;
    const body = el('div', 'msg-body');
    const head = el('div', 'msg-head');
    const time = el('time', '', t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
    time.dateTime = t.toISOString();
    head.append(el('strong', '', m.username), time);
    if (m.user_id !== me.uid) {
      const mb = el('button', 'icon-btn msg-menu'); mb.type = 'button';
      mb.title = 'Kullanıcı işlemleri'; mb.setAttribute('aria-label', `${m.username} için işlemler`);
      mb.innerHTML = svg('more');
      mb.onclick = (ev) => { ev.stopPropagation(); chatUserMenu(mb.closest('.msg'), null, mb); };
      head.append(mb);
    }
    body.append(head, lineEl(m.body));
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
  $('#setMsInName').checked = settings.msInName === true;
  $('#setVoiceOnly').checked = settings.voiceOnly !== false;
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
  settings.msInName = $('#setMsInName').checked;
  settings.voiceOnly = $('#setVoiceOnly').checked;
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
    renderGrid();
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

let rec = null;                    // süren kayıt / çalma
function stopRecTest() {
  const r = rec;
  rec = null;
  $('#micRecBtn').textContent = 'Sesimi test et (5 sn kaydet, dinle)';
  if (!r) return;
  clearTimeout(r.timer);
  try { if (r.mr && r.mr.state !== 'inactive') r.mr.stop(); } catch { /* yoksay */ }
  if (r.mic) stopMic(r.mic);
  if (r.player) { r.player.pause(); URL.revokeObjectURL(r.player.src); }
}
/* Penceredeki (henüz kaydedilmemiş) ayarlarla mikrofonu açar */
async function openTestMic() {
  const now = {
    mode: document.querySelector('input[name="mode"]:checked')?.value || settings.mode, micId: $('#setMic').value,
    echo: $('#setEcho').checked, noise: $('#setNoise').checked, agc: $('#setAgc').checked, ultra: $('#setUltra').checked,
    smartGate: $('#setSmart').checked, voiceOnly: $('#setVoiceOnly').checked,
    level: Number($('#setLevel').value), micGain: Number($('#setMicGain').value),
  };
  const saved = { ...settings };
  Object.assign(settings, now);
  try { return await getMic(); } finally { for (const k of Object.keys(now)) settings[k] = saved[k]; }
}
$('#micRecBtn').onclick = async () => {
  if (rec) return stopRecTest();
  const r = (rec = {});
  const btn = $('#micRecBtn');
  btn.textContent = 'Hazırlanıyor…';
  try {
    const mic = await openTestMic();
    if (rec !== r || !settingsDlg.open) { stopMic(mic); if (rec === r) stopRecTest(); return; }
    r.mic = mic;
    const chunks = [];
    r.mr = new MediaRecorder(mic);
    r.mr.ondataavailable = (e) => chunks.push(e.data);
    r.mr.onstop = () => {
      stopMic(r.mic); r.mic = null;
      if (rec !== r) return;
      r.player = new Audio(URL.createObjectURL(new Blob(chunks, { type: r.mr.mimeType })));
      if ($('#setSpk').value && r.player.setSinkId) r.player.setSinkId($('#setSpk').value).catch(() => {});
      r.player.onended = stopRecTest;
      btn.textContent = 'Kaydın çalınıyor… (durdurmak için bas)';
      r.player.play().catch(stopRecTest);
    };
    r.mr.start();
    btn.textContent = 'Kaydediliyor… konuş, klavyeye bas (5 sn)';
    r.timer = setTimeout(() => r.mr.stop(), 5000);
  } catch (err) {
    console.warn('[yanki] mikrofon testi', err);
    stopRecTest();
    toast('Mikrofon testi başlatılamadı. Mikrofon iznini kontrol et.', true);
  }
};
settingsDlg.addEventListener('close', stopRecTest);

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


/* ============================================================
   Mesajlar sekmesi · bildirimler · sesli aramalar (mesajlar.sql)
   - Özel mesajlar: dms tablosu + Realtime
   - Arama: calls tablosu (çalıyor/kabul/red) + call_signals (WebRTC SDP/ICE)
   ============================================================ */
const BASE_TITLE = document.title;
const userCache = new Map();          // uid -> kullanıcı adı
let onlineUids = new Set();           // lobiye bağlı (çevrimiçi) kullanıcılar
let sideTab = 'rooms';                // 'rooms' | 'dms'
const convs = new Map();              // uid -> { uid, body, kind, sender, at, unread }
const dmSeen = new Set();
let dmOpenUid = null;
let dmFeedCh = null, callFeedCh = null;
let call = null;                      // etkin / çalan arama

const fmtTime = (d) => {
  const t = new Date(d), n = new Date();
  return t.toDateString() === n.toDateString()
    ? t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
    : t.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' });
};
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const uname = (uid) => userCache.get(uid) || 'Kullanıcı';
async function ensureNames(uids) {
  const need = [...new Set(uids)].filter((u) => u && !userCache.has(u));
  if (!need.length) return;
  const { data } = await sb.from('public_profiles').select('id, username').in('id', need);
  for (const r of data || []) userCache.set(r.id, r.username || 'Misafir');
  for (const u of need) if (!userCache.has(u)) userCache.set(u, 'Kullanıcı');
}

/* ---------- Ses ve bildirim ---------- */
function blip(freqs = [880, 1175], gain = 0.12) {
  try {
    const ctx = audioCtx();
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.13;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.22);
    });
  } catch { /* yoksay */ }
}
let ringIv = null;
function stopRing() { clearInterval(ringIv); ringIv = null; }
function startRing(kind) {
  stopRing();
  const play = () => (kind === 'in' ? blip([880, 660, 880], 0.16) : blip([440], 0.1));
  play();
  ringIv = setInterval(play, kind === 'in' ? 1800 : 3000);
}
function osNotify(title, body, tag, onclick) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!document.hidden && document.hasFocus()) return;           // sekme açıkken uygulama içi bildirim yeter
  try {
    const n = new Notification(title, { body, tag, renotify: true });
    n.onclick = () => { window.focus(); n.close(); if (onclick) onclick(); };
  } catch { /* yoksay */ }
}
let askedNotif = false;
function askNotifOnce() {
  if (askedNotif || !('Notification' in window) || Notification.permission !== 'default') return;
  askedNotif = true;
  try { Notification.requestPermission(); } catch { /* yoksay */ }
}
document.addEventListener('pointerdown', () => { if (appUserId) askNotifOnce(); }, { once: false, capture: true });

function totalUnread() { let n = 0; convs.forEach((c) => (n += c.unread)); return n; }
function paintBadge() {
  const n = totalUnread();
  const b = $('#dmBadge');
  b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n);
  document.title = n ? `(${n}) ${BASE_TITLE}` : BASE_TITLE;
}

/* ---------- Başlat / durdur ---------- */
let msgInit = null;
function initMessaging() {
  if (dmFeedCh || callFeedCh) return Promise.resolve();   // kanallar zaten kurulu
  if (msgInit) return msgInit;                            // kurulum sürüyor: ikinci kez başlatma
  msgInit = doInitMessaging().finally(() => { msgInit = null; });
  return msgInit;
}
async function doInitMessaging() {
  const uid = me.uid;
  await loadConvs();
  if (!appUserId || !me || me.uid !== uid) return;        // beklerken çıkış yapıldı / hesap değişti
  // Eski oturumdan kalan aynı adlı kanal varsa temizle (aksi halde .on() abone olmuş kanala eklenmeye çalışılır)
  for (const ch of sb.getChannels()) if (ch.topic === 'realtime:dm-feed' || ch.topic === 'realtime:call-feed') sb.removeChannel(ch);
  dmFeedCh = sb.channel('dm-feed')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dms', filter: `receiver=eq.${me.uid}` }, (p) => onDmRow(p.new))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dms', filter: `sender=eq.${me.uid}` }, (p) => onDmRow(p.new))
    .subscribe();
  callFeedCh = sb.channel('call-feed')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'calls', filter: `callee=eq.${me.uid}` }, (p) => onCallRow(p.new, 'INSERT'))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `callee=eq.${me.uid}` }, (p) => onCallRow(p.new, 'UPDATE'))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `caller=eq.${me.uid}` }, (p) => onCallRow(p.new, 'UPDATE'))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `to_uid=eq.${me.uid}` }, (p) => onCallSignal(p.new))
    .subscribe();
  // Sayfa açılırken çalmakta olan bir arama varsa göster
  const since = new Date(Date.now() - 40000).toISOString();
  const { data } = await sb.from('calls').select('*').eq('callee', me.uid).eq('status', 'ringing').gt('created_at', since).order('created_at', { ascending: false }).limit(1);
  if (data && data[0]) onCallRow(data[0], 'INSERT');
}
function stopMessaging() {
  for (const ch of [dmFeedCh, callFeedCh]) if (ch) sb.removeChannel(ch);
  dmFeedCh = callFeedCh = null;
  if (call) endCall('ended', true);
  convs.clear(); dmSeen.clear(); dmOpenUid = null; onlineUids = new Set();
  memAll = []; memLoaded = false; memQuery = '';
  setSideTab('rooms');
  $('#dmThread').hidden = true; $('#dmEmpty').hidden = false;
  paintBadge();
}

/* ---------- Konuşma listesi ---------- */
async function loadConvs() {
  convs.clear();
  const { data, error } = await sb.from('dms').select('*')
    .or(`sender.eq.${me.uid},receiver.eq.${me.uid}`)
    .order('created_at', { ascending: false }).limit(400);
  if (error) { renderConvs(); return; }          // mesajlar.sql çalıştırılmadıysa sessizce boş kalır
  const rows = data || [];
  await ensureNames(rows.map((m) => (m.sender === me.uid ? m.receiver : m.sender)));
  for (const m of [...rows].reverse()) { dmSeen.add(m.id); bumpConv(m, false); }
  renderConvs(); paintBadge();
}
function bumpConv(m, countUnread) {
  const other = m.sender === me.uid ? m.receiver : m.sender;
  const c = convs.get(other) || { uid: other, body: '', kind: 'text', sender: m.sender, at: 0, unread: 0 };
  if (new Date(m.created_at) >= c.at) Object.assign(c, { body: m.body, kind: m.kind, sender: m.sender, at: new Date(m.created_at) });
  if (m.receiver === me.uid && !m.read_at && m.kind === 'text' && countUnread !== false) c.unread++;
  convs.set(other, c);
  return c;
}
function callText(m) {
  const mine = m.sender === me.uid, b = m.body;
  if (b.startsWith('ended:')) return `Sesli görüşme · ${mmss(Number(b.slice(6)) || 0)}`;
  if (b === 'missed' || b === 'canceled') return mine ? (b === 'canceled' ? 'Aramayı iptal ettin' : 'Aradın, cevap yok') : 'Cevapsız arama';
  if (b === 'declined') return mine ? 'Arama reddedildi' : 'Aramayı reddettin';
  if (b === 'busy') return mine ? 'Kişi meşgul' : 'Meşgulken gelen arama';
  return 'Sesli arama';
}
const isMissed = (m) => m.kind === 'call' && m.sender !== me.uid && (m.body === 'missed' || m.body === 'canceled');
const previewOf = (c) => {
  const m = { sender: c.sender, body: c.body, kind: c.kind };
  if (c.kind === 'invite') return c.sender === me.uid ? '🔊 Odaya davet ettin' : '🔊 Odaya davet';
  return c.kind === 'call' ? '📞 ' + callText(m) : (c.sender === me.uid ? 'Sen: ' : '') + c.body;
};
function convAvatar(uid, name) {
  const w = el('div', 'av-wrap');
  w.append(avatarEl(name));
  if (onlineUids.has(uid)) w.append(el('i', 'dot'));
  return w;
}
function renderConvs() {
  const list = $('#dmList');
  list.replaceChildren();
  const arr = [...convs.values()].sort((a, b) => b.at - a.at);
  if (!arr.length) { list.append(el('p', 'rooms-empty', 'Henüz konuşma yok. Üstteki + ile yeni mesaj başlat.')); return; }
  for (const c of arr) {
    const b = el('button', 'conv' + (dmOpenUid === c.uid ? ' is-active' : '') + (c.unread ? ' has-unread' : ''));
    b.type = 'button';
    const text = el('div', 'conv-text');
    const top = el('div', 'conv-top'); top.append(el('strong', null, uname(c.uid)), el('time', null, fmtTime(c.at)));
    text.append(top, el('span', 'conv-prev', previewOf(c)));
    b.append(convAvatar(c.uid, uname(c.uid)), text);
    if (c.unread) b.append(el('b', 'tab-badge', String(c.unread)));
    b.onclick = () => openDm(c.uid);
    list.append(b);
  }
}
function onPresenceChange() {
  if (sideTab === 'dms') renderConvs();
  if (dmOpenUid) paintDmHead();
  paintOnlineCount();
  if (sideTab === 'members') paintMembers();
  const idlg = document.getElementById('memInviteDlg');
  if (idlg && idlg.open) paintInviteList();
}

/* ---------- Sekme değiştirme ---------- */
function setSideTab(t) {
  sideTab = t;
  const dms = t === 'dms', mem = t === 'members', rm = t === 'rooms';
  $('#tabRooms').setAttribute('aria-selected', String(rm));
  $('#tabDms').setAttribute('aria-selected', String(dms));
  $('#tabMembers').setAttribute('aria-selected', String(mem));
  $('#roomsHead').hidden = !rm; $('#roomList').hidden = !rm;
  $('#dmHead').hidden = !dms; $('#dmList').hidden = !dms;
  $('#memSide').hidden = !mem;
  $('.stage').classList.toggle('view-dm', dms);
  $('.stage').classList.toggle('view-members', mem);
  if (dms) { renderConvs(); paintRoomPill(); if (dmOpenUid) markRead(dmOpenUid); }
  if (mem) paintMembers();
}
$('#tabMembers').onclick = () => setSideTab('members');
$('#tabRooms').onclick = () => setSideTab('rooms');
$('#tabDms').onclick = () => setSideTab('dms');
function paintRoomPill() {
  const p = $('#dmRoomPill');
  p.hidden = !current;
  if (current) p.textContent = `🔊 “${current.name}” odasında bağlısın · Odaya dön`;
}
$('#dmRoomPill').onclick = () => setSideTab('rooms');

/* ---------- Konuşma ekranı ---------- */
async function openDm(uid, name) {
  if (name) userCache.set(uid, name);
  await ensureNames([uid]);
  dmOpenUid = uid;
  setSideTab('dms');
  $('#dmEmpty').hidden = true; $('#dmThread').hidden = false;
  paintDmHead();
  const box = $('#dmMsgs');
  box.replaceChildren(el('p', 'msgs-empty', 'Mesajlar yükleniyor…'));
  const { data, error } = await sb.from('dms').select('*')
    .or(`and(sender.eq.${me.uid},receiver.eq.${uid}),and(sender.eq.${uid},receiver.eq.${me.uid})`)
    .order('created_at', { ascending: false }).limit(100);
  if (dmOpenUid !== uid) return;
  box.replaceChildren();
  if (error) { toast('Mesajlar yüklenemedi. mesajlar.sql dosyasını çalıştırdın mı?', true); return; }
  const rows = (data || []).reverse();
  rows.forEach((m) => { dmSeen.add(m.id); appendDmRow(m); });
  if (!rows.length) box.append(el('p', 'msgs-empty', 'Henüz mesaj yok. İlk mesajı sen yaz.'));
  box.scrollTop = box.scrollHeight;
  markRead(uid);
  $('#dmInput').focus();
}
function paintDmHead() {
  const uid = dmOpenUid; if (!uid) return;
  const name = uname(uid);
  $('#dmAvatar').replaceChildren(convAvatar(uid, name));
  $('#dmName').textContent = name;
  const on = onlineUids.has(uid);
  const st = $('#dmState'); st.textContent = on ? 'Çevrimiçi' : 'Çevrimdışı'; st.classList.toggle('is-on', on);
  $('#dmCall').disabled = !!call;
}
function appendDmRow(m) {
  const box = $('#dmMsgs');
  const empty = box.querySelector('.msgs-empty'); if (empty) empty.remove();
  const t = new Date(m.created_at);
  if (m.kind === 'call') {
    const line = el('div', 'dm-call-line' + (isMissed(m) ? ' is-missed' : ''));
    const ic = el('span'); ic.innerHTML = svg('phone');
    line.append(ic, el('span', null, `${callText(m)} · ${fmtTime(t)}`));
    box.append(line);
    return;
  }
  if (m.kind === 'invite') {
    const inv = parseInvite(m), mine = m.sender === me.uid;
    const line = el('div', 'dm-call-line dm-invite-line');
    const ic = el('span'); ic.innerHTML = svg('volume');
    line.append(ic, el('span', null, mine ? `Sesli odaya davet ettin · “${inv.name || 'Oda'}”` : `Sesli odaya çağırdı · “${inv.name || 'Oda'}”`));
    if (!mine) { const b = el('button', 'btn btn-primary btn-xs', 'Katıl'); b.type = 'button'; b.onclick = () => joinInvited(inv); line.append(b); }
    box.append(line);
    return;
  }
  const row = el('div', 'dm-msg' + (m.sender === me.uid ? ' is-me' : ''));
  row.append(el('div', 'dm-bubble', m.body), el('time', null, t.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })));
  box.append(row);
}
function markRead(uid) {
  const c = convs.get(uid);
  if (c && c.unread) { c.unread = 0; renderConvs(); paintBadge(); }
  sb.rpc('dm_mark_read', { other: uid }).then(() => {}, () => {});
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && sideTab === 'dms' && dmOpenUid) markRead(dmOpenUid); });

/* Yeni mesaj geldi / gönderildi */
async function onDmRow(m) {
  if (dmSeen.has(m.id)) return;
  dmSeen.add(m.id);
  const other = m.sender === me.uid ? m.receiver : m.sender;
  await ensureNames([other]);
  const viewing = sideTab === 'dms' && dmOpenUid === other && !document.hidden;
  if (m.receiver === me.uid && viewing) m.read_at = new Date().toISOString();
  bumpConv(m, true);
  if (dmOpenUid === other) {
    const box = $('#dmMsgs');
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    appendDmRow(m);
    if (near || m.sender === me.uid) box.scrollTop = box.scrollHeight;
  }
  if (m.receiver === me.uid && m.kind === 'invite') {
    const inv = parseInvite(m);
    if (inv.auto && call && call.peer === m.sender) {          // aramadaki kişi grup aramasına çevirdi → otomatik geç
      toast(`${uname(other)} aramayı grup aramasına çevirdi.`);
      (async () => { await endCall('ended', true); await joinInvited(inv); })();
      return;
    }
    showRoomInviteCard(uname(other), inv);
    blip([740, 988, 1175], 0.14);
    osNotify(`${uname(other)} seni sesli odaya çağırıyor`, inv.name || 'Oda', 'inv-' + other, () => joinInvited(inv));
    if (viewing) markRead(other);
  } else if (m.receiver === me.uid) {
    if (viewing) markRead(other);
    else if (m.kind === 'text') {
      const who = uname(other);
      toast(`💬 ${who}: ${m.body.length > 70 ? m.body.slice(0, 70) + '…' : m.body}`);
      blip();
      osNotify(`${who} mesaj gönderdi`, m.body, 'dm-' + other, () => openDm(other));
    } else if (isMissed(m)) {
      toast(`📞 ${uname(other)} seni aradı (cevapsız)`, true);
      osNotify('Cevapsız arama', `${uname(other)} seni aradı`, 'missed-' + other, () => openDm(other));
    }
  }
  renderConvs(); paintBadge();
}

$('#dmForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const inp = $('#dmInput'), body = inp.value.trim();
  if (!body || !dmOpenUid) return;
  inp.value = ''; inp.style.height = 'auto';
  const { data, error } = await sb.from('dms').insert({ receiver: dmOpenUid, body }).select().single();
  if (error) { inp.value = body; return toast('Mesaj gönderilemedi.', true); }
  onDmRow(data);
});
$('#dmInput').addEventListener('input', (e) => { const t = e.target; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 140) + 'px'; });
$('#dmInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#dmForm').requestSubmit(); }
});

/* ---------- Yeni mesaj penceresi ---------- */
const dmNewDlg = $('#dmNewDlg');
function openNewDm() { $('#dmSearch').value = ''; dmNewDlg.showModal(); paintResults(''); $('#dmSearch').focus(); }
$('#newDm').onclick = openNewDm;
$('#dmEmptyNew').onclick = openNewDm;
let searchTimer = null;
$('#dmSearch').addEventListener('input', (e) => { clearTimeout(searchTimer); searchTimer = setTimeout(() => paintResults(e.target.value.trim()), 220); });
async function paintResults(q) {
  const box = $('#dmResults');
  let rows = [];
  if (q) {
    const { data } = await sb.from('public_profiles').select('id, username').ilike('username', `%${q.replace(/[%_]/g, '')}%`).neq('id', me.uid).limit(20);
    rows = data || [];
    box.replaceChildren();
    if (!rows.length) box.append(el('p', 'hint', 'Kullanıcı bulunamadı.'));
  } else {
    const ids = [...onlineUids].filter((u) => u !== me.uid);
    await ensureNames(ids);
    rows = ids.map((id) => ({ id, username: uname(id) }));
    box.replaceChildren(el('h4', null, 'Şu an çevrimiçi'));
    if (!rows.length) box.append(el('p', 'hint', 'Şu an çevrimiçi kimse yok. Yukarıdan ad yazarak arayabilirsin.'));
  }
  for (const r of rows) {
    userCache.set(r.id, r.username || 'Misafir');
    const b = el('button', 'conv'); b.type = 'button';
    const text = el('div', 'conv-text'); text.append(el('strong', null, r.username || 'Misafir'), el('span', 'conv-prev', onlineUids.has(r.id) ? 'Çevrimiçi' : 'Çevrimdışı'));
    b.append(convAvatar(r.id, r.username || 'Misafir'), text);
    b.onclick = () => { dmNewDlg.close(); openDm(r.id, r.username || 'Misafir'); };
    box.append(b);
  }
}

/* ============================================================
   Sesli arama
   ============================================================ */
const callAudio = new Audio(); callAudio.autoplay = true;
$('#audioSink').append(callAudio);

function paintCall() {
  const c = call;
  const ringing = !!c && c.phase === 'ringing';
  const live = !!c && !ringing;
  const winOn = live && c.winOpen !== false;
  $('#callScreen').hidden = !ringing;
  $('#callWin').hidden = !winOn;
  $('#callBar').hidden = !live || winOn;
  $('#dmCall').disabled = !!c;
  if (!c) return;
  if (ringing) {
    $('#callAvatar').replaceChildren(avatarEl(c.name, 'avatar'));
    $('#callTitle').textContent = c.name;
    $('#callSub').textContent = c.role === 'callee' ? 'seni sesli arıyor…' : (onlineUids.has(c.peer) ? 'Aranıyor…' : 'Aranıyor… (çevrimdışı görünüyor)');
    $('#callAccept').hidden = c.role !== 'callee';
    $('#callDecline').querySelector('em').textContent = c.role === 'callee' ? 'Reddet' : 'İptal';
    return;
  }
  const t = c.phase === 'live' ? mmss(Math.round((Date.now() - c.liveAt) / 1000)) : 'Bağlanıyor…';
  if (!c.avDone) {
    c.avDone = true;
    $('#callBarAvatar').replaceChildren(avatarEl(c.name, 'avatar'));
    $('#cwAvatar').replaceChildren(avatarEl(c.name, 'avatar'));
    $('#cwBig').replaceChildren(avatarEl(c.name, 'avatar'));
    $('#cwBigName').textContent = c.name;
    $('#cwMeBig').replaceChildren(avatarEl(me.name, 'avatar'));
    $('#cwMeName').textContent = `${me.name} (sen)`;
    $('#cwName').textContent = c.name;
    $('#callBarName').textContent = c.name;
  }
  $('#callBarTime').textContent = t;
  $('#cwTime').textContent = c.remoteShare ? `${t} · ${c.name} ekranını paylaşıyor` : t;
  for (const id of ['#callMute', '#cwMute']) {
    const mu = $(id);
    mu.classList.toggle('is-off', !!c.muted);
    mu.firstElementChild.innerHTML = svg(c.muted ? 'mic-off' : 'mic');
    mu.setAttribute('aria-label', c.muted ? 'Mikrofonu aç' : 'Mikrofonu kapat');
  }
  const sh = $('#cwShare');
  sh.classList.toggle('is-live', !!c.sharing);
  sh.firstElementChild.innerHTML = svg(c.sharing ? 'screen-off' : 'screen');
  sh.setAttribute('aria-label', c.sharing ? 'Paylaşımı durdur' : 'Ekran paylaş');
  sh.title = c.sharing ? 'Paylaşımı durdur' : 'Ekran paylaş';
  $('#cwVideo').hidden = !c.remoteShare;
  { const tg = $('#cwNameTag'); tg.hidden = !c.remoteShare; tg.textContent = `${c.name} · ekran`; }
  $('#cwTools').hidden = !(c.remoteShare || c.sharing);
  $('#cwEmpty').hidden = !!c.remoteShare;
  $('#cwHint').textContent = c.sharing
    ? `Ekranını ${c.name} ile paylaşıyorsun (${c.shareRes || 1080}p).`
    : 'Henüz ekran paylaşımı yok. Aşağıdaki düğmeyle ekranını bu kişiye gönderebilirsin.';
  const self = $('#cwSelf'), sv = $('#cwSelfVideo');
  self.hidden = !c.sharing;
  if (c.sharing && sv.srcObject !== c.shareStream) { sv.srcObject = c.shareStream; sv.play().catch(() => {}); }
}

/* Arama başlat */
async function startDmCall(uid) {
  if (call) return toast('Zaten bir aramadasın.', true);
  if (uid === me.uid) return;
  if (current) {
    if (!confirm('Aramaya başlamak için sesli odadan ayrılacaksın. Devam edilsin mi?')) return;
    await leaveRoom();
  }
  let mic;
  try { mic = await getMic(); } catch { return toast('Mikrofona erişilemedi. Tarayıcıda mikrofon iznini açıp tekrar dene.', true); }
  const { data, error } = await sb.from('calls').insert({ callee: uid }).select().single();
  if (error) { stopMic(mic); return toast('Arama başlatılamadı. mesajlar.sql dosyasını çalıştırdın mı?', true); }
  await ensureNames([uid]);
  call = { id: data.id, peer: uid, name: uname(uid), role: 'caller', phase: 'ringing', mic, pending: [], remoteSet: false };
  paintCall(); startRing('out');
  call.ringTimer = setTimeout(() => { if (call && call.id === data.id && call.phase === 'ringing') { toast(`${uname(uid)} cevap vermedi.`, true); endCall('missed'); } }, 40000);
}
const stopMic = (m) => { if (!m) return; if (m._cleanup) m._cleanup(); m.getTracks().forEach((t) => t.stop()); };
$('#dmCall').onclick = () => dmOpenUid && startDmCall(dmOpenUid);

/* Gelen arama */
async function onIncoming(row) {
  if (Date.now() - new Date(row.created_at).getTime() > 40000) return;       // eski arama
  if (call) { sb.from('calls').update({ status: 'busy', ended_at: new Date().toISOString() }).eq('id', row.id).then(() => {}, () => {}); return; }
  await ensureNames([row.caller]);
  call = { id: row.id, peer: row.caller, name: uname(row.caller), role: 'callee', phase: 'ringing', mic: null, pending: [], remoteSet: false };
  paintCall(); startRing('in');
  osNotify('Gelen arama', `${call.name} seni arıyor`, 'call-' + row.id, () => {});
  call.ringTimer = setTimeout(() => { if (call && call.id === row.id && call.phase === 'ringing') endCall('missed', true); }, 42000);
}
async function acceptCall() {
  const c = call;
  if (!c || c.role !== 'callee' || c.phase !== 'ringing') return;
  stopRing(); clearTimeout(c.ringTimer);
  if (current) await leaveRoom();
  try { c.mic = await getMic(); }
  catch { toast('Mikrofona erişilemedi; arama reddedildi.', true); return endCall('declined'); }
  if (call !== c) return stopMic(c.mic);
  c.phase = 'connecting'; paintCall();
  makePc(c);
  const { data, error } = await sb.from('calls').update({ status: 'accepted', answered_at: new Date().toISOString() }).eq('id', c.id).eq('status', 'ringing').select();
  if (error || !data || !data.length) { toast('Arama sona ermiş.', true); endCall('ended', true); }
}
$('#callAccept').onclick = acceptCall;
$('#callDecline').onclick = () => { if (!call) return; endCall(call.role === 'callee' ? 'declined' : 'canceled'); };
$('#callHang').onclick = () => endCall('ended');
function toggleCallMute() {
  if (!call || !call.mic) return;
  call.muted = !call.muted;
  call.mic.getAudioTracks().forEach((t) => (t.enabled = !call.muted));
  paintCall();
}
$('#callMute').onclick = toggleCallMute;
$('#cwMute').onclick = toggleCallMute;
$('#cwHang').onclick = () => endCall('ended');
$('#cwMin').onclick = () => { if (call) { call.winOpen = false; paintCall(); } };
$('#callOpen').onclick = () => { if (call) { call.winOpen = true; paintCall(); } };
$('#cwShare').onclick = () => { if (!call) return; if (call.sharing) stopCallShare(); else startCallShare(); };
$('#cwFull').onclick = () => { const v = $('#cwStage'); if (!document.fullscreenElement) v.classList.toggle('no-remote', !(call && call.remoteShare)); if (document.fullscreenElement) document.exitFullscreen(); else if (v.requestFullscreen) v.requestFullscreen().catch(() => {}); };
$('#cwVol').addEventListener('input', (e) => { $('#cwVideo').volume = Number(e.target.value) / 100; });
$('#cwStage').addEventListener('dblclick', () => $('#cwFull').click());

/* WebRTC */
function makePc(c) {
  const pc = new RTCPeerConnection({ iceServers: ICE_LIST, bundlePolicy: 'max-bundle', iceCandidatePoolSize: 2 });
  c.pc = pc;
  c.mic.getAudioTracks().forEach((t) => pc.addTrack(t, c.mic));
  pc.onicecandidate = (e) => { if (e.candidate) sendCallSignal(c, 'ice', e.candidate.toJSON()); };
  pc.ontrack = (e) => {
    const st = e.streams[0] || new MediaStream([e.track]);
    if (e.track.kind === 'audio' && !c.micRemote) {          // ilk ses = karşı tarafın mikrofonu
      c.micRemote = st;
      callAudio.srcObject = st;
      callAudio.volume = Number(settings.master ?? 100) / 100;
      if (settings.speakerId && callAudio.setSinkId) callAudio.setSinkId(settings.speakerId).catch(() => {});
      callAudio.play().catch(() => {});
      return;
    }
    if (e.track.kind === 'video') {                           // karşı tarafın ekran paylaşımı
      const v = $('#cwVideo');
      v.srcObject = st; v.volume = Number($('#cwVol').value) / 100; v.play().catch(() => {});
      const on = () => { if (call !== c) return; const first = !c.remoteShare; c.remoteShare = true; c.winOpen = true; if (first) { blip([740, 988], 0.1); toast(`${c.name} ekranını paylaşıyor.`); } paintCall(); };
      const off = () => { if (call !== c) return; c.remoteShare = false; paintCall(); };
      e.track.onunmute = on; e.track.onmute = off; e.track.onended = off; st.onremovetrack = off;
      if (!e.track.muted) on();
    }
  };
  // Görüşme sırasında ekran paylaşımı eklenince / kaldırılınca yeniden pazarlık (mükemmel pazarlık deseni)
  pc.onnegotiationneeded = async () => {
    if (!c.negReady) return;
    try {
      c.makingOffer = true;
      const o = await pc.createOffer();
      if (pc.signalingState !== 'stable') return;
      o.sdp = tuneSdp(o.sdp);
      await pc.setLocalDescription(o);
      sendCallSignal(c, 'offer', { sdp: o.sdp });
      boostCallShare(c);
    } catch (err) { console.warn('[yanki] yeniden pazarlık', err); }
    finally { c.makingOffer = false; }
  };
  pc.onconnectionstatechange = () => {
    if (call !== c) return;
    const st = pc.connectionState;
    if (st === 'connected') {
      clearTimeout(c.dcTimer);
      if (c.phase !== 'live') {
        c.phase = 'live'; c.liveAt = Date.now();
        c.timer = setInterval(paintCall, 1000);
        blip([660, 990], 0.1);
      }
      paintCall();
    } else if (st === 'disconnected') {
      clearTimeout(c.dcTimer);
      c.dcTimer = setTimeout(() => { if (call === c && pc.connectionState !== 'connected') { toast('Bağlantı koptu, arama bitti.', true); endCall('ended'); } }, 8000);
    } else if (st === 'failed') { toast('Bağlantı kurulamadı.', true); endCall('ended'); }
  };
  // Bağlantı hiç kurulamazsa bekleme
  c.dcTimer = setTimeout(() => { if (call === c && c.phase !== 'live') { toast('Bağlantı kurulamadı.', true); endCall('ended'); } }, 25000);
  return pc;
}
function sendCallSignal(c, kind, data) {
  sb.from('call_signals').insert({ call_id: c.id, to_uid: c.peer, kind, data }).then(() => {}, () => {});
}
async function flushCallIce(c) {
  c.remoteSet = true;
  for (const x of c.pending.splice(0)) { try { await c.pc.addIceCandidate(x); } catch { /* yoksay */ } }
}
async function beginCaller(c) {
  c.phase = 'connecting'; stopRing(); clearTimeout(c.ringTimer); paintCall();
  const pc = makePc(c);
  try {
    const offer = await pc.createOffer();
    offer.sdp = tuneOpus(offer.sdp);
    await pc.setLocalDescription(offer);
    sendCallSignal(c, 'offer', { sdp: offer.sdp });
  } catch (err) { console.warn('[yanki] arama teklifi', err); endCall('ended'); }
}
function onCallSignal(row) {
  const c = call;
  if (!c || c.id !== row.call_id) return;
  c.sigQ = (c.sigQ || Promise.resolve()).then(() => handleCallSignal(c, row)).catch(() => {});
}
async function handleCallSignal(c, row) {
  if (call !== c) return;
  const pc = c.pc;
  if (!pc && row.kind !== 'ice') return;
  try {
    if (row.kind === 'ice') {
      if (pc && c.remoteSet) await pc.addIceCandidate(row.data).catch(() => {});
      else c.pending.push(row.data);
      return;
    }
    const polite = c.role === 'callee';
    const collision = row.kind === 'offer' && (c.makingOffer || pc.signalingState !== 'stable');
    c.ignoreOffer = !polite && collision;
    if (c.ignoreOffer) return;
    if (row.kind === 'answer' && pc.signalingState !== 'have-local-offer') return;
    await pc.setRemoteDescription({ type: row.kind, sdp: tuneOpus(row.data.sdp) });
    await flushCallIce(c);
    if (row.kind === 'offer') {
      const ans = await pc.createAnswer();
      ans.sdp = tuneSdp(ans.sdp);
      await pc.setLocalDescription(ans);
      sendCallSignal(c, 'answer', { sdp: ans.sdp });
      boostCallShare(c);
    }
    c.negReady = true;
  } catch (err) { console.warn('[yanki] arama sinyali', row.kind, err); }
}

/* ---------- Görüşmede ekran paylaşımı ---------- */
const callShareDlg = $('#callShareDlg');
function startCallShare() {
  const c = call;
  if (!c || c.phase !== 'live' || !c.pc) return toast('Görüşme bağlanınca ekran paylaşabilirsin.', true);
  if (!shareAllowed()) return toast('Ekran paylaşımı şu an yönetici tarafından kapatıldı.', true);
  if (!can('share')) return toast('Ekran paylaşma yetkin yok.', true);
  $('#callShareAudio').checked = !!settings.shareAudio;
  prepResRadios('cres');
  callShareDlg.showModal();
}
$('#callShareForm').addEventListener('submit', () => {
  const surface = (new FormData($('#callShareForm')).get('csurface')) || 'monitor';
  const res = Number((new FormData($('#callShareForm')).get('cres')) || 1080);
  doCallShare(surface, $('#callShareAudio').checked, res);
});
async function doCallShare(surface, withAudio, res = 1080) {
  const c = call;
  if (!c || !c.pc) return;
  const capH = resCap(res);
  const vid = { width: { ideal: resW(capH) }, height: { ideal: capH }, frameRate: { ideal: 30, max: 60 }, cursor: 'always' };
  const aud = withAudio ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2, sampleRate: 48000, suppressLocalAudioPlayback: true, restrictOwnAudio: true } : false;
  let stream;
  const attempts = [
    { video: { ...vid, displaySurface: surface }, audio: aud, selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'include' },
    { video: vid, audio: aud },
    { video: true, audio: aud },
  ];
  for (const opts of attempts) {
    try { stream = await navigator.mediaDevices.getDisplayMedia(opts); break; }
    catch (err) { if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) return; }
  }
  if (!stream) return toast('Ekran paylaşımı başlatılamadı.', true);
  if (call !== c || !c.pc) { stream.getTracks().forEach((t) => t.stop()); return; }
  if (withAudio && !stream.getAudioTracks().length) toast('Ses paylaşılamadı. Seçim penceresinde “Sistem sesini / sekme sesini paylaş” kutusunu işaretle (Chrome, Edge).');
  stopCallShare();
  settings.shareSurface = surface; settings.shareAudio = !!withAudio; settings.shareRes = capH; saveSettings();
  c.shareStream = stream; c.shareRes = capH; c.sharing = true;
  const vt = stream.getVideoTracks()[0];
  try { vt.contentHint = 'motion'; } catch { /* yoksay */ }
  try { const at = stream.getAudioTracks()[0]; if (at) at.contentHint = 'music'; } catch { /* yoksay */ }
  vt.onended = () => { if (call === c && c.shareStream === stream) stopCallShare(); };
  c.shareSenders = stream.getTracks().map((t) => c.pc.addTrack(t, stream));
  paintCall();
}
function stopCallShare() {
  const c = call;
  if (!c || !c.shareStream) return;
  const st = c.shareStream;
  c.shareStream = null; c.sharing = false;
  st.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  if (c.pc && c.shareSenders) for (const s of c.shareSenders) { try { c.pc.removeTrack(s); } catch { /* yoksay */ } }
  c.shareSenders = null;
  $('#cwSelfVideo').srcObject = null;
  paintCall();
}
async function boostCallShare(c) {
  if (!c.pc) return;
  for (const s of c.pc.getSenders()) {
    if (!s.track || s.track.kind !== 'video') continue;
    try {
      const p = s.getParameters();
      if (!p.encodings || !p.encodings.length) p.encodings = [{}];
      const capH = c.shareRes || 1080;
      const srcH = (s.track.getSettings && s.track.getSettings().height) || capH;
      p.encodings[0].scaleResolutionDownBy = srcH > capH ? srcH / capH : 1;
      p.encodings[0].maxBitrate = capH <= 480 ? 1200000 : capH <= 720 ? 3000000 : 6000000;
      p.degradationPreference = capH < 1080 ? 'maintain-framerate' : 'maintain-resolution';
      await s.setParameters(p);
    } catch { /* yoksay */ }
  }
}

/* calls tablosundaki değişiklikler */
function onCallRow(row, ev) {
  if (ev === 'INSERT') { if (row.status === 'ringing') onIncoming(row); return; }
  const c = call;
  if (!c || c.id !== row.id) return;
  if (c.role === 'caller') {
    if (row.status === 'accepted' && c.phase === 'ringing') beginCaller(c);
    else if (row.status === 'declined' || row.status === 'busy') {
      toast(row.status === 'busy' ? `${c.name} şu an başka bir aramada.` : `${c.name} aramayı reddetti.`, true);
      endCall(row.status, true);
    } else if (row.status === 'ended') endCall('ended', true);
  } else if (row.status === 'canceled' || row.status === 'missed') {
    if (c.phase === 'ringing') endCall(row.status, true);
  } else if (row.status === 'ended') {
    toast(`${c.name} aramayı bitirdi.`);
    endCall('ended', true);
  }
}

/* Aramayı bitir. remote=true: karşı taraf bitirdi, durumu yazmaya gerek yok */
async function endCall(status, remote = false) {
  const c = call;
  if (!c) return;
  call = null;
  clearTimeout(c.ringTimer); clearTimeout(c.dcTimer); clearInterval(c.timer);
  stopRing();
  if (c.pc) { try { c.pc.close(); } catch { /* yoksay */ } }
  stopMic(c.mic);
  if (c.shareStream) c.shareStream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  callAudio.srcObject = null;
  $('#cwVideo').srcObject = null; $('#cwSelfVideo').srcObject = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  paintCall();
  if (dmOpenUid) paintDmHead();
  const dur = c.liveAt ? Math.round((Date.now() - c.liveAt) / 1000) : 0;
  if (!remote) {
    await sb.from('calls').update({ status, ended_at: new Date().toISOString() }).eq('id', c.id).in('status', ['ringing', 'accepted']);
  }
  if (c.role === 'caller') {
    // Kaydı arayan yazar: cevapsız / reddedildi / görüşme süresi
    let body = status === 'ended' ? (dur > 0 ? `ended:${dur}` : 'missed') : status;
    if (!['missed', 'canceled', 'declined', 'busy'].includes(body) && !body.startsWith('ended:')) body = 'missed';
    const { data } = await sb.from('dms').insert({ receiver: c.peer, body, kind: 'call' }).select().single();
    if (data) onDmRow(data);
    sb.from('call_signals').delete().eq('call_id', c.id).then(() => {}, () => {});
  }
}
window.addEventListener('beforeunload', () => {
  if (call && call.role === 'caller' && call.phase === 'ringing') {
    try { sb.from('calls').update({ status: 'canceled' }).eq('id', call.id); } catch { /* yoksay */ }
  }
});


/* ============================================================
   Üyeler: aktif / tüm üyeler · ara · mesaj at · sesliye ekle (uyeler.sql)
   ============================================================ */
var memAll = [], memLoaded = false, memFilter = 'online', memQuery = '';
const parseInvite = (m) => { try { return JSON.parse(m.body) || {}; } catch { return {}; } };
function paintOnlineCount() { const n = [...onlineUids].filter((u) => u !== me.uid).length; const b = document.getElementById('memOnlineCount'); if (b) b.textContent = String(n); }
async function loadMembers() {
  if (memLoaded) return;
  const { data, error } = await sb.from('public_profiles').select('id, username, banned').order('username', { ascending: true }).limit(500);
  if (error) { toast('Üyeler yüklenemedi.', true); return; }
  memAll = (data || []).filter((r) => r.id !== me.uid && !r.banned);
  memAll.forEach((r) => userCache.set(r.id, r.username || 'Misafir'));
  memLoaded = true;
}
async function memberList(filter, query) {
  let rows;
  if (filter === 'online') {
    const ids = [...onlineUids].filter((x) => x !== me.uid);
    await ensureNames(ids);
    rows = ids.map((id) => ({ id, username: uname(id) }));
  } else { await loadMembers(); rows = memAll.slice(); }
  const q = (query || '').toLocaleLowerCase('tr-TR');
  if (q) rows = rows.filter((r) => (r.username || '').toLocaleLowerCase('tr-TR').includes(q));
  rows.sort((a, b) => (onlineUids.has(b.id) - onlineUids.has(a.id)) || String(a.username).localeCompare(String(b.username), 'tr'));
  return rows;
}
function roomOfUid(uid) {
  for (const [rid, arr] of lobbyUsers) if (arr.some((u) => u.uid === uid)) return rooms.find((r) => r.id === rid) || null;
  return null;
}
async function inviteToRoom(uid, name) {
  if (!current) return toast('Önce bir sesli odaya gir, sonra üyeyi odaya ekleyebilirsin.', true);
  if (!onlineUids.has(uid)) return toast(`${name} şu an çevrimdışı.`, true);
  const body = JSON.stringify({ room: current.id, name: current.name });
  const { data, error } = await sb.from('dms').insert({ receiver: uid, body, kind: 'invite' }).select().single();
  if (error) return toast(/kind|check|violat/i.test(error.message || '') ? 'Davet için uyeler.sql dosyasını Supabase’de çalıştır.' : 'Davet gönderilemedi.', true);
  toast(`${name} sesli odaya davet edildi.`);
  onDmRow(data);
}
function memberRow(r, inviteOnly) {
  const name = r.username || 'Misafir', on = onlineUids.has(r.id), room = roomOfUid(r.id);
  const row = el('div', 'mem-row');
  const text = el('div', 'conv-text');
  text.append(el('strong', null, name), el('span', 'conv-prev', on ? (room ? `🔊 “${room.name}” odasında` : 'Çevrimiçi') : 'Çevrimdışı'));
  const acts = el('div', 'mem-acts');
  const mk = (icon, label, fn, disabled, title) => {
    const b = el('button', 'btn btn-ghost btn-xs mem-btn'); b.type = 'button';
    const ic = el('span'); ic.innerHTML = svg(icon);
    b.append(ic, el('span', null, label));
    b.disabled = !!disabled; if (title) b.title = title;
    b.onclick = fn; return b;
  };
  const inMine = !!(current && room && room.id === current.id);
  if (!inviteOnly) {
    acts.append(mk('phone', 'Ara', () => { userCache.set(r.id, name); startDmCall(r.id); }, false, 'Sesli ara'));
    acts.append(mk('chat', 'Mesaj', () => openDm(r.id, name), false, 'Mesaj gönder'));
  }
  acts.append(mk('userplus', inMine ? 'Odanda' : (inviteOnly ? 'Davet et' : 'Sesliye ekle'), async (ev) => {
    const b = ev.currentTarget; b.disabled = true;
    await inviteToRoom(r.id, name);
    if (inviteOnly) { b.querySelector('span:last-child').textContent = 'Davet gitti'; } else b.disabled = false;
  }, inMine || !on || !current, !current ? 'Önce bir sesli odaya gir' : (!on ? 'Üye çevrimdışı' : 'Bulunduğun sesli odaya davet et')));
  const w = el('div', 'av-wrap'); w.append(avatarEl(name)); if (on) w.append(el('i', 'dot'));
  row.append(w, text, acts);
  return row;
}
async function fillMembers(box, filter, query, inviteOnly) {
  const token = (box._tok = (box._tok || 0) + 1);
  const rows = await memberList(filter, query);
  if (box._tok !== token) return;
  box.replaceChildren();
  if (!rows.length) { box.append(el('p', 'hint', filter === 'online' ? 'Şu an çevrimiçi başka üye yok.' : 'Üye bulunamadı.')); return; }
  for (const r of rows) box.append(memberRow(r, inviteOnly));
}
function paintMembers() { paintOnlineCount(); return fillMembers($('#memList'), memFilter, memQuery, false); }
function paintInviteList() { return fillMembers($('#invList'), 'online', $('#invSearch').value.trim(), true); }
function setMemFilter(f) {
  memFilter = f;
  $('#memTabOnline').setAttribute('aria-selected', String(f === 'online'));
  $('#memTabAll').setAttribute('aria-selected', String(f === 'all'));
  paintMembers();
}
$('#memTabOnline').onclick = () => setMemFilter('online');
$('#memTabAll').onclick = () => setMemFilter('all');
let memTimer = null;
$('#memSearch').addEventListener('input', (e) => { clearTimeout(memTimer); memTimer = setTimeout(() => { memQuery = e.target.value.trim(); paintMembers(); }, 180); });
let invTimer = null;
$('#invSearch').addEventListener('input', () => { clearTimeout(invTimer); invTimer = setTimeout(paintInviteList, 180); });
$('#inviteMembers').onclick = () => {
  if (!current) return toast('Önce bir sesli odaya gir.', true);
  $('#invSearch').value = ''; document.getElementById('memInviteDlg').showModal(); paintInviteList();
};

/* Gelen sesli oda daveti */
function showRoomInviteCard(from, inv) {
  document.querySelectorAll('.room-invite-card').forEach((n) => n.remove());
  const card = el('div', 'room-invite-card');
  card.setAttribute('role', 'alert');
  card.append(el('strong', null, `${from} seni sesli odaya çağırıyor`), el('span', null, `“${inv.name || 'Oda'}”`));
  const act = el('div', 'ri-actions');
  const yes = el('button', 'btn btn-primary btn-xs', 'Katıl'); yes.type = 'button';
  const no = el('button', 'btn btn-ghost btn-xs', 'Yoksay'); no.type = 'button';
  yes.onclick = () => { card.remove(); joinInvited(inv); };
  no.onclick = () => card.remove();
  act.append(yes, no); card.append(act);
  document.body.append(card);
  setTimeout(() => card.remove(), 45000);
}
async function joinInvited(inv) {
  let r = rooms.find((x) => x.id === inv.room);
  if (!r) {
    const { data } = await sb.from('rooms').select('*').eq('id', inv.room).maybeSingle();
    if (data) { rooms.push(data); renderRooms(); r = data; }
  }
  if (!r) return toast('Bu oda artık yok.', true);
  if (current && current.id === r.id) return toast('Zaten bu odadasın.');
  setSideTab('rooms');
  joinRoom(r);
}


/* ============================================================
   Aramaya davet: (1) grup aramasına çevir (6 kişiye kadar)  (2) yalnızca oda daveti
   ============================================================ */
const callInviteDlg = document.getElementById('callInviteDlg');
let ciTimer = null;
function openCallInvite() {
  if (!call || call.phase !== 'live') return toast('Görüşme bağlanınca davet edebilirsin.', true);
  $('#ciSearch').value = '';
  const sel = $('#ciRoom'); sel.replaceChildren();
  for (const r of rooms) {
    if (/^Arama · /.test(r.name)) continue;
    const o = document.createElement('option');
    o.value = r.id; o.textContent = `${r.name} (${(lobbyUsers.get(r.id) || []).length}/${r.max_users})`;
    sel.append(o);
  }
  callInviteDlg.showModal();
  paintCallInvite();
}
async function paintCallInvite() {
  const box = $('#ciList');
  const token = (box._tok = (box._tok || 0) + 1);
  const rows = (await memberList('online', $('#ciSearch').value.trim())).filter((r) => !call || r.id !== call.peer);
  if (box._tok !== token) return;
  box.replaceChildren();
  if (!rows.length) { box.append(el('p', 'hint', 'Şu an çevrimiçi başka üye yok.')); return; }
  for (const r of rows) {
    const name = r.username || 'Misafir';
    const row = el('div', 'mem-row');
    const text = el('div', 'conv-text');
    text.append(el('strong', null, name), el('span', 'conv-prev', 'Çevrimiçi'));
    const acts = el('div', 'mem-acts');
    const add = el('button', 'btn btn-primary btn-xs mem-btn', 'Aramaya ekle'); add.type = 'button';
    add.onclick = () => addToCall(r.id, name, add);
    const inv = el('button', 'btn btn-ghost btn-xs mem-btn', 'Odaya davet'); inv.type = 'button';
    inv.disabled = !$('#ciRoom').options.length;
    inv.onclick = async () => {
      const room = rooms.find((x) => x.id === $('#ciRoom').value);
      if (!room) return;
      inv.disabled = true;
      const body = JSON.stringify({ room: room.id, name: room.name });
      const { data, error } = await sb.from('dms').insert({ receiver: r.id, body, kind: 'invite' }).select().single();
      if (error) { inv.disabled = false; return toast('Davet gönderilemedi.', true); }
      toast(`${name} “${room.name}” odasına davet edildi.`);
      inv.textContent = 'Davet gitti';
      onDmRow(data);
    };
    acts.append(add, inv);
    const w = el('div', 'av-wrap'); w.append(avatarEl(name)); w.append(el('i', 'dot'));
    row.append(w, text, acts);
    box.append(row);
  }
}
async function addToCall(uid, name, btn) {
  const c = call;
  if (!c || c.phase !== 'live') return;
  if (!onlineUids.has(uid)) return toast(`${name} şu an çevrimdışı.`, true);
  btn.disabled = true;
  const { data: room, error } = await sb.from('rooms').insert({ name: `Arama · ${me.name}`.slice(0, 40), max_users: 6 }).select().single();
  if (error || !room) { btn.disabled = false; return toast('Grup araması açılamadı: ' + ((error && error.message) || ''), true); }
  const mk = (to, auto) => ({ receiver: to, kind: 'invite', body: JSON.stringify({ room: room.id, name: room.name, ...(auto ? { auto: true } : {}) }) });
  const { data: sent, error: e2 } = await sb.from('dms').insert([mk(c.peer, true), mk(uid, false)]).select();
  if (e2) {
    btn.disabled = false;
    sb.from('rooms').delete().eq('id', room.id).then(() => {}, () => {});
    return toast('Davet gönderilemedi.', true);
  }
  if (!rooms.some((r) => r.id === room.id)) rooms.push(room);
  renderRooms();
  (sent || []).forEach((m) => onDmRow(m));
  callInviteDlg.close();
  toast(`${name} davet edildi. Arama 6 kişilik grup aramasına geçiyor…`);
  await endCall('ended');
  joinRoom(room);
}
$('#cwInvite').onclick = openCallInvite;
$('#ciSearch').addEventListener('input', () => { clearTimeout(ciTimer); ciTimer = setTimeout(paintCallInvite, 180); });
