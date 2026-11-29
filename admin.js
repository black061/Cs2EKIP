import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

const PERMS = [
  ['share', 'Ekran paylaşabilir'],
  ['kick', 'Üyeleri odadan atabilir'],
  ['mute', 'Üyeleri susturabilir'],
  ['ban', 'Üyeleri banlayabilir'],
  ['move', 'Üyeleri odalar arası taşıyabilir'],
  ['delete_messages', 'Mesaj silebilir'],
  ['manage_rooms', 'Oda silebilir'],
];

const ICON_LOGO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="9.8" opacity=".5"/></svg>';
document.querySelectorAll('[data-icon="logo"]').forEach((e) => (e.innerHTML = ICON_LOGO));

const GRADS = [['#FF8A5B', '#FF4F7B'], ['#FFC247', '#FF8A3D'], ['#5EE6C8', '#2BA7D9'], ['#B79CFF', '#8A7CFF'], ['#7DD3FC', '#6366F1'], ['#F9A8D4', '#C084FC']];
function avatar(name) {
  let h = 0;
  for (const ch of String(name || '?')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [a, b] = GRADS[h % GRADS.length];
  const d = el('div', 'avatar avatar-sm', (name || '?').trim().charAt(0).toLocaleUpperCase('tr-TR'));
  d.style.background = `linear-gradient(145deg, ${a}, ${b})`;
  return d;
}
function toast(msg, isError = false) {
  const t = el('div', 'toast' + (isError ? ' is-error' : ''), msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 4500);
}
const errMsg = (e) => (e && e.message) || 'İşlem başarısız.';
function msgBox(id, text) { const m = $(id); m.hidden = !text; m.textContent = text || ''; }

/* ---------- Kapı ---------- */
let me = null;
let roles = [];
let lobbyUsers = new Map();   // roomId -> [{tab, name}]
let lobbyCh = null;
let tab = 'members';

function show(which) {
  $('#loginForm').hidden = which !== 'login';
  $('#lockForm').hidden = which !== 'lock';
  $('#denied').hidden = which !== 'denied';
  $('#gate').hidden = which === 'panel';
  $('#panel').hidden = which !== 'panel';
}

async function boot() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return show('login');
  await afterLogin(data.session.user);
}
async function afterLogin(user) {
  me = user;
  const { data, error } = await sb.from('profiles').select('is_admin').eq('id', user.id).maybeSingle();
  if (error) { toast('Profil okunamadı. admin.sql dosyasını çalıştırdın mı?', true); return show('login'); }
  if (!data || !data.is_admin) return show('denied');
  show('lock');
  $('#aSecret').value = '';
  $('#aSecret').focus();
}

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  msgBox('#loginMsg', '');
  const { data, error } = await sb.auth.signInWithPassword({ email: $('#aEmail').value.trim(), password: $('#aPass').value });
  if (error) return msgBox('#loginMsg', 'E-posta veya şifre hatalı.');
  $('#aPass').value = '';
  afterLogin(data.user);
});
$('#lockForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  msgBox('#lockMsg', '');
  const btn = e.submitter; if (btn) btn.disabled = true;
  const { data, error } = await sb.rpc('admin_unlock', { pw: $('#aSecret').value });
  if (btn) btn.disabled = false;
  $('#aSecret').value = '';
  if (error) return msgBox('#lockMsg', 'Doğrulanamadı: ' + errMsg(error));
  if (!data) return msgBox('#lockMsg', 'Admin şifresi yanlış. (Şifreyi hiç belirlemediysen admin.sql başındaki talimatı uygula.)');
  openPanel();
});
async function logout() {
  try { await sb.rpc('admin_lock'); } catch { /* yoksay */ }
  if (lobbyCh) { sb.removeChannel(lobbyCh); lobbyCh = null; }
  await sb.auth.signOut();
  show('login');
}
$('#lockLogout').onclick = logout;
$('#deniedLogout').onclick = logout;
$('#relock').onclick = async () => {
  try { await sb.rpc('admin_lock'); } catch { /* yoksay */ }
  if (lobbyCh) { sb.removeChannel(lobbyCh); lobbyCh = null; }
  show('lock'); $('#aSecret').focus();
};

/* ---------- Panel ---------- */
async function openPanel() {
  show('panel');
  await loadRoles();
  startLive();
  go('members');
}
async function loadRoles() {
  const { data } = await sb.from('roles').select('*').order('position', { ascending: false });
  roles = data || [];
}
document.querySelectorAll('#tabs button').forEach((b) => (b.onclick = () => go(b.dataset.tab)));
function go(name) {
  tab = name;
  document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  ({ members: viewMembers, bans: viewBans, roles: viewRoles, rooms: viewRooms, messages: viewMessages, live: viewLive, settings: viewSettings })[name]();
}
const view = () => $('#view');

function startLive() {
  if (lobbyCh) return;
  lobbyCh = sb.channel('lobby', { config: { private: true } });
  lobbyCh.on('presence', { event: 'sync' }, () => {
    const map = new Map();
    for (const metas of Object.values(lobbyCh.presenceState())) {
      const m = metas[metas.length - 1];
      if (!m || !m.roomId) continue;
      if (!map.has(m.roomId)) map.set(m.roomId, []);
      map.get(m.roomId).push({ tab: m.tab, name: m.name });
    }
    lobbyUsers = map;
    if (tab === 'live') viewLive();
  });
  lobbyCh.subscribe();
}

/* ---------- Ban yardımcıları ---------- */
const isBanActive = (u) => !!u.banned && (!u.ban_until || new Date(u.ban_until) > new Date());
const fmtDate = (d) => new Date(d).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
function leftText(d) {
  const ms = new Date(d) - Date.now();
  if (ms <= 0) return 'bitti';
  const m = Math.ceil(ms / 60000);
  if (m < 60) return `${m} dk kaldı`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} sa ${m % 60} dk kaldı`;
  return `${Math.ceil(h / 24)} gün kaldı`;
}
const banText = (u) => (u.ban_until ? `Süreli · ${fmtDate(u.ban_until)} (${leftText(u.ban_until)})` : 'Süresiz');

/* Ban penceresi: sebep + süre (süresiz / hazır süreler / özel tarih). Sonuç: { reason, until } ya da null */
function askBan(name, current) {
  return new Promise((resolve) => {
    const dlg = el('dialog', 'dlg');
    const form = el('form', 'form'); form.method = 'dialog';
    form.append(el('h2', null, current ? 'Banı düzenle' : 'Banla'), el('p', 'hint', `${name} için sebep ve süre seç.`));
    const f1 = el('label', 'field'); const reason = document.createElement('input'); reason.type = 'text'; reason.maxLength = 200; reason.placeholder = 'İsteğe bağlı'; reason.value = (current && current.ban_reason) || '';
    f1.append(el('span', null, 'Sebep'), reason);
    const f2 = el('label', 'field'); const dur = document.createElement('select');
    [['perm', 'Süresiz'], ['1h', '1 saat'], ['6h', '6 saat'], ['1d', '1 gün'], ['3d', '3 gün'], ['7d', '7 gün'], ['30d', '30 gün'], ['custom', 'Özel tarih / saat…']]
      .forEach(([v, t]) => dur.append(new Option(t, v)));
    f2.append(el('span', null, 'Süre'), dur);
    const f3 = el('label', 'field'); const when = document.createElement('input'); when.type = 'datetime-local'; f3.append(el('span', null, 'Ban şu tarihte biter'), when); f3.hidden = true;
    dur.onchange = () => { f3.hidden = dur.value !== 'custom'; };
    const msg = el('p', 'form-msg'); msg.hidden = true;
    const acts = el('div', 'dlg-actions');
    const no = el('button', 'btn btn-ghost', 'Vazgeç'); no.type = 'button';
    const ok = el('button', 'btn btn-danger', current ? 'Kaydet' : 'Banla'); ok.type = 'submit';
    acts.append(no, ok);
    form.append(f1, f2, f3, msg, acts); dlg.append(form); document.body.append(dlg);
    let result = null;
    no.onclick = () => dlg.close();
    form.onsubmit = (e) => {
      e.preventDefault();
      let until = null;
      const M = { '1h': 3600e3, '6h': 6 * 3600e3, '1d': 86400e3, '3d': 3 * 86400e3, '7d': 7 * 86400e3, '30d': 30 * 86400e3 };
      if (dur.value === 'custom') {
        until = when.value ? new Date(when.value) : null;
        if (!until || isNaN(until) || until <= new Date()) { msg.textContent = 'Gelecekte bir tarih seç.'; msg.hidden = false; return; }
      } else if (dur.value !== 'perm') until = new Date(Date.now() + M[dur.value]);
      result = { reason: reason.value.trim() || null, until: until ? until.toISOString() : null };
      dlg.close();
    };
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    dlg.showModal(); reason.focus();
  });
}
async function doBan(u, current) {
  const r = await askBan(u.username || u.email || 'Üye', current);
  if (!r) return false;
  const { error } = await sb.rpc('mod_action', { target: u.id, act: 'ban', reason: r.reason, until_at: r.until });
  if (error) { toast(errMsg(error), true); return false; }
  toast(r.until ? 'Süreli ban uygulandı.' : 'Süresiz ban uygulandı.');
  return true;
}
async function doUnban(u) {
  if (!confirm(`${u.username || 'Üye'} için ban kaldırılsın mı?`)) return false;
  const { error } = await sb.rpc('mod_action', { target: u.id, act: 'unban' });
  if (error) { toast(errMsg(error), true); return false; }
  toast('Ban kaldırıldı.');
  return true;
}

/* ---------- Banlılar ---------- */
async function viewBans() {
  const v = view();
  v.replaceChildren(el('h2', null, 'Banlılar'), el('p', 'empty', 'Yükleniyor…'));
  const { data, error } = await sb.from('profiles')
    .select('id, username, email, is_admin, banned, ban_reason, ban_until, created_at')
    .eq('banned', true).order('ban_until', { ascending: true, nullsFirst: false });
  if (tab !== 'bans') return;
  if (error) return v.replaceChildren(el('h2', null, 'Banlılar'), el('p', 'empty', 'Okunamadı: ' + errMsg(error) + ' (ban.sql çalıştırıldı mı?)'));
  const rows = data.filter(isBanActive);
  const expired = data.length - rows.length;
  const list = el('div', 'table');
  const head = el('div', 'bar');
  head.append(el('h2', 'grow', 'Banlılar'), el('span', 'hint', `${rows.length} aktif ban${expired ? ` · ${expired} süresi dolmuş` : ''}`));
  v.replaceChildren(head, list);
  if (!rows.length) list.append(el('p', 'empty', 'Şu an banlı kimse yok.'));
  for (const u of rows) {
    const row = el('div', 'row');
    row.style.gridTemplateColumns = '1.3fr 1.6fr 1fr auto';
    const who = el('div', 'who'); const info = el('div');
    info.append(el('strong', null, u.username || '—'), el('span', 'sub', u.email || 'misafir'));
    who.append(avatar(u.username), info);
    const why = el('div'); why.append(el('strong', null, u.ban_reason || 'Sebep yazılmamış'), el('span', 'sub', banText(u)));
    const st = el('div'); const p = el('span', 'pill bad'); p.append(el('i'), u.ban_until ? 'Süreli' : 'Süresiz'); st.append(p);
    const acts = el('div', 'acts');
    const ed = el('button', 'btn btn-sm btn-ghost', 'Süreyi değiştir'); ed.type = 'button';
    ed.onclick = async () => { if (await doBan(u, u)) viewBans(); };
    const un = el('button', 'btn btn-sm btn-primary', 'Banı kaldır'); un.type = 'button';
    un.onclick = async () => { if (await doUnban(u)) viewBans(); };
    acts.append(ed, un);
    row.append(who, why, st, acts);
    list.append(row);
  }
}

/* ---------- Üyeler ---------- */
let memberFilter = '';
async function viewMembers() {
  const v = view();
  v.replaceChildren(el('h2', null, 'Üyeler'), el('p', 'empty', 'Yükleniyor…'));
  const { data, error } = await sb.from('profiles').select('id, username, email, is_admin, banned, ban_reason, ban_until, role_id, created_at').order('created_at', { ascending: false });
  if (tab !== 'members') return;
  if (error) { v.replaceChildren(el('h2', null, 'Üyeler'), el('p', 'empty', 'Üyeler okunamadı: ' + errMsg(error))); return; }

  const bar = el('div', 'bar');
  const search = el('input'); search.type = 'search'; search.placeholder = 'Ad veya e-posta ara'; search.className = 'grow'; search.value = memberFilter;
  bar.append(search, el('span', 'hint', `${data.length} üye`));
  const list = el('div', 'table');
  v.replaceChildren(el('h2', null, 'Üyeler'), bar, list);

  const paint = () => {
    memberFilter = search.value.trim().toLocaleLowerCase('tr-TR');
    list.replaceChildren();
    const rows = data.filter((u) => !memberFilter || `${u.username} ${u.email}`.toLocaleLowerCase('tr-TR').includes(memberFilter));
    if (!rows.length) list.append(el('p', 'empty', 'Eşleşen üye yok.'));
    for (const u of rows) list.append(memberRow(u, paint));
  };
  search.oninput = paint;
  paint();
}
function memberRow(u) {
  const row = el('div', 'row');
  const who = el('div', 'who');
  const info = el('div');
  info.append(el('strong', null, u.username || '—'), el('span', 'sub', u.email || ''));
  who.append(avatar(u.username), info);

  const mid = el('div');
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', `${u.username} rolü`);
  sel.append(new Option('Rol yok', ''));
  roles.forEach((r) => sel.append(new Option(r.name, r.id)));
  sel.value = u.role_id || '';
  sel.onchange = async () => {
    const { error } = await sb.rpc('set_member_role', { target: u.id, new_role: sel.value || null });
    if (error) { toast(errMsg(error), true); sel.value = u.role_id || ''; return; }
    u.role_id = sel.value || null;
    toast(`${u.username} için rol güncellendi.`);
  };
  mid.append(sel);

  const st = el('div');
  if (u.is_admin) { const p = el('span', 'pill adm'); p.append(el('i'), 'Admin'); st.append(p); }
  else if (isBanActive(u)) { const p = el('span', 'pill bad'); p.append(el('i'), u.ban_until ? 'Süreli ban' : 'Süresiz ban'); p.title = (u.ban_reason || '') + ' · ' + banText(u); st.append(p); }
  else { const p = el('span', 'pill ok'); p.append(el('i'), 'Aktif'); st.append(p); }

  const acts = el('div', 'acts');
  if (u.id !== me.id) {
    if (!u.is_admin) {
      const active = isBanActive(u);
      const ban = el('button', 'btn btn-sm ' + (active ? 'btn-ghost' : 'btn-danger'), active ? 'Banı kaldır' : 'Banla');
      ban.type = 'button';
      ban.onclick = async () => { if (await (active ? doUnban(u) : doBan(u))) viewMembers(); };
      acts.append(ban);
    }
    const adm = el('button', 'btn btn-sm btn-ghost', u.is_admin ? 'Adminliği al' : 'Admin yap');
    adm.type = 'button';
    adm.onclick = async () => {
      if (!confirm(u.is_admin ? `${u.username} adminlikten alınsın mı?` : `${u.username} TAM YETKİLİ admin olsun mu?`)) return;
      const { error } = await sb.from('profiles').update({ is_admin: !u.is_admin }).eq('id', u.id);
      if (error) return toast(errMsg(error), true);
      viewMembers();
    };
    acts.append(adm);
  } else acts.append(el('span', 'sub', 'Sen'));
  row.append(who, mid, st, acts);
  return row;
}

/* ---------- Roller ---------- */
function viewRoles() {
  const v = view();
  const head = el('div', 'bar');
  const add = el('button', 'btn btn-primary', 'Yeni rol'); add.type = 'button';
  head.append(el('h2', 'grow', 'Roller'), add);
  const list = el('div', 'table');
  v.replaceChildren(head, el('p', 'hint', 'Büyük "sıra" daha yetkili demek. Moderatörler kendi sırasına eşit veya yüksek rolü olanlara işlem yapamaz. Adminler her şeyi yapabilir.'), list);
  add.onclick = async () => {
    const name = prompt('Yeni rol adı:');
    if (!name || !name.trim()) return;
    const { error } = await sb.from('roles').insert({ name: name.trim(), perms: ['share'], position: 10 });
    if (error) return toast(errMsg(error), true);
    await loadRoles(); viewRoles();
  };
  for (const r of roles) list.append(roleCard(r));
}
function roleCard(r) {
  const c = el('div', 'card role-card');
  const top = el('div', 'role-top');
  const name = el('input'); name.type = 'text'; name.value = r.name; name.setAttribute('aria-label', 'Rol adı');
  const color = el('input'); color.type = 'color'; color.value = r.color || '#8A7CFF'; color.setAttribute('aria-label', 'Renk');
  const pos = el('input'); pos.type = 'number'; pos.value = r.position; pos.min = '0'; pos.max = '99'; pos.title = 'Sıra'; pos.setAttribute('aria-label', 'Sıra');
  top.append(name, color, pos);
  const perms = el('div', 'perms');
  const boxes = {};
  for (const [key, label] of PERMS) {
    const l = el('label'); const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = (r.perms || []).includes(key);
    boxes[key] = cb; l.append(cb, label); perms.append(l);
  }
  const acts = el('div', 'bar');
  const save = el('button', 'btn btn-primary btn-sm', 'Kaydet'); save.type = 'button';
  const del = el('button', 'btn btn-danger btn-sm', 'Sil'); del.type = 'button';
  acts.append(save, del);
  if (r.is_default) acts.append(el('span', 'hint', 'Varsayılan rol: yeni üyeler bunu alır.'));
  save.onclick = async () => {
    const { error } = await sb.from('roles').update({
      name: name.value.trim() || r.name, color: color.value, position: Number(pos.value) || 0,
      perms: PERMS.map((p) => p[0]).filter((k) => boxes[k].checked),
    }).eq('id', r.id);
    if (error) return toast(errMsg(error), true);
    toast('Rol kaydedildi.'); await loadRoles();
  };
  del.onclick = async () => {
    if (r.is_default) return toast('Varsayılan rol silinemez.', true);
    if (!confirm(`"${r.name}" rolü silinsin mi? Bu role sahip üyeler rolsüz kalır.`)) return;
    const { error } = await sb.from('roles').delete().eq('id', r.id);
    if (error) return toast(errMsg(error), true);
    await loadRoles(); viewRoles();
  };
  c.append(top, perms, acts);
  return c;
}

/* ---------- Odalar ---------- */
async function viewRooms() {
  const v = view();
  v.replaceChildren(el('h2', null, 'Odalar'), el('p', 'empty', 'Yükleniyor…'));
  const { data, error } = await sb.from('rooms').select('*').order('created_at', { ascending: false });
  if (tab !== 'rooms') return;
  if (error) return v.replaceChildren(el('h2', null, 'Odalar'), el('p', 'empty', errMsg(error)));
  const list = el('div', 'table');
  v.replaceChildren(el('h2', null, 'Odalar'), list);
  if (!data.length) list.append(el('p', 'empty', 'Oda yok.'));
  for (const r of data) {
    const row = el('div', 'row');
    row.style.gridTemplateColumns = '1.4fr 1fr auto';
    const n = el('div'); n.append(el('strong', null, r.name), el('span', 'sub', `En fazla ${r.max_users} kişi`));
    const users = (lobbyUsers.get(r.id) || []).length;
    const del = el('button', 'btn btn-sm btn-danger', 'Odayı sil'); del.type = 'button';
    del.onclick = async () => {
      if (!confirm(`"${r.name}" odası ve tüm mesajları silinsin mi?`)) return;
      const { error: e } = await sb.from('rooms').delete().eq('id', r.id);
      if (e) return toast(errMsg(e), true);
      viewRooms();
    };
    const acts = el('div', 'acts'); acts.append(del);
    row.append(n, el('span', 'sub', `${users} kişi şu an içeride`), acts);
    list.append(row);
  }
}

/* ---------- Mesajlar ---------- */
async function viewMessages() {
  const v = view();
  v.replaceChildren(el('h2', null, 'Son mesajlar'), el('p', 'empty', 'Yükleniyor…'));
  const [{ data: msgs, error }, { data: rms }] = await Promise.all([
    sb.from('messages').select('*').order('created_at', { ascending: false }).limit(100),
    sb.from('rooms').select('id, name'),
  ]);
  if (tab !== 'messages') return;
  if (error) return v.replaceChildren(el('h2', null, 'Son mesajlar'), el('p', 'empty', errMsg(error)));
  const names = new Map((rms || []).map((r) => [r.id, r.name]));
  const list = el('div', 'table');
  v.replaceChildren(el('h2', null, 'Son mesajlar'), list);
  if (!msgs.length) list.append(el('p', 'empty', 'Mesaj yok.'));
  for (const m of msgs) {
    const row = el('div', 'msg-row');
    const who = el('div'); who.append(el('strong', null, m.username), el('br'), el('small', null, `${names.get(m.room_id) || 'silinmiş oda'} · ${new Date(m.created_at).toLocaleString('tr-TR')}`));
    const del = el('button', 'btn btn-sm btn-danger', 'Sil'); del.type = 'button';
    del.onclick = async () => {
      const { error: e } = await sb.from('messages').delete().eq('id', m.id);
      if (e) return toast(errMsg(e), true);
      row.remove();
    };
    row.append(who, el('p', null, m.body), del);
    list.append(row);
  }
}

/* ---------- Canlı ---------- */
async function viewLive() {
  const v = view();
  const { data } = await sb.from('rooms').select('id, name, max_users').order('created_at');
  if (tab !== 'live') return;
  const wrap = el('div', 'table');
  v.replaceChildren(el('h2', null, 'Şu an odalarda kim var'), wrap);
  const rooms = (data || []).filter((r) => (lobbyUsers.get(r.id) || []).length);
  if (!rooms.length) wrap.append(el('p', 'empty', 'Şu an hiçbir odada kimse yok.'));
  for (const r of rooms) {
    const c = el('div', 'card live-room');
    c.append(el('strong', null, `${r.name} · ${(lobbyUsers.get(r.id) || []).length}/${r.max_users}`));
    const u = el('div', 'live-users');
    for (const p of lobbyUsers.get(r.id)) { const x = el('div', 'live-user'); x.append(avatar(p.name), el('span', null, p.name)); u.append(x); }
    c.append(u); wrap.append(c);
  }
}

/* ---------- Site ayarları ---------- */
async function viewSettings() {
  const v = view();
  v.replaceChildren(el('h2', null, 'Site ayarları'), el('p', 'empty', 'Yükleniyor…'));
  const { data, error } = await sb.from('site_settings').select('*');
  if (tab !== 'settings') return;
  if (error) return v.replaceChildren(el('h2', null, 'Site ayarları'), el('p', 'empty', errMsg(error)));
  const s = Object.fromEntries((data || []).map((r) => [r.key, r.value]));

  const box = el('div', 'card set-grid');
  const f1 = el('label', 'field'); const lv = el('b', null, String(s.noise_default ?? 80));
  const rng = document.createElement('input'); rng.type = 'range'; rng.min = '0'; rng.max = '100'; rng.step = '5'; rng.value = s.noise_default ?? 80;
  rng.oninput = () => (lv.textContent = rng.value);
  const sp = el('span', null, 'Varsayılan arka plan ses engelleme: '); sp.append(lv);
  f1.append(sp, rng, el('small', 'hint', 'Ayarını hiç değiştirmemiş üyeler bu seviyeyle başlar. Üyeler kendi ayarlarından değiştirebilir.'));

  const f2 = el('label', 'field'); f2.append(el('span', null, 'En yüksek ekran paylaşım çözünürlüğü'));
  const sel = document.createElement('select');
  [['480', '480p'], ['720', '720p HD'], ['1080', '1080p']].forEach(([a, b]) => sel.append(new Option(b, a)));
  sel.value = String(s.max_share_res ?? 1080); f2.append(sel);

  const f3 = el('label', 'checks'); const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = s.share_enabled !== false;
  const l3 = el('label'); l3.append(cb, ' Ekran paylaşımı açık (kapatırsan adminler hariç kimse paylaşamaz)'); f3.append(l3);

  const save = el('button', 'btn btn-primary', 'Kaydet'); save.type = 'button';
  save.onclick = async () => {
    const rows = [
      { key: 'noise_default', value: Number(rng.value) },
      { key: 'max_share_res', value: Number(sel.value) },
      { key: 'share_enabled', value: cb.checked },
    ];
    const { error: e } = await sb.from('site_settings').upsert(rows);
    if (e) return toast(errMsg(e), true);
    toast('Site ayarları kaydedildi.');
  };
  box.append(f1, f2, f3, save);

  const pw = el('form', 'card set-grid');
  pw.append(el('h2', null, 'Admin şifresini değiştir'));
  const o = el('label', 'field'); const oi = document.createElement('input'); oi.type = 'password'; oi.autocomplete = 'off'; o.append(el('span', null, 'Şu anki şifre'), oi);
  const n = el('label', 'field'); const ni = document.createElement('input'); ni.type = 'password'; ni.autocomplete = 'new-password'; ni.minLength = 8; n.append(el('span', null, 'Yeni şifre (en az 8 karakter)'), ni);
  const b = el('button', 'btn btn-primary', 'Şifreyi değiştir'); b.type = 'submit';
  pw.append(o, n, b);
  pw.onsubmit = async (e) => {
    e.preventDefault();
    const { data: ok, error: er } = await sb.rpc('admin_set_password', { old_pw: oi.value, new_pw: ni.value });
    if (er) return toast(errMsg(er), true);
    if (!ok) return toast('Şu anki şifre yanlış.', true);
    oi.value = ni.value = ''; toast('Admin şifresi değiştirildi.');
  };
  v.replaceChildren(el('h2', null, 'Site ayarları'), box, pw);
}

sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') show('login'); });
boot();
