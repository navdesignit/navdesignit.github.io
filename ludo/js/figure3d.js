// The gang as little 3D figures for the board: chibi bodies in their own outfits, holding their
// weapons, standing on a base in their team colour, with painted faces that change expression.
// Each figure is a handful of merged meshes (base, legs, torso, arms, head, face, weapon), so the
// 20 on the board stay cheap on a phone. All movement is procedural, in Figure.update().
//
// Coordinates: the figure faces +z, y is up, the bottom of its base is y = 0.

import { THREE, Batch, canvas, texture } from './gfx3d.js';

const R = 0.3;               // head radius
const BASE_H = 0.07;         // the team-colour stand
export const HIP = 0.3;      // hip height above the stand
const NECK = 0.34;           // top of the torso, above the hips
const HEAD_Y = 0.25;         // head centre above the neck
const SHOULDER_X = 0.165, SHOULDER_Y = 0.28;
export const FIG_H = BASE_H + HIP + NECK + HEAD_Y + R; // ~1.26

const SKIN = { ajay: '#C68642', nav: '#D9A066', chechu: '#B5754A', vanshika: '#E0AC69', liu: '#F1C27D' };

// Hex colour helpers in sRGB, so shades look the way they read in the code.
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const dark = (h, k = 0.3) => mix(h, '#000000', k);
const light = (h, k = 0.3) => mix(h, '#ffffff', k);

// ---------------------------------------------------------------- faces

// Each expression is drawn on a 100 × 100 canvas (head centre at 50,50, radius 40) and mapped
// straight onto the front of the head.
export const EXPRS = ['idle', 'blink', 'joy', 'shock', 'evil', 'sad', 'dizzy', 'sleep'];
const INK = '#1d1d1f';

function faceCanvas(char, expr) {
  const c = canvas(256, 256);
  const x = c.getContext('2d');
  x.scale(2.56, 2.56);
  x.lineCap = 'round'; x.lineJoin = 'round';
  const skin = SKIN[char] || SKIN.nav;
  const path = (d, { fill, stroke, w = 2 } = {}) => {
    const p = new Path2D(d);
    if (fill) { x.fillStyle = fill; x.fill(p); }
    if (stroke) { x.strokeStyle = stroke; x.lineWidth = w; x.stroke(p); }
  };
  const ell = (cx, cy, rx, ry, fill, rot = 0) => { x.beginPath(); x.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); x.fillStyle = fill; x.fill(); };

  // cheeks
  if (char !== 'ajay' || expr === 'joy') { ell(25, 62, 7, 4.5, 'rgba(255,107,129,0.38)'); ell(75, 62, 7, 4.5, 'rgba(255,107,129,0.38)'); }
  if (char === 'liu') { ell(77, 66, 3.6, 3.2, '#4392F1'); ell(81, 70, 2, 2, '#33CA7F'); ell(21, 67, 2.4, 2.2, '#ff4fa3'); }

  // eyes
  const eyeOpen = (cx, cy, look = 0, s = 1) => {
    ell(cx, cy, 8 * s, 9.6 * s, '#fff');
    ell(cx + 0.4, cy + 1 + look, 5.6 * s, 7 * s, '#3b2314');
    ell(cx + 0.4, cy + 1.6 + look, 3.4 * s, 4.4 * s, '#0d0806');
    ell(cx + 2.3, cy - 2.6 + look, 2.2, 2.2, '#fff');
    ell(cx - 1.8, cy + 4 + look, 1, 1, 'rgba(255,255,255,0.85)');
    path(`M${cx - 8.5 * s} ${cy - 3} Q${cx} ${cy - 12.5 * s} ${cx + 8.5 * s} ${cy - 3}`, { stroke: INK, w: 2.4 });
  };
  const eyes = { L: 36, R: 64, y: 50 };
  const both = fn => { fn(eyes.L, -1); fn(eyes.R, 1); };
  switch (expr) {
    case 'blink': case 'sleep':
      both(cx => path(`M${cx - 8} ${eyes.y + 1} Q${cx} ${eyes.y + 6} ${cx + 8} ${eyes.y + 1}`, { stroke: INK, w: 2.6 }));
      break;
    case 'joy':
      both(cx => path(`M${cx - 8} ${eyes.y + 4} Q${cx} ${eyes.y - 7} ${cx + 8} ${eyes.y + 4}`, { stroke: INK, w: 3 }));
      break;
    case 'shock':
      both(cx => { ell(cx, eyes.y, 9, 11, '#fff'); ell(cx, eyes.y + 1, 2.6, 3, INK); ell(cx + 1, eyes.y - 0.5, 0.9, 0.9, '#fff'); });
      break;
    case 'dizzy':
      both(cx => path(`M${cx - 6} ${eyes.y - 6} L${cx + 6} ${eyes.y + 6} M${cx + 6} ${eyes.y - 6} L${cx - 6} ${eyes.y + 6}`, { stroke: INK, w: 3 }));
      break;
    case 'sad':
      both(cx => eyeOpen(cx, eyes.y, 2.2));
      both((cx, s) => path(`M${cx + 3 * s} ${eyes.y + 9} q${-1 * s} 8 ${1 * s} 16 q${2 * s} 4 0 8`, { stroke: 'rgba(80,170,255,0.85)', w: 3.2 }));
      break;
    case 'evil':
      both((cx, s) => {
        eyeOpen(cx, eyes.y);
        path(`M${cx - 10} ${eyes.y - 13} L${cx + 10} ${eyes.y - 13} L${cx + 10} ${eyes.y - 1 + 3 * s} L${cx - 10} ${eyes.y - 1 - 3 * s}Z`, { fill: skin });
        path(`M${cx - 9} ${eyes.y - 1 - 3 * s} L${cx + 9} ${eyes.y - 1 + 3 * s}`, { stroke: INK, w: 2.6 });
      });
      break;
    default:
      both(cx => eyeOpen(cx, eyes.y));
  }

  // brows
  const browW = char === 'chechu' ? 4.6 : char === 'ajay' ? 3.6 : 2.6;
  const brows = {
    evil: ['M26 35 L45 41', 'M55 41 L74 35'],
    shock: ['M27 30 Q36 24 45 30', 'M55 30 Q64 24 73 30'],
    sad: ['M27 38 L45 32', 'M55 32 L73 38'],
    dizzy: ['M27 34 Q36 31 45 34', 'M55 34 Q64 31 73 34'],
  }[expr] || {
    ajay: ['M26 35 Q36 30 46 35', 'M54 35 Q64 30 74 35'],
    nav: ['M27 37 Q36 29 45 36', 'M55 36 Q64 29 73 37'],
    chechu: ['M25 37 Q50 27 75 37'],
    vanshika: ['M28 37 Q36 34 44 37', 'M56 33 Q64 25 72 32'],
    liu: ['M29 35 Q36 32 43 35', 'M57 35 Q64 32 71 35'],
  }[char];
  brows.forEach(d => path(d, { stroke: char === 'vanshika' ? '#4a2c1a' : INK, w: browW }));
  if (char === 'vanshika' && (expr === 'idle' || expr === 'evil' || expr === 'joy')) {
    [[26, 46, 22, 43], [28, 44, 25, 40], [74, 46, 78, 43], [72, 44, 75, 40]].forEach(([a, b, c2, d]) => path(`M${a} ${b} L${c2} ${d}`, { stroke: INK, w: 1.8 }));
  }

  // mouth
  const lip = '#5a2a14';
  const my = char === 'chechu' ? 76 : 70;
  switch (expr) {
    case 'joy':
      path(`M37 ${my - 4} Q50 ${my + 16} 63 ${my - 4} Z`, { fill: '#7a1f2b', stroke: lip, w: 2 });
      path(`M40 ${my - 3} L60 ${my - 3} L58 ${my} L42 ${my}Z`, { fill: '#fff' });
      path(`M44 ${my + 6} Q50 ${my + 2} 56 ${my + 6} Q50 ${my + 10} 44 ${my + 6}Z`, { fill: '#ff6b81' });
      break;
    case 'shock': ell(50, my + 2, 5, 7, '#5a1720'); ell(50, my + 5, 3, 2.2, '#ff6b81'); break;
    case 'sad': path(`M40 ${my + 5} Q45 ${my - 2} 50 ${my + 2} Q55 ${my - 2} 60 ${my + 5}`, { stroke: lip, w: 2.8 }); break;
    case 'dizzy': path(`M38 ${my + 2} q3 -4 6 0 t6 0 t6 0 t6 0`, { stroke: lip, w: 2.6 }); break;
    case 'sleep': ell(50, my + 2, 3, 3.6, '#5a1720'); break;
    case 'evil':
      path(`M37 ${my - 1} Q50 ${my + 9} 64 ${my - 5}`, { stroke: lip, w: 3 });
      path(`M60 ${my - 3} l3 4 l2 -6`, { fill: '#fff' });
      break;
    default:
      if (char === 'ajay') { path('M38 68 Q51 77 63 64', { stroke: lip, w: 3 }); x.fillStyle = '#f5b400'; x.fillRect(52, 69, 5, 5); }
      else if (char === 'nav') {
        path('M35 64 Q50 84 65 64 Z', { fill: '#fff', stroke: lip, w: 2.2 });
        path('M50 64.5 L50 72 M44 64.5 L44 71 M56 64.5 L56 71', { stroke: lip, w: 1.2 });
        path('M44 76 Q50 80 56 76 Q50 73 44 76Z', { fill: '#ff6b81' });
      } else if (char === 'chechu') { path('M41 75 Q50 81 59 75', { stroke: lip, w: 2.6 }); x.fillStyle = '#f5b400'; x.fillRect(47, 76, 5, 4); }
      else if (char === 'vanshika') path('M39 67 Q50 77 61 67 Q50 72 39 67Z', { fill: '#c8102e', stroke: '#9b0c23', w: 1 });
      else { path('M43 68 Q50 73 57 68', { stroke: '#7a2e2e', w: 2.6 }); path('M50 70 Q55 78 48 77 Q45 73 50 70Z', { fill: '#ff6b81' }); }
  }
  return c;
}

const faceCache = {};
export function faceTex(char, expr) {
  const k = char + ':' + expr;
  if (!faceCache[k]) faceCache[k] = texture(faceCanvas(char, expr), { aniso: true });
  return faceCache[k];
}

// The front cap of the head sphere, with the texture projected flat from the front.
let decalGeom = null;
function faceGeometry() {
  if (decalGeom) return decalGeom;
  const g = new THREE.SphereGeometry(1, 32, 24, Math.PI / 2 - 1.15, 2.3, Math.PI / 2 - 1.15, 2.3);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.5 + 0.4 * pos.getX(i), 0.5 + 0.4 * pos.getY(i));
  g.scale(R * 1.012, R * 0.952, R * 0.932);
  decalGeom = g;
  return g;
}

// ---------------------------------------------------------------- bodies

const HEAD_S = [R, R * 0.94, R * 0.92];

function legs(char, C) {
  const L = new Batch(), Rt = new Batch();
  const leg = (B, side) => {
    const sole = -HIP + 0.02;
    switch (char) {
      case 'ajay': // skinny jeans, huge white kicks
        B.rod([0, 0.02, 0], [0, sole + 0.07, 0], 0.052, '#2b4a8f', 'cyl');
        B.shape('sph', [0, sole + 0.04, 0.045], [0.085, 0.06, 0.135], '#ffffff');
        B.box([0, sole + 0.005, 0.045], [0.16, 0.026, 0.27], '#cfd3da');
        B.box([side * 0.083, sole + 0.045, 0.03], [0.012, 0.03, 0.12], C);
        break;
      case 'nav': // noodle legs, one red shoe and one blue
        B.rod([0, 0.02, 0], [0, sole + 0.06, 0], 0.04, '#5b6472', 'cyl');
        B.shape('sph', [0, sole + 0.035, 0.035], [0.07, 0.052, 0.115], side < 0 ? '#E5383B' : '#2D6CDF');
        B.box([0, sole + 0.004, 0.035], [0.13, 0.02, 0.22], '#f1f1f1');
        break;
      case 'chechu': // bare shins under the lungi, hawai chappals
        B.rod([0, -0.08, 0], [0, sole + 0.03, 0], 0.048, SKIN.chechu, 'cyl');
        B.box([0, sole + 0.008, 0.03], [0.1, 0.022, 0.2], '#2b6cb0');
        B.box([0, sole + 0.026, 0.06], [0.1, 0.012, 0.02], '#ffffff');
        break;
      case 'vanshika': // red heels
        B.rod([0, 0.02, 0], [0, sole + 0.06, 0], 0.043, SKIN.vanshika, 'cyl');
        B.shape('sph', [0, sole + 0.04, 0.035], [0.055, 0.045, 0.095], '#c8102e');
        B.rod([0, sole + 0.04, -0.04], [0, sole, -0.045], 0.012, '#c8102e');
        break;
      default: { // liu: rainbow stockings, squeaky green clown shoes
        const bands = ['#E5383B', '#FF8A3D', '#F2B705', '#1FA45B', '#1F6FEB', '#8A4FFF'];
        const top = 0.02, bot = sole + 0.06, n = bands.length;
        for (let i = 0; i < n; i++) B.rod([0, top + (bot - top) * (i / n), 0], [0, top + (bot - top) * ((i + 1) / n), 0], 0.045, bands[i], 'cyl');
        B.shape('sph', [0, sole + 0.045, 0.07], [0.09, 0.062, 0.16], '#33CA7F');
        B.shape('sph', [0, sole + 0.07, 0.15], [0.03, 0.03, 0.03], '#ffffff');
      }
    }
  };
  leg(L, -1); leg(Rt, 1);
  return [L, Rt];
}

function torso(char, C) {
  const B = new Batch();
  const skin = SKIN[char];
  B.rod([0, NECK - 0.06, 0], [0, NECK + 0.03, 0], 0.055, skin, 'cyl');
  switch (char) {
    case 'ajay':
      B.shape('cylHi', [0, 0.03, 0], [0.13, 0.08, 0.11], '#2b4a8f');
      B.shape('sphHi', [0, 0.18, 0], [0.165, 0.2, 0.14], C);
      B.shape('torHi', [0, 0.29, 0.07], [0.075, 0.075, 0.075], '#f5b400', [1.25, 0, 0]);
      B.shape('sph', [0, 0.235, 0.14], [0.022, 0.022, 0.012], '#f5b400');
      B.box([0, 0.075, 0.115], [0.2, 0.02, 0.03], '#1b1b1b'); // belt
      break;
    case 'nav':
      B.shape('cylHi', [0, 0.03, 0], [0.125, 0.08, 0.11], '#5b6472');
      B.shape('sphHi', [0, 0.18, 0], [0.165, 0.2, 0.14], C);
      B.shape('torHi', [0, NECK - 0.03, -0.035], [0.1, 0.1, 0.12], dark(C, 0.2), [Math.PI / 2 - 0.3, 0, 0]); // hood
      B.box([0, 0.1, 0.13], [0.15, 0.06, 0.02], dark(C, 0.18)); // pocket
      B.rod([-0.03, 0.29, 0.13], [-0.035, 0.2, 0.145], 0.007, '#ffffff');
      B.rod([0.03, 0.29, 0.13], [0.035, 0.2, 0.145], 0.007, '#ffffff');
      break;
    case 'chechu':
      B.shape('frustum', [0, -0.06, 0], [0.16, 0.2, 0.15], '#f4f1e8', [Math.PI, 0, 0]);
      B.shape('cylHi', [0, -0.13, 0], [0.163, 0.022, 0.153], C);
      B.shape('cylHi', [0, -0.04, 0], [0.152, 0.016, 0.142], dark(C, 0.1));
      B.shape('sphHi', [0, 0.17, 0], [0.2, 0.2, 0.17], C);
      B.shape('sphHi', [0, 0.11, 0.05], [0.17, 0.15, 0.16], C); // the belly
      B.shape('torHi', [0, 0.27, 0.08], [0.085, 0.085, 0.085], '#f5b400', [1.15, 0, 0]);
      B.shape('sph', [0, 0.2, 0.16], [0.028, 0.028, 0.014], '#f5b400');
      break;
    case 'vanshika':
      B.shape('frustum', [0, -0.02, 0], [0.135, 0.12, 0.12], '#1f1f2b', [Math.PI, 0, 0]); // skirt
      B.shape('sphHi', [0, 0.18, 0], [0.155, 0.2, 0.13], '#1f1f2b'); // the court coat
      B.shape('sph', [0, 0.2, 0.065], [0.06, 0.13, 0.07], C); // blouse
      B.box([-0.016, 0.27, 0.128], [0.022, 0.07, 0.01], '#ffffff', [0.25, 0, 0]); // lawyer bands
      B.box([0.016, 0.27, 0.128], [0.022, 0.07, 0.01], '#ffffff', [0.25, 0, 0]);
      B.shape('sph', [-0.09, 0.22, 0.11], [0.03, 0.03, 0.01], '#f5b400');
      break;
    default: // liu: a painter's smock in team colour, splashed with paint
      B.shape('frustum', [0, 0.11, 0], [0.19, 0.4, 0.17], C);
      B.shape('sphHi', [0, 0.27, 0], [0.13, 0.08, 0.11], C);
      B.shape('torHi', [0, 0.31, 0.01], [0.075, 0.075, 0.075], '#ffffff', [Math.PI / 2, 0, 0]);
      [['#4392F1', -0.07, 0.06], ['#FFC93C', 0.06, 0.15], ['#ff4fa3', 0.02, -0.01], ['#33CA7F', -0.03, 0.2]].forEach(([col, px, py]) =>
        B.shape('sph', [px, py, 0.16 - Math.abs(py - 0.1) * 0.25], [0.035, 0.03, 0.012], col));
  }
  return B;
}

function arms(char, C) {
  const sleeve = { ajay: C, nav: C, chechu: C, vanshika: '#1f1f2b', liu: C }[char];
  const long = char === 'nav' || char === 'vanshika';
  const skin = SKIN[char];
  const one = () => {
    const B = new Batch();
    B.shape('sph', [0, 0, 0], [0.058, 0.058, 0.058], sleeve);
    B.rod([0, 0, 0], [0, -0.13, 0], 0.052, sleeve, 'cyl');
    B.rod([0, -0.13, 0], [0, -0.215, 0], 0.042, long ? sleeve : skin, 'cyl');
    if (long) B.shape('cylHi', [0, -0.205, 0], [0.046, 0.02, 0.046], char === 'vanshika' ? '#ffffff' : dark(C, 0.2));
    B.shape('sph', [0, -0.245, 0], [0.05, 0.05, 0.05], skin);
    return B;
  };
  return [one(), one()];
}

// The weapon, built around the grip in the right hand.
function weapon(char) {
  const B = new Batch();
  switch (char) {
    case 'ajay': // 🏏
      B.rod([0, 0.04, 0], [0, -0.1, 0], 0.02, '#202020', 'cyl');
      B.box([0, -0.26, 0], [0.04, 0.32, 0.1], '#E3C08D');
      B.box([0, -0.26, -0.03], [0.044, 0.3, 0.035], '#cfa76a');
      B.box([0, -0.13, 0.051], [0.03, 0.04, 0.004], '#E5383B');
      break;
    case 'nav': // 🔫 the water gun
      B.box([0, -0.03, 0.06], [0.05, 0.07, 0.17], '#FF8A3D');
      B.shape('cylHi', [0, 0.03, 0.04], [0.035, 0.08, 0.035], '#33CA7F', [Math.PI / 2, 0, 0]);
      B.rod([0, -0.025, 0.14], [0, -0.025, 0.24], 0.016, '#2D6CDF');
      B.box([0, -0.09, 0.0], [0.04, 0.09, 0.045], '#FF8A3D', [0.3, 0, 0]);
      break;
    case 'chechu': // 🍳 frying pan, egg included
      B.rod([0, 0, 0], [0, -0.02, 0.17], 0.017, '#2a2a2a');
      B.shape('cylHi', [0, -0.025, 0.31], [0.15, 0.03, 0.15], '#222326');
      B.shape('cylHi', [0, -0.009, 0.31], [0.135, 0.004, 0.135], '#3a3b40');
      B.shape('sph', [0.01, -0.003, 0.31], [0.08, 0.012, 0.07], '#ffffff');
      B.shape('sph', [0.015, 0.006, 0.3], [0.032, 0.02, 0.032], '#FFC93C');
      break;
    case 'vanshika': // 🔨 the gavel
      B.rod([0, 0.05, 0], [0, -0.2, 0], 0.018, '#8b5a2b');
      B.shape('cylHi', [0, -0.22, 0], [0.045, 0.17, 0.045], '#6b3e1f', [0, 0, Math.PI / 2]);
      B.shape('cylHi', [0.05, -0.22, 0], [0.048, 0.02, 0.048], '#f5b400', [0, 0, Math.PI / 2]);
      B.shape('cylHi', [-0.05, -0.22, 0], [0.048, 0.02, 0.048], '#f5b400', [0, 0, Math.PI / 2]);
      break;
    default: // 🖌️ the paintbrush
      B.rod([0, 0.08, 0], [0, -0.22, 0], 0.016, '#c68642');
      B.rod([0, -0.22, 0], [0, -0.27, 0], 0.022, '#c9ced6');
      B.shape('cone24', [0, -0.32, 0], [0.03, 0.1, 0.03], '#ff4fa3', [Math.PI, 0, 0]);
  }
  return B;
}

function head(char) {
  const B = new Batch();
  const skin = SKIN[char];
  B.shape('sphHi', [0, 0, 0], HEAD_S, skin);
  B.shape('sph', [-R * 0.97, -0.03, 0], [0.05, 0.068, 0.04], skin);
  B.shape('sph', [R * 0.97, -0.03, 0], [0.05, 0.068, 0.04], skin);
  B.shape('sph', [0, -0.055, R * 0.9], [0.032, 0.026, 0.03], dark(skin, 0.06));
  const tiltBack = (a, col, s = 1.045, y = 0) => B.shape('domeHi', [0, y, -0.005], [R * s, R * 0.95 * s, R * 0.95 * s], col, [-a, 0, 0]);
  switch (char) {
    case 'ajay': {
      tiltBack(0.62, '#1b1b1b');
      [[0, 0.95, -0.1, -0.5], [-0.13, 0.88, -0.05, -0.4], [0.13, 0.88, -0.05, -0.4], [-0.07, 0.86, 0.12, 0.1], [0.07, 0.86, 0.12, 0.1], [0, 0.78, -0.24, -1.1]].forEach(([px, py, pz, rx]) =>
        B.shape('cone', [px, R * py, pz], [0.055, 0.18, 0.055], '#1b1b1b', [rx, 0, px * 2]));
      // the shades, with a glint
      for (const s of [-1, 1]) {
        B.box([s * 0.105, 0.005, R * 0.93], [0.15, 0.095, 0.03], '#0e0e10', [0, s * 0.18, 0]);
        B.box([s * 0.08, 0.025, R * 0.95], [0.06, 0.012, 0.01], '#ffffff', [0, s * 0.18, 0.5]);
        B.rod([s * 0.18, 0.02, R * 0.84], [s * R * 0.98, 0.02, 0.0], 0.008, '#0e0e10');
      }
      B.box([0, 0.02, R * 0.97], [0.05, 0.02, 0.02], '#0e0e10');
      B.rod([0.06, -0.15, R * 0.86], [0.17, -0.11, R * 0.82], 0.007, '#d9b38c'); // toothpick
      break;
    }
    case 'nav': {
      B.shape('box', [-R * 0.9, -0.03, 0.06], [0.03, 0.12, 0.09], '#2b1a10', [0, -0.3, 0]);
      B.shape('box', [R * 0.9, -0.03, 0.06], [0.03, 0.12, 0.09], '#2b1a10', [0, 0.3, 0]);
      B.shape('domeHi', [0, 0.045, 0], [R * 1.06, R * 0.86, R * 1.04], '#2D6CDF', [-0.42, 0, 0]);
      B.shape('cylHi', [0, R * 0.62, -R * 0.98], [0.15, 0.02, 0.13], '#1a4fb8', [-0.55, 0, 0]); // backwards brim
      B.shape('sph', [0, R * 0.92, -R * 0.22], [0.03, 0.022, 0.03], '#1a4fb8');
      break;
    }
    case 'chechu': {
      tiltBack(0.55, '#1a0f0a');
      B.shape('sph', [-R * 0.55, R * 0.6, R * 0.55], [0.12, 0.05, 0.08], '#1a0f0a', [0.4, 0, 0.5]); // side part
      B.box([-R * 0.94, -0.06, 0.03], [0.03, 0.1, 0.06], '#1a0f0a');
      B.box([R * 0.94, -0.06, 0.03], [0.03, 0.1, 0.06], '#1a0f0a');
      for (const s of [-1, 1]) { // the moustache you could sweep the floor with
        B.shape('sph', [s * 0.07, -0.105, R * 0.9], [0.085, 0.034, 0.04], '#1a0f0a', [0, s * 0.35, s * -0.22]);
        B.shape('sph', [s * 0.155, -0.075, R * 0.78], [0.032, 0.032, 0.032], '#1a0f0a');
      }
      break;
    }
    case 'vanshika': {
      tiltBack(0.45, '#f3f0e6', 1.07);
      for (const s of [-1, 1]) {
        for (const [py, pz] of [[0.02, 0.02], [-0.08, 0.02], [-0.18, 0.0], [0.02, -0.1], [-0.08, -0.1], [-0.18, -0.12]]) {
          B.shape('sph', [s * R * 1.0, py, pz], [0.062, 0.062, 0.062], '#f3f0e6');
        }
      }
      B.shape('sph', [0, -0.12, -R * 0.95], [0.12, 0.1, 0.08], '#f3f0e6');
      B.shape('sph', [-R * 0.96, -0.12, 0.08], [0.02, 0.02, 0.02], '#f5b400');
      B.shape('sph', [R * 0.96, -0.12, 0.08], [0.02, 0.02, 0.02], '#f5b400');
      break;
    }
    default: { // liu: black bob with blunt bangs, red beret, round glasses
      B.shape('domeHi', [0, -0.03, 0], [R * 1.13, R * 1.1, R * 1.08], '#141414', [-Math.PI / 2, 0, 0]);
      B.shape('domeHi', [0, 0.0, 0], [R * 1.08, R * 1.02, R * 1.06], '#141414', [-0.22, 0, 0]);
      B.shape('sph', [0, R * 0.68, R * 0.66], [R * 0.98, R * 0.24, R * 0.36], '#141414');
      B.shape('sph', [0.03, R * 1.0, -0.02], [R * 1.06, 0.065, R * 0.96], '#E63946', [0.1, 0, 0.28]);
      B.rod([0.06, R * 1.12, -0.02], [0.08, R * 1.24, -0.02], 0.012, '#E63946');
      for (const s of [-1, 1]) {
        B.shape('torHi', [s * 0.108, 0, R * 0.97], [0.088, 0.088, 0.088], '#222222', [0, s * 0.2, 0]);
        B.rod([s * 0.19, 0.01, R * 0.86], [s * R * 1.0, 0.02, 0.02], 0.008, '#222222');
      }
      B.box([0, 0.005, R * 1.0], [0.04, 0.012, 0.012], '#222222');
    }
  }
  return B;
}

function stand(C) {
  const B = new Batch();
  B.shape('cylHi', [0, 0.022, 0], [0.34, 0.044, 0.34], dark(C, 0.35));
  B.shape('cylHi', [0, 0.052, 0], [0.31, 0.036, 0.31], C);
  B.shape('torHi', [0, 0.07, 0], [0.27, 0.27, 0.27], light(C, 0.55), [Math.PI / 2, 0, 0]);
  return B;
}

// Props shown now and then: the clown kit for the Landu, Nav's lightbulb, a bomb to hold.
function clownKit() {
  const B = new Batch();
  B.shape('sph', [0, -0.055, R * 0.95], [0.052, 0.05, 0.05], '#ff2d3d');
  B.shape('cone24', [0.04, R * 1.18, 0], [0.11, 0.26, 0.11], '#FFC93C', [0, 0, -0.25]);
  B.shape('torHi', [0.026, R * 1.08, 0], [0.1, 0.1, 0.1], '#ff4fa3', [Math.PI / 2, 0, -0.25]);
  B.shape('sph', [0.11, R * 1.42, 0], [0.04, 0.04, 0.04], '#33CA7F');
  return B;
}

const geomCache = {};
function parts(char, color) {
  const k = char + color;
  if (!geomCache[k]) {
    const [legL, legR] = legs(char, color);
    const [armL, armR] = arms(char, color);
    geomCache[k] = {
      legL: legL.geometry(), legR: legR.geometry(), armL: armL.geometry(), armR: armR.geometry(),
      torso: torso(char, color).geometry(), head: head(char).geometry(), weapon: weapon(char).geometry(),
      stand: stand(color).geometry(),
    };
  }
  return geomCache[k];
}
let clownGeom = null;

export const FIG_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.02 });

// ---------------------------------------------------------------- a figure

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const WALK_STYLE = {
  ajay: { leg: 0.75, arm: 0.5, twist: 0.22, lean: -0.08, sway: 0.03 },   // swagger
  nav: { leg: 0.6, arm: 0.2, twist: 0.05, lean: 0.32, sway: 0.02 },      // sneak
  chechu: { leg: 0.45, arm: 0.35, twist: 0.05, lean: 0, sway: 0.22 },    // waddle
  vanshika: { leg: 0.55, arm: 0.35, twist: 0.12, lean: -0.05, sway: 0.1 }, // catwalk
  liu: { leg: 1.0, arm: 1.1, twist: 0.08, lean: 0.05, sway: 0.05 },      // skip
};
const POSE_FACE = { ajay: 'idle', nav: 'evil', chechu: 'joy', vanshika: 'evil', liu: 'joy' };
// How each weapon hangs at rest (bat, gavel and brush point down the arm; gun and pan point ahead).
const WX = { ajay: -0.5, nav: 0.3, chechu: 0.35, vanshika: -0.45, liu: -0.4 };

export class Figure {
  constructor(char, color) {
    this.char = char in SKIN ? char : 'nav';
    this.color = color;
    const P = parts(this.char, color);
    const mk = (g, parent, cast = true) => { const m = new THREE.Mesh(g, FIG_MAT); m.castShadow = cast; parent.add(m); return m; };
    this.root = new THREE.Group();
    this.rig = new THREE.Group();
    this.root.add(this.rig);
    this.stand = mk(P.stand, this.rig);
    this.body = new THREE.Group();
    this.body.position.y = BASE_H + HIP;
    this.rig.add(this.body);
    this.legL = new THREE.Group(); this.legL.position.set(-0.075, 0, 0); mk(P.legL, this.legL);
    this.legR = new THREE.Group(); this.legR.position.set(0.075, 0, 0); mk(P.legR, this.legR);
    this.torso = new THREE.Group(); mk(P.torso, this.torso);
    this.body.add(this.legL, this.legR, this.torso);
    this.armL = new THREE.Group(); this.armL.position.set(-SHOULDER_X, SHOULDER_Y, 0); mk(P.armL, this.armL);
    this.armR = new THREE.Group(); this.armR.position.set(SHOULDER_X, SHOULDER_Y, 0); mk(P.armR, this.armR);
    this.weapon = new THREE.Group(); this.weapon.position.set(0, -0.245, 0); this.weapon.rotation.x = WX[this.char];
    mk(P.weapon, this.weapon);
    this.armR.add(this.weapon);
    this.torso.add(this.armL, this.armR);
    this.neck = new THREE.Group(); this.neck.position.y = NECK;
    this.head = new THREE.Group(); this.head.position.y = HEAD_Y;
    mk(P.head, this.head);
    this.faceMat = new THREE.MeshStandardMaterial({ map: faceTex(this.char, 'idle'), transparent: true, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.face = new THREE.Mesh(faceGeometry(), this.faceMat);
    this.face.renderOrder = 2;
    this.head.add(this.face);
    this.neck.add(this.head);
    this.torso.add(this.neck);
    this.clown = null;

    this.flags = new Set();
    this.classList = { // so app.js can keep toggling classes like it did on the old DOM pieces
      add: (...n) => n.forEach(x => this.flags.add(x)),
      remove: (...n) => n.forEach(x => this.flags.delete(x)),
      toggle: (n, on) => { const v = on === undefined ? !this.flags.has(n) : !!on; if (v) this.flags.add(n); else this.flags.delete(n); return v; },
      contains: n => this.flags.has(n),
    };
    this.dataset = { ch: this.char };
    this.mode = 'idle';     // set by the board: idle | walk | pose | fly | spin | hit | sad | aimgun
    this.walkPhase = 0;
    this.modeT = 0;
    this.t = Math.random() * 10;
    this.expr = null; this.exprUntil = 0; this.baseExpr = 'idle';
    this.blinkAt = 1 + Math.random() * 3;
    this.fidgetAt = 3 + Math.random() * 5;
    this.fidget = 0;
    this.yaw = 0; this.yawTarget = 0;
    this.strikeU = 0;
    this.ch = { legL: 0, legR: 0, legLz: 0, legRz: 0, armLx: 0, armRx: 0, armLz: 0.12, armRz: 0.12, tx: 0, ty: 0, tz: 0, hx: 0, hy: 0, hz: 0, bob: 0, wx: WX[this.char] };
  }

  setMode(m) { if (m !== this.mode) { this.mode = m; this.modeT = 0; } }
  // A face for `ms` (or until changed, with no ms).
  say(expr, ms = 0) { this.expr = expr; this.exprUntil = ms ? this.t + ms / 1000 : Infinity; }
  showClown(on) {
    if (on && !this.clown) {
      clownGeom = clownGeom || clownKit().geometry();
      this.clown = new THREE.Mesh(clownGeom, FIG_MAT);
      this.head.add(this.clown);
    }
    if (this.clown) this.clown.visible = on;
  }
  headWorld(v = new THREE.Vector3()) { return this.head.getWorldPosition(v); }

  update(dt) {
    this.t += dt; this.modeT += dt;
    const t = this.t, f = this.flags, C = this.ch, st = WALK_STYLE[this.char];
    // targets for this frame
    let legL = 0, legR = 0, legLz = 0, legRz = 0, armLx = 0, armRx = 0, armLz = 0.14, armRz = 0.14;
    let tx = 0, ty = 0, tz = 0, hx = 0, hy = 0, hz = 0, bob = 0, wx = WX[this.char], k = 14;
    let face = 'idle';
    const breathe = Math.sin(t * 2.3);
    const mode = this.mode;
    if (mode === 'walk') {
      const p = this.walkPhase * Math.PI, s = Math.sin(p);
      legL = s * st.leg; legR = -legL;
      armLx = -s * st.arm; armRx = s * st.arm * 0.6;
      ty = s * st.twist; tx = st.lean; tz = Math.sin(p) * st.sway;
      bob = Math.abs(Math.cos(p)) * 0.02;
      if (this.char === 'nav') { armLx = -1.1; armRx = -0.9; armLz = 0.5; armRz = 0.5; }
      if (this.char === 'vanshika') { armLz = 0.9; armLx = -0.2; }
      if (this.char === 'liu') { armLz = 0.5 + Math.abs(s) * 0.6; armRz = armLz; }
      hx = -st.lean * 0.5;
      face = this.char === 'nav' ? 'evil' : this.char === 'liu' ? 'joy' : 'idle';
      k = 20;
    } else if (mode === 'sad') { // trudging home with the head down
      const p = this.walkPhase * Math.PI, s = Math.sin(p);
      legL = s * 0.3; legR = -legL; armLx = -s * 0.12; armRx = s * 0.12;
      tx = 0.42; hx = 0.45; hz = Math.sin(t * 1.3) * 0.08; armLz = 0.04; armRz = 0.04;
      face = 'sad'; k = 6;
    } else if (mode === 'pose') {
      const u = Math.min(1, this.modeT / 0.25);
      face = POSE_FACE[this.char];
      switch (this.char) {
        case 'ajay': armLx = -1.25; armRx = -1.25; armLz = -0.95; armRz = -0.95; hz = 0.18; ty = -0.2; wx = 0; break; // arms crossed, too cool
        case 'nav': armLx = -1.2; armRx = -1.2; armLz = -0.55 + Math.sin(t * 22) * 0.12; armRz = -0.55 - Math.sin(t * 22) * 0.12; tx = 0.2; hx = 0.1; break; // rubbing hands
        case 'chechu': armLx = -0.5; armRx = -0.5; armLz = -0.3; armRz = -0.3; tz = Math.sin(t * 18) * 0.06; bob = Math.abs(Math.sin(t * 18)) * 0.03; hx = -0.25; break; // belly laugh
        case 'vanshika': armLz = 1.0; armLx = -0.2; armRx = -2.5 + Math.abs(Math.sin(this.modeT * 7)) * 1.6; hz = -0.15; tz = 0.06; break; // order, order
        default: armLz = 2.6 * u; armRz = 2.6 * u; legLz = -0.45 * u; legRz = 0.45 * u; bob = 0.12 * Math.sin(Math.min(1, this.modeT / 0.4) * Math.PI); break; // star jump
      }
    } else if (mode === 'fly') {
      armLz = 2.4; armRz = 2.4; legL = -0.5; legR = 0.3; face = 'joy';
    } else if (mode === 'spin' || f.has('spinning')) {
      armLz = 2.8; armRz = 2.8; legLz = -0.6; legRz = 0.6; face = 'shock';
    } else if (mode === 'jump' || f.has('jump')) {
      legL = -0.6; legR = -0.6; legLz = -0.6; legRz = 0.6; armLz = 2.2; armRz = 2.2; face = 'joy';
    } else if (f.has('hit')) {
      legL = Math.sin(t * 24) * 0.9; legR = -legL; armLz = 1.6 + Math.sin(t * 20) * 0.6; armRz = 3.2 - armLz; face = 'dizzy';
    } else if (mode === 'strike') { // weapon raised high (strikeU 0), then brought down (1)
      const u = this.strikeU;
      armRx = -2.9 + 2.5 * u; armRz = 0.25; armLz = 0.6; tx = -0.15 + 0.4 * u; ty = 0.3 - 0.5 * u; face = 'evil'; k = 40;
    } else if (mode === 'aimgun') {
      armRx = -1.55; armLx = -1.45; armLz = -0.35; armRz = 0.05; hx = 0.1; wx = -1.55; face = 'evil'; tx = 0.1;
    } else if (f.has('frozen')) {
      armLz = 0.5; armRz = 0.5; armLx = -0.4; armRx = -0.4; tz = Math.sin(t * 40) * 0.015; face = 'shock'; k = 30;
    } else if (f.has('sleeping')) {
      tx = 0.3; hx = 0.55; hz = 0.3; armLz = 0.05; armRz = 0.05; face = 'sleep'; k = 4;
      bob = (breathe * 0.5 + 0.5) * 0.01;
    } else if (f.has('fuse')) {
      armLx = -2.4; armRx = -2.4; armLz = -0.3; armRz = -0.3; tz = Math.sin(t * 50) * 0.03; face = 'shock';
    } else if (f.has('aim')) {
      tz = Math.sin(t * 30) * 0.04; armLz = 0.9; armRz = 0.9; face = 'shock';
    } else if (f.has('gasp')) {
      armLx = -1.6; armRx = -1.6; armLz = -0.2; armRz = -0.2; hx = -0.15; face = 'shock'; tz = Math.sin(t * 26) * 0.03;
    } else if (f.has('can')) { // a token you can move runs on the spot
      const p = t * 9;
      legL = Math.sin(p) * 0.7; legR = -legL; armLx = -Math.sin(p) * 0.8; armRx = Math.sin(p) * 0.8;
      bob = Math.abs(Math.sin(p)) * 0.05; tx = 0.12; face = 'joy'; k = 22;
    } else {
      // idle: breathe, look around if it's your turn, and fidget now and then
      bob = breathe * 0.006;
      armLz = 0.14 + breathe * 0.03; armRz = 0.14 + breathe * 0.03;
      if (f.has('turn')) { hy = Math.sin(t * 1.4) * 0.45; tz = Math.sin(t * 2.1) * 0.05; }
      if (f.has('flip')) { /* handled below */ }
      if (t > this.fidgetAt) { this.fidget = 1.2; this.fidgetAt = t + 4 + Math.random() * 6; }
      if (this.fidget > 0) {
        this.fidget -= dt;
        const q = Math.sin(t * 16);
        switch (this.char) {
          case 'ajay': legR = Math.max(0, q) * -0.35; break;                         // foot tap
          case 'nav': legLz = 0.22 + q * 0.12; legRz = -0.22 - q * 0.12; break;       // knee knock
          case 'chechu': legL = -0.8; armLx = -0.8; armLz = -0.6 + q * 0.1; break;    // leg scratch
          case 'vanshika': legR = 0.3 + Math.max(0, q) * 0.25; break;                 // heel tap
          default: legL = q * 0.5; legR = -q * 0.5; armLz = 1 + q * 0.4; armRz = 1 - q * 0.4; bob = Math.abs(q) * 0.04; // a little jig
        }
      }
    }
    // ease every channel toward its target
    C.legL = damp(C.legL, legL, k, dt); C.legR = damp(C.legR, legR, k, dt);
    C.legLz = damp(C.legLz, legLz, k, dt); C.legRz = damp(C.legRz, legRz, k, dt);
    C.armLx = damp(C.armLx, armLx, k, dt); C.armRx = damp(C.armRx, armRx, k, dt);
    C.armLz = damp(C.armLz, armLz, k, dt); C.armRz = damp(C.armRz, armRz, k, dt);
    C.tx = damp(C.tx, tx, k, dt); C.ty = damp(C.ty, ty, k, dt); C.tz = damp(C.tz, tz, k, dt);
    C.hx = damp(C.hx, hx, k * 0.7, dt); C.hy = damp(C.hy, hy, k * 0.5, dt); C.hz = damp(C.hz, hz, k * 0.7, dt);
    C.bob = damp(C.bob, bob, k, dt); C.wx = damp(C.wx, wx, k, dt);

    this.legL.rotation.set(C.legL, 0, C.legLz);
    this.legR.rotation.set(C.legR, 0, C.legRz);
    this.armL.rotation.set(C.armLx, 0, -C.armLz); // + on armLz/armRz means away from the body
    this.armR.rotation.set(C.armRx, 0, C.armRz);
    this.weapon.rotation.x = C.wx;
    this.torso.rotation.set(C.tx, C.ty, C.tz);
    this.torso.scale.set(1 + breathe * 0.008, 1 - breathe * 0.012, 1);
    this.head.rotation.set(C.hx, C.hy, C.hz);
    this.body.position.y = BASE_H + HIP + C.bob;
    if (f.has('flip')) this.body.rotation.x = -Math.min(1, (this.flipT = (this.flipT || 0) + dt) / 0.8) * Math.PI * 2;
    else { this.flipT = 0; this.body.rotation.x = f.has('hit') ? -1.35 : 0; }
    this.body.position.z = f.has('hit') ? -0.15 : 0;
    this.yaw = damp(this.yaw, this.yawTarget, mode === 'walk' ? 16 : 6, dt);
    this.root.rotation.y = this.yaw;
    this.showClown(f.has('landu'));

    // face: a forced expression, else the mode's, with blinks on the open-eyed ones
    if (this.expr && t > this.exprUntil) this.expr = null;
    let want = this.expr || (face === 'idle' ? this.baseExpr : face);
    if (t > this.blinkAt) { this.blinkUntil = t + 0.12; this.blinkAt = t + 2 + Math.random() * 3.5; }
    if (t < (this.blinkUntil || 0) && (want === 'idle' || want === 'evil' || want === 'sad')) want = 'blink';
    if (want !== this.shownExpr) { this.shownExpr = want; this.faceMat.map = faceTex(this.char, want); }
  }
}

// Every texture a game might show, made up front so nothing hitches mid-move.
export function warmFaces(chars) {
  for (const c of chars) for (const e of EXPRS) faceTex(c, e);
}
