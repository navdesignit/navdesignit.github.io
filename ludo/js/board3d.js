// The board in real 3D (three.js): a thick board on a table, raised tiles that light up and dip
// under every step, the gang as 3D figures (figure3d.js), gift boxes bobbing on the track, and
// every show the game puts on: walks, kills, Kabooms, gift openings, the sniper, Hellfire and
// Ghar Wapsi. It has the same interface as the flat Board in board.js, which app.js falls back
// to when a phone has no WebGL.
//
// Board units are the flat board's cells (spot() and squareCenter() in board.js); in the world
// a cell is 1 unit, x is x, the board's y is z (towards the camera), and y is up.

import { THREE, Batch, MAT, canvas, texture, radialTexture, Particles, emojiTexture, textSprite, setMaxAniso, FONT } from './gfx3d.js';
import { START, SAFE, YARD, HOME, LAST_TRACK, square } from './engine.js';
import { TEAM, TINT, spot, squareCenter, layoutOf, useLayout } from './board.js';
import { Figure, FIG_MAT, FIG_H, warmFaces, mix } from './figure3d.js';

const V3 = THREE.Vector3;
const TOP = 0.14;           // top of the track tiles, where figures stand
const YARD_TOP = 0.17, HOME_TOP = 0.17;
const FIG = 1.4;            // figure scale on a square
const FOV = 40, PITCH = 0.78; // resting camera: looking down at ~45°
const HEAD_C = FIG_H - 0.3;   // middle of a figure's head, in figure units
const GROW = 1.5, STEP_MS = 190, FAST_STEP_MS = 80, POSE_MS = 700;
const BOUNCE = { ajay: 1, nav: 0.8, chechu: 0.45, vanshika: 0.7, liu: 1.7 };
export const TIER_COLOR = { common: '#4FC3F7', rare: '#B67CFF', epic: '#FFC93C', legendary: '#ff4fa3', cursed: '#7CFF6B' };
const WRAPS = [['#8A4FFF', '#FFC93C'], ['#E5383B', '#ffffff'], ['#1FA45B', '#FFC93C'], ['#1F6FEB', '#ff4fa3'], ['#FF8A3D', '#ffffff'], ['#ff4fa3', '#ffffff'], ['#00AFCA', '#FFC93C']];

const KEEP_QUALITY = new URLSearchParams(location.search).has('hq');
const ease = u => u * u * (3 - 2 * u);
const easeOut = u => 1 - Math.pow(1 - u, 3);
const easeIn = u => u * u * u;
const lerp = (a, b, u) => a + (b - a) * u;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];

// ---------------------------------------------------------------- shapes and textures

function roundRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function starShape(R, r) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r : R;
    if (i) s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return s;
}
function arrowShape() {
  const s = new THREE.Shape();
  [[-0.28, -0.13], [0.06, -0.13], [0.06, -0.28], [0.32, 0], [0.06, 0.28], [0.06, 0.13], [-0.28, 0.13]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  return s;
}
// A flat shape in board coordinates (x, y→z), extruded upwards from y = 0.
function slab(shape, depth, bevel = 0, curve = 6) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: curve });
  g.rotateX(Math.PI / 2);
  g.translate(0, depth + bevel, 0);
  return g;
}
const at = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), ry), new V3(s, s, s));

function gradientSky() {
  const c = canvas(4, 256), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#3a1d6e'); g.addColorStop(0.55, '#1f1040'); g.addColorStop(1, '#0d0719');
  x.fillStyle = g; x.fillRect(0, 0, 4, 256);
  return texture(c, { aniso: false });
}
function tableTex(round) {
  const n = 1024, c = canvas(n, n), x = c.getContext('2d');
  const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, 'rgba(70,40,120,0.9)'); g.addColorStop(0.55, 'rgba(40,20,72,0.55)'); g.addColorStop(1, 'rgba(20,10,36,0)');
  x.fillStyle = g; x.fillRect(0, 0, n, n);
  // a soft contact shadow under the board. It's the blurred shadow of a shape drawn off the canvas:
  // shadowBlur works in every browser, ctx.filter doesn't (Safari ignores it and paints a hard slab).
  const b = n * 0.42, off = n * 2;
  x.save();
  x.shadowColor = 'rgba(0,0,0,0.75)';
  x.shadowBlur = 56; // = blur(28px)
  x.shadowOffsetX = off;
  x.fillStyle = '#000';
  x.beginPath();
  if (round) x.arc(n / 2 - off, n / 2 + 10, b * 1.02, 0, Math.PI * 2);
  else if (x.roundRect) x.roundRect(n / 2 - b - off, n / 2 - b + 14, b * 2, b * 2, 40); else x.rect(n / 2 - b - off, n / 2 - b + 14, b * 2, b * 2);
  x.fill();
  x.restore();
  // a scatter of faint sparkles on the cloth
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,220,160,${Math.random() * 0.14})`; x.fillRect(Math.random() * n, Math.random() * n, 2, 2); }
  return texture(c);
}
function glowFrame(round) {
  const n = 256, c = canvas(n, n), x = c.getContext('2d');
  x.strokeStyle = '#fff'; x.lineWidth = 10; x.shadowColor = '#fff'; x.shadowBlur = 26;
  x.beginPath();
  if (round) x.arc(n / 2, n / 2, n * 0.38, 0, Math.PI * 2);
  else if (x.roundRect) x.roundRect(n * 0.12, n * 0.12, n * 0.76, n * 0.76, 30); else x.rect(n * 0.12, n * 0.12, n * 0.76, n * 0.76);
  x.stroke(); x.stroke();
  return texture(c, { aniso: false });
}
function raysTex() {
  const n = 256, c = canvas(n, n), x = c.getContext('2d');
  x.translate(n / 2, n / 2);
  for (let i = 0; i < 14; i++) {
    x.rotate((Math.PI * 2) / 14);
    const g = x.createLinearGradient(0, 0, 0, -n / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(-10, -n / 2); x.lineTo(10, -n / 2); x.closePath(); x.fill();
  }
  const r = x.createRadialGradient(0, 0, 0, 0, 0, n * 0.22);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = r; x.fillRect(-n / 2, -n / 2, n, n);
  return texture(c, { aniso: false });
}
function ringTex() {
  const n = 128, c = canvas(n, n), x = c.getContext('2d');
  const g = x.createRadialGradient(n / 2, n / 2, n * 0.3, n / 2, n / 2, n / 2);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.75, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, n, n);
  return texture(c, { aniso: false });
}
// A numbered disc for the steps a token takes (team colour, white number), cached.
const numCache = new Map();
function numTex(n, color) {
  const key = n + color;
  if (!numCache.has(key)) {
    const S = 128, c = canvas(S, S), x = c.getContext('2d');
    x.beginPath(); x.arc(S / 2, S / 2, S * 0.43, 0, Math.PI * 2);
    x.fillStyle = color; x.fill();
    x.lineWidth = S * 0.07; x.strokeStyle = '#ffffff'; x.stroke();
    x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `${Math.round(S * 0.5)}px ${FONT}`;
    x.lineWidth = S * 0.06; x.strokeStyle = 'rgba(0,0,0,0.35)'; x.strokeText(String(n), S / 2, S * 0.53);
    x.fillText(String(n), S / 2, S * 0.53);
    numCache.set(key, texture(c, { aniso: false }));
  }
  return numCache.get(key);
}
const discGeo = new THREE.PlaneGeometry(0.64, 0.64).rotateX(-Math.PI / 2);

function beamTex() {
  const c = canvas(4, 128), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 4, 128);
  return texture(c, { aniso: false });
}

const bubbleMat = new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color('#7fd8ff') }, time: { value: 0 } },
  vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform vec3 color; uniform float time; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.0); float band = 0.5 + 0.5 * sin(vN.y * 9.0 + time * 3.0); gl_FragColor = vec4(color * (0.5 + f + band * 0.15), 0.08 + 0.7 * f);\n#include <colorspace_fragment>\n}',
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
});
const iceMat = new THREE.MeshStandardMaterial({ color: '#cdefff', transparent: true, opacity: 0.55, roughness: 0.08, metalness: 0.1, emissive: '#5fb7ff', emissiveIntensity: 0.25, depthWrite: false });
const glowMat = (map, color, opacity = 1) => new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity });

function giftBatches(sq) {
  const [wrap, rib] = WRAPS[sq % WRAPS.length];
  const body = new Batch(), lid = new Batch();
  body.box([0, 0.19, 0], [0.46, 0.38, 0.46], wrap);
  body.box([0, 0.19, 0], [0.1, 0.385, 0.468], rib);
  body.box([0, 0.19, 0], [0.468, 0.385, 0.1], rib);
  lid.box([0, 0, 0], [0.53, 0.11, 0.53], mix(wrap, '#ffffff', 0.12));
  lid.box([0, 0, 0], [0.1, 0.116, 0.54], rib);
  lid.box([0, 0, 0], [0.54, 0.116, 0.1], rib);
  lid.shape('torHi', [-0.085, 0.1, 0], [0.085, 0.085, 0.13], rib, [0, Math.PI / 2, 0.7]);
  lid.shape('torHi', [0.085, 0.1, 0], [0.085, 0.085, 0.13], rib, [0, Math.PI / 2, -0.7]);
  lid.shape('sph', [0, 0.085, 0], [0.05, 0.05, 0.05], rib);
  return { body: body.geometry(), lid: lid.geometry(), wrap };
}

function rocketMesh() {
  const B = new Batch();
  B.shape('cylHi', [0, -0.35, 0], [0.16, 0.6, 0.16], '#f4f4f7');
  B.shape('cone24', [0, 0.1, 0], [0.16, 0.3, 0.16], '#E5383B');
  B.shape('cylHi', [0, -0.25, 0], [0.165, 0.06, 0.165], '#E5383B');
  B.shape('sph', [0, -0.3, 0.15], [0.06, 0.06, 0.03], '#4FC3F7');
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; B.box([Math.sin(a) * 0.17, -0.58, Math.cos(a) * 0.17], [0.03, 0.2, 0.14], '#E5383B', [0, a, 0]); }
  B.shape('cylHi', [0, -0.68, 0], [0.1, 0.06, 0.1], '#555a66');
  return new THREE.Mesh(B.geometry(), FIG_MAT);
}
function rifleMesh() {
  const B = new Batch(); // along -y from the grip, scope on +z (which points up once the arm aims forward)
  B.box([0, 0.1, -0.01], [0.05, 0.22, 0.08], '#6b3e1f');
  B.box([0, -0.12, 0], [0.055, 0.26, 0.07], '#2a2d33');
  B.rod([0, -0.24, 0.005], [0, -0.82, 0.005], 0.018, '#15171b');
  B.shape('cylHi', [0, -0.16, 0.075], [0.03, 0.24, 0.03], '#15171b');
  B.shape('cylHi', [0, -0.29, 0.075], [0.036, 0.03, 0.036], '#3a3f48');
  B.box([0, -0.1, -0.06], [0.03, 0.08, 0.06], '#2a2d33');
  return new THREE.Mesh(B.geometry(), FIG_MAT);
}
function crownMesh() {
  const B = new Batch();
  B.shape('cylHi', [0, 0, 0], [0.17, 0.08, 0.17], '#FFC93C');
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; B.shape('cone', [Math.sin(a) * 0.15, 0.09, Math.cos(a) * 0.15], [0.04, 0.12, 0.04], '#FFC93C'); B.shape('sph', [Math.sin(a) * 0.15, 0.16, Math.cos(a) * 0.15], [0.022, 0.022, 0.022], i % 2 ? '#E5383B' : '#4FC3F7'); }
  return new THREE.Mesh(B.geometry(), FIG_MAT);
}
function bombMesh() {
  const B = new Batch();
  B.shape('sphHi', [0, 0, 0], [0.16, 0.16, 0.16], '#1c1530');
  B.shape('cylHi', [0, 0.16, 0], [0.05, 0.05, 0.05], '#555a66');
  B.rod([0, 0.18, 0], [0.05, 0.26, 0.02], 0.012, '#d9b38c');
  return new THREE.Mesh(B.geometry(), FIG_MAT);
}

// ---------------------------------------------------------------- the board

export class Board3D {
  constructor(game, { onTap } = {}) {
    this.game = game;
    this.anchor = game.querySelector('#g-board');
    this.onTap = onTap;
    this.speed = 1;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    r.setPixelRatio(this.dpr);
    setMaxAniso(r.capabilities.getMaxAnisotropy());
    r.domElement.className = 'scene3d';
    try { this.build3D(game); } catch (e) {
      r.dispose(); r.forceContextLoss();
      throw e; // app.js falls back to the flat board
    }
    // join the page only now that everything is built, so a failure above leaves the flat board showing
    game.prepend(r.domElement);
    game.classList.add('webgl');
    game.addEventListener('pointerup', e => this.tap(e));
    this.last = performance.now();
    const loop = now => { requestAnimationFrame(loop); this.frame(now); };
    requestAnimationFrame(loop);
  }

  build3D(game) {
    const S = this.scene = new THREE.Scene();
    S.background = gradientSky();
    this.eye = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    this.hemi = new THREE.HemisphereLight('#fff6ec', '#4b3a78', 1.5);
    this.sun = new THREE.DirectionalLight('#fff1dc', 2.3);
    this.sun.position.set(-6, 14, 9);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -11; sc.right = 11; sc.top = 11; sc.bottom = -11; sc.near = 2; sc.far = 40;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.flashLight = new THREE.PointLight('#ffffff', 0, 14, 1.6);
    S.add(this.hemi, this.sun, this.flashLight);
    this.mood = { hemi: 1.5, sun: 2.3, tint: new THREE.Color('#ffffff') };

    this.boardG = new THREE.Group(); this.figG = new THREE.Group(); this.giftG = new THREE.Group(); this.fxG = new THREE.Group();
    S.add(this.boardG, this.figG, this.giftG, this.fxG);
    this.sparks = new Particles(900, { additive: true });
    this.smoke = new Particles(500, { additive: false });
    this.confetti = new Particles(700, { additive: false, soft: false, maxPx: 40 });
    this.parts = [this.sparks, this.smoke, this.confetti];
    this.parts.forEach(p => S.add(p.points));
    this.tex = { glow: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 128), rays: raysTex(), ring: ringTex(), beam: beamTex(), scorch: radialTexture('rgba(10,4,0,0.85)', 'rgba(0,0,0,0)', 128) };

    this.els = new Map();     // "red:0" → Figure (has classList, like the old DOM pieces)
    this.pos = new Map();     // "red:0" → {x, y, s} in board units
    this.targets = [];
    this.gifts = new Map();   // square → gift
    this.jobs = new Set();
    this.time = 0;
    this.cam = { pos: new V3(0, 20, 20), look: new V3(), fov: FOV };
    this.goal = { pos: new V3(0, 20, 20), look: new V3(), fov: FOV, k: 5 };
    this.shake = 0;
    this.frames = [];
    this.q = 0; this.best = 0; this.calm = 0; this.retried = -1; // adaptive quality (see adapt)
    this.probe = null; this.fill = false; this.capped = false;
    this.size = '';
    this.useArms(4);
  }

  // ---------- frame loop

  visible() { return this.game.classList.contains('on') && !document.hidden; }

  frame(now) {
    const gap = now - this.last, dt = Math.min(0.1, gap / 1000 || 0.016);
    this.last = now;
    if (gap > 2000 && !this.probe) this.capped = false; // back from the background: a frame-rate cap may have come or gone
    if (!this.visible()) { this.frames.length = 0; return; }
    this.checkSize();
    const sdt = dt * this.speed;
    this.time += sdt;
    for (const job of [...this.jobs]) { try { job(sdt); } catch (e) { this.jobs.delete(job); console.error(e); } }
    for (const f of this.els.values()) { f.update(sdt); this.attachments(f, sdt); }
    this.updateGifts(sdt);
    this.updateTiles(sdt);
    this.parts.forEach(p => p.update(sdt));
    bubbleMat.uniforms.time.value = this.time;
    if (this.spark) { this.spark.material.opacity = 0.7 + Math.random() * 0.3; this.spark.scale.setScalar(0.35 + Math.random() * 0.15); }
    this.updateYardGlow();
    this.updateMarkers();
    this.updateCamera(sdt);
    this.adapt(dt); // before the draw: a new pixel ratio clears the canvas
    this.renderer.render(this.scene, this.eye);
  }

  // Lower the resolution (then drop shadows) if the phone really can't keep up, and step back up
  // once it runs smoothly again. It goes by the median frame, so one-off hiccups (shaders compiling
  // the first time a show plays) don't count.
  // A steady 30 fps can mean two things: a frame-rate cap (iPhone Low Power Mode, a warm phone),
  // where fewer pixels change nothing, or a phone that needs 17 to 33 ms a frame, which the screen
  // rounds up to 33. So the first time it shows up the game tries the lowest resolution for a
  // moment. Back at 60 fps: the pixels were the problem, and from then on 30 fps counts as too slow.
  // Still 30: it's a cap, so the sharp picture comes back and stays.
  adapt(dt) {
    if (KEEP_QUALITY) return;
    const F = this.frames;
    F.push(dt);
    if (F.length < 90) return;
    F.sort((a, b) => a - b);
    const med = F[45], spread = F[67] - F[22];
    F.length = 0;
    const fast = med < 0.0185, at30 = Math.abs(med - 1 / 30) < 0.0025 && spread < 0.003;
    const last = this.levels().length - 1, floor = last - 1; // floor: the lowest resolution, shadows still on
    if (this.probe) {
      if (fast) { this.probe = null; this.fill = true; this.calm = 0; }
      else if (at30 || ++this.probe.n > 2) { const q = this.probe.from; this.probe = null; this.capped = true; this.setLevel(q); }
      return;
    }
    if (at30 && !this.fill && !this.capped) {
      if (this.q < floor) { this.probe = { from: this.q, n: 0 }; this.calm = 0; this.setLevel(floor); return; }
      this.capped = true;
    }
    if (at30 && this.fill && this.q >= last) { this.fill = false; this.capped = true; this.calm = 0; this.setLevel(this.best); return; } // nothing left to drop and still 30: a cap after all
    if (med >= 0.024 && !(at30 && !this.fill)) { this.calm = 0; this.quality(1); }
    else if (fast || at30) { if (++this.calm >= 4) { this.calm = 0; this.quality(-1); } }
    else this.calm = 0;
  }

  // Quality levels, best first: the full pixel ratio down to 1 in quarter steps, then no shadows.
  // (A screen below 1, a zoomed-out desktop browser, keeps its own ratio: going "down" to 1 would add pixels.)
  levels() {
    const top = Math.min(2, window.devicePixelRatio || 1), low = Math.min(1, top), L = [];
    for (let d = top; d > 1.01; d -= 0.25) L.push([d, true]);
    L.push([low, true], [low, false]);
    return L;
  }

  // One step down (1) or back up (-1). A level that was given a second chance and was still too slow doesn't get a third.
  quality(step) {
    const n = this.levels().length;
    let q = Math.min(this.q, n - 1);
    if (step > 0) { if (this.retried === q) this.best = Math.min(n - 1, q + 1); q = Math.min(n - 1, q + 1); }
    else { q = Math.max(Math.min(this.best, n - 1), q - 1); if (q !== this.q) this.retried = q; }
    this.setLevel(q);
  }

  setLevel(q) {
    const L = this.levels();
    q = Math.max(0, Math.min(L.length - 1, q));
    if (q === this.q) return;
    this.q = q;
    const [d, shadows] = L[q];
    if (Math.abs(d - this.dpr) > 0.001) this.setDpr(d);
    if (shadows !== this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = shadows;
      this.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    }
  }

  // A new pixel ratio without re-framing the camera (that would cut short a close-up mid-show).
  setDpr(d) {
    this.dpr = d;
    this.renderer.setPixelRatio(d);
    const H = this.renderer.getSize(new THREE.Vector2()).y;
    const scale = (H * d) / (2 * Math.tan((FOV * Math.PI) / 360));
    this.parts.forEach(p => { p.mat.uniforms.scale.value = scale; });
  }

  checkSize() {
    const gr = this.game.getBoundingClientRect(), ar = this.anchor.getBoundingClientRect();
    const key = [gr.width, gr.height, ar.left - gr.left, ar.top - gr.top, ar.width, ar.height, this.arms].map(Math.round).join();
    if (key === this.size || !gr.width || !gr.height) return;
    this.size = key;
    this.fit(gr, ar);
  }

  // Frame the board inside #g-board: the camera's centre goes to the middle of that box and
  // it backs off until the whole board (and the figures on the far side) fits.
  fit(gr, ar) {
    const W = gr.width, H = gr.height, cam = this.eye;
    this.renderer.setSize(W, H, false);
    cam.aspect = W / H;
    this.center = { x: ar.left - gr.left + ar.width / 2, y: ar.top - gr.top + ar.height / 2 };
    this.box = { w: ar.width, h: ar.height };
    cam.setViewOffset(W, H, W / 2 - this.center.x, H / 2 - this.center.y, W, H);
    cam.fov = FOV;
    cam.updateProjectionMatrix();
    const pts = [];
    for (const [x, z] of this.outline) { pts.push(new V3(x, 0, z), new V3(x, 1.1, z)); }
    const look = new V3(0, 0, 0.4);
    const fits = d => {
      cam.position.copy(this.orbit(look, d, PITCH, 0));
      cam.lookAt(look);
      cam.updateMatrixWorld();
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of pts) {
        const v = p.clone().project(cam);
        const px = ((v.x + 1) / 2) * W, py = ((1 - v.y) / 2) * H;
        minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      }
      const ok = minX >= this.center.x - ar.width * 0.495 && maxX <= this.center.x + ar.width * 0.495 &&
        minY >= this.center.y - ar.height * 0.5 && maxY <= this.center.y + ar.height * 0.5;
      return { ok, mid: (minY + maxY) / 2, span: maxY - minY };
    };
    let d = 30;
    for (let pass = 0; pass < 3; pass++) {
      let lo = 4, hi = 140;
      for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (fits(m).ok) hi = m; else lo = m; }
      d = hi;
      const f = fits(d);
      look.z += ((f.mid - this.center.y) / f.span) * this.extent * 1.6; // centre it vertically
    }
    this.baseDist = d;
    this.baseLook = look.clone();
    this.basePos = this.orbit(look, d, PITCH, 0);
    // pixels per board cell near the middle, for tap distances
    const a = new V3(0, TOP, 0).project(cam), b = new V3(1, TOP, 0).project(cam);
    this.cellPx = Math.abs(a.x - b.x) * W / 2;
    const scale = (H * this.dpr) / (2 * Math.tan((FOV * Math.PI) / 360));
    this.parts.forEach(p => { p.mat.uniforms.scale.value = scale; });
    if (!this.override) this.setShot(this.basePos, this.baseLook, FOV, { snap: !this.framed });
    this.framed = true;
  }

  orbit(look, dist, pitch, yaw) {
    return new V3(look.x + Math.sin(yaw) * Math.cos(pitch) * dist, look.y + Math.sin(pitch) * dist, look.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  }

  setShot(pos, look, fov = FOV, { snap = false, k = 5 } = {}) {
    this.goal.pos.copy(pos); this.goal.look.copy(look); this.goal.fov = fov; this.goal.k = k;
    if (snap) { this.cam.pos.copy(pos); this.cam.look.copy(look); this.cam.fov = fov; }
  }

  updateCamera(dt) {
    const c = this.cam, g = this.goal, k = 1 - Math.exp(-g.k * dt);
    c.pos.lerp(g.pos, k); c.look.lerp(g.look, k); c.fov += (g.fov - c.fov) * k;
    const cam = this.eye;
    cam.position.copy(c.pos);
    if (this.game.classList.contains('tense') && !this.override) { // heartbeat: the board leans in on every thump
      const b = (this.time * 0.9) % 1, beat = Math.max(0, Math.sin(b * Math.PI * 7)) * (b < 0.45 ? 1 : 0);
      cam.position.lerp(c.look, beat * 0.025);
    }
    if (this.game.classList.contains('quake')) this.shake = Math.max(this.shake, 0.25);
    if (this.shake > 0.001) {
      cam.position.x += (Math.random() - 0.5) * this.shake; cam.position.y += (Math.random() - 0.5) * this.shake * 0.6;
      this.shake *= Math.exp(-6 * dt);
    }
    cam.lookAt(c.look);
    if (Math.abs(cam.fov - c.fov) > 0.01) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
  }

  // Cinematic camera, as on the flat board: 'zoom' glides in on square sq, 'cut' jumps there
  // like a TV serial (hard cut, then a slow push-in), null goes back to the whole board.
  camera(mode, sq, zoom = 2.3, rz = 0) {
    this.override = null;
    if (!mode || sq == null || !this.basePos) { if (this.basePos) this.setShot(this.basePos, this.baseLook, FOV, { k: 3.5 }); return; }
    const p = this.w(squareCenter(sq), TOP + 0.45);
    const dist = Math.max(3.2, this.baseDist / zoom);
    const yaw = (rz * Math.PI) / 180 * 1.6;
    if (mode === 'cut') {
      this.setShot(this.orbit(p, dist * 1.05, 0.78, yaw), p, FOV, { snap: true });
      this.setShot(this.orbit(p, dist * 0.88, 0.78, yaw), p, FOV, { k: 1.4 });
    } else this.setShot(this.orbit(p, dist, 0.8, yaw), p, FOV, { k: 4.5 });
  }

  // ---------- building the board

  w(a, h) { return new V3(a.x - this.cx, h == null ? this.heightAt(a) : h, a.y - this.cy); }

  // How high the surface is at a board spot: yards and the centre stand a little taller than the track.
  heightAt(a) {
    const L = this.L;
    if (this.arms === 5) {
      if (Math.hypot(a.x, a.y) < 1.9) return HOME_TOP;
      for (const c of Object.keys(L.YARD_AT)) { const [yx, yy] = L.YARD_AT[c]; if (Math.hypot(a.x - yx - 3, a.y - yy - 3) < 2.4) return YARD_TOP; }
      return TOP;
    }
    const inX = a.x > 6 && a.x < 9, inY = a.y > 6 && a.y < 9;
    if (inX && inY) return HOME_TOP;
    if (!inX && !inY) return YARD_TOP;
    return TOP;
  }

  useArms(n) {
    if (n === this.arms) return;
    this.arms = n;
    this.L = useLayout(n);
    this.cx = n === 5 ? 0 : 7.5; this.cy = this.cx;
    this.extent = n === 5 ? 9.5 : 7.95;
    this.outline = n === 5
      ? Array.from({ length: 24 }, (_, i) => [Math.cos((i / 24) * Math.PI * 2) * 9.5, Math.sin((i / 24) * Math.PI * 2) * 9.5])
      : [[-7.95, -7.95], [7.95, -7.95], [7.95, 7.95], [-7.95, 7.95], [0, -7.95], [0, 7.95], [-7.95, 0], [7.95, 0]];
    for (const g of [...this.gifts.values()]) this.removeGift(g);
    this.sig = null;
    this.build();
    this.size = '';
  }

  build() {
    const G = this.boardG;
    G.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    G.clear();
    (this.boardTex || []).forEach(t => t.dispose()); // the table and yard-glow pictures are drawn afresh for each board shape
    this.boardTex = [];
    const L = this.L, five = this.arms === 5;
    const B = new Batch();
    const P = a => this.w(a, 0);
    // the slab and its table
    const tableSize = 60;
    const table = new THREE.Mesh(new THREE.PlaneGeometry(tableSize, tableSize), new THREE.MeshBasicMaterial({ map: tableTex(five), transparent: true, depthWrite: false }));
    this.boardTex.push(table.material.map);
    table.rotation.x = -Math.PI / 2; table.position.y = -0.62;
    table.scale.setScalar((this.extent * 2.4) / (tableSize * 0.42 * 2));
    table.renderOrder = -1;
    G.add(table);
    if (five) {
      B.shape('cylHi', [0, -0.33, 0], [9.5, 0.5, 9.5], '#2a1747');
      B.shape('cylHi', [0, -0.08, 0], [9.62, 0.04, 9.62], '#FFC93C');
      B.shape('cylHi', [0, -0.03, 0], [9.18, 0.06, 9.18], '#fbf5e6');
    } else {
      B.add(slab(roundRect(15.9, 15.9, 0.6), 0.42, 0.06), at(0, -0.6, 0), '#2a1747');
      B.add(slab(roundRect(15.55, 15.55, 0.45), 0.02, 0), at(0, -0.06, 0), '#FFC93C');
      B.add(slab(roundRect(15.2, 15.2, 0.32), 0.06, 0), at(0, -0.06, 0), '#fbf5e6');
    }
    // yards: a coloured base, a cream inset and four pads
    for (const c of Object.keys(L.YARD_AT)) {
      const [x0, y0] = L.YARD_AT[c];
      const ctr = P({ x: x0 + 3, y: y0 + 3 });
      if (five) {
        B.shape('cylHi', [ctr.x, 0.06, ctr.z], [2.4, 0.12, 2.4], TEAM[c]);
        B.shape('cylHi', [ctr.x, 0.13, ctr.z], [2.05, 0.03, 2.05], '#fffaf0');
      } else {
        B.add(slab(roundRect(5.9, 5.9, 0.35), 0.09, 0.025), at(ctr.x, 0, ctr.z), TEAM[c]);
        B.add(slab(roundRect(4.4, 4.4, 0.7), 0.015, 0.008), at(ctr.x, 0.12, ctr.z), '#fffaf0');
      }
      for (let t = 0; t < 4; t++) {
        const s = P(spot(c, YARD, t));
        B.shape('cylHi', [s.x, YARD_TOP - 0.02, s.z], [0.6, 0.04, 0.6], TINT[c]);
        B.shape('torHi', [s.x, YARD_TOP - 0.005, s.z], [0.56, 0.56, 0.4], TEAM[c], [Math.PI / 2, 0, 0]);
      }
    }
    // centre: home triangles on a dais, with the bomb on top
    if (five) {
      B.shape('cylHi', [0, 0.08, 0], [1.95, 0.16, 1.95], '#2a1747');
      for (const c of Object.keys(L.CORNERS)) {
        const [[x1, y1], [x2, y2]] = L.CORNERS[c];
        B.tri([0, HOME_TOP, 0], [x1, HOME_TOP, y1], [x2, HOME_TOP, y2], TEAM[c]);
      }
    } else {
      B.box([0, 0.08, 0], [3.02, 0.16, 3.02], '#2a1747');
      const tri = (pts, c) => B.tri(...pts.map(([x, y]) => [x - 7.5, HOME_TOP, y - 7.5]), TEAM[c]);
      tri([[6, 6], [9, 6], [7.5, 7.5]], 'green'); tri([[9, 6], [9, 9], [7.5, 7.5]], 'yellow');
      tri([[9, 9], [6, 9], [7.5, 7.5]], 'blue'); tri([[6, 9], [6, 6], [7.5, 7.5]], 'red');
    }
    B.shape('sphHi', [0, HOME_TOP + 0.3, 0], [0.3, 0.3, 0.3], '#2a1747');
    B.shape('cylHi', [0, HOME_TOP + 0.6, 0], [0.08, 0.06, 0.08], '#888ea0');
    B.rod([0, HOME_TOP + 0.62, 0], [0.12, HOME_TOP + 0.8, -0.05], 0.018, '#d9b38c');
    B.shape('torHi', [0, HOME_TOP + 0.32, 0], [0.305, 0.305, 0.5], '#FFC93C', [Math.PI / 2, 0, 0]);
    // stars on the safe squares and arrows into each home lane
    const startColor = {};
    for (const c of Object.keys(L.LANE)) startColor[START[c]] = c;
    const star = slab(starShape(0.3, 0.13), 0.025, 0.008, 2);
    for (const sq of SAFE) {
      if (!L.TRACK[sq]) continue;
      const p = P(squareCenter(sq));
      B.add(star, at(p.x, TOP - 0.005, p.z, -((L.ANG[sq] || 0) * Math.PI) / 180), startColor[sq] ? '#ffffff' : '#F2C94C');
    }
    const arrow = slab(arrowShape(), 0.02, 0.006, 2);
    for (const c of Object.keys(L.LANE)) {
      const sq = square(c, LAST_TRACK);
      const p = P(squareCenter(sq));
      const rot = five ? L.ARM[c] + 180 : { red: 0, green: 90, yellow: 180, blue: 270 }[c];
      B.add(arrow, at(p.x, TOP - 0.005, p.z, -(rot * Math.PI) / 180), mix(TEAM[c], '#ffffff', 0.25));
    }
    const mesh = B.mesh(MAT.vc);
    mesh.receiveShadow = true;
    G.add(mesh);
    // the fuse spark on the centre bomb
    this.spark = new THREE.Sprite(glowMat(this.tex.glow, '#FFC93C'));
    this.spark.position.set(0.12, HOME_TOP + 0.82, -0.05);
    G.add(this.spark);

    // the track and lanes as instanced tiles, so each one can light up and dip on its own
    const cells = [];
    L.TRACK.forEach(([x, y], sq) => cells.push({ x: x + 0.5, y: y + 0.5, a: L.ANG[sq] || 0, col: startColor[sq] ? TEAM[startColor[sq]] : '#fffaf0', safe: SAFE.includes(sq) }));
    this.laneBase = {};
    for (const c of Object.keys(L.LANE)) {
      this.laneBase[c] = cells.length;
      L.LANE[c].forEach(([x, y]) => cells.push({ x: x + 0.5, y: y + 0.5, a: five ? L.ARM[c] : 0, col: mix(TEAM[c], '#ffffff', 0.1) }));
    }
    const geo = slab(roundRect(0.9, 0.9, 0.14), 0.09, 0.025, 4);
    const tiles = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), cells.length);
    tiles.receiveShadow = true;
    this.tile = { mesh: tiles, cells, base: cells.map(c => new THREE.Color(c.col)), flash: new Float32Array(cells.length), flashCol: cells.map(() => new THREE.Color()),
      press: new Float32Array(cells.length), prev: new Float32Array(cells.length), prevCol: cells.map(() => new THREE.Color()), dirty: true };
    cells.forEach((c, i) => { const p = P(c); c.p = p; tiles.setMatrixAt(i, at(p.x, 0, p.z, -(c.a * Math.PI) / 180)); tiles.setColorAt(i, this.tile.base[i]); });
    G.add(tiles);
    // the yard glow for whoever's turn it is
    this.yardGlow = {};
    const gtex = glowFrame(five);
    this.boardTex.push(gtex);
    for (const c of Object.keys(L.YARD_AT)) {
      const [x0, y0] = L.YARD_AT[c];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: gtex, color: TEAM[c], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      m.rotation.x = -Math.PI / 2;
      const ctr = P({ x: x0 + 3, y: y0 + 3 });
      m.position.set(ctr.x, YARD_TOP + 0.01, ctr.z);
      m.scale.setScalar(five ? 6.1 : 7.4);
      G.add(m);
      this.yardGlow[c] = m;
    }
    // path-preview markers
    this.markers = [];
  }

  tileOf(c, p) {
    if (p == null || p === YARD || p >= HOME) return -1;
    if (p <= LAST_TRACK) return square(c, p);
    return this.laneBase[c] == null ? -1 : this.laneBase[c] + (p - LAST_TRACK - 1);
  }

  // A tile lights up in a colour, fading out (and dips if `press`).
  flashTile(i, color, press = true, amount = 1) {
    const T = this.tile;
    if (!T || i < 0 || i >= T.cells.length) return;
    T.flash[i] = Math.max(T.flash[i], amount);
    T.flashCol[i].set(color);
    if (press) T.press[i] = 1;
    T.dirty = true;
  }

  updateTiles(dt) {
    const T = this.tile;
    if (!T || !T.dirty) return;
    let live = false;
    const c = new THREE.Color(), pulse = 0.5 + 0.5 * Math.sin(this.time * 5);
    for (let i = 0; i < T.cells.length; i++) {
      c.copy(T.base[i]);
      if (T.prev[i] > 0) { c.lerp(T.prevCol[i], 0.5 + 0.25 * pulse); live = true; }
      if (T.flash[i] > 0) { c.lerp(T.flashCol[i], Math.min(1, T.flash[i]) * 0.85); T.flash[i] = Math.max(0, T.flash[i] - dt * 0.9); live = true; }
      T.mesh.setColorAt(i, c);
      if (T.press[i] > 0 || T.cells[i].pressed) {
        const p = T.cells[i].p, k = T.press[i];
        const dip = -Math.sin(Math.min(1, (1 - k) * 2.2) * Math.PI) * 0.045 * (k > 0 ? 1 : 0);
        T.mesh.setMatrixAt(i, at(p.x, dip, p.z, -(T.cells[i].a * Math.PI) / 180));
        T.cells[i].pressed = k > 0;
        T.press[i] = Math.max(0, k - dt * 3.2);
        T.mesh.instanceMatrix.needsUpdate = true;
        live = true;
      }
    }
    T.mesh.instanceColor.needsUpdate = true;
    T.dirty = live;
  }

  updateYardGlow() {
    const st = this.state;
    const cur = st && (st.phase === 'roll' || st.phase === 'move') && st.players[st.turn];
    for (const c in this.yardGlow) {
      const m = this.yardGlow[c];
      const want = cur && cur.color === c ? 0.55 + 0.35 * Math.sin(this.time * 4) : 0;
      m.material.opacity = damp(m.material.opacity, want, 8, 1 / 60);
    }
  }

  // ---------- figures

  setPlayers(players) {
    const sig = players.map(p => `${p.color}${p.char}`).join();
    if (sig === this.sig) return;
    this.sig = sig;
    for (const f of this.els.values()) { this.figG.remove(f.root); f.faceMat.dispose(); }
    this.els.clear(); this.pos.clear();
    warmFaces([...new Set(players.map(p => p.char).filter(Boolean))]);
    for (const p of players) {
      if (!p.color) continue;
      for (let t = 0; t < 4; t++) {
        const f = new Figure(p.char, TEAM[p.color]);
        f.key = `${p.color}:${t}`;
        f.team = p.color;
        f.t += t * 0.65;
        this.figG.add(f.root);
        this.els.set(f.key, f);
        this.place(f.key, spot(p.color, YARD, t));
      }
    }
  }

  place(k, a) {
    const f = this.els.get(k);
    if (!f) return;
    this.pos.set(k, a);
    const p = this.w(a, a.h != null ? a.h : this.heightAt(a));
    f.root.position.set(p.x, p.y + (a.lift || 0), p.z);
    f.root.scale.setScalar(FIG * (a.s == null ? 1 : a.s));
  }

  layout(state) {
    this.state = state;
    this.setPlayers(state.players);
    const groups = new Map();
    for (const c of Object.keys(state.tokens || {})) {
      state.tokens[c].forEach((p, t) => {
        const a = spot(c, p, t);
        const k = p === YARD || p === HOME ? `${c}:${t}` : `${a.x},${a.y}`;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push({ k: `${c}:${t}`, a });
      });
    }
    const OFF = { 2: [[-0.2, -0.16], [0.2, 0.16]], 3: [[-0.2, -0.18], [0.2, -0.18], [0, 0.2]], 4: [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]] };
    for (const list of groups.values()) {
      const n = Math.min(list.length, 4);
      list.forEach(({ k, a }, i) => {
        const f = this.els.get(k);
        if (f) { f.yawTarget = 0; f.rig.scale.setScalar(1); f.rig.rotation.set(0, 0, 0); f.rig.position.set(0, 0, 0); f.root.visible = true; }
        if (n === 1) return this.place(k, a);
        const [dx, dy] = OFF[n][i % 4];
        this.place(k, { x: a.x + dx, y: a.y + dy, s: 0.68 });
      });
    }
    this.syncGifts(state.boxes || []);
    const live = (state.phase === 'roll' || state.phase === 'move') && state.players[state.turn] ? `${state.players[state.turn].color}:` : '-';
    const skip = {}, lucky = {};
    for (const p of state.players) { if (p.color) { skip[p.color] = p.skip > 0; lucky[p.color] = !!p.lucky; } }
    this.skipLook = this.skipLook || {};
    for (const [k, f] of this.els) {
      const shielded = !!(state.shields && state.shields[k]);
      f.classList.toggle('shielded', shielded);
      if (!shielded) f.classList.remove('crown');
      f.classList.toggle('turn', k.startsWith(live));
      const asleep = skip[f.team];
      f.classList.toggle('frozen', asleep && this.skipLook[f.team] === 'ice');
      f.classList.toggle('sleeping', asleep && this.skipLook[f.team] !== 'ice');
      f.classList.toggle('lucky', !!lucky[f.team]);
      f.setMode('idle');
    }
    for (const c in skip) if (!skip[c]) delete this.skipLook[c];
  }

  // Shields, ice, Zzz, the lucky clover, the Badshah crown and the bomb with a lit fuse.
  attachments(f, dt) {
    const has = n => f.flags.has(n);
    const A = f.att || (f.att = {});
    const need = (name, make) => { if (!A[name]) { A[name] = make(); f.root.add(A[name]); } return A[name]; };
    if (has('shielded') || A.bubble) {
      const b = need('bubble', () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.72, 24, 16), bubbleMat); m.position.y = 0.62; m.renderOrder = 3; return m; });
      b.visible = has('shielded');
      b.scale.setScalar(1 + Math.sin(this.time * 3 + f.t) * 0.03);
    }
    if (has('frozen') || A.ice) {
      const m = need('ice', () => { const g = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.4, 0.85), iceMat); g.position.y = 0.7; g.renderOrder = 3; g.scale.setScalar(0.01); return g; });
      m.visible = has('frozen');
      m.scale.setScalar(damp(m.scale.x, m.visible ? 1 : 0.01, 8, dt));
      m.rotation.y = 0.15;
    }
    if (has('sleeping') || A.zzz) {
      const z = need('zzz', () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture('💤'), transparent: true, depthWrite: false })); s.scale.setScalar(0.5); return s; });
      z.visible = has('sleeping');
      const u = (this.time * 0.6 + f.t) % 1;
      z.position.set(0.25 + u * 0.2, 1.3 + u * 0.5, 0);
      z.material.opacity = 1 - u;
    }
    if (has('lucky') || A.clover) {
      const s = need('clover', () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture('🍀'), transparent: true, depthWrite: false })); m.scale.setScalar(0.34); return m; });
      s.visible = has('lucky');
      const a = this.time * 2.4 + f.t;
      s.position.set(Math.cos(a) * 0.5, 0.95 + Math.sin(a * 2) * 0.08, Math.sin(a) * 0.5);
    }
    if (has('crown') || A.crown) {
      const m = A.crown || (A.crown = crownMesh(), f.head.add(A.crown), A.crown.position.set(0, 0.33, 0), A.crown);
      m.visible = has('crown');
      m.rotation.y += dt * 1.5;
    }
    if (has('fuse') || A.bomb) {
      const m = A.bomb || (A.bomb = bombMesh(), f.root.add(A.bomb), A.bomb);
      m.visible = has('fuse');
      m.position.set(0, 1.62 + Math.sin(this.time * 40) * 0.01, 0.12);
      if (m.visible && Math.random() < 0.6) { const p = m.getWorldPosition(new V3()); this.sparks.emit(p.x + 0.05, p.y + 0.25, p.z, rand(-1, 1), rand(1, 2.5), rand(-1, 1), 0.3, 0.12, pick(['#FFC93C', '#ffffff', '#FF8A3D']), 4); }
    }
    if (has('can') || A.can) { // a bouncing arrow over every token you can move
      const s = need('can', () => { const m = textSprite('▼', { color: TEAM[f.team], stroke: '#ffffff', size: 64, height: 0.62 }); m.renderOrder = 6; return m; });
      s.visible = has('can');
      s.position.set(0, 1.8 + Math.abs(Math.sin(this.time * 5)) * 0.25, 0);
    }
    if (has('aim') || A.aim) { // Kaboom targets get a red ring
      const m = need('aim', () => { const r = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.55, 40), new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, depthWrite: false, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = 0.03; return r; });
      m.visible = has('aim');
      m.material.opacity = 0.6 + 0.4 * Math.sin(this.time * 8);
    }
    if (f.weapon) f.weapon.visible = f.mode !== 'aimgun';
  }

  // ---------- gifts

  syncGifts(boxes) {
    const want = new Set(boxes);
    for (const g of [...this.gifts.values()]) if (!want.has(g.sq) && !g.opening) this.removeGift(g);
    const drop = this.giftsShown;
    for (const sq of want) if (!this.gifts.has(sq)) this.addGift(sq, drop);
    this.giftsShown = true;
  }

  addGift(sq, drop) {
    const { body, lid, wrap } = giftBatches(sq);
    const group = new THREE.Group();
    const b = new THREE.Mesh(body, FIG_MAT), l = new THREE.Mesh(lid, FIG_MAT);
    b.castShadow = l.castShadow = true;
    l.position.y = 0.435;
    const spin = new THREE.Group();
    spin.add(b, l);
    group.add(spin);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: this.tex.glow, color: wrap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.01;
    const p = this.w(squareCenter(sq), TOP);
    group.position.copy(p);
    this.giftG.add(group);
    this.fxG.add(glow); glow.position.set(p.x, TOP + 0.01, p.z);
    const g = { sq, group, spin, body: b, lid: l, glow, wrap, phase: sq * 0.7, born: drop ? this.time : -10 };
    group.userData.glow = glow;
    this.gifts.set(sq, g);
    if (drop) this.sparkle(p.clone().add(new V3(0, 0.5, 0)), wrap, 18);
    return g;
  }

  updateGifts(dt) {
    for (const g of this.gifts.values()) {
      if (g.opening) continue;
      const age = this.time - g.born;
      const drop = age < 0.7 ? Math.pow(1 - age / 0.7, 2) * 6 : 0; // new gifts fall in from the sky
      const base = this.w(squareCenter(g.sq), TOP);
      g.group.position.set(base.x, TOP + 0.08 + Math.abs(Math.sin(this.time * 2.2 + g.phase)) * 0.1 + drop, base.z);
      g.spin.rotation.y += dt * 0.9;
      g.spin.rotation.z = Math.sin(this.time * 1.7 + g.phase) * 0.06;
      g.glow.material.opacity = 0.4 + 0.2 * Math.sin(this.time * 3 + g.phase);
      if (Math.random() < dt * 2) this.sparks.emit(base.x + rand(-0.3, 0.3), TOP + 0.6 + rand(0, 0.3), base.z + rand(-0.3, 0.3), 0, 0.5, 0, 0.6, 0.12, '#fff6c8', 0);
    }
  }

  removeGift(g) {
    this.giftG.remove(g.group);
    this.fxG.remove(g.lid);
    this.fxG.remove(g.glow);
    g.body.geometry.dispose(); g.lid.geometry.dispose(); g.glow.geometry.dispose(); g.glow.material.dispose();
    if (this.gifts.get(g.sq) === g) this.gifts.delete(g.sq);
  }

  // ---------- taps and highlights

  highlight(list = [], mode = null, blast = null) {
    this.targets = list;
    this.mode = mode;
    for (const [k, f] of this.els) {
      const on = list.some(o => `${o.c}:${o.t}` === k);
      f.classList.toggle('can', on && mode === 'move');
      f.classList.toggle('aim', on && mode === 'kaboom');
    }
    const T = this.tile;
    if (!T) return;
    T.prev.fill(0);
    this.markers.forEach(m => { m.visible = false; });
    const st = this.state;
    if (mode === 'move' && st && st.dice) {
      // show where each movable token would go: its path glows, the end square gets a ring
      let mi = 0;
      for (const { c, t } of list) {
        const from = st.tokens[c][t], to = from === YARD ? 0 : from + st.dice;
        for (let p = from === YARD ? 0 : from + 1; p <= to; p++) {
          const i = this.tileOf(c, p);
          if (i >= 0) { T.prev[i] = 1; T.prevCol[i].set(TEAM[c]); }
        }
        const m = this.markers[mi] || this.makeMarker();
        mi++;
        const a = spot(c, to, t);
        m.position.copy(this.w(a)).add(new V3(0, 0.02, 0));
        m.userData.ring.material.color.set(TEAM[c]);
        m.userData.disc.material.map = numTex(from === YARD ? '★' : st.dice, TEAM[c]);
        m.visible = true;
      }
    }
    if (mode === 'kaboom' && blast) for (const { sq } of blast) { if (sq < T.cells.length) { T.prev[sq] = 1; T.prevCol[sq].set('#ff2a2a'); } }
    T.dirty = true;
  }

  // Where a movable token would land: a pulsing ring with the number of steps in it.
  makeMarker() {
    const m = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.5, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, depthWrite: false }));
    const disc = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: numTex(1, '#ffffff'), transparent: true, depthWrite: false, opacity: 0.9 }));
    disc.scale.setScalar(1.05);
    // above the stars on the safe squares (they stand 0.035 proud of the tile)
    ring.position.y = 0.025;
    disc.position.y = 0.03;
    ring.renderOrder = disc.renderOrder = 2;
    m.add(ring, disc);
    m.userData = { ring, disc };
    this.boardG.add(m);
    this.markers.push(m);
    return m;
  }

  updateMarkers() {
    if (!this.markers) return;
    const w = Math.sin(this.time * 6);
    for (const m of this.markers) {
      if (!m.visible) continue;
      m.userData.ring.scale.setScalar(1 + 0.12 * w);
      m.userData.ring.material.opacity = 0.65 + 0.3 * w;
    }
  }

  // While a token walks the camera leans in toward its path a little, so every step reads.
  focusPath(stops) {
    if (!this.basePos || this.override) return;
    const pts = stops.map(a => this.w(a, TOP));
    const c = pts.reduce((acc, p) => acc.add(p), new V3()).multiplyScalar(1 / pts.length);
    let span = 0;
    for (const p of pts) span = Math.max(span, p.distanceTo(c));
    const zoom = Math.max(1.1, Math.min(1.35, (this.extent * 0.95) / (span + 3.2)));
    const look = this.baseLook.clone().lerp(c, 0.75);
    look.y = TOP + 0.3;
    this.setShot(this.orbit(look, this.baseDist / zoom, PITCH, 0), look, FOV, { k: 2.6 });
  }

  // Taps go to the movable figure nearest the finger, on screen.
  tap(e) {
    if (!this.targets.length || !this.onTap) return;
    if (e.target.closest && e.target.closest('button, .chip, .emoji-tray, .sheet, .modal')) return;
    const gr = this.game.getBoundingClientRect();
    const x = e.clientX - gr.left, y = e.clientY - gr.top;
    let best = null, bestD = Math.max(28, 1.5 * (this.cellPx || 24));
    for (const o of this.targets) {
      const f = this.els.get(`${o.c}:${o.t}`);
      if (!f) continue;
      const v = f.root.position.clone().add(new V3(0, 0.45, 0)).project(this.eye);
      const d = Math.hypot(((v.x + 1) / 2) * gr.width - x, ((1 - v.y) / 2) * gr.height - y);
      if (d < bestD) { bestD = d; best = o; }
    }
    if (best) this.onTap(best);
  }

  // ---------- timing

  // Runs fn(u) every frame for ms (game time) and resolves when done. If the page goes to the
  // background (no frames) a timer finishes it, so the game never stalls.
  tween(ms, fn) {
    return new Promise((res, rej) => {
      if (document.hidden || ms < 5 || !this.visible()) { try { fn(1); res(); } catch (e) { rej(e); } return; }
      let t = 0;
      const T = ms / 1000;
      // If fn throws, the tween ends and the show fails (app.js then skips to the new state),
      // rather than throwing out of every frame and never finishing.
      const step = u => { try { fn(u); return true; } catch (e) { this.jobs.delete(job); rej(e); return false; } };
      const done = () => { if (!this.jobs.has(job)) return; this.jobs.delete(job); if (step(1)) res(); };
      const job = dt => { t += dt; if (t >= T) done(); else step(t / T); };
      this.jobs.add(job);
      step(0);
      setTimeout(done, (ms / this.speed) * 1.6 + 500);
    });
  }
  wait(ms) { return this.tween(ms, () => {}); }

  // ---------- movement

  // Walk figure k through `stops` (board units, the first is where it starts), one hop each.
  // tiles[i] is the tile it lands on at hop i (flashes, dips and counts the step).
  async glide(k, stops, ms, height, { onStep, onArrive, grow = 1, hold = 0, mode = 'walk', tiles = null, count = false, color = '#fff' } = {}) {
    const f = this.els.get(k);
    if (!f || stops.length < 2) return;
    const n = stops.length - 1, walk = n * ms, total = walk + hold;
    const sz = t => 1 + (grow - 1) * Math.min(ease(Math.min(1, t / (0.6 * ms))), hold ? 1 : ease(Math.max(0, Math.min(1, (walk - t) / (0.6 * ms)))));
    f.setMode(mode);
    let hopI = -1, arrived = false;
    const land = i => {
      const ti = tiles && tiles[i];
      if (ti != null && ti >= 0) {
        this.flashTile(ti, color, true);
        if (count) this.stepNumber(this.tile.cells[ti].p, i + 1, color, (n - 1 - i) * ms + hold + 700);
      }
      const p = this.w(stops[i + 1]);
      this.dust(p.x, p.y, p.z, 5);
    };
    await this.tween(total, u => {
      const t = u * total;
      if (t < walk) {
        const i = Math.min(n - 1, Math.floor(t / ms)), v = (t - i * ms) / ms;
        while (hopI < i) { if (hopI >= 0) land(hopI); hopI++; if (onStep) onStep(hopI); const a = stops[hopI], b = stops[hopI + 1]; if (Math.hypot(b.x - a.x, b.y - a.y) > 0.05) f.yawTarget = this.yawToward(f.yaw, b.x - a.x, b.y - a.y); }
        const a = stops[i], b = stops[i + 1], e = ease(v), sa = a.s == null ? 1 : a.s, sb = b.s == null ? 1 : b.s;
        this.place(k, { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e), s: lerp(sa, sb, e) * sz(t), lift: Math.sin(Math.PI * v) * height,
          h: lerp(this.heightAt(a), this.heightAt(b), e) });
        f.walkPhase = i + v;
      } else {
        if (!arrived) { arrived = true; while (hopI < n - 1) { hopI++; } land(n - 1); f.yawTarget = 0; if (onArrive) onArrive(); }
        const last = stops[n], ls = last.s == null ? 1 : last.s, h = (t - walk) / Math.max(1, hold);
        const g = h < 0.6 ? grow : lerp(grow, 1, easeOut((h - 0.6) / 0.4));
        this.place(k, { ...last, s: ls * g });
      }
    });
    if (!arrived) { land(n - 1); if (onArrive) onArrive(); }
    f.yawTarget = 0;
    this.place(k, stops[n]);
  }

  yawToward(cur, dx, dz) {
    let a = Math.atan2(dx, dz);
    while (a - cur > Math.PI) a -= Math.PI * 2;
    while (a - cur < -Math.PI) a += Math.PI * 2;
    return a;
  }

  async hop(k, to, ms = 150, height = 0.35, opts = {}) {
    await this.glide(k, [this.pos.get(k) || to, to], ms, height, opts);
  }

  // Walk a token from step `from` to step `to`, one square at a time, each tile lighting up and
  // counting the step. `strike` (a kill is coming): the last step becomes a cinematic strike.
  // `ride` (from a gift): a rocket, a banana peel, a snake, a magnet or a jailbreak instead.
  async walk(c, t, from, to, { fast = false, onStep, onLand, strike = null, ride = null } = {}) {
    const k = `${c}:${t}`, f = this.els.get(k);
    if (!f) return;
    if (ride && this['ride_' + ride]) return this['ride_' + ride](c, t, from, to, { onStep, onLand });
    this.place(k, spot(c, from, t));
    if (from === YARD) {
      if (onStep) onStep();
      f.classList.add('jump');
      if (!fast) this.focusPath([this.pos.get(k), spot(c, to, t)]);
      await this.glide(k, [this.pos.get(k), spot(c, to, t)], 420, 1.3, { grow: 1.35, hold: 250, mode: 'jump', tiles: [this.tileOf(c, to)], color: TEAM[c] });
      f.classList.remove('jump');
      f.setMode('idle');
      if (!fast && !this.override) this.camera(null);
      return;
    }
    const dir = to > from ? 1 : -1;
    const ms = fast ? FAST_STEP_MS : STEP_MS;
    const last = strike && to > from ? to - 1 : to;
    const stops = [this.pos.get(k)], tiles = [];
    for (let p = from + dir; dir > 0 ? p <= last : p >= last; p += dir) { stops.push(spot(c, p, t)); tiles.push(this.tileOf(c, p)); }
    const pose = !fast && !strike;
    const onArrive = () => {
      if (!pose) return;
      f.setMode('pose');
      const p = this.w(stops[stops.length - 1], TOP + 0.02);
      this.ringWave(p, TEAM[c], 0.9, 450);
      if (onLand) onLand();
    };
    if (pose && stops.length > 1) this.focusPath(stops);
    if (stops.length > 1) {
      await this.glide(k, stops, ms, (fast ? 0.18 : 0.45) * (BOUNCE[f.char] || 1), { onStep, onArrive, grow: fast ? 1.25 : GROW, hold: pose ? POSE_MS : 0, tiles, count: !fast && dir > 0, color: TEAM[c] });
    }
    f.setMode('idle');
    if (pose && !this.override) this.camera(null);
    if (last !== to) return this.strike(c, t, to, strike);
  }

  // Teleport (the 🌀 gift): the figure stretches into a column of light and reappears.
  async walkFly(c, t, to) {
    const k = `${c}:${t}`, f = this.els.get(k);
    if (!f) return;
    const a = this.pos.get(k), b = spot(c, to, t);
    const pa = this.w(a), pb = this.w(b);
    this.column(pa, '#B67CFF');
    await this.tween(260, u => { f.rig.scale.set(1 - 0.92 * u, 1 + 1.4 * u, 1 - 0.92 * u); f.rig.position.y = u * 0.6; });
    this.place(k, b);
    this.column(pb, '#B67CFF');
    this.sparkle(pb.clone().add(new V3(0, 0.6, 0)), '#B67CFF', 24);
    await this.tween(320, u => { const e = easeOut(u); f.rig.scale.set(0.08 + 0.92 * e, 2.4 - 1.4 * e, 0.08 + 0.92 * e); f.rig.position.y = 0.6 * (1 - e); });
    f.rig.scale.setScalar(1); f.rig.position.y = 0;
    this.flashTile(this.tileOf(c, to), '#B67CFF');
  }

  async flyHome(c, t, ms = 520) {
    await this.hop(`${c}:${t}`, spot(c, YARD, t), ms, 2.2, { mode: 'fly' });
    const f = this.els.get(`${c}:${t}`);
    if (f) f.setMode('idle');
  }

  // Kaboom: shot up off the screen spinning, then dropped into the yard.
  async launch(c, t) {
    const k = `${c}:${t}`, f = this.els.get(k);
    if (!f) return;
    f.classList.add('spinning');
    const from = this.pos.get(k) || spot(c, YARD, t), home = spot(c, YARD, t);
    await this.tween(650, u => { this.place(k, { ...from, lift: easeIn(u) * 16 }); f.rig.rotation.y = u * 18; f.rig.rotation.z = u * 4; });
    await this.wait(200);
    await this.tween(550, u => { this.place(k, { ...home, lift: (1 - easeIn(u)) * 16 }); f.rig.rotation.y = 18 + u * 12; f.rig.rotation.z = 0; });
    f.rig.rotation.set(0, 0, 0);
    this.place(k, home);
    const p = this.w(home); this.dust(p.x, p.y, p.z, 10);
    f.classList.remove('spinning');
  }

  // ---------- effects

  dust(x, y, z, n = 6) {
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2); this.smoke.emit(x + Math.cos(a) * 0.15, y + 0.03, z + Math.sin(a) * 0.15, Math.cos(a) * 0.6, rand(0.2, 0.5), Math.sin(a) * 0.6, rand(0.35, 0.55), 0.18, '#efe6d6', 0, 0.5); }
  }
  sparkle(p, color, n = 20, speed = 2) {
    for (let i = 0; i < n; i++) this.sparks.emit(p.x, p.y, p.z, rand(-1, 1) * speed, rand(0, 1.5) * speed, rand(-1, 1) * speed, rand(0.4, 0.9), rand(0.1, 0.22), Math.random() < 0.4 ? '#ffffff' : color, 3);
  }
  confettiBurst(p, n = 80, colors = ['#E5383B', '#FFC93C', '#1FA45B', '#1F6FEB', '#ff4fa3', '#ffffff', '#8A4FFF']) {
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), s = rand(1.5, 4.5); this.confetti.emit(p.x, p.y, p.z, Math.cos(a) * s * 0.6, rand(3, 7), Math.sin(a) * s * 0.6, rand(1.2, 2), rand(0.07, 0.12), pick(colors), 7); }
  }
  // A pillar of light (teleports, gift reveals).
  column(p, color, height = 3.5, ms = 700) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1, 24, 1, true), new THREE.MeshBasicMaterial({ map: this.tex.beam, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.copy(p);
    this.fxG.add(m);
    this.tween(ms, u => { m.scale.set(1 + u * 0.4, height * Math.min(1, u * 4), 1 + u * 0.4); m.position.y = p.y + (height * Math.min(1, u * 4)) / 2; m.material.opacity = 1 - u; })
      .then(() => { this.fxG.remove(m); m.geometry.dispose(); m.material.dispose(); });
    return m;
  }
  ringWave(p, color, r = 2.5, ms = 600) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.tex.ring, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2; m.position.copy(p);
    this.fxG.add(m);
    return this.tween(ms, u => { m.scale.setScalar(0.2 + easeOut(u) * r * 2); m.material.opacity = 1 - u; }).then(() => { this.fxG.remove(m); m.geometry.dispose(); m.material.dispose(); });
  }
  flash(p, color = '#ffffff', power = 8, ms = 450) {
    const L = this.flashLight;
    L.position.copy(p).add(new V3(0, 1, 0)); L.color.set(color);
    return this.tween(ms, u => { L.intensity = power * (1 - u) * (1 - u); });
  }
  sprite(map, color, size, p, additive = false) {
    const s = new THREE.Sprite(additive ? glowMat(map, color) : new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false }));
    s.scale.setScalar(size);
    if (p) s.position.copy(p);
    this.fxG.add(s);
    return s;
  }
  drop(o) { if (o && o.parent) o.parent.remove(o); if (o && o.material && o.material.dispose) o.material.dispose(); }

  // A numbered disc lies on each square a token steps on (1, 2, 3…), so the path it took stays
  // readable until a moment after it lands, then they all fade together.
  stepNumber(p, n, color, life = 1200) {
    const m = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: numTex(n, color), transparent: true, depthWrite: false }));
    m.position.set(p.x, TOP + 0.045, p.z);
    m.renderOrder = 2;
    this.fxG.add(m);
    const fade = 380;
    this.tween(life + fade, u => {
      const t = u * (life + fade);
      m.scale.setScalar(t < 120 ? 0.4 + 0.75 * easeOut(t / 120) : t < 220 ? 1.15 - 0.15 * (t - 120) / 100 : 1);
      m.material.opacity = t < life ? 1 : 1 - (t - life) / fade;
    }).then(() => this.drop(m));
  }

  // A little emoji pop above a square (box opening, shield block…)
  async pop(sq, text) {
    const p = this.w(squareCenter(sq), TOP + 1.2);
    const s = this.sprite(emojiTexture(text), '#ffffff', 0.8, p);
    s.renderOrder = 6;
    await this.tween(800, u => { s.position.y = p.y + u * 1.2; s.material.opacity = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3; s.scale.setScalar(0.8 * (u < 0.15 ? u / 0.15 : 1)); });
    this.drop(s);
  }

  scorch(sq) {
    const p = this.w(squareCenter(sq), TOP + 0.012);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ map: this.tex.scorch, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.copy(p);
    this.fxG.add(m);
    setTimeout(() => this.tween(1500, u => { m.material.opacity = 1 - u; }).then(() => { this.drop(m); m.geometry.dispose(); }), 6000);
  }

  // An explosion: flash, fireball, smoke, sparks and a shockwave.
  async boom(sq, big = true, p0 = null) {
    const p = p0 || this.w(squareCenter(sq), TOP + 0.2);
    const r = big ? 2.6 : 1.1;
    this.flash(p, '#ffb347', big ? 14 : 6, big ? 700 : 400);
    this.shake = Math.max(this.shake, big ? 0.6 : 0.25);
    this.ringWave(p, '#ffcf7a', r, big ? 650 : 400);
    const n = big ? 70 : 26;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(0.5, 1) * r * 1.6;
      this.sparks.emit(p.x, p.y, p.z, Math.cos(a) * s, rand(1, 4) * (big ? 1.4 : 0.8), Math.sin(a) * s, rand(0.4, 0.9), rand(0.25, 0.6) * (big ? 1.4 : 1), pick(['#fff3b0', '#FFC93C', '#FF8A3D', '#E5383B']), 2, -0.2);
    }
    for (let i = 0; i < n / 2; i++) this.smoke.emit(p.x + rand(-0.4, 0.4), p.y + rand(0, 0.5), p.z + rand(-0.4, 0.4), rand(-0.6, 0.6), rand(0.6, 1.6), rand(-0.6, 0.6), rand(1, 1.8), rand(0.5, 0.9) * (big ? 1.5 : 0.8), pick(['#3a3340', '#4d4552', '#2a2430']), -0.2, 0.8);
    const ball = this.sprite(this.tex.glow, '#ffb347', 0.2, p, true);
    await this.tween(big ? 750 : 420, u => { ball.scale.setScalar(0.2 + easeOut(u) * r * 2.2); ball.material.opacity = 1 - u * u; });
    this.drop(ball);
  }

  // Zoom in, take the last step in slow motion with the weapon raised, then bring it down
  // with a flash of light.
  async strike(c, t, to, { onCut, onZoom, onImpact } = {}) {
    const sq = square(c, to), k = `${c}:${t}`, f = this.els.get(k);
    const prey = [...this.els.values()].filter(o => o.team !== c && this.tileOf(o.team, this.state && this.state.tokens[o.team][+o.key.split(':')[1]]) === sq);
    const cuts = [[square(c, to - 1), 1.6, -7], [sq, 2.1, 6], [sq, 2.6, 0]];
    for (let i = 0; i < cuts.length; i++) {
      this.camera('cut', ...cuts[i]);
      if (onCut) onCut(i);
      if (i === 1) { this.pop(sq, '😱'); prey.forEach(o => o.classList.add('gasp')); }
      await this.wait(380);
    }
    this.camera('zoom', sq, 2.9);
    if (onZoom) onZoom();
    if (f) { f.setMode('strike'); f.strikeU = 0; }
    await this.wait(160);
    await this.glide(k, [this.pos.get(k), spot(c, to, t)], 560, 0.75, { mode: 'strike', tiles: [this.tileOf(c, to)], color: '#ff2a2a' });
    if (f) f.setMode('strike');
    await this.tween(200, u => { if (f) f.strikeU = easeIn(u); });
    if (onImpact) onImpact();
    prey.forEach(o => o.classList.remove('gasp'));
    const p = this.w(squareCenter(sq), TOP + 0.6);
    this.flash(p, '#ffffff', 12, 450);
    this.shake = 0.5;
    this.sparkle(p, '#ffffff', 40, 3);
    const slashes = [0, 1, 2].map(i => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.07), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.position.copy(p); m.quaternion.copy(this.eye.quaternion); m.rotateZ(-0.5 + i * 0.42);
      this.fxG.add(m);
      return m;
    });
    const burst = this.sprite(this.tex.rays, '#ffffff', 0.5, p, true);
    await this.tween(450, u => { burst.scale.setScalar(0.5 + u * 3.5); burst.material.opacity = 1 - u; slashes.forEach(m => { m.material.opacity = u < 0.5 ? 1 : 1 - (u - 0.5) * 2; m.scale.y = 1 - u * 0.8; }); });
    slashes.forEach(m => { this.drop(m); m.geometry.dispose(); });
    this.drop(burst);
    if (f) { f.setMode('idle'); f.strikeU = 0; }
  }

  // ---------- gift shows

  // The gift box floats up, rattles three times while its glow flickers through the rarities,
  // then bursts open: lid flying, a beam of light, confetti, and the prize spinning up out of it.
  // Cursed gifts are traps (dark smoke, a sad face); a fake-out pretends to be gold first.
  async giftShow({ sq, c, t, icon, tier, fake = false, onShake, onBurst, onTwist, onPrize }) {
    const f = this.els.get(`${c}:${t}`);
    const g = this.gifts.get(sq) || this.addGift(sq, false);
    g.opening = true;
    const base = this.w(squareCenter(sq), TOP);
    this.camera('zoom', sq, 2.7);
    if (f) { f.yawTarget = 0; f.say('shock', 900); }
    const from = g.group.position.clone(), up = base.clone().add(new V3(0, 1.45, 0.5));
    const startYaw = g.spin.rotation.y % (Math.PI * 2);
    await this.tween(280, u => { const e = easeOut(u); g.group.position.lerpVectors(from, up, e); g.group.scale.setScalar(1 + 0.7 * e); g.spin.rotation.y = lerp(startYaw, Math.PI / 4, e); });
    const aura = this.sprite(this.tex.glow, '#ffffff', 1.6, up, true);
    const shown = fake ? 'epic' : tier;
    const flick = ['common', 'rare', 'epic', 'legendary'];
    for (let i = 0; i < 3; i++) {
      if (onShake) onShake(i);
      const col = i < 2 ? TIER_COLOR[flick[(i + Math.floor(Math.random() * 3)) % 4]] : TIER_COLOR[shown];
      aura.material.color.set(col);
      await this.tween(190 + i * 40, u => {
        g.spin.rotation.z = Math.sin(u * Math.PI * 4) * (0.12 + i * 0.1);
        g.group.position.y = up.y + Math.abs(Math.sin(u * Math.PI * 2)) * 0.07 * (i + 1);
        aura.scale.setScalar(1.6 + i * 0.4 + Math.sin(u * Math.PI) * 0.4);
        if (shown === 'legendary' && i === 2) aura.material.color.setHSL((this.time * 1.5) % 1, 1, 0.6);
      });
    }
    g.spin.rotation.z = 0;
    // burst
    if (onBurst) onBurst(shown);
    const color = TIER_COLOR[shown], bad = !fake && tier === 'cursed';
    this.flash(up, color, 10, 600);
    this.shake = 0.3;
    this.column(up.clone().setY(base.y), color, 6, 1100);
    this.ringWave(base.clone().setY(TOP + 0.05), color, 2.4, 700);
    if (bad) for (let i = 0; i < 40; i++) this.smoke.emit(up.x, up.y, up.z, rand(-1.5, 1.5), rand(0.5, 2.5), rand(-1.5, 1.5), rand(1, 1.6), rand(0.4, 0.8), pick(['#3d2a55', '#2a4a2a', '#555060']), -0.3, 0.6);
    else { this.confettiBurst(up, shown === 'legendary' ? 160 : 90); this.sparkle(up, color, 50, 3); }
    const lid = g.lid, lidV = new V3(rand(-1.2, 1.2), 5, rand(-0.5, 0.8)), lidSpin = new V3(rand(-9, 9), rand(-9, 9), rand(-9, 9));
    const lidAt = lid.getWorldPosition(new V3());
    g.group.remove(lid); g.spin.remove(lid); this.fxG.add(lid); lid.position.copy(lidAt); lid.scale.setScalar(g.group.scale.x);
    this.tween(900, u => { const tt = u * 0.9; lid.position.set(lidAt.x + lidV.x * tt, lidAt.y + lidV.y * tt - 6 * tt * tt, lidAt.z + lidV.z * tt); lid.rotation.set(lidSpin.x * tt, lidSpin.y * tt, lidSpin.z * tt); })
      .then(() => this.fxG.remove(lid));
    this.tween(260, u => { g.group.scale.set(1.7 * (1 + u * 0.4), 1.7 * (1 - u), 1.7 * (1 + u * 0.4)); }).then(() => { g.group.visible = false; });
    // the prize
    const halo = this.sprite(this.tex.rays, color, 2.2, up, true);
    const prize = this.sprite(emojiTexture(fake ? '⭐' : icon, 256), '#ffffff', 1.1, up);
    prize.renderOrder = 7; halo.renderOrder = 6;
    const top = up.clone().add(new V3(0, 0.55, 0));
    await this.tween(380, u => {
      const e = easeOut(u);
      prize.position.lerpVectors(up, top, e); halo.position.copy(prize.position);
      prize.scale.set(1.15 * Math.abs(Math.cos(u * Math.PI * 3)) + 0.05, 1.15, 1);
      halo.material.rotation = this.time; aura.material.opacity = 1 - u;
    });
    prize.scale.set(1.15, 1.15, 1);
    this.drop(aura);
    if (fake) { // PSYCH: the gold star flips over and it was a trap all along
      await this.tween(380, u => { halo.material.rotation = this.time; prize.position.y = top.y + Math.sin(u * Math.PI) * 0.08; });
      if (onTwist) onTwist();
      this.shake = 0.35;
      await this.tween(260, u => {
        prize.scale.x = 1.15 * Math.abs(Math.cos(u * Math.PI));
        if (u > 0.5 && prize.material.map !== emojiTexture(icon, 256)) { prize.material.map = emojiTexture(icon, 256); halo.material.color.set(TIER_COLOR.cursed); }
      });
      for (let i = 0; i < 26; i++) this.smoke.emit(top.x, top.y, top.z, rand(-1, 1), rand(0, 1.5), rand(-1, 1), rand(0.8, 1.3), rand(0.3, 0.6), pick(['#3d2a55', '#2a4a2a']), -0.3, 0.6);
    }
    const good = tier !== 'cursed';
    if (f) f.say(good ? 'joy' : 'sad', 1600);
    if (onPrize) onPrize();
    await this.tween(780, u => { halo.material.rotation = this.time; halo.scale.setScalar(2.2 + Math.sin(u * Math.PI * 2) * 0.15); prize.position.y = top.y + Math.sin(u * Math.PI * 2) * 0.05; });
    // into the figure's hands
    const dest = f ? f.root.position.clone().add(new V3(0, 0.8, 0)) : base;
    const p0 = prize.position.clone();
    await this.tween(240, u => { const e = easeIn(u); prize.position.lerpVectors(p0, dest, e); prize.scale.setScalar(1.15 * (1 - e * 0.85)); halo.position.copy(prize.position); halo.material.opacity = 1 - u; });
    this.sparkle(dest, color, 16);
    this.drop(prize); this.drop(halo);
    this.removeGift(g);
    this.camera(null);
  }

  // 🎯 Sniper: the shooter pulls out a rifle; over the shoulder; then through the scope, which
  // sways across the board, finds the victim and holds its breath; BANG; the bullet in slow
  // motion with the camera chasing it; HEADSHOT.
  async sniperShow(sc, st, vc, vt, { onCock, onScope, onBreath, onShot, onHit } = {}) {
    const S = this.els.get(`${sc}:${st}`), V = this.els.get(`${vc}:${vt}`);
    if (!S || !V) return;
    const up = new V3(0, 1, 0);
    const sS = S.root.scale.x * 1.15, sV = V.root.scale.x; // stacked tokens are smaller
    const sp = S.root.position.clone(), vp = V.root.position.clone();
    const D = vp.clone().sub(sp).setY(0).normalize(), right = new V3(D.z, 0, -D.x);
    const vHead = vp.clone().addScaledVector(up, HEAD_C * sV);
    this.override = true;
    this.markers.forEach(m => { m.visible = false; });
    // 1. the rifle comes out: over the shoulder, the victim far off down the barrel
    S.yawTarget = this.yawToward(S.yaw, D.x, D.z);
    S.setMode('aimgun');
    const A = S.att || (S.att = {});
    const rifle = A.rifle || (A.rifle = rifleMesh());
    rifle.position.set(0, -0.245, 0); S.armR.add(rifle); rifle.visible = true;
    S.root.scale.setScalar(sS);
    if (onCock) onCock();
    const shoulder = sp.clone().addScaledVector(D, -1.9 * sS).addScaledVector(right, 1.1 * sS).addScaledVector(up, 2.15 * sS);
    this.setShot(shoulder.clone().addScaledVector(D, -0.7 * sS).addScaledVector(up, 0.3 * sS), vHead, 40, { snap: true });
    this.setShot(shoulder, vHead, 34, { k: 2.2 });
    await this.wait(950);
    // 2. through the scope: it drifts across the board, finds the victim, who turns and sees it
    const eye = sp.clone().addScaledVector(up, HEAD_C * sS).addScaledVector(D, 0.46 * sS);
    const dist = eye.distanceTo(vHead);
    const fov = Math.max(3, Math.min(16, (2 * Math.atan((0.95 * sV) / dist) * 180) / Math.PI));
    const scope = this.scopeUI(true);
    if (onScope) onScope();
    const side = this.time % 2 < 1 ? -1 : 1;
    const startLook = vp.clone().addScaledVector(D, -Math.min(2.2, dist * 0.35)).addScaledVector(right, side * 2.2);
    startLook.y = TOP + 0.2;
    const sw = 0.1 * sV;
    let sway = 1;
    const look = new V3();
    const aim = () => { look.x += Math.sin(this.time * 2.3) * sw * sway; look.y += Math.sin(this.time * 3.1) * sw * 0.7 * sway; this.setShot(eye, look, fov, { snap: true }); };
    await this.tween(1500, u => {
      look.lerpVectors(startLook, vHead, ease(Math.min(1, u * 1.2)));
      aim();
      if (u > 0.5 && !V.flags.has('gasp')) { V.classList.add('gasp'); V.yawTarget = this.yawToward(V.yaw, -D.x, -D.z); }
    });
    if (onBreath) onBreath();
    scope.querySelector('.sc-txt').textContent = '🤫 saans roko…';
    await this.tween(500, u => { sway = 1 - u; look.copy(vHead); aim(); });
    // 3. BANG
    if (onShot) onShot();
    scope.classList.add('bang');
    this.setShot(eye, vHead.clone().addScaledVector(up, 0.25 * sV), fov * 1.3, { snap: true });
    S.root.updateMatrixWorld(true);
    const muzzle = rifle.localToWorld(new V3(0, -0.84, 0.005));
    this.flash(muzzle, '#fff3b0', 10, 300);
    for (let i = 0; i < 14; i++) this.sparks.emit(muzzle.x, muzzle.y, muzzle.z, D.x * 4 + rand(-1, 1), rand(-0.5, 1), D.z * 4 + rand(-1, 1), 0.25, 0.22, pick(['#fff3b0', '#FFC93C', '#ffffff']), 0);
    await this.wait(150);
    this.scopeUI(false);
    // 4. the bullet in slow motion, the camera riding just behind it
    const bullet = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 12), new THREE.MeshStandardMaterial({ color: '#d4a537', metalness: 0.8, roughness: 0.25 }));
    bullet.quaternion.setFromUnitVectors(up, vHead.clone().sub(muzzle).normalize());
    this.fxG.add(bullet);
    const travel = muzzle.distanceTo(vHead);
    let lastRing = 0;
    await this.tween(820, u => {
      bullet.position.lerpVectors(muzzle, vHead, u);
      const back = Math.min(0.95 * sV, 0.35 + travel * u);
      const cam = bullet.position.clone().addScaledVector(D, -back).addScaledVector(right, 0.3 * sV).addScaledVector(up, 0.16 * sV);
      this.setShot(cam, bullet.position.clone().addScaledVector(D, 1.4), 46, { snap: true });
      if (this.time - lastRing > 0.07) {
        lastRing = this.time;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.1, 24), new THREE.MeshBasicMaterial({ color: '#cfe8ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        ring.position.copy(bullet.position); ring.quaternion.copy(bullet.quaternion); ring.rotateX(Math.PI / 2);
        this.fxG.add(ring);
        this.tween(500, w => { ring.scale.setScalar(1 + w * 3); ring.material.opacity = 0.8 * (1 - w); }).then(() => { this.drop(ring); ring.geometry.dispose(); });
      }
      this.sparks.emit(bullet.position.x, bullet.position.y, bullet.position.z, 0, 0, 0, 0.3, 0.06, '#ffe9a8', 0);
    });
    // 5. HEADSHOT: knocked flat, a big stamp over them
    this.drop(bullet); bullet.geometry.dispose();
    if (onHit) onHit();
    V.classList.remove('gasp');
    V.classList.add('hit');
    this.flash(vHead, '#ffffff', 12, 400);
    this.sparkle(vHead, '#ff2a2a', 40, 3);
    this.shake = 0.5;
    const front = Math.atan2(-D.x, -D.z);
    this.setShot(this.orbit(vp.clone().addScaledVector(up, 0.7 * sV), 3.4 * sV, 0.42, front + 0.6), vp.clone().addScaledVector(up, 0.8 * sV), 40, { snap: true });
    const v0 = V.root.position.clone(), knock = 0.45 * sV;
    await this.tween(900, u => { V.root.position.copy(v0).addScaledVector(D, easeOut(Math.min(1, u * 2)) * knock); });
    const vk = `${vc}:${vt}`, a = this.pos.get(vk);
    if (a) this.pos.set(vk, { ...a, x: a.x + D.x * knock, y: a.y + D.z * knock });
    rifle.visible = false;
    S.setMode('idle'); S.yawTarget = 0;
    S.root.scale.setScalar(sS / 1.15);
    this.override = null;
    this.camera(null);
  }

  scopeUI(on) {
    let el = this.game.querySelector('.scope3d');
    if (!on) { if (el) el.remove(); return null; }
    if (!el) {
      el = document.createElement('div');
      el.className = 'scope3d';
      el.innerHTML = '<div class="sc-ring"></div><i class="sc-h"></i><i class="sc-v"></i><b class="sc-dot"></b><span class="sc-txt">🎯</span>';
      this.game.appendChild(el);
    }
    el.style.setProperty('--sx', `${this.center.x}px`);
    el.style.setProperty('--sy', `${this.center.y}px`);
    return el;
  }

  // ---------- rides (how a gift moves a token)

  pathOf(c, t, from, to) {
    const stops = [this.pos.get(`${c}:${t}`) || spot(c, from, t)], tiles = [];
    const dir = to > from ? 1 : -1;
    for (let p = from + dir; dir > 0 ? p <= to : p >= to; p += dir) { stops.push(spot(c, p, t)); tiles.push(this.tileOf(c, p)); }
    return { stops, tiles };
  }

  // 🚀 strapped to a rocket, one big arc with fire and smoke.
  async ride_rocket(c, t, from, to, { onLand } = {}) {
    const k = `${c}:${t}`, f = this.els.get(k);
    const { stops, tiles } = this.pathOf(c, t, from, to);
    const rocket = rocketMesh();
    rocket.position.y = -0.05; rocket.scale.setScalar(1.1);
    f.rig.add(rocket);
    f.rig.position.y = 0.75;
    f.setMode('fly');
    const a = stops[0], b = stops[stops.length - 1];
    f.yawTarget = this.yawToward(f.yaw, b.x - a.x, b.y - a.y);
    const n = stops.length - 1;
    let lit = -1;
    await this.tween(260, u => { f.rig.position.y = 0.75 + Math.sin(this.time * 60) * 0.02; this.exhaust(f, 0.6); });
    await this.tween(260 + n * 110, u => {
      const e = ease(u), seg = Math.min(n - 1, Math.floor(e * n)), v = e * n - seg;
      const p = stops[seg], q = stops[seg + 1];
      this.place(k, { x: lerp(p.x, q.x, v), y: lerp(p.y, q.y, v), s: 1.3, lift: Math.sin(Math.PI * u) * 3.2 });
      f.rig.rotation.x = Math.cos(Math.PI * u) * 0.5;
      while (lit < seg) { lit++; this.flashTile(tiles[lit], '#FF8A3D', false); }
      this.exhaust(f, 1);
    });
    f.rig.rotation.x = 0;
    this.place(k, b);
    this.flashTile(tiles[n - 1], '#FF8A3D', true);
    const p = this.w(b); this.dust(p.x, p.y, p.z, 14); this.shake = 0.25;
    await this.tween(250, u => { f.rig.position.y = 0.75 * (1 - easeOut(u)); rocket.scale.setScalar(1.1 * (1 - u)); });
    f.rig.remove(rocket); rocket.geometry.dispose();
    f.rig.position.y = 0;
    f.setMode('pose'); if (onLand) onLand();
    await this.wait(500);
    f.setMode('idle'); f.yawTarget = 0;
  }
  exhaust(f, power) {
    const p = f.rig.localToWorld(new V3(0, -0.6, 0));
    for (let i = 0; i < 3 * power; i++) this.sparks.emit(p.x, p.y, p.z, rand(-0.3, 0.3), rand(-3, -1.5), rand(-0.3, 0.3), rand(0.2, 0.4), rand(0.2, 0.35), pick(['#fff3b0', '#FFC93C', '#FF8A3D']), 0, -0.4);
    if (Math.random() < 0.5 * power) this.smoke.emit(p.x, p.y, p.z, rand(-0.2, 0.2), rand(-0.5, 0), rand(-0.2, 0.2), 1.2, 0.35, '#d8d2e0', -0.6, 0.6);
  }

  // 🍌 slips on the peel and slides back on their back, spinning.
  async ride_banana(c, t, from, to, { onLand } = {}) {
    const k = `${c}:${t}`, f = this.els.get(k);
    const { stops, tiles } = this.pathOf(c, t, from, to);
    const peel = this.sprite(emojiTexture('🍌'), '#ffffff', 0.55, this.w(stops[0], TOP + 0.25));
    f.classList.add('hit');
    f.say('dizzy');
    this.shake = 0.15;
    await this.wait(200);
    const n = stops.length - 1;
    let lit = -1;
    await this.tween(n * 150, u => {
      const e = easeOut(u) * n, seg = Math.min(n - 1, Math.floor(e)), v = e - seg;
      const p = stops[seg], q = stops[seg + 1];
      this.place(k, { x: lerp(p.x, q.x, v), y: lerp(p.y, q.y, v), lift: 0.05 });
      f.yawTarget = f.yaw + 0.5;
      while (lit < seg) { lit++; this.flashTile(tiles[lit], '#FFC93C'); }
    });
    this.place(k, stops[n]);
    await this.wait(250);
    f.classList.remove('hit');
    this.tween(400, u => { peel.material.opacity = 1 - u; }).then(() => this.drop(peel));
    await this.wait(300);
    f.say(null); f.yawTarget = 0;
    if (onLand) onLand();
  }

  // 🐍 a snake rises out of the board, swallows the token, slithers back and spits it out.
  async ride_snake(c, t, from, to, { onLand } = {}) {
    const k = `${c}:${t}`, f = this.els.get(k);
    const { stops, tiles } = this.pathOf(c, t, from, to);
    const pts = stops.map(s => this.w(s));
    const segN = 14;
    const segs = [];
    const mat = new THREE.MeshStandardMaterial({ color: '#2f9e44', roughness: 0.4 });
    const belly = new THREE.MeshStandardMaterial({ color: '#c9f07a', roughness: 0.5 });
    const geo = new THREE.SphereGeometry(1, 16, 12);
    for (let i = 0; i < segN; i++) { const m = new THREE.Mesh(geo, i % 3 ? mat : belly); m.scale.setScalar(0.2 * (1 - i / segN * 0.6)); m.castShadow = true; this.fxG.add(m); segs.push(m); }
    const head = segs[0];
    head.scale.set(0.3, 0.24, 0.36);
    const eyeG = new THREE.SphereGeometry(0.06, 8, 6), eyeM = new THREE.MeshBasicMaterial({ color: '#fff' });
    const eyes = [-1, 1].map(s => { const e = new THREE.Mesh(eyeG, eyeM); e.position.set(s * 0.45, 0.55, 0.45); head.add(e); return e; });
    const trail = [];
    const put = p => { trail.unshift(p.clone()); if (trail.length > 400) trail.pop(); segs.forEach((m, i) => { const q = trail[Math.min(trail.length - 1, i * 3)]; m.position.copy(q); }); };
    // rise in front of the token
    const start = pts[0].clone(), dir = pts[1].clone().sub(pts[0]).setY(0).normalize();
    for (let i = 30; i >= 0; i--) put(start.clone().addScaledVector(dir, 0.05 * i).setY(TOP - 0.2));
    await this.tween(300, u => { const p = start.clone().addScaledVector(dir, -0.6 * (1 - u)); p.y = TOP + 0.25 + Math.sin(u * Math.PI) * 0.5; put(p); head.lookAt(f.root.position); f.say('shock'); });
    // gulp
    await this.tween(220, u => { f.rig.scale.setScalar(1 - u); f.rig.position.y = u * 0.3; });
    f.root.visible = false;
    f.rig.scale.setScalar(1); f.rig.position.y = 0;
    // slither back along the track
    const n = pts.length - 1;
    let lit = -1;
    await this.tween(260 + n * 140, u => {
      const e = ease(u) * n, seg = Math.min(n - 1, Math.floor(e)), v = e - seg;
      const p = pts[seg].clone().lerp(pts[seg + 1], v);
      const side = new V3(-(pts[seg + 1].z - pts[seg].z), 0, pts[seg + 1].x - pts[seg].x).normalize();
      p.addScaledVector(side, Math.sin(this.time * 14) * 0.18).setY(TOP + 0.2);
      put(p);
      head.lookAt(pts[seg + 1].x, TOP + 0.2, pts[seg + 1].z);
      while (lit < seg) { lit++; this.flashTile(tiles[lit], '#2f9e44'); }
    });
    // spit it out
    this.place(k, stops[n]);
    f.root.visible = true;
    f.say('dizzy', 1200);
    const end = pts[n];
    this.sparkle(end.clone().setY(TOP + 0.5), '#c9f07a', 16);
    await this.tween(260, u => { f.rig.scale.setScalar(0.2 + 0.8 * easeOut(u)); f.rig.position.y = Math.sin(u * Math.PI) * 0.5; });
    f.rig.scale.setScalar(1); f.rig.position.y = 0;
    await this.tween(320, u => { segs.forEach(m => { m.position.y -= 0.03; }); });
    segs.forEach(m => this.fxG.remove(m)); geo.dispose(); mat.dispose(); belly.dispose(); eyeG.dispose(); eyeM.dispose();
    if (onLand) onLand();
  }

  // 🧲 the magnet drags the leader backwards, feet skidding.
  async ride_magnet(c, t, from, to, { onLand } = {}) {
    const k = `${c}:${t}`, f = this.els.get(k);
    const { stops, tiles } = this.pathOf(c, t, from, to);
    const end = this.w(stops[stops.length - 1]);
    const mag = this.sprite(emojiTexture('🧲', 256), '#ffffff', 1.1, end.clone().add(new V3(0, 1.6, 0)));
    mag.renderOrder = 7;
    f.classList.add('gasp');
    await this.tween(300, u => { mag.scale.setScalar(1.1 * easeOut(u)); mag.material.rotation = Math.sin(this.time * 30) * 0.15; });
    const n = stops.length - 1;
    let lit = -1;
    await this.tween(n * 170, u => {
      const e = easeIn(u) * n, seg = Math.min(n - 1, Math.floor(e)), v = e - seg;
      const p = stops[seg], q = stops[seg + 1];
      this.place(k, { x: lerp(p.x, q.x, v), y: lerp(p.y, q.y, v), lift: 0.03 });
      f.yawTarget = this.yawToward(f.yaw, p.x - q.x, p.y - q.y); // facing away, dragged backwards
      mag.material.rotation = Math.sin(this.time * 30) * 0.15;
      const w = f.root.position;
      if (Math.random() < 0.6) this.sparks.emit(w.x, w.y + 0.6, w.z, (end.x - w.x) * 2, 1.5, (end.z - w.z) * 2, 0.4, 0.12, Math.random() < 0.5 ? '#4FC3F7' : '#E5383B', 0);
      while (lit < seg) { lit++; this.flashTile(tiles[lit], '#E5383B'); }
    });
    this.place(k, stops[n]);
    f.classList.remove('gasp');
    f.say('shock', 800);
    await this.tween(250, u => { mag.material.opacity = 1 - u; });
    this.drop(mag);
    f.yawTarget = 0;
    if (onLand) onLand();
  }

  // 🔓 / 🏃 out of the yard, chains snapping.
  async ride_jail(c, t, from, to, { onStep } = {}) {
    const k = `${c}:${t}`, f = this.els.get(k);
    const p = f.root.position.clone();
    this.sparkle(p.clone().add(new V3(0, 0.6, 0)), '#FFC93C', 24, 2.5);
    const chain = this.sprite(emojiTexture('⛓️'), '#ffffff', 0.7, p.clone().add(new V3(0, 0.6, 0.2)));
    this.tween(500, u => { chain.position.y = p.y + 0.6 + u * 0.8; chain.material.opacity = 1 - u; chain.material.rotation = u * 3; }).then(() => this.drop(chain));
    if (onStep) onStep();
    f.classList.add('jump');
    await this.glide(k, [this.pos.get(k), spot(c, to, t)], 380, 1.4, { grow: 1.3, hold: 150, mode: 'jump', tiles: [this.tileOf(c, to)], color: TEAM[c] });
    f.classList.remove('jump');
    f.setMode('idle');
  }

  // ---------- one-off gift shows

  // 🧊 a blizzard, then the frozen player's figures are cased in ice until their turn passes.
  async freezeShow(color) {
    this.skipLook = this.skipLook || {};
    this.skipLook[color] = 'ice';
    const figs = [...this.els.values()].filter(f => f.team === color);
    for (const f of figs) { const p = f.root.position; for (let i = 0; i < 18; i++) this.sparks.emit(p.x + rand(-1, 1), p.y + rand(1, 2.5), p.z + rand(-1, 1), rand(-0.5, 0.5), -2, rand(-0.5, 0.5), 0.8, 0.14, Math.random() < 0.5 ? '#ffffff' : '#9fe0ff', 0); }
    await this.wait(350);
    figs.forEach(f => { f.classList.add('frozen'); f.classList.remove('sleeping'); });
    await this.wait(450);
  }
  sleepLook(color) { this.skipLook = this.skipLook || {}; this.skipLook[color] = 'sleep'; }

  // 👑 a crown drops onto every one of the player's tokens on the track.
  async crownShow(color) {
    const figs = [...this.els.values()].filter(f => f.team === color && this.state && (() => { const p = this.state.tokens[color][+f.key.split(':')[1]]; return p !== YARD && p !== HOME; })());
    figs.forEach(f => f.classList.add('crown'));
    await this.tween(500, u => figs.forEach(f => { if (f.att && f.att.crown) f.att.crown.position.y = 0.33 + (1 - easeOut(u)) * 1.5; }));
    figs.forEach(f => this.sparkle(f.root.position.clone().add(new V3(0, 1.2, 0)), '#FFC93C', 18));
    await this.wait(300);
  }

  // 🥷 a Kaboom bomb flies from the victim to the thief.
  async stealShow(fromColor, toColor) {
    const a = [...this.els.values()].find(f => f.team === fromColor), b = [...this.els.values()].find(f => f.team === toColor);
    if (!a || !b) return;
    const pa = a.root.position.clone().add(new V3(0, 1, 0)), pb = b.root.position.clone().add(new V3(0, 1, 0));
    const ninja = this.sprite(emojiTexture('🥷'), '#fff', 0.8, pa.clone().add(new V3(0, 0.6, 0)));
    const bomb = this.sprite(emojiTexture('💣'), '#fff', 0.6, pa);
    a.say('shock', 1200); b.say('evil', 1200);
    await this.tween(800, u => { bomb.position.lerpVectors(pa, pb, ease(u)); bomb.position.y += Math.sin(u * Math.PI) * 2.5; bomb.material.rotation = u * 8; ninja.material.opacity = 1 - u; });
    this.sparkle(pb, '#FFC93C', 16);
    this.drop(bomb); this.drop(ninja);
  }

  // 🤡 the box was a jack-in-the-box: a clown on a spring, then a boxing glove to the face.
  async prankShow(c, t) {
    const f = this.els.get(`${c}:${t}`);
    if (!f) return;
    const p = f.root.position.clone();
    this.override = null;
    const near = this.basePos ? this.orbit(p.clone().add(new V3(0, 0.5, 0)), this.baseDist / 2.7, 0.8, 0) : null;
    if (near) this.setShot(near, p.clone().add(new V3(0, 0.6, 0)), FOV, { k: 5 });
    const clown = this.sprite(emojiTexture('🤡', 256), '#fff', 0.9, p.clone().add(new V3(0.5, 0.3, 0.3)));
    clown.renderOrder = 7;
    await this.tween(520, u => { const b = Math.sin(u * Math.PI * 5) * (1 - u); clown.position.y = p.y + 1.1 + b * 0.5; clown.scale.setScalar(0.9 + b * 0.2); });
    const glove = this.sprite(emojiTexture('🥊', 256), '#fff', 0.7, p.clone().add(new V3(1.4, 0.8, 0.3)));
    glove.renderOrder = 7;
    await this.tween(160, u => { glove.position.x = p.x + 1.4 - u * 1.2; });
    this.flash(p, '#ffffff', 5, 200);
    this.sparkle(p.clone().add(new V3(0, 0.8, 0)), '#FFC93C', 14);
    f.classList.add('hit'); f.say('dizzy', 1400);
    const r0 = f.root.position.clone();
    await this.tween(420, u => { f.root.position.x = r0.x - Math.sin(u * Math.PI) * 0.3; glove.position.x = p.x + 0.2 + u * 1.2; glove.material.opacity = 1 - u; });
    await this.wait(250);
    f.classList.remove('hit');
    f.root.position.copy(r0);
    await this.tween(250, u => { clown.material.opacity = 1 - u; });
    this.drop(clown); this.drop(glove);
    this.camera(null);
  }

  // If a show throws (or its game is left before it ends), app.js calls this: normal lights, no scope,
  // no close-up, nobody stuck mid-pose and no props left lying about. layout() then puts everything in place.
  recover() {
    this.mood_(null, 0);
    this.scopeUI(false);
    this.camera(null);
    this.shake = 0;
    for (const g of [...this.gifts.values()]) if (g.opening) this.removeGift(g); // layout() redraws the ones still in play
    const keep = new Set();
    for (const g of this.gifts.values()) keep.add(g.glow).add(g.lid);
    for (const o of [...this.fxG.children]) if (!keep.has(o)) this.fxG.remove(o); // rings, meteors, bullets cut short
    for (const f of this.els.values()) {
      for (const c of ['hit', 'gasp', 'jump', 'spinning', 'fuse']) f.classList.remove(c);
      f.baseExpr = 'idle'; f.setMode('idle'); f.yawTarget = 0;
      f.rig.rotation.set(0, 0, 0);
      if (f.att && f.att.rifle) f.att.rifle.visible = false;
    }
  }

  // Dim or tint the whole scene (Hellfire goes red-dark, Ghar Wapsi goes grey and cold).
  mood_(to, ms) {
    const gen = this.moodGen = (this.moodGen || 0) + 1;
    const from = { hemi: this.hemi.intensity, sun: this.sun.intensity, hc: this.hemi.color.clone(), sc: this.sun.color.clone(), bg: this.bgTint || new THREE.Color('#ffffff') };
    const target = to === 'hell' ? { hemi: 0.95, sun: 1.5, hc: new THREE.Color('#ffa08a'), sc: new THREE.Color('#ff7a52'), bg: new THREE.Color('#ff6a5a') }
      : to === 'sad' ? { hemi: 1.15, sun: 1.1, hc: new THREE.Color('#b4bfd4'), sc: new THREE.Color('#c4d0e4'), bg: new THREE.Color('#8890a0') }
        : { hemi: 1.5, sun: 2.3, hc: new THREE.Color('#fff6ec'), sc: new THREE.Color('#fff1dc'), bg: new THREE.Color('#ffffff') };
    if (!this.skyBase) this.skyBase = this.scene.background;
    return this.tween(ms, u => {
      if (gen !== this.moodGen) return; // a newer mood took over (an old fade can finish late when the tab was hidden)
      this.hemi.intensity = lerp(from.hemi, target.hemi, u); this.sun.intensity = lerp(from.sun, target.sun, u);
      this.hemi.color.copy(from.hc).lerp(target.hc, u); this.sun.color.copy(from.sc).lerp(target.sc, u);
      this.bgTint = from.bg.clone().lerp(target.bg, u);
      this.renderer.domElement.style.filter = to === 'sad' ? `saturate(${1 - 0.72 * u}) brightness(${1 - 0.04 * u})` : to === 'hell' ? `saturate(${1 + 0.3 * u})` : '';
    });
  }

  // 🔥 Hellfire: the sky goes red, meteors rain down on random squares and burn the unlucky ones.
  async hellfireShow({ hits = [], misses = [] }, { onMeteor, onHit } = {}) {
    await this.mood_('hell', 450);
    if (this.basePos) this.setShot(this.orbit(this.baseLook, this.baseDist * 0.98, PITCH + 0.05, 0), this.baseLook, FOV, { k: 2 });
    const strikes = [...misses.map(sq => ({ sq })), ...hits.map(h => ({ sq: h.sq, h }))].sort(() => Math.random() - 0.5);
    const falls = strikes.map((s, i) => (async () => {
      await this.wait(i * 300);
      const fig = s.h && this.els.get(`${s.h.c}:${s.h.t}`);
      const end = fig ? fig.root.position.clone() : this.w(squareCenter(s.sq), TOP);
      // a red target lands on the square first, so everyone sees where it will hit
      const mark = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, depthWrite: false }));
      mark.position.set(end.x, TOP + 0.03, end.z);
      mark.renderOrder = 3;
      this.fxG.add(mark);
      if (fig) { fig.classList.add('gasp'); fig.say('shock', 900); }
      const start = end.clone().add(new V3(1.6, 13, -2.6));
      const rock = this.sprite(this.tex.glow, '#ff7a2a', 1.7, start, true);
      const core = this.sprite(this.tex.glow, '#fff3b0', 0.7, start, true);
      if (onMeteor) onMeteor(i);
      await this.tween(620, u => {
        const k = easeIn(u);
        rock.position.lerpVectors(start, end, k); core.position.copy(rock.position);
        mark.scale.setScalar(1.25 - 0.35 * u + 0.08 * Math.sin(u * 30));
        mark.material.opacity = 0.55 + 0.45 * Math.abs(Math.sin(u * 14));
        const p = rock.position;
        for (let j = 0; j < 4; j++) this.sparks.emit(p.x + rand(-0.2, 0.2), p.y, p.z + rand(-0.2, 0.2), rand(-0.4, 0.4), rand(0, 0.8), rand(-0.4, 0.4), rand(0.3, 0.6), rand(0.35, 0.65), pick(['#fff3b0', '#FFC93C', '#FF8A3D', '#E5383B']), 0, -0.5);
        if (Math.random() < 0.25) this.smoke.emit(p.x, p.y, p.z, 0, 0.3, 0, 0.8, 0.4, '#6a4a40', -0.2, 0.5);
      });
      this.drop(rock); this.drop(core); this.drop(mark); mark.geometry.dispose();
      if (fig) fig.classList.remove('gasp');
      this.boom(s.sq, !!s.h, end.clone().setY(end.y + 0.2));
      this.column(end.clone().setY(TOP), '#ff8a3d', s.h ? 3.2 : 2, 520);
      this.scorch(s.sq);
      if (s.h) { if (onHit) onHit(s.h); await this.launch(s.h.c, s.h.t); }
    })());
    await Promise.all(falls);
    await this.mood_(null, 500);
    this.camera(null);
  }

  // 🏠 Ghar Wapsi, the saddest moment in the game: the colour drains out, it rains, the camera
  // slowly pulls back, and every token on the track turns and trudges back to its yard in slow
  // motion with its head down, crying.
  async wapsiShow({ hits = [] }, { onStart, hero: heroColor } = {}) {
    if (onStart) onStart();
    this.mood_('sad', 1400);
    const figs = hits.map(h => ({ h, k: `${h.c}:${h.t}`, f: this.els.get(`${h.c}:${h.t}`) })).filter(x => x.f);
    figs.forEach(x => { x.f.baseExpr = 'sad'; x.f.say('sad'); });
    const rain = this.rain();
    const crying = new Set(), head = new V3();
    const tears = dt => {
      for (const f of crying) {
        if (Math.random() > dt * 12) continue;
        f.headWorld(head);
        const sc = f.root.scale.x, side = Math.random() < 0.5 ? -1 : 1;
        const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw), rx = fz, rz = -fx;
        this.smoke.emit(head.x + (fx * 0.26 + rx * side * 0.11) * sc, head.y, head.z + (fz * 0.26 + rz * side * 0.11) * sc,
          fx * 0.3 + rx * side * 0.45, 0.6, fz * 0.3 + rz * side * 0.45, 0.75, 0.075 * sc, '#7fc8ff', 4, 0);
      }
    };
    this.jobs.add(tears);
    try {
      // first a close-up of whoever loses the most (the token closest to home; the opener's own wins a tie),
      // standing in the rain, crying
      const hero = figs.reduce((best, x) => (!best || x.h.from > best.h.from || (x.h.from === best.h.from && x.h.c === heroColor) ? x : best), null);
      if (hero && this.basePos) {
        this.override = true;
        crying.add(hero.f);
        const hp = hero.f.headWorld(new V3()), sc = hero.f.root.scale.x;
        hp.y -= 0.3 * sc;
        this.setShot(this.orbit(hp, 3 * sc, 0.3, 0), hp, 30, { k: 2 });
        await this.wait(900);
        this.setShot(this.orbit(hp, 2.35 * sc, 0.26, 0), hp, 30, { k: 0.9 });
        await this.wait(1400);
      } else await this.wait(800);
      // then the camera slowly pulls back over the whole board while everyone trudges home
      if (this.basePos) this.setShot(this.orbit(this.baseLook, this.baseDist, PITCH + 0.05, 0), this.baseLook, FOV, { k: 0.55 });
      const walks = figs.map(({ h, k, f }) => (async () => {
        const a = this.pos.get(k) || spot(h.c, h.from, h.t), b = spot(h.c, YARD, h.t);
        const n = 12, half = n / 2, path = [];
        for (let i = 0; i <= n; i++) path.push(i ? { x: lerp(a.x, b.x, i / n), y: lerp(a.y, b.y, i / n), s: 1 } : a);
        await this.wait(Math.random() * 350);
        crying.add(f);
        await this.glide(k, path.slice(0, half + 1), 430, 0.03, { mode: 'sad' });
        // halfway, one last look back at where they were
        f.setMode('idle');
        f.yawTarget = this.yawToward(f.yaw, a.x - b.x, a.y - b.y);
        await this.wait(700);
        await this.glide(k, path.slice(half), 430, 0.03, { mode: 'sad' });
        crying.delete(f);
        f.yawTarget = 0;
        f.setMode('idle');
      })());
      await Promise.all(walks);
      await this.wait(700);
    } finally {
      this.jobs.delete(tears);
      figs.forEach(({ f }) => { f.baseExpr = 'idle'; f.say('idle', 1); });
      rain.stop();
    }
    await this.mood_(null, 1000);
    this.override = null;
    this.camera(null);
  }

  // Rain: thin streaks falling all over the board, with a tiny splash where they land.
  rain() {
    const N = 300, E = this.extent * 1.25, pos = new Float32Array(N * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: '#d6e2f6', transparent: true, opacity: 0, depthWrite: false });
    const m = new THREE.LineSegments(g, mat);
    m.frustumCulled = false;
    this.fxG.add(m);
    const drops = Array.from({ length: N }, () => ({ x: rand(-E, E), y: rand(TOP, 10), z: rand(-E, E), v: rand(11, 15) }));
    let fade = 0, dir = 1;
    const job = dt => {
      fade = Math.max(0, Math.min(1, fade + dir * dt * 1.5));
      mat.opacity = 0.55 * fade;
      for (let i = 0; i < N; i++) {
        const d = drops[i];
        d.y -= d.v * dt;
        if (d.y < TOP) {
          if (fade > 0.3 && Math.random() < 0.3) this.sparks.emit(d.x, TOP + 0.03, d.z, rand(-0.5, 0.5), rand(0.8, 1.5), rand(-0.5, 0.5), 0.22, 0.05, '#e6eefc', 7);
          d.y = rand(9, 11); d.x = rand(-E, E); d.z = rand(-E, E);
        }
        pos[i * 6] = d.x; pos[i * 6 + 1] = d.y; pos[i * 6 + 2] = d.z;
        pos[i * 6 + 3] = d.x + 0.03; pos[i * 6 + 4] = d.y + 0.45; pos[i * 6 + 5] = d.z + 0.02;
      }
      g.attributes.position.needsUpdate = true;
      if (dir < 0 && fade === 0) { this.jobs.delete(job); this.fxG.remove(m); g.dispose(); mat.dispose(); }
    };
    this.jobs.add(job);
    return { stop: () => { dir = -1; } };
  }
}

export const STEP_TIME = STEP_MS;
