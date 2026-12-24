// Alquida Landu — screens, controls and effects. Game rules live in engine.js.

import {
  createRoom, reduce, current, canKaboom, kaboomTokens, blastTargets, botAction, cleanName, moveVictims, playerByColor,
  BOX_EFFECTS, TIMERS, MAX_PLAYERS, square, isTurn, setArms, armsOf, ARMS, RING,
} from './engine.js';
import { CHARACTERS, CHAR_IDS, charForName, avatar } from './characters.js';
import { Board, TEAM, squareCenter } from './board.js';
import { LocalRoom, OnlineRoom, onlineReady, validCode } from './net.js';
import { sfx, fx, buzz, unlock, isMuted, setMuted, playMeme, MEMES } from './sound.js';
import { UNLOCKS } from './unlocks.js';
import { playFinisher, KABOOMS, setFinisherEnv } from './finishers.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const params = new URLSearchParams(location.search);
const SPEED = Math.max(1, Number(params.get('speed')) || 1); // tests play fast
const sleep = ms => new Promise(r => setTimeout(r, ms / SPEED));

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};

const S = {
  me: store.get('al_uid', null),
  mode: null,          // 'local' | 'online'
  room: null,
  state: null,         // newest state received
  shown: null,         // state currently on screen
  queue: [],
  pumping: false,
  aiming: false,
  sentSeq: -1,
  seenSeq: -1,
  seenAt: 0,
  idleAt: 0,
  gagAt: 0,
  online: new Set(),
  profileMode: null,   // 'create' | 'join'
  pickChar: null,
  seats: null,
};
if (!S.me) { S.me = 'u' + Math.random().toString(36).slice(2, 10); store.set('al_uid', S.me); }

// The board is real 3D (three.js) when the phone can do WebGL; otherwise, or with ?flat=1,
// or if three.js can't load, the flat SVG board. Both have the same interface.
function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; }
}
async function makeBoard() {
  if (params.get('flat') !== '1' && webglOK()) {
    try {
      const slow = new Promise((_, no) => setTimeout(() => no(new Error('three.js took too long')), 10000));
      const mod = await Promise.race([import('./board3d.js'), slow]);
      return new mod.Board3D($('#game'), { onTap: onTokenTap });
    } catch (e) {
      console.warn('3D board unavailable, using the flat one:', e);
      $('#game').classList.remove('webgl');
      $$('#game > canvas.scene3d').forEach(c => c.remove());
    }
  }
  return new Board($('#board'), { onTap: onTokenTap });
}
// The board loads in the background (three.js comes from a CDN): the menus work meanwhile, and
// anything that needs the board waits for it.
let board = null, is3D = false;
const boardReady = makeBoard().then(b => { board = b; is3D = !!b.giftShow; b.speed = SPEED; return b; });
async function needBoard() {
  if (board) return board;
  loading('Setting up the board…');
  try { return await boardReady; } finally { loading(null); }
}
setFinisherEnv({ sfx, fx, buzz, speed: SPEED });

// ---------------------------------------------------------------- helpers

function show(id) {
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === id));
  S.screen = id;
  document.body.dataset.screen = id;
}

function player(st, uid) { return (st && st.players.find(p => p.uid === uid)) || null; }
function nameOf(uid, st = S.shown || S.state) { const p = player(st, uid); return p ? esc(p.name) : '?'; }
function face(p, size) { return avatar(p.char, { bg: p.color ? TEAM[p.color] : undefined, size }); }

// Whose buttons are live on this phone? Online: only mine. Local: any human's turn.
function controls(st) {
  if (!st || (st.phase !== 'roll' && st.phase !== 'move')) return null;
  const cur = current(st);
  if (!cur || cur.bot) return null;
  if (S.mode === 'online' && cur.uid !== S.me) return null;
  return cur;
}

function toast(html, ms = 2300) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = html;
  box.appendChild(el);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 400);
}

function sayBubble(uid, text) {
  const p = player(S.state, uid);
  if (!p) return;
  const el = document.createElement('div');
  el.className = 'say';
  el.style.setProperty('--c', TEAM[p.color] || '#8A4FFF');
  el.innerHTML = `${face(p)}<div><b>${esc(p.name)}</b><span>${esc(text)}</span></div>`;
  const box = $('#says');
  box.appendChild(el);
  while (box.children.length > 2) box.firstElementChild.remove();
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3000);
}

let bannerTimer = 0;
async function banner(html, cls = '', ms = 1300) {
  const el = $('#banner');
  el.className = `banner on ${cls}`;
  el.innerHTML = html;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.className = 'banner'; }, ms / SPEED);
  await sleep(Math.min(ms, 900));
}

function info(html) {
  $('#info-body').innerHTML = html;
  openModal('modal-info');
}

function openModal(id) { $(`#${id}`).hidden = false; }
function closeModal(id) { $(`#${id}`).hidden = true; }

function loading(text) {
  $('#loading').hidden = !text;
  if (text) $('#loading-text').textContent = text;
}

// A character's perk (characters.js), as a small line for cards and lists. Everyone sees it, so it's no secret weapon.
function perkTag(id) {
  const k = (CHARACTERS[id] || {}).perk;
  return k ? `<em class="perk">${k.icon} ${k.text}</em>` : '';
}

function shareUrl(code) { return `${location.origin}${location.pathname}?room=${code}`; }

function setUrl(code) {
  const url = code ? `${location.pathname}?room=${code}${params.get('emulator') ? `&emulator=${params.get('emulator')}` : ''}` : location.pathname + (params.get('emulator') ? `?emulator=${params.get('emulator')}` : '');
  history.replaceState(null, '', url);
}

// Keep the screen awake during a game (supported on Android + iOS 16.4+).
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (S.screen === 'game') keepAwake(true); });

// ---------------------------------------------------------------- home

function renderParade() {
  $('#parade').innerHTML = CHAR_IDS.map((id, i) =>
    `<div class="parade-item" style="--i:${i}">${avatar(id)}<span>${CHARACTERS[id].name}</span></div>`).join('');
}

function refreshHome() {
  const saved = store.get('al_local', null);
  $('#btn-resume').hidden = !(saved && saved.phase !== 'over' && saved.phase !== 'lobby');
  $('#code-input').value = '';
}

function goHome() {
  if (S.room) S.room.close();
  Object.assign(S, { room: null, mode: null, state: null, shown: null, queue: [], aiming: false });
  $('#killshow').hidden = true; $('#unlock').hidden = true; // a show still playing doesn't cover the menu
  closeModal('modal-results');
  keepAwake(false);
  setUrl(null);
  refreshHome();
  show('home');
}

// ---------------------------------------------------------------- profile (online)

function openProfile(mode) {
  S.profileMode = mode;
  $('#profile-title').textContent = mode === 'create' ? 'Create a room' : `Join room ${S.room ? S.room.code : ''}`;
  $('#name-input').value = store.get('al_name', '');
  S.pickChar = store.get('al_char', null);
  renderProfile();
  show('profile');
}

function takenChars() {
  const st = S.profileMode === 'join' ? S.state : null;
  const out = {};
  if (st) for (const p of st.players) if (p.uid !== S.me) out[p.char] = p;
  return out;
}

function renderProfile() {
  const name = cleanName($('#name-input').value);
  const own = charForName(name);
  const taken = takenChars();
  const ownerHere = own && taken[own] && charForName(taken[own].name) === own && !taken[own].bot;
  let chosen = S.pickChar;
  if (own && !ownerHere) chosen = own;
  if (!chosen || (taken[chosen] && chosen !== own)) chosen = CHAR_IDS.find(id => !taken[id]);
  S.resolvedChar = chosen;
  $('#char-grid').innerHTML = CHAR_IDS.map(id => {
    const c = CHARACTERS[id];
    const t = taken[id];
    const lock = own && !ownerHere && id !== own;
    return `<button class="char-card ${id === chosen ? 'sel' : ''} ${t ? 'taken' : ''} ${lock ? 'locked' : ''}" data-char="${id}" style="--a:${c.accent}" ${t || lock ? 'disabled' : ''}>
      ${avatar(id)}<b>${c.name}</b><small>${t ? `taken by ${esc(t.name)}` : `${c.emoji} ${c.title}`}</small>${perkTag(id)}</button>`;
  }).join('');
  const hint = $('#char-hint');
  if (own && !ownerHere) hint.innerHTML = `${CHARACTERS[own].emoji} That's you! You're <b>${CHARACTERS[own].name}</b>.`;
  else if (own && ownerHere) hint.innerHTML = `🤔 ${esc(taken[own].name)} is already ${CHARACTERS[own].name}. Pick someone else!`;
  else hint.innerHTML = 'Type <b>Ajay</b>, <b>Nav</b>, <b>Chechu</b>, <b>Vanshika</b> or <b>Liu</b> to become that character, or pick one below.';
  hint.classList.toggle('yay', !!(own && !ownerHere));
  $('#btn-profile-go').disabled = !name;
}

let creating = false;
async function profileGo() {
  const name = cleanName($('#name-input').value);
  if (!name) return;
  store.set('al_name', name);
  store.set('al_char', S.resolvedChar);
  if (S.profileMode === 'create') {
    if (creating) return; // one room, however often Let's go! (or Enter) gets pressed
    creating = true;
    loading('Creating room…');
    try {
      const room = await withTimeout(OnlineRoom.create(S.me, name, S.resolvedChar));
      await boardReady; // the lobby is drawn through the board: keep the loader up until it's there
      setUrl(room.code);
      attachRoom(room, 'online');
    } catch (e) {
      info(explain(e, "Couldn't create a room"));
    }
    creating = false;
    loading(null);
  } else {
    loading('Joining…');
    const ok = await S.room.act({ type: 'join', uid: S.me, name, char: S.resolvedChar });
    loading(null);
    if (!ok) toast('😕 Could not join — the room may be full or already playing.');
  }
}

// ---------------------------------------------------------------- local setup

function seatDefaults() {
  const last = store.get('al_name', '');
  return [{ name: last || '', bot: false }, { name: '', bot: false }];
}

// Run the seats through the real rules so the screen shows who gets which face.
function previewLocal() {
  let st = createRoom('LOCAL');
  S.seats.forEach((seat, i) => {
    if (seat.bot) return;
    st = reduce(st, { type: 'join', uid: `p${i}`, name: cleanName(seat.name) || `Player ${i + 1}`, char: seat.char }) || st;
  });
  S.seats.forEach((seat, i) => {
    if (seat.bot) st = reduce(st, { type: 'bot', uid: st.host, botId: `p${i}` }) || st;
  });
  return st;
}

function renderLocal() {
  const st = previewLocal();
  $('#seats').innerHTML = S.seats.map((seat, i) => {
    const p = player(st, `p${i}`);
    const id = p ? p.char : 'nav';
    const locked = !seat.bot && charForName(seat.name) === id;
    return `<div class="seat" data-i="${i}">
      <button class="seat-face" data-cycle="${i}" ${locked || seat.bot ? 'disabled' : ''} aria-label="Change character">${avatar(id)}${locked ? '<i>🔒</i>' : ''}</button>
      <div class="seat-main">${seat.bot ? `<div class="seat-name bot">${esc(p ? p.name : 'Bot')}</div>` :
        `<input class="seat-name" data-name="${i}" maxlength="14" placeholder="Player ${i + 1} name" value="${esc(seat.name)}">`}${perkTag(p && p.char)}</div>
      ${S.seats.length > 2 ? `<button class="icon-btn small" data-remove="${i}" aria-label="Remove">✕</button>` : ''}
    </div>`;
  }).join('');
  $('#btn-add-human').disabled = $('#btn-add-bot').disabled = S.seats.length >= MAX_PLAYERS;
  $('#btn-local-start').disabled = !S.seats.some(s => !s.bot);
  renderSettings($('#local-settings'), S.localSettings, true, false, v => { Object.assign(S.localSettings, v); renderLocal(); });
}

let starting = false;
async function startLocal(saved) {
  if (starting) return; // already waiting for the board: one game, however often Start gets tapped
  starting = true;
  try { await needBoard(); } finally { starting = false; }
  let st = saved;
  if (!st) {
    st = previewLocal();
    st = reduce(st, { type: 'settings', uid: st.host, settings: { ...S.localSettings, timer: 0 } });
    st = reduce(st, { type: 'start', uid: st.host, at: Date.now() });
    store.set('al_name', cleanName(S.seats[0].name) || store.get('al_name', ''));
  }
  const room = new LocalRoom(st, s => store.set('al_local', s));
  store.set('al_local', st);
  attachRoom(room, 'local');
}

// ---------------------------------------------------------------- settings widget

function renderSettings(el, settings, editable, showTimer, onChange) {
  const opt = (key, val, label) => `<button class="seg ${settings[key] === val ? 'on' : ''}" data-k="${key}" data-v='${JSON.stringify(val)}' ${editable ? '' : 'disabled'}>${label}</button>`;
  el.innerHTML = `
    <div class="setting"><span>❓ Mystery boxes</span><div class="segs">${opt('boxes', true, 'On')}${opt('boxes', false, 'Off')}</div></div>
    <div class="setting"><span>🏁 Game ends</span><div class="segs">${opt('finish', 'first', 'First home wins')}${opt('finish', 'all', 'Play till the last')}</div></div>
    ${showTimer ? `<div class="setting"><span>⏱️ Turn timer</span><div class="segs">${TIMERS.map(t => opt('timer', t, t ? `${t}s` : 'Off')).join('')}</div></div>` : ''}`;
  el.onclick = e => {
    const b = e.target.closest('.seg');
    if (!b || b.disabled) return;
    onChange({ [b.dataset.k]: JSON.parse(b.dataset.v) });
  };
}

// ---------------------------------------------------------------- lobby

function renderLobby(st) {
  const code = st.code;
  const url = shareUrl(code);
  $('#lobby-code').textContent = code;
  $('#share-link').textContent = url.replace(/^https?:\/\//, '');
  $('#btn-whatsapp').href = `https://wa.me/?text=${encodeURIComponent(`💣 Join my Alquida Landu game! ${url}`)}`;
  const host = st.host === S.me;
  const slots = [];
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = st.players[i];
    if (!p) { slots.push('<div class="lp empty"><div class="lp-face">?</div><div><b>Waiting…</b><small>Share the link!</small></div></div>'); continue; }
    const online = p.bot || S.online.has(p.uid);
    const canPick = p.uid === S.me && !(charForName(p.name) === p.char);
    slots.push(`<div class="lp ${p.uid === S.me ? 'me' : ''}" style="--a:${CHARACTERS[p.char].accent}">
      <button class="lp-face" ${canPick ? 'data-repick' : 'disabled'} aria-label="Change character">${avatar(p.char)}</button>
      <div><b>${esc(p.name)}${p.uid === S.me ? ' (you)' : ''}</b><small>${CHARACTERS[p.char].emoji} ${CHARACTERS[p.char].title}${st.host === p.uid ? ' · 👑 host' : ''}</small>${perkTag(p.char)}</div>
      <span class="dot ${online ? 'on' : ''}"></span>
      ${host && p.bot ? `<button class="icon-btn small" data-kick="${esc(p.uid)}" aria-label="Remove bot">✕</button>` : ''}
    </div>`);
  }
  $('#lobby-players').innerHTML = slots.join('');
  $('#lobby-host-tools').hidden = !host || st.players.length >= MAX_PLAYERS;
  renderSettings($('#lobby-settings'), st.settings, host, true, v => S.room.act({ type: 'settings', uid: S.me, settings: v }));
  $('#btn-lobby-start').hidden = !host;
  $('#btn-lobby-start').disabled = st.players.length < 2;
  $('#btn-lobby-start').textContent = st.players.length < 2 ? 'Need at least 2 players' : `Start game (${st.players.length} players) 🎲`;
  $('#lobby-wait').hidden = host;
}

async function share() {
  const url = shareUrl(S.room.code);
  const data = { title: 'Alquida Landu 💣', text: `Join my Alquida Landu game! Room ${S.room.code}`, url };
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  copyLink();
}

async function copyLink() {
  const url = shareUrl(S.room.code);
  try { await navigator.clipboard.writeText(url); toast('📋 Link copied!'); } catch (e) { info(`<p>Copy this link:</p><p class="share-link">${esc(url)}</p>`); }
}

// ---------------------------------------------------------------- room plumbing

function attachRoom(room, mode) {
  if (S.room && S.room !== room) S.room.close();
  Object.assign(S, { room, mode, state: null, shown: null, queue: [], aiming: false, sentSeq: -1 });
  S.presenceReady = false;
  room.presence(list => { S.online = new Set(list); S.presenceReady = true; if (S.state) refreshPlayers(S.state); });
  room.onReaction(r => floatEmoji(r.e, r.u));
  room.subscribe(st => {
    S.state = st;
    if (st.seq !== S.seenSeq) { S.seenSeq = st.seq; S.seenAt = Date.now(); }
    S.queue.push(st);
    pump();
  });
}

function refreshPlayers(st) {
  if (S.screen === 'lobby' && st.phase === 'lobby') renderLobby(st);
  if (S.screen === 'game' && S.shown) renderChips(S.shown);
}

async function pump() {
  if (S.pumping) return;
  S.pumping = true;
  try {
    if (!board) await boardReady;
    while (S.queue.length) {
      const st = S.queue.shift();
      const fast = S.queue.length > 2 || document.hidden;
      await present(st, fast);
    }
  } finally {
    S.pumping = false;
    S.idleAt = Date.now();
  }
}

async function present(st, fast) {
  const room = S.room;
  const prev = S.shown;
  setArms(armsOf(st));
  board.useArms(ARMS);
  $('#game').classList.toggle('five', ARMS === 5);
  if (st.phase === 'lobby') {
    S.shown = st;
    closeModal('modal-results');
    const mine = player(st, S.me);
    if (S.mode === 'online' && !mine) {
      if (S.screen !== 'profile') openProfile('join');
      else renderProfile();
      return;
    }
    if (S.mode === 'local') return;
    show('lobby');
    renderLobby(st);
    return;
  }

  if (S.screen !== 'game') {
    show('game');
    keepAwake(true);
    if (S.mode === 'online' && !player(st, S.me)) toast('👀 Game in progress — you are watching');
  }
  board.setPlayers(st.players);
  const animate = !fast && prev && prev.phase !== 'lobby' && st.fx && st.fx.seq === prev.seq + 1;
  try {
    if (prev && prev.phase === 'lobby' && st.fx) await playFx(st, prev, true);
    else if (animate) { renderControls(st, true); await playFx(st, prev, false); }
  } catch (e) { recoverFx(e); } // a broken effect must never freeze the game: skip to the new state
  if (S.room !== room) { resetFx(); return; } // left the game mid-show: its board and results stay off the screen
  S.shown = st;
  board.layout(st);
  renderChips(st);
  renderControls(st);
  tension(st, prev);
  const landu = player(st, landuUid(st));
  for (const [k, el] of board.els) el.classList.toggle('landu', !!landu && k.startsWith(`${landu.color}:`));
  if (animate && landu && landuUid(prev) !== landu.uid) await throneFx(player(prev, landuUid(prev)), landu);
  if (S.room !== room) return;
  const turnChanged = !prev || prev.phase === 'lobby' || (current(prev) && current(prev).uid) !== (current(st) && current(st).uid);
  if (S.mode === 'online' && turnChanged && controls(st)) { sfx('turn'); buzz(60); }
  if (st.phase === 'over' && (!prev || prev.phase !== 'over')) showResults(st);
}

// ---------------------------------------------------------------- effects

function recoverFx(e) {
  console.error('An effect failed; showing the new state anyway:', e);
  resetFx();
}

// Put away whatever a show that didn't reach its end left behind.
function resetFx() {
  $('#game').classList.remove('wapsi', 'quake'); // 'quake' would keep the 3D camera shaking for good
  $('#countdown').className = 'countdown';
  document.querySelectorAll('.kb-sig').forEach(el => el.remove());
  endTension(null);
  try { if (board.recover) board.recover(); else board.camera(null); } catch (e2) { /* keep going */ }
}

async function playFx(st, prev, intro) {
  if (intro) { board.layout(st); renderChips(st); }
  const items = st.fx.items, room = S.room;
  let lastBox = null;
  for (let i = 0; i < items.length; i++) {
    if (S.room !== room) return; // left the game mid-show: skip what's left of it
    const f = items[i];
    switch (f.k) {
      case 'first':
        await banner(`🎲 <b>${nameOf(f.uid, st)}</b> goes first!`, '', 1500);
        sfx('turn');
        break;
      case 'dice':
        await rollDice(f.d, f.c);
        if (f.d === 6) { sfx('six'); if (Math.random() < 0.35) fx('whoa'); chipFx(f.c, 'spin', 900); }
        break;
      case 'move': {
        const kill = items[i + 1] && items[i + 1].k === 'kill' && items[i + 1].by === f.c && !f.fast;
        if (kill) endTension(null); // the heartbeat would fight the camera zoom
        const ch = (playerByColor(st, f.c) || {}).char;
        if (f.ride) rideSound(f.ride);
        await board.walk(f.c, f.t, f.from, f.to, { fast: f.fast, ride: f.ride, onStep: () => sfx('step', ch),
          onLand: () => { if (f.to - f.from >= 3 || Math.random() < 0.3) sfx('land', ch); }, // a sting on big moves, sometimes on small ones
          strike: kill && { onCut: i => { sfx('dhan', i); buzz(50); }, onZoom: () => sfx('slowmo'), onImpact: impactFrames,
            weapon: (CHARACTERS[(playerByColor(st, f.c) || {}).char] || {}).weapon } });
        break;
      }
      case 'kill': {
        if (lastBox && lastBox.e === 'sniper' && lastBox.c === f.by) { // the sniper's kill has its own show
          await sniperFx(lastBox, f, st);
          lastBox = null;
          await unlockFx(playerByColor(st, f.by), 1);
          break;
        }
        const victims = [f]; // a stack of enemies dies in one show
        while (items[i + 1] && items[i + 1].k === 'kill') victims.push(items[++i]);
        await killShow(victims, st);
        await unlockFx(playerByColor(st, f.by), victims.length);
        break;
      }
      case 'shielded':
        toast('🛡️ Shield blocked the attack!');
        break;
      case 'box':
        lastBox = f;
        await giftFx(f, st);
        break;
      case 'magnet':
        toast(`🧲 Chumbak! ${nameOf(f.uid, st)} pulled ${nameOf(f.victim, st)} back 4`);
        break;
      case 'steal':
        sfx('steal');
        toast(`🥷 ${nameOf(f.uid, st)} stole a 💣 from ${nameOf(f.from, st)}!`);
        if (is3D) await board.stealShow((player(st, f.from) || {}).color, (player(st, f.uid) || {}).color);
        break;
      case 'crown':
        sfx('crown');
        toast(`👑 Badshah! Every ${nameOf(f.uid, st)} token on the board is shielded`);
        if (is3D) await board.crownShow(f.c);
        break;
      case 'prank':
        sfx('honk'); fx('huh');
        toast(`🤡 Prank box! Nothing inside for ${nameOf(f.uid, st)}`);
        if (is3D && lastBox) await board.prankShow(lastBox.c, lastBox.t);
        break;
      case 'hellfire':
        await hellfireFx(f, st);
        break;
      case 'wapsi':
        await wapsiFx(f, st);
        break;
      case 'swap':
        sfx('pop');
        await Promise.all([board.walkFly(f.c, f.t, f.to), board.walkFly(f.c2, f.t2, f.to2)]);
        break;
      case 'fizzle':
        toast('💨 …but nothing happened');
        break;
      case 'home':
        sfx('home'); buzz(40);
        confetti(14);
        chipFx(f.c, 'party', 1600);
        break;
      case 'kaboom':
        await kaboomFx(f, st);
        break;
      case 'say':
        if (f.kind === 'threat') sfx('danger'); // someone is one roll from dying
        sayBubble(f.uid, f.text);
        break;
      case 'greedy':
        sfx('sad'); fx('ohman');
        chipFx((player(st, f.uid) || {}).color, 'dizzy', 1600);
        await banner(`<span class="big-emoji">🐷</span><b>Three 6s!</b><small>${nameOf(f.uid, st)} got too greedy — turn over</small>`, 'box', 1500);
        break;
      case 'nomove':
        toast(`😅 No moves for ${nameOf(f.uid, st)}`);
        fx('huh');
        await sleep(450);
        break;
      case 'sleep':
        toast(`💤 ${nameOf(f.uid, st)} is asleep — turn skipped`);
        await sleep(400);
        break;
      case 'afk':
        toast(`😴 ${nameOf(f.uid, st)} fell asleep… auto-playing`);
        break;
      case 'finish':
        sfx('win');
        confetti(40);
        await banner(`<span class="big-emoji">🏆</span><b>${nameOf(f.uid, st)} is home!</b><small>${ordinal(f.place)} place</small>`, 'box', 1800);
        break;
      case 'pity':
        toast(f.lucky ? '🍀 Lucky box: that roll was a free 6!' : `🙏 ${nameOf(f.uid, st)}: kab se nahi aaya… pity 6!`);
        break;
      case 'freeze':
        sfx('ice');
        toast(`🧊 ${nameOf(f.uid, st)} is frozen — next turn skipped`);
        if (is3D && f.c) await board.freezeShow(f.c);
        break;
      default:
        break;
    }
  }
}

// ---------------------------------------------------------------- gifts

const TIER_NAME = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', cursed: 'Cursed' };
const RIDE_SOUND = { rocket: 'rocket', banana: 'slip', snake: 'hiss', magnet: 'magnet', jail: 'unlock' };
function rideSound(ride) { if (RIDE_SOUND[ride]) sfx(RIDE_SOUND[ride]); }

function giftCard(f, st, e, tier) {
  // the texts start with the gift's name ("Sniper! A random enemy…"), which is already the title
  const first = (e.name || '').split(' ')[0].toLowerCase();
  const text = first && e.text.toLowerCase().startsWith(first) ? e.text.replace(/^[^!…]*[!…]\s*/, '') : e.text;
  return `<span class="tier-tag">${TIER_NAME[tier] || ''}</span><span class="big-emoji">${e.icon}</span><b>${esc(e.name || '')}!</b>${text ? `<small>${text}</small>` : ''}<small class="who">${nameOf(f.uid, st)} opened a gift</small>`;
}

// Opening a gift. In 3D the box floats up, rattles and bursts; cursed ones are traps, and every
// third one pretends to be gold first (the same one on every phone: it goes by the move number).
async function giftFx(f, st) {
  const e = BOX_EFFECTS[f.e] || { icon: '🎁', text: 'A mystery gift', tier: 'common' };
  const tier = e.tier || 'common';
  sfx('box');
  if (!is3D) {
    board.pop(f.sq, '🎁');
    await banner(giftCard(f, st, e, tier), `box gift-${f.e} tier-${tier}`, 1500);
    return;
  }
  const fake = tier === 'cursed' && st.seq % 3 === 0;
  await board.giftShow({
    sq: f.sq, c: f.c, t: f.t, icon: e.icon, tier, fake,
    onShake: i => { sfx('rattle', i); buzz(25); },
    onBurst: shown => { sfx('reveal', shown); buzz([40, 30, 60]); },
    onTwist: () => { sfx('psych'); fx('ohman'); banner('<span class="big-emoji">😈</span><b>PSYCH!</b><small>it was a trap all along</small>', 'box tier-cursed', 900); },
    onPrize: () => { banner(giftCard(f, st, e, tier), `box gift-${f.e} tier-${tier} gift3d`, 1700); if (tier === 'cursed') sfx('sad'); },
  });
}

// 🎯 Sniper: the 3D board does the scope and the bullet; the flat board just stamps it.
async function sniperFx(box, f, st) {
  const killer = playerByColor(st, f.by), victim = playerByColor(st, f.c);
  chipFx(f.by, 'laugh', 4000);
  chipFx(f.c, 'gasp', 4000);
  if (is3D) {
    endTension(null);
    await board.sniperShow(box.c, box.t, f.c, f.t, {
      onCock: () => sfx('cock'),
      onScope: () => sfx('scope'),
      onBreath: () => { sfx('heartbeat'); buzz(30); },
      onShot: () => { sfx('shot'); buzz([80, 40, 160]); setTimeout(() => sfx('whiz'), 120 / SPEED); },
      onHit: () => { sfx('headshot'); fx('boom'); banner(`<span class="big-emoji">🎯</span><b>HEADSHOT!</b><small>${esc(killer ? killer.name : '?')} sniped ${esc(victim ? victim.name : '?')} from across the board</small>`, 'box tier-legendary low', 1600); },
    });
  } else {
    sfx('shot');
    board.pop(f.sq, '🎯');
    await banner(`<span class="big-emoji">🎯</span><b>HEADSHOT!</b><small>${esc(killer ? killer.name : '?')} sniped ${esc(victim ? victim.name : '?')}</small>`, 'box tier-legendary', 1500);
  }
  chipFx(f.c, 'cry', 2500);
  fx('react');
  sfx('whistle');
  await board.flyHome(f.c, f.t);
  const el = board.els.get(`${f.c}:${f.t}`);
  if (el) el.classList.remove('hit');
}

// 🔥 Hellfire: meteors rain down, two tokens burn and fly home (maybe yours).
async function hellfireFx(f, st) {
  endTension(null); // the fire decides, not the player: no "chhod diya" afterwards
  sfx('fire'); fx('whoa');
  banner(`<span class="big-emoji">🔥</span><b>HELLFIRE!</b><small>fire falls from the sky… ${f.hits.length} token${f.hits.length === 1 ? '' : 's'} won't make it</small>`, `box tier-legendary${is3D ? ' low' : ''}`, 1600);
  f.hits.forEach(h => chipFx(h.c, 'gasp', 3000));
  if (is3D) {
    await board.hellfireShow(f, { onMeteor: () => sfx('meteor'), onHit: () => { sfx('kaboom'); buzz([100, 50, 150]); } });
  } else {
    for (const sq of [...f.misses, ...f.hits.map(h => h.sq)]) { board.boom(sq, false); sfx('boom'); await sleep(180); }
    await Promise.all(f.hits.map(h => board.flyHome(h.c, h.t)));
  }
  f.hits.forEach(h => chipFx(h.c, 'cry', 2500));
  await unlockFx(player(st, f.uid), f.hits.filter(h => h.c !== f.c).length); // burnt enemies count as kills
}

// 🏠 Ghar Wapsi, the worst gift: every token on the track walks back to its yard, in slow motion,
// in the rain, to a violin.
async function wapsiFx(f, st) {
  endTension(null);
  if (is3D) { sfx('violin'); sfx('rain'); } else sfx('sad'); // the violin and the rain are as long as the 3D show
  const game = $('#game');
  game.classList.add('wapsi');
  banner(`<span class="big-emoji">🏠</span><b>GHAR WAPSI</b><small>sab ghar wapas… 😢 ${nameOf(f.uid, st)} sent everyone home</small>`, `box tier-cursed wapsi-card${is3D ? ' low' : ''}`, is3D ? 4200 : 2400);
  for (const p of st.players) if (p.color) chipFx(p.color, 'cry', is3D ? 9000 : 3500);
  if (is3D) await board.wapsiShow(f, { hero: (player(st, f.uid) || {}).color });
  else {
    await sleep(600);
    for (const h of f.hits) { board.flyHome(h.c, h.t, 1100); await sleep(160); }
    await sleep(1400);
  }
  game.classList.remove('wapsi');
}

const KABOOM_SAYS = ['Sab saath chalenge! 💣', 'Alvida doston 🫡', 'Mujhe maaf karna… 🙏💣', 'Yeh dosti hum nahi todenge 💥', 'Picture abhi baaki hai 🎬'];
const KABOOM_LINES = ['Group discount! 💸', 'Sab saath mein ghar gaye 🏠', 'Diwali thodi jaldi aa gayi 🪔', 'Lanka dahan 2.0 🔥', 'Insurance claim reject 📄'];
const DEBRIS = ['🩴', '🪨', '🦴', '🔥', '💀', '🧱', '🥾', '🧦', '🍌', '🎲'];

// Kaboom: zoom in on the bomber, 3-2-1 while the neighbours panic, then flash, quake,
// a mushroom cloud and flying debris; everyone in range goes to the moon and drops into their yard.
async function kaboomFx(f, st) {
  const k = `${f.c}:${f.t}`;
  const el = board.els.get(k);
  const bomber = player(st, f.uid);
  const game = $('#game');
  const n = f.victims.length;
  endTension(null);
  board.camera('zoom', f.sq, 2);
  if (el) el.classList.add('fuse');
  if (bomber) { chipFx(bomber.color, 'sword', 3500); sayBubble(bomber.uid, pickRandom(KABOOM_SAYS)); }
  f.victims.forEach(v => { const p = playerByColor(st, v.c); if (p) chipFx(p.color, 'gasp', 3500); });
  // The bomber's own signature (js/finishers.js): before, instead of the 3-2-1, the blast, after.
  const move = KABOOMS[bomber && bomber.char] || {};
  if (move.before) await move.before(bomber);
  f.victims.forEach(v => board.pop(square(v.c, v.from), '😱'));
  if (move.countdown) await move.countdown(bomber);
  else {
    const cd = $('#countdown');
    for (let i = 3; i >= 1; i--) {
      cd.textContent = i;
      cd.className = 'countdown'; void cd.offsetWidth; cd.classList.add('on');
      sfx('beep', 3 - i); buzz(40);
      await sleep(480);
    }
    cd.className = 'countdown';
  }
  if (el) el.classList.remove('fuse');
  sfx('kaboom'); fx('boom'); buzz([120, 60, 250]);
  board.camera(null);
  await impactFrames(null);
  game.classList.remove('shake'); void game.offsetWidth; game.classList.add('shake', 'quake');
  if (move.blast) move.blast(); else mushroom();
  debris(move.debris);
  board.boom(f.sq, true);
  board.scorch(f.sq);
  banner(`<span class="kaboom-text">${move.title || 'KABOOM!'}</span><small>${esc(bomber ? bomber.name : '?')} took ${n} with them 💀 · ${pickRandom(KABOOM_LINES)}</small>`, 'kaboom', 2400);
  if (bomber) chipFx(bomber.color, 'laugh', 2500);
  f.victims.forEach(v => { const p = playerByColor(st, v.c); if (p) chipFx(p.color, 'cry', 2500); });
  await sleep(250);
  sfx('ravana');
  setTimeout(() => fx('later'), 900 / SPEED); // "A few moments later…" as everyone drops back into their yard
  await Promise.all([board.launch(f.c, f.t), ...f.victims.map(v => board.launch(v.c, v.t)), move.after ? move.after(bomber) : null]);
  game.classList.remove('quake');
  await unlockFx(bomber, n);
}

// A mushroom cloud rises from the middle of the screen and drifts away.
function mushroom() {
  const el = document.createElement('div');
  el.className = 'cloud';
  $('#floaters').appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

// Bits of everything fly out of the blast.
function debris(list = DEBRIS) {
  const box = $('#floaters');
  for (let i = 0; i < 14; i++) {
    const el = document.createElement('div');
    el.className = 'debris';
    el.textContent = pickRandom(list);
    box.appendChild(el);
    const a = Math.random() * Math.PI * 2, d = 160 + Math.random() * 220;
    el.animate([
      { transform: 'translate(-50%, -50%) scale(0.4) rotate(0deg)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d - 80}px)) scale(1.3) rotate(${(Math.random() - 0.5) * 1080}deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d * 1.2}px), calc(-50% + ${Math.sin(a) * d + 260}px)) scale(1) rotate(${(Math.random() - 0.5) * 1440}deg)`, opacity: 0 },
    ], { duration: 1300 + Math.random() * 400, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)', fill: 'forwards' });
    setTimeout(() => el.remove(), 1800);
  }
}

// ---------------------------------------------------------------- kill show

// The killer's signature finishing move (js/finishers.js), then the victims fly home.
async function killShow(victims, st) {
  const f = victims[0];
  const killer = playerByColor(st, f.by);
  victims.forEach(v => { const el = board.els.get(`${v.c}:${v.t}`); if (el) el.classList.add('hit'); });
  chipFx(f.by, 'laugh', 4500);
  victims.forEach(v => chipFx(v.c, 'cry', 4500));
  board.camera(null); // resets behind the show
  await playFinisher($('#killshow'), killer, victims.map(v => playerByColor(st, v.c)));
  fx('react'); // the victim's reaction, from the meme pack
  sfx('whistle');
  await Promise.all(victims.map(v => board.flyHome(v.c, v.t)));
  victims.forEach(v => { const el = board.els.get(`${v.c}:${v.t}`); if (el) el.classList.remove('hit'); });
}

// A short reaction on a player's card: laugh, cry, spin, dizzy or party.
function chipFx(color, cls, ms) {
  const slot = $(`#game .slot[data-color="${color}"]`);
  if (!slot) return;
  slot.classList.add(cls);
  setTimeout(() => slot.classList.remove(cls), ms / SPEED);
}

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function setDice(d, color) {
  const dice = $('#dice');
  dice.style.setProperty('--c', color ? TEAM[color] : '#8A4FFF');
  dice.classList.toggle('blank', !d);
  $$('.pips i', dice).forEach((pip, i) => pip.classList.toggle('on', !!d && PIPS[d].includes(i)));
}

async function rollDice(d, c) {
  const dice = $('#dice');
  sfx('roll');
  dice.classList.add('rolling');
  const t0 = Date.now();
  while (Date.now() - t0 < 520 / SPEED) {
    setDice(1 + Math.floor(Math.random() * 6), c);
    await sleep(70);
  }
  dice.classList.remove('rolling');
  setDice(d, c);
  dice.classList.add('landed');
  setTimeout(() => dice.classList.remove('landed'), 300);
  await sleep(320);
}

function confetti(n) {
  const box = $('#floaters');
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i');
    el.className = 'confetti';
    el.style.left = `${Math.random() * 100}%`;
    el.style.background = ['#FFC93C', '#FF4FA3', '#4DA3FF', '#33CA7F', '#FF6B35'][i % 5];
    el.style.animationDelay = `${Math.random() * 0.3}s`;
    el.style.setProperty('--x', `${(Math.random() - 0.5) * 120}px`);
    box.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }
}

const EMOJIS = ['😂', '😭', '🔥', '💀', '🤡', '🙏', '😡', '👋', '🐢', '😈', '🤣', '🙈', '🤯', '🥵', '😎', '🫡', '🐒', '🍌', '💩', '🐔', '🩴', '🪨', '🛺', '👻', '🔱'];
// A "clip:N" reaction plays meme clip N on every phone, with a 🔊 floater.
function floatEmoji(e, uid) {
  const clip = /^clip:(\d+)$/.exec(e);
  if (clip) { playMeme(Number(clip[1])); e = '🔊'; } else if (!EMOJIS.includes(e)) return;
  const p = player(S.state, uid);
  const el = document.createElement('div');
  el.className = 'floater';
  el.style.left = `${10 + Math.random() * 75}%`;
  el.innerHTML = `<span>${e}</span>${p ? `<em>${face(p)}</em>` : ''}`;
  $('#floaters').appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function ordinal(n) { return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n] || 'th'); }

// ---------------------------------------------------------------- game HUD

function landuUid(st) {
  let best = null, max = 1;
  for (const p of st.players) {
    if (p.deaths > max) { max = p.deaths; best = p.uid; } else if (p.deaths === max) best = best && best !== p.uid ? null : best;
  }
  return best;
}

// Each player's card sits next to their own corner of the board.
function renderChips(st) {
  const cur = current(st);
  const landu = landuUid(st);
  $$('#game .slot').forEach(slot => {
    const p = st.players.find(q => q.color === slot.dataset.color);
    if (!p) { slot.innerHTML = ''; return; }
    const turn = cur && cur.uid === p.uid && st.phase !== 'over';
    const offline = S.mode === 'online' && !p.bot && !S.online.has(p.uid);
    const badges = (landu === p.uid ? '<i title="Biggest Landu">🤡</i>' : '') + (p.skip ? '<i title="Asleep">💤</i>' : '') +
      (p.done ? '<i>🏆</i>' : '') + (p.bot ? '<i>🤖</i>' : '') + (offline ? '<i title="Offline">📵</i>' : '');
    slot.innerHTML = `<div class="chip ${turn ? 'turn' : ''} ${p.uid === S.me && S.mode === 'online' ? 'me' : ''}" style="--c:${TEAM[p.color]}">
      <div class="chip-face">${face(p)}</div>
      <div class="chip-body"><b>${esc(p.name.replace(' 🤖', ''))}</b>
      <small><span title="Kabooms left">💣${p.kabooms}</span> <span title="Kills">⚔️${p.kills}</span> <span title="Times killed">💀${p.deaths}</span></small></div>
      <div class="badges">${badges}</div>${turn && st.deadline ? '<span class="timer"><i></i></span>' : ''}</div>`;
  });
}

function renderControls(st, busy = false) {
  const cur = current(st);
  const me = controls(st);
  const dice = $('#dice');
  if (!busy) setDice(st.dice, cur && cur.color);
  dice.style.setProperty('--c', cur ? TEAM[cur.color] : '#8A4FFF');
  const canRoll = !busy && me && st.phase === 'roll' && !S.aiming && S.sentSeq !== st.seq;
  dice.disabled = !canRoll;
  dice.classList.toggle('ready', !!canRoll);

  const kb = $('#btn-kaboom');
  const kbPlayer = me || (S.mode === 'online' ? player(st, S.me) : cur);
  const kbReady = !busy && me && canKaboom(st, me.uid) && S.sentSeq !== st.seq;
  kb.disabled = !kbReady;
  kb.classList.toggle('ready', !!kbReady);
  kb.classList.toggle('aiming', S.aiming);
  $('#kb-count').textContent = kbPlayer && kbPlayer.color ? `×${kbPlayer.kabooms}` : '';
  if (!kbReady && S.aiming) S.aiming = false;

  if (!busy && me && S.aiming) {
    const list = kaboomTokens(st, me.color).map(t => ({ c: me.color, t }));
    const zone = [];
    for (const o of list) {
      const sq = square(me.color, st.tokens[me.color][o.t]);
      for (let d = -2; d <= 2; d++) zone.push({ sq: (sq + d + RING) % RING });
    }
    board.highlight(list, 'kaboom', zone);
  } else if (!busy && me && st.phase === 'move' && S.sentSeq !== st.seq) {
    board.highlight(st.movable.map(t => ({ c: me.color, t })), 'move');
  } else {
    board.highlight([]);
  }

  if (busy) return;
  const status = $('#status');
  let text = '';
  if (st.phase === 'over') text = '🏁 Game over!';
  else if (me && S.aiming) {
    const n = new Set(kaboomTokens(st, me.color).flatMap(t => blastTargets(st, me.color, t).map(v => `${v.c}${v.t}`))).size;
    text = `💣 Tap your shaking token to blow it up — ${n} enem${n === 1 ? 'y' : 'ies'} in range. Tap 💣 again to cancel.`;
  }
  else if (me && st.phase === 'roll') {
    const who = S.mode === 'local' ? `<b style="color:${TEAM[me.color]}">${esc(me.name)}</b>, ` : '';
    text = `${who}tap the dice! 🎲${kbReady ? ' <span class="hot">💣 KABOOM is ready!</span>' : ''}`;
  } else if (me && st.phase === 'move') text = `You rolled ${st.dice} — tap a token to move`;
  else if (cur) text = cur.bot ? `🤖 ${esc(cur.name.replace(' 🤖', ''))} is thinking…` : `Waiting for <b style="color:${TEAM[cur.color]}">${esc(cur.name)}</b>…`;
  status.innerHTML = text;
}

async function act(a) {
  unlock();
  const st = S.state;
  S.sentSeq = st.seq;
  S.aiming = false;
  renderControls(st);
  const ok = await S.room.act({ ...a, seq: st.seq });
  if (!ok) { S.sentSeq = -1; if (S.state) renderControls(S.shown || S.state); }
}

function onDice() {
  const st = S.state;
  const me = controls(st);
  if (!me || st.phase !== 'roll' || S.pumping) return;
  act({ type: 'roll', uid: me.uid });
}

function onKaboomBtn() {
  const st = S.state;
  const me = controls(st);
  if (!me || !canKaboom(st, me.uid)) return;
  S.aiming = !S.aiming;
  sfx('pop');
  renderControls(st);
  tension(st, S.shown);
}

function onTokenTap({ t }) {
  const st = S.state;
  const me = controls(st);
  if (!me || S.pumping) return;
  if (S.aiming) return act({ type: 'kaboom', uid: me.uid, token: t });
  if (st.phase !== 'move' || !st.movable.includes(t)) return;
  act({ type: 'move', uid: me.uid, token: t });
}

// Bots, and the turn timer for people who wander off.
function drive() {
  const st = S.state;
  const bar = S.screen === 'game' && S.shown && S.shown.deadline && $('#game .chip.turn .timer i');
  if (bar) bar.style.width = `${Math.max(0, Math.min(100, ((S.shown.deadline - S.room.now) / (S.shown.settings.timer * 1000)) * 100))}%`;
  if (!S.room || !st || (st.phase !== 'roll' && st.phase !== 'move') || S.pumping || S.queue.length) return;
  const cur = current(st);
  if (cur.bot) {
    // The host's phone plays the bots; anyone else steps in if the host goes quiet.
    const driver = S.mode === 'local' || st.host === S.me || !S.online.has(st.host);
    const waited = driver ? Date.now() - S.idleAt >= 600 / SPEED : Date.now() - S.seenAt >= 8000 / SPEED;
    if (waited && S.sentSeq !== st.seq) {
      S.sentSeq = st.seq;
      S.room.act(botAction(st)).then(ok => { if (!ok) S.sentSeq = -1; });
    }
    return;
  }
  // Auto-play when the turn timer runs out, or ~10s after the player's phone goes offline.
  const gone = S.mode === 'online' && S.presenceReady && !S.online.has(cur.uid) && Date.now() - S.seenAt > 10000 / SPEED;
  const late = st.deadline && S.room.now > st.deadline + 800 && Date.now() - S.idleAt > 1500 / SPEED;
  if ((late || gone) && S.sentSeq !== st.seq) {
    S.sentSeq = st.seq;
    S.room.act({ type: 'timeout', turnNo: st.turnNo, phase: st.phase, seq: st.seq }).then(ok => { if (!ok) S.sentSeq = -1; });
  }
}
setInterval(drive, 200);


// Anime impact frames: the heroic sting, and the whole screen inverts twice as the sword lands.
async function impactFrames(sound = 'hero') {
  if (sound) sfx(sound);
  buzz([40, 30, 120]);
  const game = $('#game');
  for (let i = 0; i < 2; i++) { game.classList.add('impact'); await sleep(60); game.classList.remove('impact'); await sleep(60); }
}

// ---------------------------------------------------------------- the kill collection

// Every kill unlocks the next film or dish for that character, counted per phone.
// Online, only the killer's own phone shows the card; pass & play shows it for everyone.
const killCounts = () => store.get('al_kills', {});

async function unlockFx(p, n) {
  if (!p || !n || p.bot || (S.mode === 'online' && p.uid !== S.me)) return;
  const kills = killCounts();
  const before = kills[p.char] || 0, after = before + n;
  kills[p.char] = after;
  store.set('al_kills', kills);
  const item = UNLOCKS[after - 1];
  if (!item) return; // collection complete
  const el = $('#unlock');
  el.className = 'unlock';
  el.innerHTML = `<div class="ucard" style="--c:${TEAM[p.color]}"><div class="ucard-in"><small>UNLOCKED · KILL #${after}</small><span class="uicon">${item[0]}</span><b>${esc(item[1])}</b><em>${face(p)} ${esc(p.name)}'s collection · ${after}/${UNLOCKS.length}</em></div></div>`;
  el.hidden = false;
  sfx('unlock'); buzz([30, 30, 60]);
  confetti(18);
  await sleep(1500);
  el.classList.add('out');
  await sleep(300);
  el.hidden = true;
}

function showCollection() {
  const kills = killCounts();
  const chars = CHAR_IDS.filter(id => kills[id] > 0);
  const html = chars.length ? chars.map(id => {
    const n = kills[id], items = UNLOCKS.slice(0, n), next = UNLOCKS[n];
    return `<h4>${avatar(id, { size: 28 })} ${CHARACTERS[id].name} · ${n} kill${n === 1 ? '' : 's'} · ${items.length}/${UNLOCKS.length}</h4>
      <p class="collection">${items.map(([i, name]) => `<span>${i} ${esc(name)}</span>`).join('')}${next ? `<span class="locked">🔒 next: ${next[0]} ???</span>` : '<span>🏆 Complete!</span>'}</p>`;
  }).join('') : '<p>Kill someone to start your collection 😈<br><small>100 films and 60 dishes to unlock, one per kill.</small></p>';
  info(`<h3>🎬 Kill collection</h3>${html}`);
}

// ---------------------------------------------------------------- the Landu throne

// The clown crown flies from the old Biggest Landu to the new one: "this is you now".
async function throneFx(oldP, newP) {
  const chip = p => p && $(`#game .slot[data-color="${p.color}"] .chip-face`);
  const to = chip(newP);
  if (!to) return;
  const b = to.getBoundingClientRect();
  const a = chip(oldP) ? chip(oldP).getBoundingClientRect() : { left: b.left, top: -120, width: b.width, height: 0 };
  const crown = document.createElement('div');
  crown.className = 'crown-fly';
  crown.textContent = '🤡';
  $('#floaters').appendChild(crown);
  sfx('fanfare'); buzz([80, 50, 80, 50, 200]);
  if (oldP) chipFx(oldP.color, 'party', 2400);
  chipFx(newP.color, 'cry', 3000);
  const at = (r, s, deg, dy = 0) => ({ transform: `translate(${r.left + r.width / 2}px, ${r.top + r.height / 2 + dy}px) scale(${s}) rotate(${deg}deg)` });
  const mid = { left: (a.left + b.left) / 2, width: b.width, top: Math.min(a.top, b.top), height: 0 };
  await crown.animate([at(a, 1, 0), { ...at(mid, 2.6, 360, -110), offset: 0.5 }, at(b, 1.5, 720)],
    { duration: 1500, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }).finished;
  banner(`<span class="big-emoji">🤡</span><b>NAYA LANDU!</b><small>${esc(newP.name)}, this is you now 👑${oldP ? ` · ${esc(oldP.name)} is free 🎉` : ''}</small>`, 'box', 2000);
  await sleep(700);
  crown.remove();
}

// ---------------------------------------------------------------- maarega ya chhodega?

// Enemy tokens the player at the controls could kill right now: with the dice they
// just rolled, or (only on their own phone) with the Kaboom they are aiming.
function killOptions(st) {
  const cur = current(st);
  if (st.phase === 'move' && cur && !cur.bot) return st.movable.flatMap(t => moveVictims(st, t));
  const me = controls(st);
  if (S.aiming && me) return kaboomTokens(st, me.color).flatMap(t => blastTargets(st, me.color, t));
  return [];
}

const PLEAS = ['Arre nahi nahi 😱', 'Bhai mat maar 🙏', 'Oh my god 😱', 'Dekh le, yaari hai 🥺', 'Mummy! 😭', 'Chhod de na… 🥹'];
let tenseKey = null;

// Someone can kill. The table holds its breath: the hunter's 3D figure stands up with a
// sword and looks around, the possible victims gasp. When they move on, a kill gets the
// cinematic treatment (playFx), a spare gets a "chhod diya" beat.
function tension(st, prev) {
  const game = $('#game');
  const victims = killOptions(st);
  if (victims.length) {
    const p = current(st);
    if (tenseKey === `${p.uid}:${st.seq}:${S.aiming}`) return;
    tenseKey = `${p.uid}:${st.seq}:${S.aiming}`;
    game.classList.add('tense');
    sfx('tense'); buzz([30, 60, 30]);
    const prey = [...new Set(victims.map(v => v.c))].map(c => playerByColor(st, c)).filter(Boolean);
    $$('#game .slot').forEach(s => s.classList.toggle('gasp', prey.some(v => v.color === s.dataset.color)));
    chipFx(p.color, 'sword', 60000);
    $('#status').innerHTML = `⚔️ <b style="color:${TEAM[p.color]}">${esc(p.name)}</b> can kill ${prey.map(v => `<b style="color:${TEAM[v.color]}">${esc(v.name)}</b>`).join(' & ')}… <span class="hot">maarega ya chhodega? 😈</span>`;
    if (!$('.dude.stand')) { dude(p, true); sayBubble(pickRandom(prey).uid, pickRandom(PLEAS)); }
    return;
  }
  if (!tenseKey) return;
  const spared = prev && st.fx && st.fx.type === 'move' && killOptions(prev).length && !st.fx.items.some(f => f.k === 'kill' || f.k === 'hellfire' || f.k === 'wapsi');
  endTension(spared ? current(prev) : null);
}

// The moment has passed. With `sparer`, they had the kill and walked away from it.
function endTension(sparer) {
  tenseKey = null;
  $('#game').classList.remove('tense');
  $$('#game .slot').forEach(s => s.classList.remove('gasp', 'sword'));
  const standing = $('.dude.stand');
  if (sparer) {
    sfx('spare');
    if (standing) standing.classList.add('bow');
    banner(`<span class="big-emoji">😇</span><b>CHHOD DIYA</b><small>${esc(sparer.name)} ne jaan bakshi — boss hai boss 🫡</small>`, 'box', 1400);
  } else $('#status').innerHTML = '&nbsp;';
  setTimeout(() => standing && standing.remove(), sparer ? 1100 : 0);
}

// ---------------------------------------------------------------- idle gags

// Nobody has done anything for a while? Something silly happens.
const WALKERS = ['🐒', '🐃', '🛺', '🦚', '🐐', '🚲', '🐘', '🐓'];
const NAGS = ['Oye! Dice phenk 🎲', 'Chai peene gaya kya? ☕', 'Jaldi kar be 😤', 'Sone mat ja 😴', 'Hello? Network hai? 📵', 'Bhai roll kar, ghar jaana hai 🏠', 'Soch soch ke Ravana ban jaayega 😈'];
const pickRandom = list => list[Math.floor(Math.random() * list.length)];

// A little 3D paper-doll of a player: strutting across the screen, or (`stand`)
// standing by the board with a sword, deciding whether to kill.
function dude(p, stand = false) {
  const el = document.createElement('div');
  el.className = stand ? 'dude stand' : `dude ${Math.random() < 0.5 ? 'back' : ''}`;
  el.style.setProperty('--c', TEAM[p.color]);
  if (!stand) el.style.top = `${8 + Math.random() * 55}%`;
  el.innerHTML = `<div class="dude-in"><div class="d-head">${face(p)}</div><div class="d-body"></div><div class="d-arm l"></div><div class="d-arm r">${stand ? `<span class="d-weapon">${(CHARACTERS[p.char] || {}).weapon || '🗡️'}</span>` : ''}</div><div class="d-leg l"></div><div class="d-leg r"></div><div class="d-shadow"></div></div>`;
  $('#floaters').appendChild(el);
  if (!stand) setTimeout(() => el.remove(), 6000);
  return el;
}

function idleGag() {
  const st = S.shown;
  if (S.screen !== 'game' || !st || S.pumping || document.hidden || (st.phase !== 'roll' && st.phase !== 'move')) return;
  if (Date.now() - Math.max(S.idleAt, S.gagAt) < 7000 / SPEED) return;
  S.gagAt = Date.now() - 2500 / SPEED; // first gag after 7s of nothing, then one every ~4.5s
  const r = Math.random();
  if (r < 0.3) dude(pickRandom(st.players.filter(p => p.color)));
  else if (r < 0.5) {
    const el = document.createElement('div');
    el.className = `walker ${Math.random() < 0.5 ? 'back' : ''}`;
    el.style.top = `${10 + Math.random() * 65}%`;
    el.innerHTML = `<span>${pickRandom(WALKERS)}</span>`;
    $('#floaters').appendChild(el);
    setTimeout(() => el.remove(), 4300);
  } else if (r < 0.75) {
    const el = pickRandom([...board.els.values()]);
    if (el) { el.classList.add('flip'); setTimeout(() => el.classList.remove('flip'), 900); }
  } else if (!current(st).bot) sayBubble(current(st).uid, pickRandom(NAGS));
}
setInterval(idleGag, 1000);

// ---------------------------------------------------------------- results

function showResults(st) {
  const ranks = st.ranks.map(uid => player(st, uid)).filter(Boolean);
  const winner = ranks[0];
  const top = (key, min = 1) => {
    let best = null;
    for (const p of st.players) if (p[key] >= min && (!best || p[key] > best[key])) best = p;
    return best;
  };
  const awards = [
    ['🔪', 'Assassin', 'most kills', top('kills')],
    ['🤡', 'Biggest Landu', 'killed the most', top('deaths')],
    ['💣', 'Kaboom King', 'most bomb kills', top('boomKills')],
    ['😴', 'Sleepyhead', 'fell asleep the most', top('afk')],
  ].filter(a => a[3]);
  const host = S.mode === 'local' || st.host === S.me;
  $('#results').innerHTML = `
    <div class="winner" style="--c:${TEAM[winner.color]}">${face(winner)}<h2>${esc(winner.name)} wins!</h2><p>Alquida Champion 🏆</p></div>
    <ol class="ranking">${ranks.map((p, i) => `<li style="--c:${TEAM[p.color]}"><span>${['🥇', '🥈', '🥉', '4️⃣', '5️⃣'][i]}</span>${face(p)}<b>${esc(p.name)}</b><small>⚔️${p.kills} 💀${p.deaths}</small></li>`).join('')}</ol>
    ${awards.length ? `<div class="awards">${awards.map(([i, t, d, p]) => `<div class="award"><span>${i}</span><div><b>${t}</b><small>${esc(p.name)} · ${d}</small></div></div>`).join('')}</div>` : ''}
    <div class="stack">
      ${host ? '<button class="btn big primary" id="btn-again">🔁 Play again</button>' : '<p class="waiting">Waiting for the host to start a rematch…</p>'}
      <button class="btn" id="btn-results-home">🏠 Home</button>
    </div>`;
  openModal('modal-results');
  sfx('win');
  confetti(60);
  if (S.mode === 'local') store.del('al_local');
}

async function playAgain() {
  closeModal('modal-results');
  const st = S.state;
  if (S.mode === 'local') {
    await S.room.act({ type: 'rematch', uid: st.host });
    await S.room.act({ type: 'start', uid: st.host });
  } else {
    await S.room.act({ type: 'rematch', uid: S.me });
  }
}

// ---------------------------------------------------------------- online entry

async function openRoom(code) {
  if (!onlineReady()) {
    info(setupNeeded());
    return goHome();
  }
  loading(`Opening room ${code}…`);
  try {
    const room = await withTimeout(OnlineRoom.open(code, S.me));
    if (!room) { loading(null); toast(`😕 Room ${esc(code)} not found`); return goHome(); }
    await boardReady;
    setUrl(code);
    attachRoom(room, 'online');
  } catch (e) {
    info(explain(e, `Couldn't open room ${esc(code)}`));
    goHome();
  }
  loading(null);
}

function withTimeout(promise, ms = 15000) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

// Turn Firebase errors into something a player can act on.
function explain(e, title) {
  const msg = String((e && (e.code || e.message)) || e);
  let help = `<p>Something went wrong: <code>${esc(msg)}</code></p><p>Try again in a moment. If it keeps happening, send a screenshot of this to whoever set up the game.</p>`;
  if (/permission[_ ]denied/i.test(msg)) {
    help = `<p>🔒 The game's database is still <b>locked</b>.</p>
      <p>Whoever set up the game needs to open <b>Firebase → Realtime Database → Rules</b>, paste the Alquida Landu rules (from <code>ludo/database.rules.json</code>) and tap <b>Publish</b>.</p>`;
  } else if (/timeout|network|disconnect|offline/i.test(msg)) {
    help = '<p>📶 Couldn\'t reach the game server. Check your internet (or turn off any VPN / data saver) and try again.</p>';
  }
  return `<h3>😕 ${title}</h3>${help}`;
}

function setupNeeded() {
  return `<h3>🔌 Online play isn't switched on yet</h3>
    <p>The game owner needs to connect a free Firebase database (5 minutes, see <code>ludo/README.md</code>).</p>
    <p>Meanwhile you can play <b>Pass &amp; play</b> on one phone, with bots too!</p>`;
}

// ---------------------------------------------------------------- wiring

document.addEventListener('pointerdown', unlock, { passive: true });

$('#btn-online').onclick = () => {
  if (!onlineReady()) return info(setupNeeded());
  openProfile('create');
};
$('#btn-local').onclick = () => {
  S.seats = seatDefaults();
  S.localSettings = { boxes: true, finish: 'first' };
  renderLocal();
  show('local');
};
$('#btn-resume').onclick = () => {
  const saved = store.get('al_local', null);
  if (saved) startLocal(saved);
};
$('#form-code').onsubmit = e => {
  e.preventDefault();
  const code = $('#code-input').value.trim().toUpperCase();
  if (!validCode(code)) return toast('Room codes are 4 letters/numbers');
  openRoom(code);
};
$('#btn-rules').onclick = $('#btn-menu-rules').onclick = () => { closeModal('modal-menu'); openModal('modal-rules'); };
$$('[data-home]').forEach(b => { b.onclick = goHome; });
$$('.modal').forEach(m => m.addEventListener('click', e => {
  if (e.target === m && m.id !== 'modal-results') m.hidden = true;
  if (e.target.closest('[data-close]')) m.hidden = true;
}));

// profile
$('#name-input').addEventListener('input', renderProfile);
$('#char-grid').onclick = e => {
  const b = e.target.closest('.char-card');
  if (!b || b.disabled) return;
  S.pickChar = b.dataset.char;
  sfx('pop');
  renderProfile();
};
$('#btn-profile-go').onclick = profileGo;
$('#name-input').addEventListener('keydown', e => { if (e.key === 'Enter') profileGo(); });

// local setup
$('#seats').addEventListener('input', e => {
  const i = e.target.dataset.name;
  if (i == null) return;
  S.seats[i].name = e.target.value;
  const st = previewLocal();
  // refresh faces without losing the keyboard
  S.seats.forEach((seat, j) => {
    const p = player(st, `p${j}`);
    const btn = $(`[data-cycle="${j}"]`);
    if (!p || !btn) return;
    const locked = !seat.bot && charForName(seat.name) === p.char;
    btn.innerHTML = avatar(p.char) + (locked ? '<i>🔒</i>' : '');
    btn.disabled = locked || seat.bot;
    const main = btn.closest('.seat').querySelector('.seat-main');
    const label = main.querySelector('.seat-name.bot');
    if (label) label.textContent = p.name;
    const old = main.querySelector('.perk');
    if (old) old.remove();
    main.insertAdjacentHTML('beforeend', perkTag(p.char));
  });
});
$('#seats').addEventListener('click', e => {
  const cyc = e.target.closest('[data-cycle]');
  const rem = e.target.closest('[data-remove]');
  if (cyc && !cyc.disabled) {
    const i = Number(cyc.dataset.cycle);
    const st = previewLocal();
    const used = new Set(st.players.filter(p => p.uid !== `p${i}`).map(p => p.char));
    const curId = player(st, `p${i}`).char;
    let k = CHAR_IDS.indexOf(curId);
    do { k = (k + 1) % CHAR_IDS.length; } while (used.has(CHAR_IDS[k]));
    S.seats[i].char = CHAR_IDS[k];
    sfx('pop');
    renderLocal();
  }
  if (rem) { S.seats.splice(Number(rem.dataset.remove), 1); renderLocal(); }
});
$('#btn-add-human').onclick = () => { S.seats.push({ name: '', bot: false }); renderLocal(); };
$('#btn-add-bot').onclick = () => { S.seats.push({ name: '', bot: true }); renderLocal(); };
$('#btn-local-start').onclick = () => startLocal(null);

// lobby
$('#btn-share').onclick = share;
$('#btn-menu-share').onclick = () => { closeModal('modal-menu'); share(); };
$('#btn-copy').onclick = copyLink;
$('#btn-lobby-bot').onclick = () => S.room.act({ type: 'bot', uid: S.me });
$('#btn-lobby-start').onclick = () => S.room.act({ type: 'start', uid: S.me });
$('#btn-lobby-leave').onclick = async () => {
  if (S.room && S.state && S.state.phase === 'lobby') await S.room.act({ type: 'leave', uid: S.me });
  goHome();
};
$('#lobby-players').onclick = e => {
  const kick = e.target.closest('[data-kick]');
  if (kick) return S.room.act({ type: 'leave', uid: S.me, target: kick.dataset.kick });
  if (e.target.closest('[data-repick]')) {
    const st = S.state;
    const used = new Set(st.players.map(p => p.char));
    const mine = player(st, S.me);
    let k = CHAR_IDS.indexOf(mine.char);
    for (let n = 0; n < CHAR_IDS.length; n++) {
      k = (k + 1) % CHAR_IDS.length;
      if (!used.has(CHAR_IDS[k])) { store.set('al_char', CHAR_IDS[k]); return S.room.act({ type: 'pick', uid: S.me, char: CHAR_IDS[k] }); }
    }
  }
};

// game
$('#dice').onclick = onDice;
$('#btn-kaboom').onclick = onKaboomBtn;
$('#btn-emoji').onclick = () => { $('#emoji-tray').hidden = !$('#emoji-tray').hidden; };
$('#emoji-tray').innerHTML = EMOJIS.map(e => `<button data-e="${e}">${e}</button>`).join('') +
  `<div class="clips">${MEMES.map(([, , label], i) => `<button data-e="clip:${i}">🔊 ${esc(label)}</button>`).join('')}</div>`;
$('#emoji-tray').onclick = e => {
  const b = e.target.closest('[data-e]');
  if (!b || !S.room) return;
  const uid = S.mode === 'online' ? S.me : (controls(S.state) || current(S.state) || {}).uid;
  S.room.react(b.dataset.e, uid);
  $('#emoji-tray').hidden = true;
};
$('#btn-menu').onclick = () => {
  $('#btn-sound').textContent = isMuted() ? '🔇 Sound: off' : '🔊 Sound: on';
  $('#btn-menu-share').hidden = S.mode !== 'online';
  openModal('modal-menu');
};
$('#btn-collection').onclick = () => { closeModal('modal-menu'); showCollection(); };
$('#btn-sound').onclick = () => { setMuted(!isMuted()); $('#btn-sound').textContent = isMuted() ? '🔇 Sound: off' : '🔊 Sound: on'; };
$('#btn-quit').onclick = () => { closeModal('modal-menu'); goHome(); };
$('#results').onclick = e => {
  if (e.target.closest('#btn-again')) playAgain();
  if (e.target.closest('#btn-results-home')) goHome();
};

// ---------------------------------------------------------------- boot

renderParade();
refreshHome();
const startCode = (params.get('room') || '').toUpperCase();
if (validCode(startCode)) openRoom(startCode);

// for tests / debugging in the console
window.alquida = { S, get board() { return board; }, boardReady, squareCenter, isTurn, killShow, dude, throneFx, unlockFx, showCollection, playFx, present };
