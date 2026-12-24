// Board drawing + token animation. The board is one SVG in "cell" units:
// 15 × 15, with (0,0) the top-left corner. Red sits top-left, then clockwise
// green, yellow, blue.

import { COLORS, START, SAFE, YARD, HOME, LAST_TRACK, square } from './engine.js';
import { avatar, CHARACTERS } from './characters.js';

export const TEAM = { red: '#E5383B', green: '#1FA45B', yellow: '#F2B705', blue: '#1F6FEB', pink: '#E040A0' };
export const TINT = { red: '#FDD5D5', green: '#C9EED8', yellow: '#FFEDB8', blue: '#D2E3FD', pink: '#FBD3EA' };

export const TRACK = (() => {
  const t = [];
  for (let c = 1; c <= 5; c++) t.push([c, 6]);
  for (let r = 5; r >= 0; r--) t.push([6, r]);
  t.push([7, 0], [8, 0]);
  for (let r = 1; r <= 5; r++) t.push([8, r]);
  for (let c = 9; c <= 14; c++) t.push([c, 6]);
  t.push([14, 7], [14, 8]);
  for (let c = 13; c >= 9; c--) t.push([c, 8]);
  for (let r = 9; r <= 14; r++) t.push([8, r]);
  t.push([7, 14], [6, 14]);
  for (let r = 13; r >= 9; r--) t.push([6, r]);
  for (let c = 5; c >= 0; c--) t.push([c, 8]);
  t.push([0, 7], [0, 6]);
  return t;
})();

const LANE = {
  red: [1, 2, 3, 4, 5].map(c => [c, 7]),
  green: [1, 2, 3, 4, 5].map(r => [7, r]),
  yellow: [13, 12, 11, 10, 9].map(c => [c, 7]),
  blue: [13, 12, 11, 10, 9].map(r => [7, r]),
};
const YARD_AT = { red: [0, 0], green: [9, 0], yellow: [9, 9], blue: [0, 9] };
const SPOTS = [[2, 2], [4, 2], [2, 4], [4, 4]];
const GOAL = { red: [6.55, 7.5], green: [7.5, 6.55], yellow: [8.45, 7.5], blue: [7.5, 8.45] };
const GOAL_SPOTS = [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]];

const SVGNS = 'http://www.w3.org/2000/svg';

const YARD_R = 2.4;
const FOOT = 0.42;
// How high each character bounces per step: Liu skips, Chechu barely leaves the ground.
const BOUNCE = { ajay: 1, nav: 0.8, chechu: 0.45, vanshika: 0.7, liu: 1.7 };
// A piece's box in cells (keep in step with --bw/--bh on .piece in style.css). Pieces are flat
// standees drawn on the tilted board, stretched by UPRIGHT (1 / cos 24°) so they keep their height.
const BW = 1.92, BH = 1.2, UPRIGHT = 1.095;
const STEP_SAMPLES = 8; // keyframes per hop: enough for a smooth arc at 60–120 fps
// On a phone a piece is ~25px tall, too small to see legs move. So a walker pops up to GROW times
// its size, takes slower steps, and stays big for its landing pose before settling back.
const GROW = 2, STEP_MS = 200, FAST_STEP_MS = 80, POSE_MS = 700;
const CLASSIC = { TRACK, LANE, YARD_AT, GOAL, ANG: TRACK.map(() => 0), view: '-0.2 -0.2 15.4 15.4', draw: () => staticBoard() };

// 5-player board: five 3×6 arms around a pentagon centred on (0,0), red pointing
// left then clockwise. Same per-arm path as the classic board, so the same
// 13-squares-per-colour rules apply. Cells are stored by top-left corner like TRACK.
const PENTA = (() => {
  const A = 1.5 / Math.tan(Math.PI / 5); // centre → inner edge of an arm
  const deg = k => -162 + 72 * k;
  // `out` cells out from the arm's inner edge, `side` cells to its left (+) or right (−).
  const at = (k, out, side) => {
    const a = (deg(k) * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a), r = A + out;
    return [r * ux + side * uy - 0.5, r * uy - side * ux - 0.5];
  };
  const raw = [], ang = [];
  for (let k = 0; k < 5; k++) {
    for (let j = 0; j < 6; j++) raw.push(at(k, j + 0.5, 1));
    raw.push(at(k, 5.5, 0));
    for (let j = 5; j >= 0; j--) raw.push(at(k, j + 0.5, -1));
    for (let j = 0; j < 13; j++) ang.push(deg(k));
  }
  // Each colour starts on its own arm's right column, 2nd square from the tip.
  const rot = list => list.slice(8).concat(list.slice(0, 8));
  const P = { TRACK: rot(raw), ANG: rot(ang), LANE: {}, YARD_AT: {}, GOAL: {}, ARM: {}, CORNERS: {}, view: '-9.4 -9.4 18.8 18.8' };
  COLORS.forEach((c, k) => {
    P.LANE[c] = [4, 3, 2, 1, 0].map(j => at(k, j + 0.5, 0));
    // Yard: a circle wedged between this arm and the next, touching both.
    const y = ((deg(k) + 36) * Math.PI) / 180, d = (1.5 + YARD_R) / Math.sin(Math.PI / 5);
    P.YARD_AT[c] = [d * Math.cos(y) - 3, d * Math.sin(y) - 3];
    const g = (deg(k) * Math.PI) / 180;
    P.GOAL[c] = [1.3 * Math.cos(g), 1.3 * Math.sin(g)];
    P.ARM[c] = deg(k);
    P.CORNERS[c] = [at(k, 0, 1.5), at(k, 0, -1.5)].map(([x, py]) => [x + 0.5, py + 0.5]);
  });
  P.draw = () => staticBoard5(P);
  return P;
})();
let G = CLASSIC;
// The square layout for a board with n arms (4 or 5); useLayout also makes spot() and squareCenter() use it.
export const layoutOf = n => (n === 5 ? PENTA : CLASSIC);
export function useLayout(n) { G = layoutOf(n); return G; }
export const YARD_SPOTS = SPOTS;

// Centre of where token t of colour c sits at step p.
export function spot(c, p, t) {
  if (p === YARD) { const [x, y] = G.YARD_AT[c]; return { x: x + SPOTS[t][0], y: y + SPOTS[t][1], s: 1 }; }
  if (p === HOME) { const [x, y] = G.GOAL[c]; return { x: x + GOAL_SPOTS[t][0], y: y + GOAL_SPOTS[t][1], s: 0.42 }; }
  const [x, y] = p > LAST_TRACK ? G.LANE[c][p - LAST_TRACK - 1] : G.TRACK[square(c, p)];
  return { x: x + 0.5, y: y + 0.5, s: 1 };
}
export const squareCenter = sq => ({ x: G.TRACK[sq][0] + 0.5, y: G.TRACK[sq][1] + 0.5 });

// A character's figure: head, body, legs with shoes, weapon and badges. Lives inside a .piece
// (board tokens, and the big figures in the finishing moves).
export function figureHTML(char, color) {
  return `<div class="piece-in"><div class="p-shadow"></div><div class="p-legs"><i class="p-leg l"><b class="p-shoe"></b></i><i class="p-leg r"><b class="p-shoe"></b></i></div><div class="p-body"></div><div class="p-head">${avatar(char, { bg: TINT[color], weapon: false })}</div><div class="p-ring"></div><span class="p-weapon">${(CHARACTERS[char] || {}).weapon || ''}</span><span class="p-shield">🛡️</span><span class="p-landu">🤡</span></div>`;
}

function starPath(cx, cy, r) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(3)} ${(cy + rr * Math.sin(a)).toFixed(3)}`;
  }
  return d + 'Z';
}

function staticBoard() {
  let g = '<rect x="-0.15" y="-0.15" width="15.3" height="15.3" rx="0.45" fill="#2a1747"/>';
  g += '<rect width="15" height="15" rx="0.3" fill="#fffdf7"/>';
  // track cells
  const startColor = {};
  for (const c of Object.keys(START)) startColor[START[c]] = c;
  TRACK.forEach(([x, y], sq) => {
    const c = startColor[sq];
    g += `<rect x="${x}" y="${y}" width="1" height="1" fill="${c ? TEAM[c] : '#fffdf7'}" stroke="#d8d2c4" stroke-width="0.035"/>`;
    if (SAFE.includes(sq)) g += `<path d="${starPath(x + 0.5, y + 0.52, 0.32)}" fill="${c ? '#fff' : '#cfc6b3'}" opacity="${c ? 0.85 : 1}"/>`;
  });
  // home lanes + entry arrows
  for (const c of Object.keys(LANE)) {
    for (const [x, y] of LANE[c]) g += `<rect x="${x}" y="${y}" width="1" height="1" fill="${TEAM[c]}" stroke="#d8d2c4" stroke-width="0.035"/>`;
    const [ax, ay] = TRACK[square(c, LAST_TRACK)];
    const rot = { red: 0, green: 90, yellow: 180, blue: 270 }[c];
    g += `<path d="M-0.28 -0.14 H0.08 V-0.3 L0.32 0 L0.08 0.3 V0.14 H-0.28Z" fill="${TEAM[c]}" opacity=".55" transform="translate(${ax + 0.5} ${ay + 0.5}) rotate(${rot})"/>`;
  }
  // yards
  for (const c of Object.keys(YARD_AT)) {
    const [x, y] = YARD_AT[c];
    g += `<rect x="${x}" y="${y}" width="6" height="6" fill="${TEAM[c]}"/>`;
    g += `<rect x="${x + 0.75}" y="${y + 0.75}" width="4.5" height="4.5" rx="0.7" fill="#fffdf7"/>`;
    g += `<g class="yard-glow" data-c="${c}"><rect x="${x + 0.75}" y="${y + 0.75}" width="4.5" height="4.5" rx="0.7" fill="none" stroke="${TEAM[c]}" stroke-width="0.22"/></g>`;
    for (const [dx, dy] of SPOTS) g += `<circle cx="${x + dx}" cy="${y + dy}" r="0.62" fill="${TINT[c]}" stroke="${TEAM[c]}" stroke-width="0.08"/>`;
  }
  // centre
  g += `<path d="M6 6 L9 6 L7.5 7.5Z" fill="${TEAM.green}"/><path d="M9 6 L9 9 L7.5 7.5Z" fill="${TEAM.yellow}"/>`;
  g += `<path d="M9 9 L6 9 L7.5 7.5Z" fill="${TEAM.blue}"/><path d="M6 9 L6 6 L7.5 7.5Z" fill="${TEAM.red}"/>`;
  g += '<path d="M6 6 L9 9 M9 6 L6 9" stroke="rgba(255,255,255,.5)" stroke-width="0.04"/>';
  return g + `<g transform="translate(7.5 7.55)">${BOMB}</g>`;
}

// the bomb in the middle
const BOMB = '<circle r="0.52" fill="#2a1747" stroke="#fff" stroke-width="0.07"/>' +
  '<path d="M0.22 -0.42 Q0.42 -0.72 0.62 -0.6" fill="none" stroke="#fff" stroke-width="0.07" stroke-linecap="round"/>' +
  '<circle class="spark" cx="0.64" cy="-0.6" r="0.11" fill="#FFC93C"/>' +
  '<text y="0.17" text-anchor="middle" font-size="0.42" font-weight="900" fill="#fff" font-family="Bungee, sans-serif">AL</text>';

function staticBoard5(P) {
  const cell = ([x, y], a, fill) => `<rect x="-0.5" y="-0.5" width="1" height="1" transform="translate(${(x + 0.5).toFixed(3)} ${(y + 0.5).toFixed(3)}) rotate(${a})" fill="${fill}" stroke="#d8d2c4" stroke-width="0.035"/>`;
  let g = '<circle r="9.3" fill="#2a1747"/><circle r="9.12" fill="#fffdf7"/>';
  const startColor = {};
  for (const c of Object.keys(P.LANE)) startColor[START[c]] = c;
  P.TRACK.forEach(([x, y], sq) => {
    const c = startColor[sq];
    g += cell([x, y], P.ANG[sq], c ? TEAM[c] : '#fffdf7');
    if (SAFE.includes(sq)) g += `<path d="${starPath(x + 0.5, y + 0.52, 0.32)}" fill="${c ? '#fff' : '#cfc6b3'}" opacity="${c ? 0.85 : 1}"/>`;
  });
  for (const c of Object.keys(P.LANE)) {
    for (const xy of P.LANE[c]) g += cell(xy, P.ARM[c], TEAM[c]);
    const [ax, ay] = P.TRACK[square(c, LAST_TRACK)];
    g += `<path d="M-0.28 -0.14 H0.08 V-0.3 L0.32 0 L0.08 0.3 V0.14 H-0.28Z" fill="${TEAM[c]}" opacity=".55" transform="translate(${(ax + 0.5).toFixed(3)} ${(ay + 0.5).toFixed(3)}) rotate(${P.ARM[c] + 180})"/>`;
    const [yx, yy] = P.YARD_AT[c].map(v => v + 3);
    g += `<circle cx="${yx.toFixed(3)}" cy="${yy.toFixed(3)}" r="${YARD_R}" fill="${TEAM[c]}"/><circle cx="${yx.toFixed(3)}" cy="${yy.toFixed(3)}" r="${YARD_R - 0.35}" fill="#fffdf7"/>`;
    g += `<g class="yard-glow" data-c="${c}"><circle cx="${yx.toFixed(3)}" cy="${yy.toFixed(3)}" r="${YARD_R - 0.35}" fill="none" stroke="${TEAM[c]}" stroke-width="0.22"/></g>`;
    for (const [dx, dy] of SPOTS) g += `<circle cx="${(yx + dx - 3).toFixed(3)}" cy="${(yy + dy - 3).toFixed(3)}" r="0.62" fill="${TINT[c]}" stroke="${TEAM[c]}" stroke-width="0.08"/>`;
    const [[x1, y1], [x2, y2]] = P.CORNERS[c];
    g += `<path d="M0 0 L${x1.toFixed(3)} ${y1.toFixed(3)} L${x2.toFixed(3)} ${y2.toFixed(3)}Z" fill="${TEAM[c]}" stroke="rgba(255,255,255,.5)" stroke-width="0.04"/>`;
  }
  return g + `<g transform="translate(0 0.05)">${BOMB}</g>`;
}

// The hero's sword, hilt at the origin, tip pointing up.
const SWORD = '<path d="M-0.09 0 L0.09 0 L0.06 -1.5 L0 -1.75 L-0.06 -1.5Z" fill="url(#blade)"/>' +
  '<path d="M-0.02 0 L0.02 0 L0.02 -1.45 L-0.02 -1.45Z" fill="#fff" opacity=".7"/>' +
  '<rect x="-0.34" y="-0.05" width="0.68" height="0.12" rx="0.04" fill="#FFC93C"/>' +
  '<rect x="-0.07" y="0.07" width="0.14" height="0.45" rx="0.04" fill="#7a3b12"/>' +
  '<circle cy="0.58" r="0.09" fill="#FFC93C"/>';

function defs() {
  return '<defs>' +
    '<linearGradient id="blade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b8c2cc"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#8e9aa6"/></linearGradient>' +
    '<radialGradient id="scorch-grad"><stop offset="0" stop-color="#000" stop-opacity=".8"/><stop offset=".5" stop-color="#1a0a00" stop-opacity=".45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>' +
    '<radialGradient id="boom-grad"><stop offset="0" stop-color="#fff7c2"/><stop offset=".35" stop-color="#FFC93C"/><stop offset=".7" stop-color="#FF6B35"/><stop offset="1" stop-color="#E5383B" stop-opacity="0"/></radialGradient></defs>';
}

function boxMarkup(sq) {
  const { x, y } = squareCenter(sq);
  return `<g class="box" transform="translate(${x} ${y})"><g class="box-in">` +
    '<rect x="-0.36" y="-0.3" width="0.72" height="0.62" rx="0.1" fill="#8A4FFF" stroke="#fff" stroke-width="0.05"/>' +
    '<rect x="-0.06" y="-0.3" width="0.12" height="0.62" fill="#FFC93C"/>' +
    '<text y="0.16" text-anchor="middle" font-size="0.42" font-weight="900" fill="#fff" font-family="Bungee, sans-serif">?</text></g></g>';
}

export class Board {
  constructor(svg, { onTap } = {}) {
    this.svg = svg;
    this.onTap = onTap;
    this.speed = 1;
    svg.innerHTML = defs() + '<g class="static"></g><g class="boxes"></g><g class="marks"></g><g class="fxl"></g>';
    this.staticG = svg.querySelector('.static');
    // Tokens are HTML "pieces" standing on the tilted board, so they can live in 3D.
    this.piecesEl = document.createElement('div');
    this.piecesEl.className = 'pieces';
    svg.parentElement.appendChild(this.piecesEl);
    this.useArms(4);
    this.boxesG = svg.querySelector('.boxes');
    this.marksG = svg.querySelector('.marks');
    this.fxG = svg.querySelector('.fxl');
    this.els = new Map();   // "red:0" → <div class="piece">
    this.pos = new Map();   // "red:0" → {x, y, s, lift}
    this.targets = [];      // tappable tokens [{c, t}]
    svg.parentElement.parentElement.addEventListener('pointerup', e => this.tap(e));
  }

  // Classic board for 2–4 players, the 5-arm one for 5.
  useArms(n) {
    if (n === this.arms) return;
    this.arms = n;
    useLayout(n);
    this.svg.setAttribute('viewBox', G.view);
    this.piecesEl.style.setProperty('--cells', G.view.split(' ')[2]); // piece size = one cell
    this.staticG.innerHTML = G.draw();
  }

  // Build token elements for the players in this game.
  setPlayers(players) {
    const sig = players.map(p => `${p.color}${p.char}`).join();
    if (sig === this.sig) return;
    this.sig = sig;
    this.piecesEl.innerHTML = '';
    this.els.clear(); this.pos.clear();
    for (const p of players) {
      if (!p.color) continue;
      for (let t = 0; t < 4; t++) {
        const el = document.createElement('div');
        el.className = 'piece';
        el.dataset.ch = p.char || '';
        el.style.setProperty('--c', TEAM[p.color]);
        el.style.setProperty('--d', `${-t * 0.65}s`); // staggers the idle sway
        el.innerHTML = figureHTML(p.char, p.color);
        this.piecesEl.appendChild(el);
        this.els.set(`${p.color}:${t}`, el);
      }
    }
  }

  // The transform that stands a piece at board units `at` ({x, y, s, lift}). Percentages of the
  // piece's own box, so it only ever changes `transform`: no layout, and the GPU can animate it.
  // A figure is taller than a square, so its feet go FOOT cells below the spot's centre: that
  // keeps its face over its own square, not the one behind it. `lift` is a jump height in cells.
  pieceTransform(at) {
    const vb = this.svg.viewBox.baseVal;
    const s = at.s == null ? 1 : at.s;
    const x = ((at.x - vb.x) / BW) * 100, y = ((at.y + FOOT * s - vb.y) / BH) * 100;
    const lift = (-(at.lift || 0) / BH) * 100;
    return `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%) translate(-50%, -100%) translateY(${lift.toFixed(2)}%) scale(${(s).toFixed(3)}, ${(s * UPRIGHT).toFixed(3)})`;
  }

  place(k, at) {
    const el = this.els.get(k);
    if (!el) return;
    this.pos.set(k, at);
    el.style.transform = this.pieceTransform(at);
  }

  // Hop piece k through `stops` (board units, the first is where it starts), one hop per stop,
  // `ms` each. The whole path is a single Web Animation, so the GPU plays it: it stays smooth
  // even while the phone is busy with sounds and speech bubbles. onStep fires as each hop starts.
  // grow: how much bigger the piece gets while it travels (it grows on the first hop). hold: ms it
  // stays big after landing, then shrinks back; with no hold it shrinks during the last hop.
  // onArrive fires on the last landing.
  async glide(k, stops, ms, height, { onStep, onArrive, grow = 1, hold = 0 } = {}) {
    const el = this.els.get(k);
    if (!el || stops.length < 2) return;
    this.piecesEl.appendChild(el); // drawn on top of the pieces it passes
    const n = stops.length - 1, last = stops[n];
    ms /= this.speed; hold /= this.speed;
    if (document.hidden || !el.animate || ms < 5) {
      for (let i = 0; i < n; i++) onStep && onStep();
      onArrive && onArrive();
      this.place(k, last);
      return;
    }
    const walk = n * ms, total = walk + hold;
    const ease = u => u * u * (3 - 2 * u);
    const clamp = u => Math.max(0, Math.min(1, u));
    const size = t => 1 + (grow - 1) * Math.min(ease(clamp(t / (0.6 * ms))), hold ? 1 : ease(clamp((walk - t) / (0.6 * ms))));
    const frames = [];
    for (let i = 0; i < n; i++) {
      const a = stops[i], b = stops[i + 1], sa = a.s == null ? 1 : a.s, sb = b.s == null ? 1 : b.s;
      for (let j = 0; j < STEP_SAMPLES; j++) {
        const u = j / STEP_SAMPLES, e = ease(u), t = (i + u) * ms; // smooth take-off and landing
        frames.push({ offset: t / total, transform: this.pieceTransform({
          x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, s: (sa + (sb - sa) * e) * size(t), lift: Math.sin(Math.PI * u) * height,
        }) });
      }
    }
    const ls = last.s == null ? 1 : last.s;
    if (hold) {
      frames.push({ offset: walk / total, transform: this.pieceTransform({ ...last, s: ls * grow }) });
      frames.push({ offset: (walk + hold * 0.6) / total, transform: this.pieceTransform({ ...last, s: ls * grow }), easing: 'cubic-bezier(0.3, 1.5, 0.6, 1)' });
    }
    frames.push({ offset: 1, transform: this.pieceTransform(last) });
    const anim = el.animate(frames, { duration: total, easing: 'linear' });
    const timers = [];
    for (let i = 0; i < n && onStep; i++) {
      if (i === 0) onStep(); else timers.push(setTimeout(onStep, ms * i));
    }
    if (onArrive) timers.push(setTimeout(onArrive, walk));
    await Promise.race([anim.finished.catch(() => {}), new Promise(r => setTimeout(r, total + 300))]);
    timers.forEach(clearTimeout);
    this.place(k, last);
    anim.cancel();
  }

  // Snap everything to where the state says it is (with stacking for shared squares).
  layout(state) {
    this.setPlayers(state.players);
    const groups = new Map();
    for (const c of Object.keys(state.tokens || {})) {
      state.tokens[c].forEach((p, t) => {
        const at = spot(c, p, t);
        const k = p === YARD || p === HOME ? `${c}:${t}` : `${at.x},${at.y}`;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push({ k: `${c}:${t}`, at });
      });
    }
    const OFF = { 2: [[-0.2, -0.16], [0.2, 0.16]], 3: [[-0.2, -0.18], [0.2, -0.18], [0, 0.2]], 4: [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]] };
    for (const list of groups.values()) {
      const n = Math.min(list.length, 4);
      list.forEach(({ k, at }, i) => {
        if (n === 1) return this.place(k, at);
        const [dx, dy] = OFF[n][i % 4];
        this.place(k, { x: at.x + dx, y: at.y + dy, s: 0.68 });
      });
    }
    // Draw tokens further down the board on top, so stacks read naturally.
    [...this.els.entries()].sort((a, b) => (this.pos.get(a[0])?.y || 0) - (this.pos.get(b[0])?.y || 0))
      .forEach(([, el]) => this.piecesEl.appendChild(el));
    this.boxesG.innerHTML = (state.boxes || []).map(boxMarkup).join('');
    const live = (state.phase === 'roll' || state.phase === 'move') && state.players[state.turn] ? `${state.players[state.turn].color}:` : '-';
    for (const [k, el] of this.els) {
      el.classList.toggle('shielded', !!(state.shields && state.shields[k]));
      el.classList.toggle('turn', k.startsWith(live)); // the current player's tokens sway
    }
    this.svg.querySelectorAll('.yard-glow').forEach(g => {
      const cur = state.players[state.turn];
      g.classList.toggle('on', (state.phase === 'roll' || state.phase === 'move') && !!cur && cur.color === g.dataset.c);
    });
  }

  // Tokens the local player may tap right now. mode: 'move' | 'kaboom' | null
  highlight(list = [], mode = null, blast = null) {
    this.targets = list;
    this.mode = mode;
    for (const [k, el] of this.els) {
      const on = list.some(o => `${o.c}:${o.t}` === k);
      el.classList.toggle('can', on && mode === 'move');
      el.classList.toggle('aim', on && mode === 'kaboom');
    }
    this.marksG.innerHTML = '';
    if (mode === 'kaboom' && blast) {
      for (const { sq } of blast) {
        const { x, y } = squareCenter(sq);
        this.marksG.insertAdjacentHTML('beforeend', `<rect class="blast-zone" x="${x - 0.5}" y="${y - 0.5}" width="1" height="1" transform="rotate(${G.ANG[sq]} ${x} ${y})"/>`);
      }
    }
  }

  // The board is tilted in 3D, so hit-test with the pieces' on-screen boxes (which the
  // browser projects for us) instead of mapping the tap back into board units.
  tap(e) {
    if (!this.targets.length || !this.onTap) return;
    const cell = this.svg.getBoundingClientRect().width / this.svg.viewBox.baseVal.width;
    let best = null, bestD = 1.4 * cell;
    for (const o of this.targets) {
      const el = this.els.get(`${o.c}:${o.t}`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height * 0.4 - e.clientY);
      if (d < bestD) { bestD = d; best = o; }
    }
    if (best) this.onTap(best);
  }

  // ---------- animation ----------
  wait(ms) { return new Promise(r => setTimeout(r, ms / this.speed)); }

  tween(ms, fn) {
    ms /= this.speed;
    return new Promise(res => {
      if (document.hidden || ms < 5) { fn(1); return res(); }
      const t0 = performance.now();
      const step = now => {
        const u = Math.max(0, Math.min(1, (now - t0) / ms));
        fn(u);
        if (u < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }

  async hop(k, to, ms = 150, height = 0.35, opts = {}) {
    await this.glide(k, [this.pos.get(k) || to, to], ms, height, opts);
  }

  // Walk a token from step `from` to step `to`, one square at a time.
  // `strike` (a kill is coming): the last step is a zoomed-in slow-motion sword strike.
  async walk(c, t, from, to, { fast = false, onStep, onLand, strike = null } = {}) {
    const k = `${c}:${t}`;
    const el = this.els.get(k);
    this.place(k, from === YARD ? spot(c, YARD, t) : spot(c, from, t));
    if (from === YARD) {
      onStep && onStep();
      if (el) el.classList.add('jump');
      await this.hop(k, spot(c, to, t), 420, 1.3, { grow: 1.5, hold: 250 }); // out of the yard, frog legs
      if (el) el.classList.remove('jump');
      return;
    }
    const dir = to > from ? 1 : -1;
    const ms = fast ? FAST_STEP_MS : STEP_MS;
    // One leg step per square: the CSS walk cycles last two steps (left foot, right foot).
    if (el) { el.style.setProperty('--step', `${Math.round(ms / this.speed)}ms`); el.classList.add('walking'); }
    const last = strike && to > from ? to - 1 : to;
    const bounce = (el && BOUNCE[el.dataset.ch]) || 1;
    const stops = [this.pos.get(k)];
    for (let p = from + dir; dir > 0 ? p <= last : p >= last; p += dir) stops.push(spot(c, p, t));
    const pose = !fast && !strike;
    // Arrived: stop walking and strike a pose in character (.piece.land in style.css), still big.
    const onArrive = () => {
      if (!el) return;
      el.classList.remove('walking');
      if (pose) { el.classList.remove('land'); void el.offsetWidth; el.classList.add('land'); setTimeout(() => el.classList.remove('land'), POSE_MS / this.speed); onLand && onLand(); }
    };
    await this.glide(k, stops, ms, (fast ? 0.18 : 0.45) * bounce, { onStep, onArrive, grow: fast ? 1.3 : GROW, hold: pose ? POSE_MS : 0 });
    if (el) el.classList.remove('walking');
    if (last !== to) return this.strike(c, t, to, strike);
  }

  // Teleport-style flight straight to step `to` (mystery box swaps).
  async walkFly(c, t, to) {
    await this.hop(`${c}:${t}`, spot(c, to, t), 700, 2.5);
  }

  // Cinematic camera: 'zoom' glides in on square sq, 'cut' jumps there like a TV serial
  // (hard cut, then a slow push-in), null returns to the resting 3D view. The origin stays
  // centred and a translate brings the square to the middle, so moves between shots stay smooth.
  camera(mode, sq, zoom = 2.3, rz = 0) {
    const el = this.svg.parentElement;
    el.classList.remove('cut');
    if (!mode) { el.style.removeProperty('--cam'); return; }
    const { x, y } = squareCenter(sq);
    const vb = this.svg.viewBox.baseVal;
    const dx = 50 - ((x - vb.x) / vb.width) * 100, dy = 50 - ((y - vb.y) / vb.height) * 100;
    el.style.setProperty('--cam', `perspective(800px) rotateX(26deg) rotateZ(${rz}deg) scale(${zoom}) translate(${dx.toFixed(2)}%, ${dy.toFixed(2)}%)`);
    if (mode === 'cut') { void el.offsetWidth; el.classList.add('cut'); }
  }

  // Zoom in, take the last step in slow motion, then a sword comes down with a flash of light.
  async strike(c, t, to, { onCut, onZoom, onImpact, weapon } = {}) {
    const sq = square(c, to);
    // Indian TV serial: three hard cuts pushing in — on the hunter, on the prey, then closer. Dhan, dhan, DHAN!
    const cuts = [[square(c, to - 1), 1.6, -7], [sq, 2.1, 6], [sq, 2.6, 0]];
    for (let i = 0; i < cuts.length; i++) {
      this.camera('cut', ...cuts[i]);
      onCut && onCut(i);
      if (i === 1) this.pop(sq, '😱');
      await this.wait(380);
    }
    this.camera('zoom', sq);
    onZoom && onZoom();
    await this.wait(200);
    await this.hop(`${c}:${t}`, spot(c, to, t), 550, 0.7);
    const { x, y } = squareCenter(sq);
    const g = document.createElementNS(SVGNS, 'g');
    g.setAttribute('transform', `translate(${x} ${y})`);
    g.innerHTML = `<g class="sword">${weapon ? `<text font-size="1.7" text-anchor="middle" y="-0.5" transform="rotate(40)">${weapon}</text>` : SWORD}</g><circle class="flash" r="0" fill="#fff"/>` +
      [0, 1, 2].map(i => `<path class="slashline" d="M-1 -0.6 L1 0.6" stroke="#fff" stroke-width="0.1" stroke-linecap="round" opacity="0" transform="rotate(${-28 + i * 24})"/>`).join('');
    this.fxG.appendChild(g);
    const sword = g.querySelector('.sword'), flash = g.querySelector('.flash'), lines = g.querySelectorAll('.slashline');
    await this.tween(380, u => { // raised at the upper right, then swung down through the token
      const e = u * u * u;
      sword.setAttribute('transform', `translate(${(1.1 - 0.35 * e).toFixed(3)} ${(-1.2 + 0.45 * e).toFixed(3)}) rotate(${(20 - 155 * e).toFixed(1)})`);
    });
    onImpact && onImpact();
    await this.tween(450, u => {
      flash.setAttribute('r', (2.6 * Math.sqrt(u)).toFixed(3));
      flash.setAttribute('opacity', (1 - u).toFixed(3));
      lines.forEach(l => { l.setAttribute('opacity', (u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4).toFixed(3)); l.setAttribute('stroke-width', (0.14 * (1 - u) + 0.02).toFixed(3)); });
      sword.setAttribute('opacity', (1 - u * u).toFixed(3));
    });
    g.remove();
  }

  // Kaboom: shoot the piece up off the top of the screen spinning, then drop it into its yard.
  async launch(c, t) {
    const k = `${c}:${t}`, el = this.els.get(k);
    if (!el) return;
    el.classList.add('spinning');
    const from = this.pos.get(k) || spot(c, YARD, t);
    const home = spot(c, YARD, t);
    const fly = async (a, b, ms) => {
      if (!el.animate || document.hidden) return;
      const anim = el.animate([{ transform: this.pieceTransform(a) }, { transform: this.pieceTransform(b) }],
        { duration: ms / this.speed, easing: 'cubic-bezier(0.55, 0, 1, 0.45)', fill: 'forwards' }); // speeding up, like gravity
      await Promise.race([anim.finished.catch(() => {}), this.wait(ms + 300)]);
      return anim;
    };
    const up = await fly(from, { ...from, lift: 16 }, 650);
    await this.wait(200);
    const down = await fly({ ...home, lift: 16 }, home, 550);
    this.place(k, home);
    if (up) up.cancel();
    if (down) down.cancel();
    el.classList.remove('spinning');
  }

  // A scorch mark where the bomb went off; it fades over a few seconds.
  scorch(sq) {
    const { x, y } = squareCenter(sq);
    const c = document.createElementNS(SVGNS, 'circle');
    c.setAttribute('class', 'scorch');
    c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', '1.6');
    c.setAttribute('fill', 'url(#scorch-grad)');
    this.fxG.appendChild(c);
    setTimeout(() => c.remove(), 7000);
  }

  async flyHome(c, t, ms = 520) {
    await this.hop(`${c}:${t}`, spot(c, YARD, t), ms, 2.2);
  }

  async boom(sq, big = true) {
    const { x, y } = squareCenter(sq);
    const g = document.createElementNS(SVGNS, 'g');
    g.setAttribute('transform', `translate(${x} ${y})`);
    const r0 = big ? 3.2 : 1.1;
    let parts = `<circle class="boom-core" r="0.1" fill="url(#boom-grad)"/>`;
    const n = big ? 14 : 7;
    for (let i = 0; i < n; i++) parts += `<circle class="boom-p" r="${big ? 0.16 : 0.1}" fill="${['#FFC93C', '#FF6B35', '#E5383B', '#2a1747'][i % 4]}"/>`;
    g.innerHTML = parts;
    this.fxG.appendChild(g);
    const core = g.querySelector('.boom-core');
    const ps = [...g.querySelectorAll('.boom-p')].map((el, i) => ({ el, a: (i / n) * Math.PI * 2 + Math.random() * 0.4, d: r0 * (0.6 + Math.random() * 0.5) }));
    await this.tween(big ? 750 : 420, u => {
      const e = 1 - Math.pow(1 - u, 3);
      core.setAttribute('r', (r0 * e).toFixed(3));
      core.setAttribute('opacity', (1 - u * u).toFixed(3));
      for (const p of ps) {
        p.el.setAttribute('cx', (Math.cos(p.a) * p.d * e).toFixed(3));
        p.el.setAttribute('cy', (Math.sin(p.a) * p.d * e + u * u * 0.8).toFixed(3));
        p.el.setAttribute('opacity', (1 - u).toFixed(3));
      }
    });
    g.remove();
  }

  // A little emoji pop above a square (box opening, shield block…)
  async pop(sq, text) {
    const { x, y } = squareCenter(sq);
    const t = document.createElementNS(SVGNS, 'text');
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('font-size', '1');
    t.textContent = text;
    this.fxG.appendChild(t);
    await this.tween(800, u => {
      t.setAttribute('x', x.toFixed(3));
      t.setAttribute('y', (y - 0.2 - u * 1.4).toFixed(3));
      t.setAttribute('opacity', (u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3).toFixed(3));
    });
    t.remove();
  }
}
