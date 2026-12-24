/* ============================================================================
   THE LAST WARD
   A first-person survival horror game. Plain JavaScript + Three.js.
   Every texture, model and sound is generated at run time: no asset downloads.

   Contents
     1  Utilities and settings
     2  Story text
     3  Procedural textures
     4  Materials (baked, flickering lamp light is injected into the shaders)
     5  Hospital layout, geometry builder and props
     6  Doors, items and interactables
     7  Sound (Web Audio, fully synthesised)
     8  The Nurse: model, navigation and AI
     9  Player, flashlight, hiding, health and fear
    10  Horror director: random events and jumpscares
    11  Missions, puzzles, saving and endings
    12  Input: keyboard, mouse and touch
    13  Interface
    14  Rendering and main loop
   ========================================================================== */
(() => {
'use strict';

/* ===== 1. Utilities and settings ========================================== */
const $ = id => document.getElementById(id);
const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
/** Small seeded generator, so a saved game rebuilds the same hospital. */
function rng(seed) {
  let s = seed >>> 0;
  const f = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.pick = a => a[Math.floor(f() * a.length)];
  f.shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return f;
}
/** localStorage can be missing or blocked; the game must still run. */
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('lastward.' + k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem('lastward.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem('lastward.' + k); } catch (e) { /* nothing to remove */ } }
};
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const DEBUG = location.hash === '#debug';
const settings = Object.assign({ vol: 85, mus: 80, sens: 100, bri: 100, qual: 'auto', mute: false,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches }, store.get('settings') || {});

/* ===== 2. Story text ====================================================== */
// {A} {B} {S} {C1..3} etc. are filled in per playthrough.
const DOCS = {
  chart1: { t: 'Patient chart, Ward 301', b: ['<b>Marrow Hill Hospital. Vigil study.</b>', 'Bed number: <b>{b0}</b>', 'Hours without sleep: 211', 'Patient says that he is no longer tired. Patient says that something in the corridor is tired for him.', 'Died at <b>{t0}</b>. Resumed walking at 2:51.'] },
  chart2: { t: 'Patient chart, Ward 302', b: ['<b>Marrow Hill Hospital. Vigil study.</b>', 'Bed number: <b>{b1}</b>', 'Hours without sleep: 187', 'Stopped blinking on day six. Eyes taped open at her own request, so that she would see it come in.', 'Died at <b>{t1}</b>. Still answering to her name.'] },
  chart3: { t: 'Patient chart, Ward 303', b: ['<b>Marrow Hill Hospital. Vigil study.</b>', 'Bed number: <b>{b2}</b>', 'Hours without sleep: 240', 'Sings with the night sister. She has asked us to stop the study. Dr. Voss has asked her to stop asking.', 'Died at <b>{t2}</b>. Nobody has told him.'] },
  memo: { t: 'Memo taped to the counter', b: ['To all night staff', 'Dr. Voss has changed the lock on the medical office again. If you need the exit key, he keeps it in there with him.', 'The new code is the <b>bed numbers of the three patients we lost</b> on the north wards, <b>in the order that we lost them</b>. He says that way none of us will forget it.', 'Their charts are still hanging on their beds.', 'R. Calloway, night sister'] },
  fuselog: { t: 'Maintenance log', b: ['The emergency supply keeps tripping, so I pulled the three fuses. Without it the magnetic lock on the lobby exit stays shut, and nobody walks out while they are like this.', 'I hid one in each of these:', '<b>{f0}</b><br><b>{f1}</b><br><b>{f2}</b>', 'If you are reading this and you are still awake, put them back. Then run. The generator is loud and she does not like noise.'] },
  truth1: { t: 'Vigil study, incident report', b: ['14 November 2004', 'Twelve subjects. A compound that removes the need for sleep. By the ninth night the hearts had stopped and the patients had not.', 'Sister Calloway threatened to call the police. Dr. Voss made her <b>Subject 13</b>.', 'He and the director split the code to the last ward, so that neither could open it alone. The archive holds the <b>first two digits: {A}</b>.', 'The director has the rest in the wall safe in his office. The safe opens with the <b>three numbers on the films in Radiology</b>, read left to right on the lightboxes.'] },
  truth2: { t: 'Letter from the director\'s safe', b: ['Adrian,', 'It worked on her, and that is the horror of it. She does not sleep, she does not stop and she still thinks that she is on shift. Every night at three she does her rounds and puts everybody to bed. Eighteen people so far. She tucks the sheets in afterwards.', 'She asks for one bed over and over. We never told her where we moved the child.', 'The <b>last two digits are {B}</b>. I am not going up there again.'] },
  truth3: { t: 'The night sister\'s report', b: ['3:00 AM. My last entry.', 'They want the little one in Bed 13 for the study. Seven years old. I have hidden the child in a locker and said, <b>count to one hundred and do not make a sound, and I will come back for you</b>.', 'Then Dr. Voss found me with the needle.', 'If anybody finds this: I am so tired and I cannot sleep. I still have one bed left to check. I promised.', '<b>Pinned below is a photograph of the child in Bed 13. You know the face. It is yours.</b>'] },
  n1: { t: 'Scratched under a bed frame', b: ['she checks the beds first', 'then the lockers if she hears you breathe', 'keep calm keep calm keep calm'] },
  n2: { t: 'Theatre list', b: ['Theatre 1, 13 November', '01:00 Subject 9. No anaesthetic, it has no effect.', '01:40 Subject 11. Same.', '02:20 Subject 13. Sister Calloway. <b>Restraints doubled.</b> She hummed all the way through.'] },
  n3: { t: 'A child\'s drawing', b: ['A crayon drawing of a very tall woman holding hands with a very small child.', 'On the back, in careful letters: <b>my frend rooth. she says im brave.</b>'] },
  n4: { t: 'Pharmacy return slip', b: ['Returned unopened: sedatives, 40 boxes.', 'Reason: <b>They do not work on her any more.</b>'] },
  n5: { t: 'Mortuary register', b: ['Drawer 1: empty. Drawer 2: empty. Drawer 3: empty.', 'I have checked the drawers in every night since the fourteenth and every morning they are empty.', 'Drawer 6 was locked from the <b>inside</b>.'] },
  n6: { t: 'Hymn sheet', b: ['Someone has written a new last verse in pencil.', '<i>Hush now, the ward is sleeping,<br>Hush now, the lamps are low,<br>One bed is mine for keeping,<br>And then, my love, I\'ll go.</i>'] },
  n7: { t: 'Laundry note', b: ['Do not send any more linen up to Ward 13.', 'Whoever is making those beds has been making them <b>since we closed</b>.'] },
  n8: { t: 'Your own admission form', b: ['Reception, tonight, 1:12 AM. Your handwriting.', 'Reason for visit: <b>I had the dream again. The locker, and the counting. I got to one hundred years ago and she never came back.</b>', 'Next of kin: Ruth.'] }
};
const NOTE_IDS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8'];
const MISSIONS = ['Wake Up', 'Find the Exit Key', 'The First Encounter', 'Restore the Power', 'Discover the Truth', 'Escape'];

/* ===== 3. Procedural textures ============================================= */
const TEX = {};
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const NOISE = new Float32Array(65536); { const r = rng(9); for (let i = 0; i < 65536; i++) NOISE[i] = r(); }
/** Tiling value noise; period must be a power of two. */
function noise(x, y, per) {
  const xi = Math.floor(x), yi = Math.floor(y), m = per - 1;
  let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const x0 = xi & m, x1 = (xi + 1) & m, y0 = (yi & m) << 8, y1 = ((yi + 1) & m) << 8;
  const a = NOISE[x0 + y0], b = NOISE[x1 + y0], c = NOISE[x0 + y1], d = NOISE[x1 + y1];
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}
function fbm(u, v, per, oct = 4) { let s = 0, a = .5, t = 0; for (let o = 0; o < oct; o++) { s += a * noise(u * per + o * 17, v * per + o * 31, per); t += a; a *= .5; per *= 2; } return s / t; }
/** Builds a colour map and a matching height/roughness map from one function. */
function makeTex(size, fn, repeat = true) {
  const c = canvas(size, size), d = canvas(size, size), cx = c.getContext('2d'), dx = d.getContext('2d');
  const a = cx.createImageData(size, size), b = dx.createImageData(size, size), o = [0, 0, 0, 0, 0];
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    fn(x / size, y / size, o);
    a.data[i] = o[0]; a.data[i + 1] = o[1]; a.data[i + 2] = o[2]; a.data[i + 3] = 255;
    b.data[i] = o[3] * 255; b.data[i + 1] = o[4] * 255; b.data[i + 2] = 0; b.data[i + 3] = 255;
  }
  cx.putImageData(a, 0, 0); dx.putImageData(b, 0, 0);
  const wrap = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: wrap(c, true), bump: wrap(d, false) };
}
const texJobs = [
  () => { // Walls: tiled dado below, peeling plaster above. One repeat is 3 m x 3 m.
    TEX.wall = makeTex(512, (u, v, o) => {
      const g = fbm(u, v, 8), f = fbm(u + .3, v, 32, 3), drip = noise(u * 64, v * 2, 64) * smooth(0, .5, 1 - v);
      const h = 1 - v; let r, gg, b, hgt, ro;
      if (h < .44) {
        const tx = u * 20 % 1, ty = h * 20 % 1, gr = tx < .06 || ty < .06;
        const id = NOISE[(Math.floor(u * 20) * 37 + Math.floor(h * 20) * 113) & 65535], broken = id > .93;
        const k = .62 + id * .12 + (g - .5) * .7;
        r = 122 * k; gg = 138 * k; b = 120 * k; hgt = .75; ro = .35 + f * .3;
        if (gr) { r = 42; gg = 40; b = 34; hgt = .35; ro = .9; }
        else if (broken) { r = 96 * k; gg = 88 * k; b = 74 * k; hgt = .4; ro = .95; }
      } else if (h < .465) { r = 52; gg = 40; b = 32; hgt = .95; ro = .6; }
      else {
        const peel = smooth(.55, .6, g + (f - .5) * .35), k = .8 + f * .3;
        r = lerp(152, 88, peel) * k; gg = lerp(148, 76, peel) * k; b = lerp(126, 62, peel) * k;
        hgt = lerp(.8, .45, peel) + f * .08; ro = .92;
      }
      const dirt = 1 - .5 * smooth(.42, .8, fbm(u, v * .5, 4) + drip * .35) - .35 * smooth(.1, 0, h);
      o[0] = r * dirt; o[1] = gg * dirt * .97; o[2] = b * dirt * .9; o[3] = hgt; o[4] = ro;
    });
  },
  () => { // Floor: linoleum tiles, cracks and standing water (low roughness).
    TEX.floor = makeTex(512, (u, v, o) => {
      const tx = u * 4 % 1, ty = v * 4 % 1, odd = (Math.floor(u * 4) + Math.floor(v * 4)) & 1;
      const g = fbm(u, v, 4), f = fbm(u, v, 64, 3), edge = tx < .015 || ty < .015;
      const crack = Math.abs(fbm(u + .5, v + .1, 8) - .5) < .006;
      let k = (odd ? .42 : .74) * (.75 + f * .4) * (1 - .55 * smooth(.42, .75, g)); if (edge || crack) k *= .35;
      const wet = smooth(.54, .64, fbm(u + .2, v + .7, 4));
      k *= 1 - wet * .45;
      o[0] = 148 * k; o[1] = 146 * k; o[2] = 126 * k; o[3] = edge || crack ? .3 : .7 + f * .06 * (1 - wet); o[4] = lerp(.62 + f * .3, .08, wet);
    });
  },
  () => { // Ceiling panels with water damage.
    TEX.ceil = makeTex(256, (u, v, o) => {
      const tx = u * 2 % 1, ty = v * 2 % 1, bar = tx < .03 || ty < .03, s = fbm(u, v, 4), f = fbm(u, v, 64, 2);
      const st = smooth(.56, .74, s) * .75, k = bar ? .35 : .62 + f * .2;
      o[0] = 150 * k * (1 - st * .35); o[1] = 146 * k * (1 - st * .5); o[2] = 132 * k * (1 - st * .68); o[3] = bar ? 1 : .5 + f * .2; o[4] = .95;
    });
    // Neutral grime, multiplied by vertex colour for furniture.
    TEX.metal = makeTex(256, (u, v, o) => {
      const r = smooth(.5, .66, fbm(u, v, 8)), f = fbm(u, v, 32, 3), k = .72 + f * .4;
      o[0] = lerp(225, 122, r) * k; o[1] = lerp(225, 66, r) * k; o[2] = lerp(222, 34, r) * k; o[3] = .6 + r * f * .5; o[4] = lerp(.42, .95, r);
    });
    TEX.soft = makeTex(256, (u, v, o) => {
      const s = smooth(.5, .75, fbm(u, v, 4)), f = fbm(u, v, 64, 2), w = (Math.sin(u * TAU * 40) + Math.sin(v * TAU * 40)) * .03, k = .74 + f * .3 + w;
      o[0] = lerp(228, 150, s) * k; o[1] = lerp(222, 120, s) * k; o[2] = lerp(208, 82, s) * k; o[3] = .5 + fbm(u, v, 8) * .5; o[4] = .97;
    });
  },
  makeDecals, makeSigns,
  () => { // Flashlight beam pattern.
    const c = canvas(256, 256), x = c.getContext('2d'), d = x.createImageData(256, 256);
    for (let i = 0, p = 0; i < 256; i++) for (let j = 0; j < 256; j++, p += 4) {
      const r = Math.hypot(i - 128, j - 128) / 128, ring = .1 * Math.sin(r * 26) * smooth(.2, .5, r);
      const v = clamp(1.0 * Math.exp(-r * r * 14) + .42 * smooth(1, .55, r) * (1 + ring + (fbm(i / 256, j / 256, 16, 2) - .5) * .4)) * smooth(1, .93, r);
      d.data[p] = 255 * v; d.data[p + 1] = 246 * v; d.data[p + 2] = 226 * v; d.data[p + 3] = 255;
    }
    x.putImageData(d, 0, 0); TEX.beam = new THREE.CanvasTexture(c); TEX.beam.colorSpace = THREE.SRGBColorSpace;
  },
  () => { // Ghost figures: blurred standing silhouettes.
    TEX.ghosts = [0, 1, 2].map(k => {
      const c = canvas(128, 256), x = c.getContext('2d'); x.filter = 'blur(3px)';
      const s = k === 1 ? .62 : 1, by = 250, hy = by - 218 * s;
      const g = x.createLinearGradient(0, hy, 0, by); g.addColorStop(0, '#d5d8d2'); g.addColorStop(.6, '#8d928d'); g.addColorStop(1, '#33363400'); x.fillStyle = g;
      x.beginPath(); x.ellipse(64 + (k === 2 ? 9 : 0), hy + 20 * s, 13 * s, 18 * s, k === 2 ? .5 : 0, 0, TAU); x.fill();
      x.beginPath(); x.moveTo(58, hy + 34 * s); x.lineTo(64 - 27 * s, hy + 50 * s); x.lineTo(64 - 34 * s, hy + 128 * s); x.lineTo(64 - 24 * s, hy + 130 * s); x.lineTo(64 - 28 * s, by); x.lineTo(64 + 28 * s, by); x.lineTo(64 + 24 * s, hy + 130 * s); x.lineTo(64 + 34 * s, hy + 128 * s); x.lineTo(64 + 27 * s, hy + 50 * s); x.lineTo(70, hy + 34 * s); x.fill();
      x.fillStyle = '#080808'; for (const e of [-5, 5]) { x.beginPath(); x.ellipse(64 + e * s + (k === 2 ? 9 : 0), hy + 17 * s, 3.4 * s, 4.6 * s, 0, 0, TAU); x.fill(); }
      x.beginPath(); x.ellipse(64 + (k === 2 ? 8 : 0), hy + 30 * s, 3.6 * s, 7 * s, 0, 0, TAU); x.fill();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    });
  }
];
/** Decal atlas: 8 x 4 cells of 256 px. */
function makeDecals() {
  const c = canvas(2048, 1024), x = c.getContext('2d'), r = rng(44);
  const cell = (i, fn, span = 1) => { x.save(); x.translate((i % 8) * 256, Math.floor(i / 8) * 256); x.beginPath(); x.rect(2, 2, 256 * span - 4, 252); x.clip(); fn(); x.restore(); };
  const blot = (cx, cy, rad, n, col) => { x.fillStyle = col; for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.pow(r(), .7) * rad, q = rad * .32 * (1 - d / rad) + 2; x.beginPath(); x.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, q * (.5 + r()), 0, TAU); x.fill(); } };
  const hand = (cx, cy, s, a) => { x.save(); x.translate(cx, cy); x.rotate(a); x.scale(s, s); x.lineCap = 'round'; x.strokeStyle = x.fillStyle = 'rgba(92,9,6,.88)'; x.beginPath(); x.ellipse(0, 0, 19, 23, 0, 0, TAU); x.fill(); x.lineWidth = 9;
    [[-15, -18, -24, -58], [-5, -22, -8, -72], [6, -22, 9, -69], [15, -17, 25, -55], [17, 4, 42, -14]].forEach(([a, b, d, e]) => { x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); }); x.lineWidth = 5; for (let i = 0; i < 4; i++) { x.globalAlpha = .5; x.beginPath(); x.moveTo(-14 + i * 9, 16); x.lineTo(-13 + i * 9, 40 + r() * 70); x.stroke(); } x.restore(); };
  const words = (t, size, col = 'rgba(96,8,5,.92)') => { x.fillStyle = col; x.font = `${size}px Anton, Impact, sans-serif`; x.textAlign = 'center'; const L = t.split('|'); L.forEach((l, k) => { const y = 128 + (k - (L.length - 1) / 2) * size * 1.1 + size * .36; let w = x.measureText(l).width, px = 256 - w / 2; x.textAlign = 'left'; for (const ch of l) { x.save(); x.translate(px, y + (r() - .5) * 14); x.rotate((r() - .5) * .14); x.fillText(ch, 0, 0); if (r() < .5) x.fillRect(x.measureText(ch).width * r(), 0, 3, 20 + r() * 75); x.restore(); px += x.measureText(ch).width; } }); };
  cell(0, () => { blot(128, 128, 105, 260, 'rgba(58,5,3,.5)'); blot(128, 128, 70, 120, 'rgba(34,2,2,.55)'); });
  cell(1, () => { blot(110, 140, 80, 160, 'rgba(66,6,4,.55)'); blot(180, 80, 40, 60, 'rgba(60,5,3,.55)'); });
  cell(2, () => { for (let i = 0; i < 170; i++) { const a = r() * TAU, d = Math.pow(r(), .5) * 118; x.fillStyle = `rgba(88,8,5,${.4 + r() * .5})`; x.beginPath(); x.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 1 + r() * 7, 1 + r() * 3.5, a, 0, TAU); x.fill(); } });
  cell(3, () => { for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(66,6,4,${.12 + r() * .3})`; x.lineWidth = 3 + r() * 12; x.beginPath(); const px = 70 + r() * 116; x.moveTo(px, 0); x.bezierCurveTo(px + r() * 20 - 10, 90, px + r() * 20 - 10, 170, px, 256); x.stroke(); } });
  cell(4, () => hand(120, 125, 1.25, -.2)); cell(5, () => { hand(66, 92, .8, -.5); hand(170, 84, .8, .3); hand(120, 180, .7, .1); });
  cell(6, () => { for (let i = 0; i < 26; i++) { const px = 20 + r() * 216, l = 50 + r() * 190; x.fillStyle = `rgba(70,6,4,${.4 + r() * .4})`; x.fillRect(px, 0, 2 + r() * 5, l); x.beginPath(); x.arc(px + 2, l, 4, 0, TAU); x.fill(); } blot(128, 0, 120, 90, 'rgba(66,6,4,.7)'); });
  cell(7, () => blot(128, 128, 110, 220, 'rgba(18,14,8,.16)'));
  cell(8, () => { x.strokeStyle = 'rgba(8,7,6,.85)'; for (let k = 0; k < 6; k++) { let a = r() * TAU, px = 128, py = 128; for (let i = 0; i < 16; i++) { x.lineWidth = 4 - i * .22; x.beginPath(); x.moveTo(px, py); a += (r() - .5) * 1.1; px += Math.cos(a) * 10; py += Math.sin(a) * 10; x.lineTo(px, py); x.stroke(); } } });
  cell(9, () => { for (let i = 0; i < 9; i++) { x.save(); x.translate(50 + r() * 156, 50 + r() * 156); x.rotate(r() * TAU); x.fillStyle = pick(['#a59c84', '#8f876f', '#b5ad97']); x.fillRect(-24, -33, 48, 66); x.fillStyle = '#3a342b'; for (let l = 0; l < 7; l++) x.fillRect(-18, -25 + l * 7, 20 + r() * 16, 1.6); x.restore(); } });
  const paper = col => { x.fillStyle = col; x.fillRect(28, 10, 200, 236); };
  cell(10, () => { paper('#b7ae96'); x.lineWidth = 5; x.lineCap = 'round'; x.strokeStyle = '#141414'; x.beginPath(); x.moveTo(110, 70); x.lineTo(104, 190); x.moveTo(110, 95); x.lineTo(70, 150); x.moveTo(110, 95); x.lineTo(160, 170); x.moveTo(104, 190); x.lineTo(86, 236); x.moveTo(104, 190); x.lineTo(126, 236); x.stroke(); x.beginPath(); x.arc(111, 52, 19, 0, TAU); x.stroke(); x.strokeStyle = '#8f1a12'; x.strokeRect(94, 22, 34, 13); x.strokeStyle = '#27466f'; x.beginPath(); x.moveTo(176, 176); x.lineTo(176, 212); x.lineTo(166, 236); x.moveTo(176, 212); x.lineTo(186, 236); x.moveTo(160, 170); x.lineTo(176, 188); x.stroke(); x.beginPath(); x.arc(176, 164, 11, 0, TAU); x.stroke(); });
  cell(11, () => { paper('#aca48d'); x.lineWidth = 9; x.strokeStyle = '#0d0d0d'; for (let i = 0; i < 70; i++) { x.beginPath(); x.moveTo(60 + r() * 136, 40 + r() * 150); x.lineTo(60 + r() * 136, 40 + r() * 150); x.stroke(); } x.fillStyle = '#c9c1aa'; x.beginPath(); x.arc(104, 100, 9, 0, TAU); x.arc(150, 100, 9, 0, TAU); x.fill(); });
  cell(12, () => { paper('#b3ad9b'); x.fillStyle = '#191715'; x.textAlign = 'center'; ['E', 'F P', 'T O Z', 'S H E I', 'S H E R E'].forEach((t, i) => { x.font = `${64 - i * 11}px Anton, Impact, sans-serif`; x.fillText(t, 128, 74 + i * 40); }); });
  cell(13, () => { paper('#7f8f86'); x.fillStyle = '#1e2623'; x.textAlign = 'center'; x.font = '52px Anton, Impact, sans-serif'; x.fillText('QUIET', 128, 150); x.font = '24px Anton, Impact, sans-serif'; x.fillText('PATIENTS ARE', 128, 186); x.fillText('NOT SLEEPING', 128, 216); x.beginPath(); x.arc(128, 62, 32, 0, TAU); x.fill(); x.fillStyle = '#7f8f86'; x.fillRect(124, 50, 8, 52); });
  cell(14, () => { const g = x.createRadialGradient(128, 128, 10, 128, 128, 126); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(.55, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); });
  cell(15, () => { x.strokeStyle = 'rgba(14,11,9,.85)'; x.lineWidth = 4; for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) { const px = 18 + b * 58, py = 16 + a * 48; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(px + i * 10, py); x.lineTo(px + i * 10 + r() * 4, py + 32); x.stroke(); } x.beginPath(); x.moveTo(px - 5, py + 27); x.lineTo(px + 38, py + 5); x.stroke(); } });
  cell(16, () => words('SHE COUNTS|THE BEDS', 82), 2); cell(18, () => words('DO NOT LET HER|TUCK YOU IN', 66), 2);
  cell(20, () => words('3:00', 170), 2); cell(22, () => words('HUSH NOW', 100), 2);
  cell(24, () => words('STAY UNDER', 92), 2);
  cell(26, () => { x.fillStyle = '#b9b2a0'; x.beginPath(); x.arc(128, 128, 112, 0, TAU); x.fill(); x.strokeStyle = '#15110f'; x.lineWidth = 14; x.stroke(); x.fillStyle = '#15110f'; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; x.save(); x.translate(128 + Math.sin(a) * 88, 128 - Math.cos(a) * 88); x.rotate(a); x.fillRect(-3, -9, 6, 18); x.restore(); } x.lineWidth = 9; x.beginPath(); x.moveTo(128, 128); x.lineTo(128, 52); x.moveTo(128, 128); x.lineTo(180, 128); x.stroke(); });
  cell(27, () => blot(128, 128, 115, 300, 'rgba(6,5,4,.3)'));
  cell(28, () => words('BED 13|IS EMPTY', 92), 2);
  cell(30, () => { x.strokeStyle = 'rgba(8,6,5,.8)'; x.lineWidth = 5; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(60 + i * 30, 10); x.quadraticCurveTo(80 + i * 30, 120, 50 + i * 32, 240); x.stroke(); } });
  const t = TEX.decal = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
}
/** Sign atlas: 4 x 16 strips. */
const SIGNS = ['WARD 301', 'WARD 302', 'WARD 303', 'THEATRE 1', 'STERILE STORE', 'MORTUARY', 'MEDICAL OFFICE', 'NURSES\' STATION', 'CHILDREN', 'PHARMACY', 'RADIOLOGY', 'ELECTRICAL', 'ARCHIVE', 'DIRECTOR', 'CHAPEL', 'LAUNDRY', 'LOBBY', 'MAINTENANCE', 'THE LAST WARD', 'EXIT', 'RECEPTION', '< WARDS 301-303', 'THEATRE >', 'LOBBY AND EXIT >', '< LOBBY AND EXIT', 'DANGER 400 V', 'STAFF ONLY'];
function makeSigns() {
  const c = canvas(1024, 1024), x = c.getContext('2d'), r = rng(3);
  SIGNS.forEach((s, i) => {
    const px = (i % 4) * 256, py = Math.floor(i / 4) * 64, ex = s === 'EXIT', red = s === 'THE LAST WARD' || s.startsWith('DANGER');
    x.fillStyle = ex ? '#0a3a1c' : red ? '#6d120c' : '#25342f'; x.fillRect(px, py, 256, 64);
    x.fillStyle = ex ? '#b8ffd0' : '#cfcab8'; x.font = `${ex ? 46 : 32}px Anton, Impact, sans-serif`; x.textAlign = 'center'; x.fillText(s, px + 128, py + (ex ? 50 : 44), 236);
    x.fillStyle = 'rgba(20,14,9,.35)'; for (let k = 0; k < 26 && !ex; k++) x.fillRect(px + r() * 250, py + r() * 60, r() * 26, r() * 5);
  });
  const t = TEX.sign = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
}

/* ===== 4. Materials ======================================================= */
/* Each static vertex stores its three strongest lamps and their weights. The
   shader multiplies them by live lamp colours, so any lamp can flicker or die
   at no cost, with no light leaking through walls, even on phones. */
const MAX_LAMPS = 80;
const U = {
  lamp: { value: Array.from({ length: MAX_LAMPS }, () => new V3()) },
  lampPos: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector2()) },
  zone: { value: null }, zoneSize: { value: new THREE.Vector2(1, 1) },
  time: { value: 0 }, dyn: { value: new V3() }, sway: { value: .5 }
};
const M = {};
function patch(mat, kind) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uLamp = U.lamp; sh.uniforms.uTime = U.time; sh.uniforms.uDyn = U.dyn; sh.uniforms.uSway = U.sway;
    const dyn = kind === 'dyn';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      ${dyn ? 'uniform vec3 uDyn;' : `attribute vec3 aLi; attribute vec3 aLw; uniform vec3 uLamp[${MAX_LAMPS}];`}
      uniform float uTime; uniform float uSway; varying vec3 vLamp; varying vec3 vWp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${dyn ? 'vLamp = uDyn;' : 'vLamp = uLamp[int(aLi.x+.5)]*aLw.x + uLamp[int(aLi.y+.5)]*aLw.y + uLamp[int(aLi.z+.5)]*aLw.z;'}
      ${kind === 'curtain' ? 'float dr = max(0., 2.35-position.y); transformed.xz += dr*.055*uSway*vec2(sin(uTime*1.1+position.x*2.+position.y), cos(uTime*.9+position.z*2.));' : ''}
      vWp = (modelMatrix*vec4(transformed,1.)).xyz;`);
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLamp; varying vec3 vWp;')
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nreflectedLight.indirectDiffuse += vLamp*diffuseColor.rgb;');
    if (kind === 'floor') { // Mirror the ceiling lamps in the wet floor.
      sh.uniforms.uLampPos = U.lampPos; sh.uniforms.uZone = U.zone; sh.uniforms.uZoneSize = U.zoneSize;
      f = f.replace('varying vec3 vLamp;', `varying vec3 vLamp; uniform vec3 uLamp[${MAX_LAMPS}]; uniform vec2 uLampPos[${MAX_LAMPS}]; uniform sampler2D uZone; uniform vec2 uZoneSize;`)
        .replace('#include <opaque_fragment>', `
        { vec3 I = normalize(vWp-cameraPosition); float hn = texture2D(bumpMap, vBumpMapUv*3.).r-.7;
          vec3 R = reflect(I, normalize(vec3(hn*.10,1.,hn*.08)));
          vec2 p = vWp.xz + R.xz*(3./max(R.y,.06));
          vec4 a = texture2D(uZone, p/uZoneSize), b = texture2D(uZone, vWp.xz/uZoneSize);
          if (a.g == b.g && a.r > 0.) { int li = int(a.r*255.+.5)-1; vec2 d = uLampPos[li]-p; 
            float gl = 1.-roughnessFactor, fr = .06+.9*pow(1.-max(R.y,0.),4.);
            outgoingLight += uLamp[li]*exp(-dot(d,d)*.85)*fr*(.25+gl*1.5); } }
        #include <opaque_fragment>`);
    }
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'lw-' + kind;
  return mat;
}
function makeMaterials() {
  const std = (t, o) => new THREE.MeshStandardMaterial(Object.assign({ map: t.map, bumpMap: t.bump, bumpScale: 2, roughnessMap: t.bump, roughness: 1, metalness: 0, vertexColors: true }, o));
  M.wall = patch(std(TEX.wall, { bumpScale: 3 }), 'lit'); M.ceil = patch(std(TEX.ceil, {}), 'lit');
  M.floor = patch(std(TEX.floor, { bumpScale: 1.5 }), 'floor');
  M.metal = patch(std(TEX.metal, { metalness: .35 }), 'lit'); M.soft = patch(std(TEX.soft, { bumpScale: 4 }), 'lit');
  M.curtain = patch(std(TEX.soft, { bumpScale: 3, side: THREE.DoubleSide }), 'curtain');
  M.decal = patch(new THREE.MeshStandardMaterial({ map: TEX.decal, transparent: true, roughness: .35, vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 'lit');
  M.sign = patch(new THREE.MeshStandardMaterial({ map: TEX.sign, roughness: .5, vertexColors: true }), 'lit');
  M.dyn = patch(std(TEX.metal, { metalness: .2 }), 'dyn'); M.dynSoft = patch(std(TEX.soft, { bumpScale: 4 }), 'dyn');
  // Light fittings show the lamp colour itself.
  M.glow = new THREE.ShaderMaterial({ uniforms: { uLamp: U.lamp }, vertexColors: true,
    vertexShader: `attribute vec3 aLi; attribute vec3 aLw; uniform vec3 uLamp[${MAX_LAMPS}]; varying vec3 vL; varying float vD; void main(){ vL=(uLamp[int(aLi.x+.5)]*1.5+.012)*color; vec4 p=modelViewMatrix*vec4(position,1.); vD=-p.z; gl_Position=projectionMatrix*p; }`,
    fragmentShader: 'varying vec3 vL; varying float vD; void main(){ gl_FragColor=vec4(vL*exp(-vD*.035),1.); }' });
}

/* ===== 5. Hospital layout, geometry builder and props ===================== */
const CELL = 1.5, GW = 40, GH = 28, CEIL = 3;
// id: [cell x, cell z, width, depth, sign, open plan]. Open-plan areas share light and sight.
const ROOMS = {
  cN: [4, 8, 32, 2], cS: [4, 18, 32, 2], cW: [4, 10, 2, 8], cM: [19, 10, 2, 8], cE: [34, 10, 2, 8],
  w301: [4, 2, 5, 6, 'WARD 301'], w302: [9, 2, 5, 6, 'WARD 302'], w303: [14, 2, 5, 6, 'WARD 303'],
  theatre: [19, 2, 6, 6, 'THEATRE 1'], sterile: [25, 2, 5, 6, 'STERILE STORE'], morgue: [30, 2, 6, 6, 'MORTUARY'],
  office: [6, 10, 6, 4, 'MEDICAL OFFICE'], station: [12, 10, 7, 4, 'NURSES\' STATION'],
  children: [6, 14, 7, 4, 'CHILDREN'], pharmacy: [13, 14, 6, 4, 'PHARMACY'],
  radiology: [21, 10, 6, 4, 'RADIOLOGY'], electrical: [27, 10, 7, 4, 'ELECTRICAL'],
  archive: [21, 14, 7, 4, 'ARCHIVE'], director: [28, 14, 6, 4, 'DIRECTOR'],
  chapel: [4, 20, 5, 5, 'CHAPEL'], laundry: [9, 20, 5, 5, 'LAUNDRY'], lobby: [14, 20, 12, 6, 'LOBBY'],
  maint: [26, 20, 4, 5, 'MAINTENANCE'], last: [30, 20, 6, 6, 'THE LAST WARD']
};
const RNAME = { w301: 'Ward 301', w302: 'Ward 302', w303: 'Ward 303', theatre: 'Theatre 1', sterile: 'Sterile store', morgue: 'Mortuary', office: 'Medical office', station: 'Nurses\' station', children: 'Children', pharmacy: 'Pharmacy', radiology: 'Radiology', electrical: 'Electrical', archive: 'Archive', director: 'Director', chapel: 'Chapel', laundry: 'Laundry', lobby: 'Lobby', maint: 'Maintenance', last: 'The Last Ward' };
const CORR = new Set(['cN', 'cS', 'cW', 'cM', 'cE']), OPEN = new Set([...CORR, 'station', 'lobby']);
// Doors: [id, axis, x, z, lock]. axis H = wall runs along x at the top of cell (x,z); V = wall runs along z on its left.
const DOORS = [
  ['d301', 'H', 6, 8], ['d302', 'H', 11, 8], ['d303', 'H', 16, 8], ['d23', 'V', 14, 4], ['dThe', 'H', 21, 8], ['dTS', 'V', 25, 4], ['dSte', 'H', 27, 8], ['dMor', 'H', 32, 8],
  ['dOff', 'V', 6, 12, 'code'], ['dStE', 'V', 19, 12], ['dStP', 'H', 15, 14], ['dChW', 'V', 6, 16], ['dChS', 'H', 10, 18], ['dPha', 'H', 16, 18],
  ['dRaN', 'H', 23, 10], ['dRaW', 'V', 21, 12], ['dElE', 'V', 34, 12], ['dElN', 'H', 30, 10], ['dArc', 'H', 24, 18, 'power'], ['dDir', 'V', 34, 16, 'power'],
  ['dCha', 'H', 6, 20], ['dLau', 'H', 11, 20], ['dLaL', 'V', 14, 22], ['dMaN', 'H', 28, 20], ['dMaW', 'V', 26, 22], ['dLast', 'H', 33, 20, 'ward']
];
const OPENINGS = [['H', 14, 10], ['H', 15, 10], ['H', 16, 10], ['H', 18, 20], ['H', 19, 20], ['H', 20, 20], ['H', 21, 20]];

const cellRoom = Array(GW * GH).fill(null);
for (const id in ROOMS) { const [x, z, w, h] = ROOMS[id]; for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) cellRoom[j * GW + i] = id; }
const roomAt = (x, z) => { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); return i < 0 || j < 0 || i >= GW || j >= GH ? null : cellRoom[j * GW + i]; };
/** Edge tables: 0 open, 1 wall, or a door object. */
const EV = Array((GW + 1) * GH).fill(0), EH = Array(GW * (GH + 1)).fill(0);
const evi = (x, z) => z * (GW + 1) + x, ehi = (x, z) => z * GW + x;
const edgeBlocks = e => e === 1 || (e && e.shut !== false);
/** Exact line of sight on the wall grid. Closed doors block it. */
function los(ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  if (Math.abs(dx) > 1e-6) { const s = dx > 0 ? 1 : -1; for (let i = s > 0 ? Math.floor(ax / CELL) + 1 : Math.ceil(ax / CELL) - 1; s > 0 ? i * CELL < bx : i * CELL > bx; i += s) { const z = Math.floor((az + dz * (i * CELL - ax) / dx) / CELL); if (i < 0 || i > GW || z < 0 || z >= GH || edgeBlocks(EV[evi(i, z)])) return false; } }
  if (Math.abs(dz) > 1e-6) { const s = dz > 0 ? 1 : -1; for (let j = s > 0 ? Math.floor(az / CELL) + 1 : Math.ceil(az / CELL) - 1; s > 0 ? j * CELL < bz : j * CELL > bz; j += s) { const x = Math.floor((ax + dx * (j * CELL - az) / dz) / CELL); if (j < 0 || j > GH || x < 0 || x >= GW || edgeBlocks(EH[ehi(x, j)])) return false; } }
  return true;
}

// ---- Colliders: axis-aligned boxes in a spatial hash --------------------------------
const cols = [], colGrid = new Map();
function addCol(x0, z0, x1, z1, h = 3) {
  const c = { x0, z0, x1, z1, h, on: true }; cols.push(c);
  for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) { const k = j * 64 + i; if (!colGrid.has(k)) colGrid.set(k, []); colGrid.get(k).push(c); }
  return c;
}
/** Pushes a circle out of every collider that it overlaps. */
function collide(p, r) {
  for (let it = 0; it < 3; it++) {
    const seen = new Set(); let hit = false;
    for (let j = Math.floor((p.z - r) / CELL); j <= Math.floor((p.z + r) / CELL); j++) for (let i = Math.floor((p.x - r) / CELL); i <= Math.floor((p.x + r) / CELL); i++) {
      const list = colGrid.get(j * 64 + i); if (!list) continue;
      for (const c of list) {
        if (!c.on || seen.has(c)) continue; seen.add(c);
        const nx = clamp(p.x, c.x0, c.x1), nz = clamp(p.z, c.z0, c.z1); let dx = p.x - nx, dz = p.z - nz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue; hit = true;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), q = (r - d) / d; p.x += dx * q; p.z += dz * q; }
        else { const a = p.x - c.x0, b = c.x1 - p.x, e = p.z - c.z0, f = c.z1 - p.z, m = Math.min(a, b, e, f); if (m === a) p.x = c.x0 - r; else if (m === b) p.x = c.x1 + r; else if (m === e) p.z = c.z0 - r; else p.z = c.z1 + r; }
      }
    }
    if (!hit) break;
  }
}

// ---- Geometry builder: merges everything in a room into a few meshes --------------
let world, chunks, lamps, hides, interact, items, rc; // rebuilt for each playthrough
const base = new THREE.Matrix4(), tmpM = new THREE.Matrix4(), tmpE = new THREE.Euler(), tmpV = new V3(), tmpC = new THREE.Color();
let curChunk = null;
function chunkOf(id) { return chunks[id] || (chunks[id] = { id, mats: {}, meshes: [], group: new THREE.Group() }); }
function bucket(mat) { return curChunk.mats[mat] || (curChunk.mats[mat] = { p: [], n: [], u: [], c: [], i: [] }); }
function local(x, y, z, rx, ry, rz) { tmpM.makeRotationFromEuler(tmpE.set(rx, ry, rz)); tmpM.setPosition(x, y, z); return tmpM.premultiply(base); }
function emit(mat, color, geo, m, uvs = 1) {
  const b = bucket(mat), o = b.p.length / 3, P = geo.attributes.position, N = geo.attributes.normal, T = geo.attributes.uv, nm = m; tmpC.set(color);
  for (let i = 0; i < P.count; i++) {
    tmpV.fromBufferAttribute(P, i).applyMatrix4(m); b.p.push(tmpV.x, tmpV.y, tmpV.z);
    tmpV.fromBufferAttribute(N, i).transformDirection(nm); b.n.push(tmpV.x, tmpV.y, tmpV.z);
    b.u.push(T.getX(i) * uvs, T.getY(i) * uvs); b.c.push(tmpC.r, tmpC.g, tmpC.b);
  }
  for (let i = 0; i < geo.index.count; i++) b.i.push(o + geo.index.getX(i));
}
const boxG = new THREE.BoxGeometry(1, 1, 1), cylG = {}, ballG = new THREE.SphereGeometry(1, 10, 7), planeG = new THREE.PlaneGeometry(1, 1);
function box(mat, color, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) { emit(mat, color, boxG, local(x, y, z, rx, ry, rz).scale(tmpV.set(w, h, d)), Math.max(w, h, d) * .7); }
function cyl(mat, color, r, h, x, y, z, rx = 0, rz = 0, taper = 1, seg = 7) { const k = taper + '_' + seg, g = cylG[k] || (cylG[k] = new THREE.CylinderGeometry(taper, 1, 1, seg)); emit(mat, color, g, local(x, y, z, rx, 0, rz).scale(tmpV.set(r, h, r)), 1); }
function ball(mat, color, x, y, z, a, b = a, c = a) { emit(mat, color, ballG, local(x, y, z, 0, 0, 0).scale(tmpV.set(a, b, c)), 1); }
const qA = new V3(), qB = new V3(), quat = new THREE.Quaternion(), UP = new V3(0, 1, 0);
/** A pipe between two local points. */
function tube(mat, color, r, ax, ay, az, bx, by, bz) {
  qA.set(ax, ay, az); qB.set(bx, by, bz).sub(qA); const L = qB.length(); quat.setFromUnitVectors(UP, qB.clone().normalize());
  const m = new THREE.Matrix4().compose(qA.addScaledVector(qB, .5), quat, new V3(r, L, r)).premultiply(base);
  const g = cylG['1_6'] || (cylG['1_6'] = new THREE.CylinderGeometry(1, 1, 1, 6)); emit(mat, color, g, m, 1);
}
function setBase(x, z, rot = 0, y = 0) { base.makeRotationY(rot * Math.PI / 2); base.setPosition(x, y, z); }
/** Runs a prop builder at a position inside a room. */
function at(room, dx, dz, rot, fn, y = 0) { const R = ROOMS[room]; curChunk = chunkOf(room); setBase(R[0] * CELL + dx, R[1] * CELL + dz, rot, y); const out = fn(); return out; }
function toWorld(x, y, z) { return new V3(x, y, z).applyMatrix4(base); }
function solid(w, d, x = 0, z = 0, h = 1) { const a = toWorld(x - w / 2, 0, z - d / 2), b = toWorld(x + w / 2, 0, z + d / 2); return addCol(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z), h); }
/** A rectangle with atlas coordinates, facing local +z. */
function quad(mat, x, y, z, w, h, u0, v0, u1, v1, color = '#fff', rx = 0, ry = 0, rz = 0) {
  const b = bucket(mat), o = b.p.length / 3, m = local(x, y, z, rx, ry, rz); tmpC.set(color);
  for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { tmpV.set((a - .5) * w, (c - .5) * h, 0).applyMatrix4(m); b.p.push(tmpV.x, tmpV.y, tmpV.z); tmpV.set(0, 0, 1).transformDirection(m); b.n.push(tmpV.x, tmpV.y, tmpV.z); b.u.push(a ? u1 : u0, c ? v1 : v0); b.c.push(tmpC.r, tmpC.g, tmpC.b); }
  b.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
}
const decal = (i, x, y, z, w, h, span = 1, rz = 0) => quad('decal', x, y, z, w, h, (i % 8) / 8 + .001, 1 - (Math.floor(i / 8) + 1) / 4 + .002, (i % 8 + span) / 8 - .001, 1 - Math.floor(i / 8) / 4 - .002, '#fff', 0, 0, rz);
const floorDecal = (i, x, z, w, h, rz = 0) => quad('decal', x, .012 + (i % 5) * .002, z, w, h, (i % 8) / 8 + .001, 1 - (Math.floor(i / 8) + 1) / 4 + .002, (i % 8 + 1) / 8 - .001, 1 - Math.floor(i / 8) / 4 - .002, '#fff', -Math.PI / 2, 0, rz);
const sign = (t, x, y, z, w = .8, h = .2, mat = 'sign') => { const i = SIGNS.indexOf(t); quad(mat, x, y, z, w, h, (i % 4) / 4 + .002, 1 - (Math.floor(i / 4) + 1) / 16 + .001, (i % 4 + 1) / 4 - .002, 1 - Math.floor(i / 4) / 16 - .001); };
const shadow = (w, d, x = 0, z = 0) => floorDecal(14, x, z, w * 1.35, d * 1.35);

// ---- Lamps ----------------------------------------------------------------------
/** mode: steady | buzz | dying | candle | moon. pre/post = brightness before and after the power returns. */
function lamp(room, x, y, z, o) {
  const L = Object.assign({ room, x, y, z, color: [1, .93, .78], pre: 0, post: 1, mode: 'steady', range: 8, mirror: true, cur: 0, off: 0, ph: rand(100), glitch: 0 }, o);
  L.i = lamps.length; lamps.push(L); return L;
}
/** Ceiling tube light at a room-relative position. */
function tubeLight(room, dx, dz, o = {}, along = 0) {
  const R = ROOMS[room], L = lamp(room, R[0] * CELL + dx, 2.85, R[1] * CELL + dz, o);
  at(room, dx, dz, along, () => {
    const hang = o.hang ? .28 : 0;
    box('metal', '#77776f', .3, .07, 1.25, 0, 2.95 - hang / 2, 0, hang, 0, 0);
    const g = bucket('glow'), n0 = g.p.length / 3; box('glow', '#ffffff', .2, .03, 1.15, 0, 2.9 - hang / 2, 0, hang, 0, 0); g.lampFix = g.lampFix || []; g.lampFix.push([n0, g.p.length / 3, L.i]);
    if (hang) { tube('metal', '#222', .01, 0, 3, -.5, 0, 2.95, -.45); }
  });
  return L;
}
/** Any glowing shape tied to a lamp. */
function glow(L, fn) { const g = bucket('glow'), n0 = g.p.length / 3; fn(); g.lampFix = g.lampFix || []; g.lampFix.push([n0, g.p.length / 3, L.i]); }
/** Chooses the three strongest lamps for a point. */
function bakePoint(x, y, z, nx, ny, nz, room, out) {
  const sx = x + nx * .14, sz = z + nz * .14, open = OPEN.has(room), b = [[0, 0], [0, 0], [0, 0]];
  for (const L of lamps) {
    if (open ? !OPEN.has(L.room) : L.room !== room) continue;
    const dx = L.x - x, dy = L.y - y, dz = L.z - z, d = Math.hypot(dx, dy, dz); if (d > L.range) continue;
    const nl = d < .3 ? 1 : (nx * dx + ny * dy + nz * dz) / d, f = 1 - d / L.range;
    let w = Math.pow(clamp(nl * .55 + .45), 1.4) * f * f / (.35 + d * d * .16); if (w < b[2][1]) continue;
    if (open && !los(sx, sz, L.x, L.z)) continue;
    if (w > b[0][1]) { b[2] = b[1]; b[1] = b[0]; b[0] = [L.i, w]; } else if (w > b[1][1]) { b[2] = b[1]; b[1] = [L.i, w]; } else b[2] = [L.i, w];
  }
  out.i.push(b[0][0], b[1][0], b[2][0]); out.w.push(b[0][1], b[1][1], b[2][1]);
}
function toGeometry(b, room) {
  const g = new THREE.BufferGeometry(), n = b.p.length / 3, out = { i: [], w: [] };
  for (let i = 0; i < n; i++) bakePoint(b.p[i * 3], b.p[i * 3 + 1], b.p[i * 3 + 2], b.n[i * 3], b.n[i * 3 + 1], b.n[i * 3 + 2], room || roomAt(b.p[i * 3] + b.n[i * 3] * .3, b.p[i * 3 + 2] + b.n[i * 3 + 2] * .3) || 'cN', out);
  for (const [a, e, l] of b.lampFix || []) for (let i = a; i < e; i++) { out.i[i * 3] = l; out.w[i * 3] = 1; }
  const f = (k, d, s) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(d), s));
  f('position', b.p, 3); f('normal', b.n, 3); f('uv', b.u, 2); f('color', b.c, 3); f('aLi', out.i, 3); f('aLw', out.w, 3);
  g.setIndex(b.i); g.computeBoundingSphere(); return g;
}

// ---- Shell: floors, ceilings and walls ---------------------------------------------
/** Tessellated wall face with darkened edges. n = outward normal sign along axis. */
function wallFace(axis, x, z, side, y0, y1, a0 = 0, a1 = 1) {
  const off = .08 * side, room = axis === 'H' ? cellRoom[(side > 0 ? z : z - 1) * GW + x] : cellRoom[z * GW + (side > 0 ? x : x - 1)];
  if (!room) return; curChunk = chunkOf(room); const b = bucket('wall');
  const ny = y1 - y0 > 1.5 ? 4 : 1, nx = a1 - a0 > .5 ? 2 : 1, o = b.p.length / 3;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const t = lerp(a0, a1, i / nx), y = lerp(y0, y1, j / ny), px = axis === 'H' ? (x + t) * CELL : x * CELL + off, pz = axis === 'H' ? z * CELL + off : (z + t) * CELL;
    b.p.push(px, y, pz); b.n.push(axis === 'H' ? 0 : side, 0, axis === 'H' ? side : 0); b.u.push((axis === 'H' ? px : pz) / 3, y / 3);
    const ao = lerp(.5, 1, smooth(0, .7, y)) * lerp(.7, 1, smooth(3, 2.4, y)); b.c.push(ao, ao, ao);
  }
  const flip = (axis === 'H') === (side > 0);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = o + j * (nx + 1) + i, q = p + 1, r = p + nx + 1, s = r + 1; flip ? b.i.push(p, q, s, p, s, r) : b.i.push(p, s, q, p, r, s); }
}
function buildShell() {
  EV.fill(0); EH.fill(0);
  const rm = (x, z) => x < 0 || z < 0 || x >= GW || z >= GH ? null : cellRoom[z * GW + x];
  const same = (a, b) => a === b || (CORR.has(a) && CORR.has(b));
  for (let z = 0; z < GH; z++) for (let x = 0; x <= GW; x++) if (!same(rm(x - 1, z), rm(x, z))) EV[evi(x, z)] = 1;
  for (let z = 0; z <= GH; z++) for (let x = 0; x < GW; x++) if (!same(rm(x, z - 1), rm(x, z))) EH[ehi(x, z)] = 1;
  for (const [a, x, z] of OPENINGS) (a === 'H' ? EH : EV)[a === 'H' ? ehi(x, z) : evi(x, z)] = 0;
  const doorEdge = new Set(DOORS.map(d => d[1] + d[2] + '_' + d[3])); doorEdge.add('H19_26'); doorEdge.add('H20_26');
  // Floors and ceilings, one quad per half cell so that lamp pools look round.
  for (let z = 0; z < GH; z++) for (let x = 0; x < GW; x++) {
    const id = cellRoom[z * GW + x]; if (!id) continue; curChunk = chunkOf(id);
    for (const top of [0, 1]) {
      const b = bucket(top ? 'ceil' : 'floor'), o = b.p.length / 3, W = [EV[evi(x, z)] === 1, EV[evi(x + 1, z)] === 1], H = [EH[ehi(x, z)] === 1, EH[ehi(x, z + 1)] === 1];
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
        const px = (x + i / 2) * CELL, pz = (z + j / 2) * CELL; b.p.push(px, top ? CEIL : 0, pz); b.n.push(0, top ? -1 : 1, 0); b.u.push(px / (top ? 1.5 : 3), pz / (top ? 1.5 : 3));
        const dark = (W[0] && !i) || (W[1] && i === 2) || (H[0] && !j) || (H[1] && j === 2), a = dark ? .45 : 1; b.c.push(a, a, a);
      }
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const p = o + j * 3 + i; top ? b.i.push(p, p + 1, p + 4, p, p + 4, p + 3) : b.i.push(p, p + 4, p + 1, p, p + 3, p + 4); }
    }
  }
  const T = .08, J = .15 / CELL;
  const doWall = (axis, x, z) => {
    const isDoor = doorEdge.has(axis + x + '_' + z), r0 = axis === 'H' ? x * CELL : z * CELL, c = (axis === 'H' ? z : x) * CELL;
    const col = (a, b) => axis === 'H' ? addCol(r0 + a, c - T, r0 + b, c + T) : addCol(c - T, r0 + a, c + T, r0 + b);
    for (const s of [-1, 1]) {
      if (!isDoor) wallFace(axis, x, z, s, 0, CEIL);
      else { wallFace(axis, x, z, s, 2.3, CEIL); wallFace(axis, x, z, s, 0, 2.3, 0, J); wallFace(axis, x, z, s, 0, 2.3, 1 - J, 1); }
    }
    if (!isDoor) return col(0, CELL);
    col(0, .15); col(CELL - .15, CELL);
    // Door frame.
    const rA = axis === 'H' ? rm(x, z) || rm(x, z - 1) : rm(x, z); curChunk = chunkOf(rA);
    const [cx, cz] = axis === 'H' ? [r0 + CELL / 2, c] : [c, r0 + CELL / 2]; setBase(cx, cz, axis === 'H' ? 0 : 1);
    for (const s of [-1, 1]) box('metal', '#4b4f49', .1, 2.35, .24, s * .63, 1.175, 0); box('metal', '#4b4f49', 1.36, .1, .24, 0, 2.33, 0);
  };
  for (let z = 0; z < GH; z++) for (let x = 0; x <= GW; x++) if (EV[evi(x, z)] === 1) doWall('V', x, z);
  for (let z = 0; z <= GH; z++) for (let x = 0; x < GW; x++) if (EH[ehi(x, z)] === 1) doWall('H', x, z);
  // Corner posts close the seams at convex corners.
  for (let z = 1; z < GH; z++) for (let x = 1; x < GW; x++) {
    const h = EH[ehi(x - 1, z)] === 1 || EH[ehi(x, z)] === 1, v = EV[evi(x, z - 1)] === 1 || EV[evi(x, z)] === 1;
    const n = (EH[ehi(x - 1, z)] === 1) + (EH[ehi(x, z)] === 1) + (EV[evi(x, z - 1)] === 1) + (EV[evi(x, z)] === 1);
    if (!(n === 1 || (h && v))) continue;
    for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const id = rm(dx > 0 ? x : x - 1, dz > 0 ? z : z - 1); if (!id) continue; curChunk = chunkOf(id); setBase(x * CELL, z * CELL);
      quad('wall', dx * .041, 1.5, dz * .083, .084, 3, 0, 0, .03, 1, '#999', 0, dz > 0 ? 0 : Math.PI); quad('wall', dx * .083, 1.5, dz * .041, .084, 3, 0, 0, .03, 1, '#999', 0, dx > 0 ? Math.PI / 2 : -Math.PI / 2);
    }
  }
}

// ---- Prop library. Local space: back against -z, front towards +z -------------------
const RUST = '#8c8578', PALE = '#b9b5a4';
function hideSpot(type, cx, cy, cz, fx, fz, ox, oz, label) {
  const p = toWorld(cx, cy, cz), f = toWorld(cx + fx, 0, cz + fz).sub(new V3(p.x, 0, p.z)), o = toWorld(ox, 0, oz);
  hides.push({ type, pos: p, yaw: Math.atan2(-f.x, -f.z), out: o, label, room: curChunk.id });
}
/** Rusty hospital bed, head at the back. */
function bed(o = {}) {
  const s = o.small ? .78 : 1, L = 2 * s, W = .92 * s, H = .56, c = o.color || RUST;
  shadow(W, L, 0, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { tube('metal', c, .022, x * W / 2, .08, z * L / 2, x * W / 2, z < 0 ? 1.12 : .9, z * L / 2); cyl('metal', '#26241f', .055, .035, x * W / 2, .055, z * L / 2, 0, Math.PI / 2, 1, 8); }
  for (const z of [-1, 1]) { const t = z < 0 ? 1.12 : .9; for (const y of [t, .66]) tube('metal', c, .018, -W / 2, y, z * L / 2, W / 2, y, z * L / 2); for (let i = 1; i < 5; i++) tube('metal', c, .009, -W / 2 + W * i / 5, .66, z * L / 2, -W / 2 + W * i / 5, t, z * L / 2); }
  for (const x of [-1, 1]) tube('metal', c, .022, x * W / 2, H - .1, -L / 2, x * W / 2, H - .1, L / 2);
  if (!o.bare) {
    const sag = rand(-.04, .04); box('soft', o.sheet || '#8d8873', W * .96, .15, L * .95, 0, H, 0, 0, 0, sag * .5);
    box('soft', '#a19c88', W * .62, .1, .34, rand(-.05, .05), H + .11, -L / 2 + .3, 0, rand(-.15, .15), 0);
    if (o.body) { ball('soft', '#a8a391', 0, H + .16, -L / 2 + .3, .13, .14, .16); ball('soft', '#a8a391', 0, H + .13, -.15, .29, .2, .5); ball('soft', '#a29d8b', 0, H + .1, .5, .2, .15, .48); ball('soft', '#a29d8b', 0, H + .18, .88, .15, .15, .07); }
    else { box('soft', '#7f7a68', W * 1.03, .05, L * .5, .02, H + .085, L * .2, 0, .04, sag); box('soft', '#7f7a68', .03, .34, L * .46, W / 2 + .03, H - .1, L * .2); }
    if (o.blood) quad('decal', 0, H + .115, rand(-.1, .3), .7, .7, .001, .752, .124, .998, '#fff', -Math.PI / 2, 0, rand(6));
  } else for (let i = 0; i < 8; i++) tube('metal', c, .008, -W / 2, H - .1, -L / 2 + L * i / 8, W / 2, H - .1, -L / 2 + L * i / 8);
  solid(W + .06, L + .06);
  if (o.hide) hideSpot('bed', 0, .3, .35, 0, 1, o.hide > 0 ? W / 2 + .42 : -W / 2 - .42, .3, 'under the bed');
}
function bedside() { shadow(.5, .45); box('metal', '#77786c', .46, .72, .42, 0, .38, 0); box('metal', '#5d5e55', .4, .22, .02, 0, .56, .215); box('metal', '#5d5e55', .4, .3, .02, 0, .26, .215); cyl('metal', '#333', .015, .12, 0, .58, .24, 0, Math.PI / 2); solid(.46, .42); }
function ivStand() { for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; tube('metal', '#8f8f88', .012, 0, .1, 0, Math.cos(a) * .27, .04, Math.sin(a) * .27); } tube('metal', '#8f8f88', .013, 0, .08, 0, .04, 1.95, 0); tube('metal', '#8f8f88', .008, -.12, 1.9, 0, .2, 1.95, 0); ball('soft', '#7a5a48', -.12, 1.72, 0, .07, .13, .03); tube('soft', '#4b3a32', .005, -.12, 1.6, 0, .1, .9, .1); }
/** Hanging curtain on a rail, running along local x. */
function curtain(w, color = '#7b8274') {
  tube('metal', '#77776f', .014, -w / 2, 2.42, 0, w / 2, 2.42, 0); for (const s of [-1, 1]) tube('metal', '#77776f', .01, s * w / 2, 2.42, 0, s * w / 2, 3, 0);
  const b = bucket('curtain'), n = Math.ceil(w * 9), o = b.p.length / 3, bot = rand(.2, .45), tear = rand(n); tmpC.set(color);
  for (let j = 0; j <= 4; j++) for (let i = 0; i <= n; i++) {
    const t = i / n, a = i * 1.25, y = lerp(2.4, bot + (Math.abs(i - tear) < 2 ? .7 : 0) + Math.sin(i * 2.7) * .04, j / 4);
    tmpV.set((t - .5) * w, y, Math.sin(a) * (.05 + j * .012)).applyMatrix4(base); b.p.push(tmpV.x, tmpV.y, tmpV.z);
    tmpV.set(-Math.cos(a) * .7, 0, 1).normalize().transformDirection(base); b.n.push(tmpV.x, tmpV.y, tmpV.z); b.u.push(t * w * .6, y * .5); const k = lerp(1, .55, j / 4); b.c.push(tmpC.r * k, tmpC.g * k, tmpC.b * k);
  }
  for (let j = 0; j < 4; j++) for (let i = 0; i < n; i++) { const p = o + j * (n + 1) + i; b.i.push(p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2); }
}
/** Steel locker. Players can hide inside. */
function locker(o = {}) {
  const c = o.color || '#566159', n = o.n || 2;
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * .62; box('metal', c, .6, 2, .55, x, 1.02, 0); box('metal', '#6c776e', .54, 1.88, .03, x, 1.03, .285); for (let k = 0; k < 5; k++) box('metal', '#1b1e1b', .32, .018, .01, x, 1.55 + k * .06, .302); cyl('metal', '#2c2c28', .02, .1, x + .2, 1.05, .32); }
  shadow(n * .62, .6); solid(n * .62, .58, 0, 0, 2);
  if (!o.fake) hideSpot('locker', ((o.at || 0) - (n - 1) / 2) * .62, 1.55, .22, 0, 1, ((o.at || 0) - (n - 1) / 2) * .62, .75, 'in the locker');
}
function desk(w = 1.6, c = '#5a4431') { shadow(w, .8); box('soft', c, w, .06, .8, 0, .76, 0); box('soft', c, .45, .7, .7, w / 2 - .27, .38, 0); box('soft', c, .05, .72, .7, -w / 2 + .05, .38, 0); box('soft', c, w - .1, .4, .03, 0, .5, -.32); for (let i = 0; i < 3; i++) box('metal', '#3b2d21', .38, .18, .02, w / 2 - .27, .17 + i * .22, .36); solid(w, .8); }
function chair(tip) { const z = tip ? 1 : 0; if (tip) base.multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(0, -.25, .25)); box('soft', '#4b4f3e', .44, .06, .44, 0, .46, 0); box('soft', '#4b4f3e', .42, .36, .05, 0, .82, -.22); for (const a of [-1, 1]) { tube('metal', '#55544d', .013, a * .19, 0, .19, a * .19, .44, .19); tube('metal', '#55544d', .013, a * .19, 0, -.22, a * .19, .98, -.22); } if (!z) solid(.44, .44); }
function shelf(w = 1.8, stock = 'box', h = 2.1) {
  shadow(w, .45); for (const x of [-1, 1]) for (const z of [-1, 1]) box('metal', '#666a62', .04, h, .04, x * w / 2, h / 2, z * .2);
  const lv = Math.round(h / .5); for (let k = 0; k < lv; k++) { const y = .15 + k * .5; box('metal', '#6c7068', w, .03, .44, 0, y, 0);
    for (let x = -w / 2 + .15; x < w / 2 - .1;) { const q = rand(.12, .34); if (Math.random() < .72) {
      if (stock === 'box') box('soft', pick(['#6b5a41', '#5c4f3c', '#77705c', '#4c4a40']), q * .9, rand(.16, .36), .3, x + q / 2, y + .16, rand(-.04, .04), 0, rand(-.15, .15), 0);
      else if (stock === 'file') for (let f = 0; f < q / .045; f++) box('soft', pick(['#6e5f45', '#59503f', '#7e7257', '#4b3a30', '#63644f']), .038, rand(.26, .33), .28, x + f * .045, y + .17, 0, 0, 0, rand(-.05, .05));
      else for (let f = 0; f < q / .09; f++) { const hh = rand(.08, .2); cyl('metal', pick(['#5b3a1f', '#8e9086', '#3f5146', '#6b2a20']), .034, hh, x + f * .09, y + .02 + hh / 2, rand(-.12, .12)); }
    } x += q + .04; } }
  solid(w, .46, 0, 0, 2);
}
function cabinet(c = '#8a8f84') { shadow(1, .45); box('metal', c, 1, 1.9, .42, 0, .97, 0); for (const s of [-1, 1]) { box('metal', '#1a201e', .4, .8, .01, s * .24, 1.4, .215); box('metal', c, .44, .8, .02, s * .24, .5, .215); } solid(1, .44, 0, 0, 2); }
function trolley(blood) { for (const x of [-1, 1]) for (const z of [-1, 1]) tube('metal', '#8b8b84', .012, x * .3, .04, z * .2, x * .3, .86, z * .2); box('metal', '#9a9a92', .64, .02, .44, 0, .85, 0); box('metal', '#8a8a82', .62, .02, .42, 0, .35, 0); for (let i = 0; i < 6; i++) box('metal', '#c0c0b8', .012, .012, .17, -.2 + i * .07, .87, rand(-.05, .05), 0, rand(-.4, .4), 0); if (blood) quad('decal', .1, .866, 0, .3, .3, .001, .752, .124, .998, '#fff', -Math.PI / 2); solid(.62, .42); }
function monitorCart() { for (const x of [-1, 1]) tube('metal', '#7a7a73', .016, x * .2, .05, 0, x * .2, 1.05, 0); box('metal', '#6c6d64', .5, .04, .4, 0, .1, 0); box('metal', '#6c6d64', .5, .03, .4, 0, .7, 0); box('metal', '#a09d8a', .46, .38, .36, 0, 1.24, 0, .08, 0, 0); box('metal', '#0b0f0d', .36, .26, .01, 0, 1.26, .19, .08, 0, 0); decal(8, 0, 1.26, .2, .34, .26); box('metal', '#8f8c7a', .4, .16, .32, 0, .8, 0); tube('soft', '#1b1b1b', .008, .2, .8, .15, .35, .02, .3); solid(.5, .42); }
function gurney(o = {}) { shadow(.7, 1.95); for (const x of [-1, 1]) { tube('metal', '#8c8c84', .016, x * .3, .12, -.8, x * .3, .72, .8); tube('metal', '#8c8c84', .016, x * .3, .12, .8, x * .3, .72, -.8); for (const z of [-.8, .8]) cyl('metal', '#1d1c1a', .07, .04, x * .3, .07, z, 0, Math.PI / 2, 1, 10); } box('metal', '#8a8a82', .66, .04, 1.95, 0, .74, 0); box('soft', '#2f3230', .6, .08, 1.85, 0, .8, 0); if (o.body) { ball('soft', '#b2ad9c', 0, .95, -.72, .12, .13, .15); ball('soft', '#b2ad9c', 0, .92, -.15, .28, .18, .5); ball('soft', '#aaa593', 0, .9, .5, .2, .13, .45); ball('soft', '#aaa593', 0, .97, .86, .14, .14, .06); quad('decal', 0, 1.115, -.15, .4, .4, .001, .752, .124, .998, '#fff', -Math.PI / 2); } else quad('decal', 0, .846, 0, .55, .8, .001, .752, .124, .998, '#fff', -Math.PI / 2); solid(.66, 1.95); }
function debris(n = 6, r = 1) { for (let i = 0; i < n; i++) { const a = rand(TAU), d = rand(r), s = rand(.04, .2); Math.random() < .5 ? box('soft', '#7d7966', s * 2, .02, s * 1.6, Math.cos(a) * d, .02, Math.sin(a) * d, rand(-.1, .1), rand(3), 0) : box('metal', '#5a564b', s * .5, s * .3, s * .5, Math.cos(a) * d, .03, Math.sin(a) * d, rand(3), rand(3), 0); } }
/** Boarded window with moonlight, on the wall behind local -z. */
function windowFrame(L) { box('metal', '#3d3f3a', 1.7, 1.3, .06, 0, 1.75, .02); glow(L, () => { for (const s of [-1, 1]) for (const t of [-1, 1]) box('glow', '#5a5f66', .74, .54, .02, s * .4, 1.75 + t * .3, .05); }); for (let i = 0; i < 3; i++) box('soft', '#4a3828', 1.9, .2, .04, rand(-.05, .05), 1.35 + i * .4, .09, 0, 0, rand(-.16, .16)); }
function radiator() { for (let i = 0; i < 9; i++) box('metal', '#8a8676', .07, .6, .1, -.4 + i * .1, .42, .12); solid(1, .2, 0, .1); }
function wallPipes(w, y = 2.6) { tube('metal', '#6e5a47', .05, -w / 2, y, .1, w / 2, y, .1); tube('metal', '#58594f', .03, -w / 2, y - .16, .08, w / 2, y - .16, .08); }
function sheetGhost() { cyl('soft', '#a19c8b', .34, 1.35, 0, .72, 0, 0, 0, .45, 12); ball('soft', '#a8a392', 0, 1.5, 0, .16, .2, .17); solid(.5, .5, 0, 0, 1.6); }

// ---- Furnishing: what stands where --------------------------------------------------
const AMBER = [1, .5, .24], COLD = [.8, 1, .84], WARM = [1, .85, .6], REDL = [1, .1, .06], MOON = [.3, .4, .56];
let films, fuseBoxPos, keypads;
function furnish() {
  // Corridor lighting: a few amber battery lamps first, sick fluorescents once the power is back.
  const strip = (room, n, along, set) => { for (let i = 0; i < n; i++) { const d = 3 + i * 6, s = set[i % set.length]; tubeLight(room, along ? 1.5 : d, along ? d : 1.5, Object.assign({ color: COLD, range: 9 }, s), along ? 0 : 1); } };
  const dead = { pre: 0, post: 0 }, em = { pre: .5, post: .95, mode: 'buzz', preColor: AMBER }, on = { pre: 0, post: 1.05 }, dy = { pre: .28, post: .85, mode: 'dying', preColor: AMBER, hang: 1 };
  strip('cN', 8, 0, [em, on, dy, dead, em, dy, on, em]); strip('cS', 8, 0, [dy, on, em, dead, on, em, dy, on]);
  strip('cW', 2, 1, [on, em]); strip('cM', 2, 1, [dy, on]); strip('cE', 2, 1, [em, dy]);
  // Corridor clutter, always leaving a clear lane.
  at('cN', 9.2, .55, 1, () => gurney({ body: true })); at('cN', 30.5, 2.55, 1, () => gurney()); at('cS', 13, 2.5, 1, () => gurney()); at('cE', 2.6, 6.4, 0, () => trolley(true));
  at('cN', 6.6, .42, 0, () => locker({ n: 2 })); at('cN', 20.7, .42, 0, () => locker({ n: 2 })); at('cN', 38, .42, 0, () => locker({ n: 2 }));
  at('cS', 8.2, 2.58, 2, () => locker({ n: 2 })); at('cS', 41, 2.58, 2, () => locker({ n: 2, at: 1 })); at('cS', 27.6, .42, 0, () => locker({ n: 2 }));
  at('cM', .42, 9.6, 1, () => locker({ n: 1 })); at('cE', .42, 5.3, 1, () => locker({ n: 1 })); at('cW', .42, 5.5, 1, () => locker({ n: 2 }));
  for (const [r, x, z, i, w, h, q] of [['cN', 15, 1.5, 0, 1.8, 1.8, 1], ['cN', 26, 1.4, 9, 1.5, 1.5, 2], ['cN', 41, 1.2, 1, 1.5, 1.5, 0], ['cW', 1.3, 4, 7, 2, 2, 0], ['cM', 1.7, 5, 9, 1.4, 1.4, 1], ['cS', 5, 1, 2, 1.6, 1.6, 0], ['cS', 20, 1.3, 7, 2.4, 2.4, 0], ['cE', 1.5, 4, 0, 1.6, 1.6, 2]]) at(r, x, z, 0, () => floorDecal(i, 0, 0, w, h, q));
  for (let i = 0; i < 6; i++) at('cN', 38 + i * 1.4, 1.5, 1, () => floorDecal(3, 0, 0, .9, 1.5)); // drag marks to the mortuary
  for (let i = 0; i < 9; i++) at('cS', 32 + i * 1.4, 1.4, 1, () => floorDecal(3, 0, 0, .8, 1.5)); // and to the last ward
  const wallAt = (room, side, d, fn) => { const R = ROOMS[room], w = R[2] * CELL, h = R[3] * CELL; side === 'n' ? at(room, d, .083, 0, fn) : side === 's' ? at(room, d, h - .083, 2, fn) : side === 'w' ? at(room, .083, d, 1, fn) : at(room, w - .083, d, 3, fn); };
  wallAt('cN', 's', 4.4, () => decal(16, 0, 1.6, .003, 2.6, 1.3, 2)); wallAt('cW', 'w', 9, () => decal(5, 0, 1.4, .003, .9, .9)); wallAt('cS', 's', 21.6, () => { decal(4, 0, 1.3, .003, .5, .5); decal(6, .8, 1.6, .003, .9, .9); });
  wallAt('cE', 'e', 3, () => decal(22, 0, 1.7, .003, 2.2, 1.1, 2)); wallAt('cM', 'w', 7, () => decal(26, 0, 2.2, .01, .5, .5)); wallAt('cN', 'n', 45, () => decal(2, 0, 1.2, .003, 1.1, 1.1)); wallAt('cS', 'n', 40.8, () => decal(28, 0, 1.6, .003, 2.6, 1.3, 2));
  wallAt('cN', 's', 10.6, () => decal(13, 0, 1.6, .004, .6, .7)); wallAt('cS', 'n', 11.3, () => decal(12, 0, 1.6, .004, .6, .7)); wallAt('cM', 'e', 9.4, () => decal(13, 0, 1.6, .004, .6, .7));
  for (const [r, s, d] of [['cN', 'n', 27], ['cS', 'n', 15.3], ['cE', 'e', 8], ['cW', 'w', 2], ['cN', 's', 33]]) wallAt(r, s, d, () => decal(8, 0, rand(1, 2), .003, 1.3, 1.3, 1, rand(6)));
  wallAt('cN', 'n', 25, radiator); wallAt('cS', 's', 41, radiator); wallAt('cN', 'n', 40, () => wallPipes(16)); wallAt('cS', 'n', 24, () => wallPipes(14)); wallAt('cM', 'e', 6, () => wallPipes(12));
  // Hanging direction signs.
  const hang = (room, dx, dz, rot, a, b) => at(room, dx, dz, rot, () => { for (const s of [-.5, .5]) tube('metal', '#333', .008, s, 3, 0, s, 2.72, 0); box('metal', '#1c2623', 1.5, .3, .04, 0, 2.58, 0); sign(a, 0, 2.58, .022, 1.44, .28); base.multiply(new THREE.Matrix4().makeRotationY(Math.PI)); sign(b, 0, 2.58, .022, 1.44, .28); });
  hang('cN', 13, 1.5, 1, 'THEATRE >', '< WARDS 301-303'); hang('cN', 22.3, 2.6, 0, 'THEATRE >', 'LOBBY AND EXIT >'); hang('cS', 19, 1.5, 1, 'LOBBY AND EXIT >', '< LOBBY AND EXIT'); hang('cS', 30.5, 1.5, 3, '< LOBBY AND EXIT', 'LOBBY AND EXIT >');

  // --- Ward 301: where you wake up ---
  const ward = (id, seed) => {
    const mo = lamp(id, ROOMS[id][0] * CELL + 5.4, 1.8, ROOMS[id][1] * CELL + .5, { color: MOON, pre: .55, post: .5, mode: 'moon', range: 9, mirror: false }); at(id, 5.4, .1, 0, () => windowFrame(mo));
    tubeLight(id, 3.75, 6.2, { color: COLD, pre: seed === 1 ? .55 : .0, post: .8, mode: 'dying', preColor: [.9, .85, .6], range: 8, hang: seed === 2 });
    wallAt(id, 'n', 2, radiator);
  };
  ward('w301', 1); ward('w302', 2); ward('w303', 3);
  at('w301', 1.15, 1.7, 1, () => bed({ hide: 1, blood: true })); at('w301', 1.15, 4.4, 1, () => bed({ hide: -1 })); at('w301', 6.35, 2.4, 3, () => bed({ sheet: '#6e6a58' })); at('w301', 6.35, 5, 3, () => bed({ bare: true }));
  at('w301', .4, 3.05, 1, bedside); at('w301', 7.1, 3.7, 3, bedside); at('w301', 1, 5.9, 0, ivStand); at('w301', 2.4, 3.05, 0, () => curtain(2)); at('w301', 5.1, 3.7, 0, () => curtain(1.7, '#6f7667'));
  at('w301', 7.1, 7.6, 3, () => locker({ n: 2 })); at('w301', 3.6, 3, 0, () => floorDecal(1, 0, 0, 1.4, 1.4)); wallAt('w301', 'w', 7, () => decal(15, 0, 1.4, .003, 1.4, 1.4)); wallAt('w301', 's', 1.4, () => decal(26, 0, 2.1, .01, .45, .45));
  // --- Ward 302 ---
  at('w302', 1.15, 1.7, 1, () => bed({ body: true })); at('w302', 1.15, 6.4, 1, () => bed({ hide: -1 })); at('w302', 6.35, 1.8, 3, () => bed({ bare: true })); at('w302', 6.35, 6, 3, () => bed({ blood: true, hide: 1 }));
  at('w302', .4, 5.05, 1, bedside); at('w302', 2.6, 3, 0, () => curtain(2.2)); at('w302', 5.2, 4.8, 0, () => curtain(1.7)); at('w302', 2.7, .6, 0, monitorCart); at('w302', 1.9, 7.9, 0, () => { chair(true); }); at('w302', 4, 6, 0, () => { floorDecal(0, 0, 0, 1.6, 1.6, 2); debris(7, 1.4); }); wallAt('w302', 'w', 4, () => decal(6, 0, 1.9, .003, 1.2, 1.2));
  // --- Ward 303 ---
  at('w303', 1.15, 1.6, 1, () => bed({ bare: true })); at('w303', 1.15, 6.2, 1, () => bed({ blood: true, hide: 1 })); at('w303', 6.35, 2, 3, () => bed({ hide: 1 })); at('w303', 6.35, 5.4, 3, () => bed({ sheet: '#77705a' }));
  at('w303', 7.1, 3.7, 3, bedside); at('w303', 5.1, 3.8, 0, () => curtain(1.8)); at('w303', 2.4, 7.5, 0, () => curtain(2)); at('w303', 3.9, 2, 0, ivStand); wallAt('w303', 'e', 7.5, () => decal(18, 0, 1.5, .003, 2, 1, 2)); at('w303', 3.8, 4.5, 0, () => { floorDecal(9, 0, 0, 1.3, 1.3); floorDecal(2, 0, 0, 1.6, 1.6); });
  // --- Theatre 1 ---
  const th = lamp('theatre', 19 * CELL + 4.5, 2.3, 2 * CELL + 4.2, { color: [.9, 1, .95], pre: .32, post: 1.3, mode: 'buzz', range: 7.5, preColor: AMBER });
  at('theatre', 4.5, 4.2, 0, () => {
    shadow(.9, 2.2); cyl('metal', '#6b6d68', .2, .75, 0, .38, 0, 0, 0, .8, 10); box('metal', '#777a73', .62, .1, 1.95, 0, .82, 0); box('soft', '#27302d', .56, .07, 1.9, 0, .9, 0); quad('decal', 0, .94, .1, .56, 1.1, .001, .752, .124, .998, '#fff', -Math.PI / 2); solid(.7, 2);
    for (const s of [-1, 1]) for (const z of [-.5, .5]) box('soft', '#4b3522', .06, .02, .34, s * .33, .93, z, 0, .5, s * .6);
    tube('metal', '#85857d', .04, 0, 3, -.6, 0, 2.62, -.6); tube('metal', '#85857d', .03, 0, 2.62, -.6, 0, 2.5, 0); cyl('metal', '#8f9088', .42, .14, 0, 2.42, 0, .12, 0, .7, 16); glow(th, () => { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; cyl('glow', '#fff', .09, .02, Math.cos(a) * .24, 2.335 + Math.sin(a) * .03, Math.sin(a) * .24, .12, 0, 1, 10); } });
    floorDecal(0, 0, .2, 2.6, 2.6);
  });
  at('theatre', 5.8, 4.5, 0, () => trolley(true)); at('theatre', 3, 2.8, 1, () => trolley(false)); at('theatre', 6.2, 2.6, 3, monitorCart); at('theatre', .45, 7, 1, () => locker({ n: 2, color: '#5d6b68' })); at('theatre', 1, .4, 0, cabinet); at('theatre', 7.3, .4, 0, cabinet); wallAt('theatre', 'n', 4.5, () => { decal(2, 0, 1.4, .003, 1.4, 1.4); decal(6, 1.2, 1.7, .003, 1, 1); });
  at('theatre', 6.6, 7.3, 0, () => curtain(2.4, '#5d7770')); at('theatre', 2, 5.6, 0, ivStand); tubeLight('theatre', 2, 7.6, { color: COLD, post: .6, mode: 'dying' }); at('theatre', 7.9, 6, 0, () => gurney({ body: true }));
  // --- Sterile store ---
  tubeLight('sterile', 3.75, 5, { color: COLD, pre: .22, post: .95, preColor: AMBER, mode: 'buzz' });
  at('sterile', 1.6, .4, 0, () => shelf(2.4, 'box')); at('sterile', 5.4, .4, 0, () => shelf(2.4, 'bottle')); at('sterile', 3.9, 3.2, 1, () => shelf(2.2, 'box')); at('sterile', 7.2, 3.6, 3, () => shelf(2.4, 'bottle')); at('sterile', .45, 7, 1, () => locker({ n: 2 })); at('sterile', 6, 6.8, 0, () => { trolley(); }); at('sterile', 2.2, 5.5, 0, () => { debris(9, 1.1); floorDecal(9, 0, 0, 1.4, 1.4); });
  // --- Mortuary ---
  tubeLight('morgue', 4.5, 3.2, { color: [.7, .95, 1], pre: .3, post: .8, mode: 'dying', range: 9, preColor: [.4, .6, .8] }, 1);
  at('morgue', 4.5, .36, 0, () => { box('metal', '#6f7672', 6.6, 2.3, .56, 0, 1.15, 0); for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) { const x = -2.9 + i * .725; box('metal', '#868d88', .66, .66, .04, x, .42 + k * .72, .29); box('metal', '#2d302e', .18, .04, .05, x, .58 + k * .72, .33); } solid(6.6, .6, 0, 0, 2.3); decal(4, -1.05, 1.15, .315, .4, .4); decal(6, 1.1, 1.8, .315, .6, .8); });
  at('morgue', 2.2, .95, 0, () => { box('metal', '#7c827e', .6, .05, 1.1, 0, .5, 0); ball('soft', '#aaa595', 0, .62, .1, .24, .12, .42); solid(.6, 1.1); });
  at('morgue', 3, 4.6, 0, () => gurney({ body: true })); at('morgue', 6, 4.6, 0, () => gurney()); at('morgue', 8.55, 6, 3, () => locker({ n: 2 })); at('morgue', .5, 5.5, 1, cabinet); at('morgue', 4.5, 5, 0, () => floorDecal(0, 0, 0, 2, 2)); at('morgue', 6.3, 7.5, 0, () => curtain(2.6, '#68757a')); at('morgue', 1.6, 7.6, 1, () => trolley(true));
  // --- Medical office ---
  tubeLight('office', 4.5, 3, { color: WARM, pre: .55, post: .8, mode: 'buzz', preColor: [1, .75, .45] }, 1);
  at('office', 5.6, 2, 0, () => { desk(1.8); box('soft', '#1e201d', .5, .36, .06, -.4, 1, -.1, -.1); box('soft', '#1e201d', .2, .03, .16, -.4, .81, -.1); cyl('metal', '#4a5a46', .07, .3, .6, .95, -.15); }); at('office', 5.6, 1.1, 0, () => chair()); at('office', 1.6, .4, 0, () => shelf(2.2, 'file')); at('office', 8.6, 3.6, 3, cabinet); at('office', 6.8, 5.62, 2, () => locker({ n: 2 })); at('office', 2.4, 4.9, 1, () => bed({ hide: 1, sheet: '#4d4f42' })); wallAt('office', 'n', 5.6, () => decal(26, 0, 2.1, .01, .5, .5)); wallAt('office', 's', 4.6, () => decal(12, 0, 1.6, .004, .6, .7)); at('office', 4, 3.4, 0, () => floorDecal(9, 0, 0, 1.4, 1.4)); wallAt('office', 'n', 7.6, () => decal(18, 0, 1.5, .003, 2, 1, 2));
  // --- Nurses' station ---
  tubeLight('station', 5.2, 1.6, { color: WARM, pre: .7, post: .9, mode: 'buzz', preColor: [1, .8, .5], range: 9 }, 1);
  at('station', 5.2, 2.1, 0, () => { shadow(4.4, .8); box('soft', '#5c4a37', 4.4, 1.06, .55, 0, .53, 0); box('soft', '#3b3028', 4.6, .05, .75, 0, 1.08, 0); solid(4.4, .7, 0, 0, 1.1); box('metal', '#8f8c7a', .36, .3, .34, -1.3, 1.26, 0); box('metal', '#0e1211', .28, .22, .01, -1.3, 1.27, .176); box('soft', '#1f1f1d', .22, .07, .2, 1.6, 1.14, 0); tube('soft', '#1a1a1a', .02, 1.5, 1.2, 0, 1.72, 1.2, 0); });
  at('station', 5.8, 3.1, 2, () => chair()); at('station', 9.9, 1.4, 3, () => cabinet()); at('station', .5, 3.6, 1, () => shelf(2, 'file')); at('station', 1.6, 5.6, 2, () => locker({ n: 2 })); at('station', 8, 5.55, 2, () => shelf(2, 'bottle')); wallAt('station', 's', 3.4, () => decal(20, 0, 1.8, .003, 1.6, .8, 2)); at('station', 3.4, 4.2, 0, () => { floorDecal(9, 0, 0, 1.4, 1.4); debris(5); }); wallAt('station', 'n', 1.2, () => sign('NURSES\' STATION', 0, 2.2, .004, 1.6, .4)); at('station', 5.2, .083, 2, () => sign('NURSES\' STATION', 0, 2.66, .26, 2.4, .5));
  // --- Children ---
  tubeLight('children', 7.6, 3, { color: [1, .8, .7], pre: .2, post: .7, mode: 'dying', hang: 1, preColor: AMBER });
  const ch = lamp('children', 6 * CELL + 2, 1.1, 14 * CELL + 1, { color: [1, .55, .5], pre: .4, post: .4, mode: 'candle', range: 5, mirror: false });
  at('children', 2, .6, 0, () => { bedside(); glow(ch, () => ball('glow', '#ffb0a0', 0, .88, 0, .1, .12, .1)); });
  for (let i = 0; i < 4; i++) at('children', 3.6 + i * 1.75, 1, 0, () => bed({ small: true, color: '#8d97a0', hide: i === 1 ? 1 : 0, body: i === 3, bare: i === 2 }));
  at('children', 2.4, 4.9, 2, () => bed({ small: true, color: '#8d97a0', blood: true })); at('children', 9.9, 4.4, 3, () => locker({ n: 2, color: '#6e6a80' }));
  at('children', 5, 3.7, 0, () => { box('soft', '#7a5236', .7, .26, .2, 0, .5, 0); ball('soft', '#7a5236', .42, .74, 0, .15, .17, .08); for (const s of [-1, 1]) { tube('soft', '#5a3a26', .02, s * .25, .4, -.08, s * .3, .08, -.12); tube('soft', '#5a3a26', .02, s * .25, .4, .08, s * .3, .08, .12); tube('soft', '#8b2a1e', .022, -.45, .07, s * .13, .45, .07, s * .13); } solid(.7, .3); });
  at('children', 4, 2.9, 0, () => { box('soft', '#7a2f26', .16, .16, .16, .3, .08, 0, 0, .4); box('soft', '#355a6e', .16, .16, .16, .55, .08, .2, 0, .9); box('soft', '#8a7a35', .16, .16, .16, .42, .24, .1, 0, .2); }); wallAt('children', 's', 3.8, () => { decal(10, 0, 1.4, .004, .5, .56); decal(11, .8, 1.5, .004, .5, .56); decal(10, 1.5, 1.3, .004, .4, .45); }); wallAt('children', 'n', 8, () => decal(24, 0, 1.6, .003, 2.2, 1.1, 2));
  // --- Pharmacy ---
  tubeLight('pharmacy', 4.5, 3, { color: COLD, pre: .25, post: 1, preColor: AMBER, mode: 'buzz' }, 1);
  at('pharmacy', 1.2, .4, 0, () => shelf(2, 'bottle')); at('pharmacy', 7, .4, 0, () => shelf(2.6, 'bottle')); at('pharmacy', .4, 3.3, 1, () => shelf(2.4, 'box')); at('pharmacy', 6.7, 3, 1, () => shelf(2.2, 'bottle')); at('pharmacy', 2.7, 3.3, 1, () => desk(1.6, '#575c55')); at('pharmacy', 8.55, 4.6, 3, () => locker({ n: 2 })); at('pharmacy', 4.6, 3, 0, () => { debris(9, 1); floorDecal(1, 0, 0, 1.2, 1.2); });
  // --- Radiology ---
  tubeLight('radiology', 6.5, 4.2, { color: COLD, pre: .15, post: .4, mode: 'dying', preColor: AMBER });
  const xr = lamp('radiology', 21 * CELL + 5.4, 1.65, 13.9 * CELL - .45, { color: [.75, .9, 1], pre: 0, post: .9, range: 6, mirror: false });
  at('radiology', 5.4, 5.9, 2, () => { box('metal', '#5d6360', 3.2, .95, .1, 0, 1.65, .05); });
  at('radiology', 3.3, 2.9, 1, () => { shadow(.8, 2); box('metal', '#8f938c', .75, .7, 1.9, 0, .4, 0); box('soft', '#23292a', .7, .06, 1.9, 0, .78, 0); solid(.75, 1.9); tube('metal', '#83857d', .05, -.6, 0, 0, -.6, 3, 0); tube('metal', '#83857d', .04, -.6, 1.8, 0, 0, 1.8, 0); box('metal', '#9b9d92', .3, .34, .3, 0, 1.7, 0); }); at('radiology', 8.55, 2, 3, () => locker({ n: 2 })); at('radiology', 7.2, .45, 0, () => desk(1.5, '#4e544f')); at('radiology', .5, 5, 1, () => cabinet()); at('radiology', 5.5, 3.6, 0, () => floorDecal(9, 0, 0, 1.6, 1.6));
  films = { x: 21 * CELL + 5.4, y: 1.65, z: 14 * CELL - .215, lamp: xr };
  // --- Electrical ---
  tubeLight('electrical', 8.5, 3, { color: REDL, pre: .5, post: .5, postColor: WARM, mode: 'buzz' }); tubeLight('electrical', 2.5, 3, { color: WARM, post: 1 });
  at('electrical', 2.2, 4.5, 1, () => { shadow(1.2, 2.6); box('metal', '#5b6350', 1.1, 1.15, 2.4, 0, .7, 0); for (let i = 0; i < 7; i++) box('metal', '#1f231d', .02, .7, .12, .56, .75, -.9 + i * .3); cyl('metal', '#3c3a33', .3, .4, 0, 1.4, -.5, 0, 0, 1, 10); tube('metal', '#6e5a47', .1, 0, 1.5, -.5, 0, 3, -.5); solid(1.15, 2.4, 0, 0, 1.4); });
  at('electrical', 1.5, .3, 0, () => { for (let i = 0; i < 3; i++) box('metal', '#586259', .8, 2, .4, i * .84 - .4, 1.02, 0); solid(2.6, .5, .4, 0, 2); });
  at('electrical', 8, 5.9, 2, () => { box('metal', '#6a7268', 1.3, 1.1, .2, 0, 1.45, .06); box('metal', '#262b26', 1.14, .94, .02, 0, 1.45, .165); sign('DANGER 400 V', 0, 2.2, .02, .9, .22); wallPipes(5); }); fuseBoxPos = new V3(27 * CELL + 8, 1.45, 14 * CELL - .3);
  at('electrical', 8, .4, 0, () => shelf(2, 'box')); at('electrical', 9.9, 1.5, 3, () => locker({ n: 1 })); at('electrical', 6, 3.6, 0, () => floorDecal(27, 0, 0, 2.2, 2.2)); wallAt('electrical', 'n', 3.8, () => wallPipes(7, 2.7));
  // --- Archive ---
  tubeLight('archive', 3, 3, { color: WARM, pre: 0, post: .7, mode: 'dying', hang: 1 }); tubeLight('archive', 8.4, 3, { color: WARM, post: .8, mode: 'buzz' });
  for (let i = 0; i < 4; i++) at('archive', 1.2 + i * 1.7, 2, 1, () => shelf(2.7, 'file', 2.4)); at('archive', 8.7, 2.4, 0, () => { desk(1.5); box('metal', '#3d5142', .16, .1, .3, -.4, 1.1, 0); tube('metal', '#6e6547', .012, -.4, .8, 0, -.4, 1.08, 0); }); at('archive', 8.7, 1.5, 0, () => chair()); at('archive', 9.9, 4.9, 3, () => locker({ n: 1 })); at('archive', 3, 4.8, 0, () => { floorDecal(9, 0, 0, 1.6, 1.6); floorDecal(9, .9, .1, 1.4, 1.4, 2); }); at('archive', 1.3, 5.62, 2, () => cabinet('#5f6156'));
  // --- Director ---
  tubeLight('director', 4.5, 3, { color: WARM, post: .75, mode: 'buzz' }, 1);
  at('director', 3.2, 2.4, 1, () => { desk(2.1, '#4a2f1d'); box('soft', '#20251f', .6, .01, .4, 0, .795, 0); cyl('metal', '#6d6236', .06, .05, .7, .82, 0); ball('metal', '#3d6b4c', .7, 1.12, 0, .16, .07, .1); tube('metal', '#6d6236', .012, .7, .8, 0, .7, 1.1, 0); }); at('director', 2.2, 2.4, 1, () => chair()); at('director', .4, 4.7, 1, () => shelf(2, 'file')); at('director', 6.6, .4, 0, () => shelf(2.6, 'file')); at('director', 5.9, 5.62, 2, () => locker({ n: 2, color: '#4d3a28' })); at('director', 4.4, 3.2, 0, () => { box('soft', '#4a1712', 3, .012, 2.6, 0, .006, 0); });
  at('director', .1, 2.4, 1, () => { box('metal', '#3e4340', .7, .7, .2, 0, 1.5, .02); box('metal', '#565c58', .6, .6, .03, 0, 1.5, .13); cyl('metal', '#90908a', .07, .05, -.12, 1.5, .16, Math.PI / 2, 0, 1, 12); tube('metal', '#90908a', .015, .1, 1.42, .17, .1, 1.58, .17); });
  // --- Chapel ---
  const c1 = lamp('chapel', 4 * CELL + 3, 1.35, 20 * CELL + 6.4, { color: [1, .5, .18], pre: .75, post: .75, mode: 'candle', range: 8, mirror: false }), c2 = lamp('chapel', 4 * CELL + 5, 1.35, 20 * CELL + 6.4, { color: [1, .5, .18], pre: .55, post: .55, mode: 'candle', range: 8, mirror: false });
  at('chapel', 3.75, 6.7, 2, () => { shadow(2.6, .8); box('soft', '#4b3a2a', 2.4, .95, .7, 0, .48, 0); box('soft', '#8d8772', 1, .02, .76, 0, .97, 0); box('soft', '#3b2a1c', .09, 1.3, .07, 0, 2.05, -.5); box('soft', '#3b2a1c', .75, .09, .07, 0, 2.3, -.5); solid(2.4, .7); for (const [L, s] of [[c1, 1], [c2, -1]]) for (let i = 0; i < 4; i++) { const h = rand(.08, .24), x = s * (.65 + i * .14), z = rand(-.18, .18); cyl('soft', '#c4b893', .026, h, x, .96 + h / 2, z); glow(L, () => ball('glow', '#fff', x, .99 + h, z, .011, .03, .011)); } });
  for (let r = 0; r < 3; r++) for (const s of [-1, 1]) at('chapel', 3.75 + s * 1.75, 2.2 + r * 1.2, 2, () => { shadow(1.8, .5); box('soft', '#4a3624', 1.8, .05, .42, 0, .45, 0); box('soft', '#4a3624', 1.8, .5, .05, 0, .72, -.22); for (const x of [-.86, .86]) box('soft', '#3f2d1e', .06, .95, .46, x, .48, 0); solid(1.8, .46); });
  at('chapel', 7.1, 1, 3, () => locker({ n: 1, color: '#4a3624' })); wallAt('chapel', 'w', 3, () => decal(22, 0, 1.7, .003, 2, 1, 2));
  // --- Laundry ---
  tubeLight('laundry', 3.75, 3.4, { color: COLD, pre: .28, post: .75, mode: 'dying', preColor: AMBER, hang: 1 });
  for (let i = 0; i < 4; i++) at('laundry', .5, 2.2 + i * .95, 1, () => { box('metal', '#9a9c93', .86, 1, .75, 0, .5, 0); cyl('metal', '#2a2e2d', .27, .03, 0, .5, .385, Math.PI / 2, 0, 1, 14); cyl('metal', '#0c0e0e', .21, .035, 0, .5, .39, Math.PI / 2, 0, 1, 14); solid(.86, .75); });
  at('laundry', 4.3, 2.6, 0, () => curtain(3.4, '#a09b8a')); at('laundry', 4.6, 4.6, 0, () => curtain(3, '#98937f')); at('laundry', 4, 6.2, 0, () => curtain(2.6, '#8f8a77')); at('laundry', 5.4, 3.55, 0, sheetGhost); at('laundry', 7.05, 1.4, 3, () => locker({ n: 2 })); at('laundry', 6.6, 6.8, 0, () => { box('metal', '#77796f', .8, .7, .6, 0, .45, 0); ball('soft', '#9d9886', 0, .84, 0, .38, .2, .28); solid(.8, .6); }); at('laundry', 1.4, 6.9, 2, () => shelf(1.8, 'box'));
  // --- Lobby ---
  tubeLight('lobby', 4, 3.4, { color: COLD, post: .9, mode: 'buzz', range: 9 }); tubeLight('lobby', 9, 3.4, { color: COLD, pre: .3, post: .9, mode: 'dying', preColor: AMBER, range: 9 }); tubeLight('lobby', 14, 3.4, { color: COLD, post: .8, range: 9 });
  const ex = lamp('lobby', 14 * CELL + 9, 2.5, 26 * CELL - .4, { color: REDL, postColor: [.2, 1, .45], pre: .5, post: .8, range: 7 });
  at('lobby', 9, 8.93, 2, () => { box('metal', '#14201a', 1.1, .34, .1, 0, 2.62, .02); glow(ex, () => box('glow', '#99ffbb', 1.02, .27, .02, 0, 2.62, .075)); sign('EXIT', 0, 2.62, .088, .9, .24); });
  at('lobby', 3.6, 6, 1, () => { shadow(3.4, 1); box('soft', '#594736', 3.4, 1.08, .6, 0, .54, 0); box('soft', '#362b22', 3.6, .05, .8, 0, 1.1, 0); sign('RECEPTION', 0, .7, .305, 1.6, .4); solid(3.4, .72, 0, 0, 1.1); }); at('lobby', 2.3, 6, 1, () => chair());
  for (let r = 0; r < 2; r++) at('lobby', 13.6, 4.4 + r * 2, r ? 2 : 0, () => { shadow(2.6, .5); for (let i = 0; i < 5; i++) if (i !== 1 + r) { box('soft', '#4b5a63', .46, .05, .44, -1 + i * .52, .45, 0); box('soft', '#4b5a63', .46, .42, .05, -1 + i * .52, .72, -.22); } box('metal', '#55564f', 2.6, .04, .05, 0, .4, 0); for (const x of [-1, 0, 1]) tube('metal', '#55564f', .02, x, 0, 0, x, .4, 0); solid(2.6, .48); });
  at('lobby', 17.5, 6.6, 3, () => locker({ n: 2 })); at('lobby', 1.2, 8.6, 2, () => cabinet()); wallAt('lobby', 's', 14.5, () => decal(20, 0, 1.7, .003, 2.6, 1.3, 2)); at('lobby', 9, 6, 0, () => { floorDecal(0, 0, 0, 2.6, 2.6); floorDecal(3, 0, 1.6, 1, 2); }); at('lobby', 7, 4.5, 0, () => { floorDecal(9, 0, 0, 1.6, 1.6); debris(8, 1.4); }); at('lobby', 16.6, 1.4, 0, () => { cyl('soft', '#5a4a3c', .24, .5, 0, .25, 0, 0, 0, 1.2, 9); for (let i = 0; i < 7; i++) tube('soft', '#3c3322', .012, 0, .4, 0, rand(-.5, .5), rand(.9, 1.5), rand(-.5, .5)); solid(.5, .5); });
  // --- Maintenance ---
  tubeLight('maint', 3, 3.4, { color: WARM, pre: .3, post: .7, mode: 'buzz', preColor: AMBER });
  at('maint', 1.2, 6.95, 2, () => shelf(2, 'box')); at('maint', 5.55, 3.4, 3, () => { desk(2, '#4f4a3d'); box('metal', '#5b2f22', .3, .16, .16, -.4, .87, 0); }); at('maint', 4.5, 7.1, 2, () => locker({ n: 2 })); at('maint', .4, 1.5, 1, () => { for (let i = 0; i < 3; i++) tube('soft', '#5b4a34', .015, 0, 0, i * .12, -.12 + i * .1, 1.5, -.18); }); wallAt('maint', 'e', 6, () => wallPipes(3));
  // --- The last ward: thirteen perfect beds ---
  const l1 = lamp('last', 30 * CELL + 7.4, 1.6, 20 * CELL + 7.6, { color: [1, .62, .3], pre: .7, post: .7, mode: 'candle', range: 8, mirror: false }); tubeLight('last', 4.5, 3.4, { color: [.75, .9, 1], pre: 0, post: .45, mode: 'dying', range: 9, hang: 1 });
  for (let i = 0; i < 6; i++) at('last', 1.12, 1.2 + i * 1.35, 1, () => bed({ body: true, sheet: '#b5b09f', color: '#8f918a' })); for (let i = 0; i < 4; i++) at('last', 7.88, 1.2 + i * 1.35, 3, () => bed({ body: true, sheet: '#b5b09f', color: '#8f918a' }));
  at('last', 4.5, 7.9, 2, () => bed({ small: true, sheet: '#c9c4b2', color: '#a5a79f' })); at('last', 5.5, 8.5, 2, () => { bedside(); glow(l1, () => ball('glow', '#fff', 0, .84, 0, .02, .05, .02)); cyl('soft', '#c4b893', .03, .1, 0, .78, 0); }); wallAt('last', 's', 4.5, () => decal(28, 0, 2, .003, 2.6, 1.3, 2)); wallAt('last', 'n', 2, () => decal(15, 0, 1.4, .003, 1.4, 1.4)); wallAt('last', 'e', 7.4, () => { decal(10, 0, 1.4, .004, .5, .56); decal(10, .6, 1.5, .004, .5, .56); });
}

/* ===== 6. Doors, items and interactables =================================== */
let doors, shutter, exitDoor, wheelchairs;
/** Separate material set for something that moves, lit by a sampled lamp value. */
function dynMats() { const u = { value: new V3(.05, .05, .05) }, mk = m => { const c = m.clone(); patch(c, 'dyn'); const f = c.onBeforeCompile; c.onBeforeCompile = s => { f(s); s.uniforms.uDyn = u; }; return c; }; return { metal: mk(M.dyn), soft: mk(M.dynSoft), u }; }
/** Builds a movable object with the same helpers as the static props. */
function dynGroup(fn, mats, cast = true) {
  const save = curChunk; curChunk = { mats: {} }; base.identity(); fn(); const g = new THREE.Group();
  for (const k in curChunk.mats) { const b = curChunk.mats[k]; if (!mats[k]) continue; const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); q.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); q.setIndex(b.i); const m = new THREE.Mesh(q, mats[k]); m.castShadow = cast; m.receiveShadow = true; g.add(m); }
  curChunk = save; return g;
}
const sampleOut = { i: [], w: [] };
/** Lamp light arriving at a point, for moving objects and for the Nurse's eyesight. */
function lightAt(x, y, z, out) {
  const room = roomAt(x, z); out.set(0, 0, 0); if (!room) return out; sampleOut.i.length = sampleOut.w.length = 0; bakePoint(x, y, z, 0, 0, 0, room, sampleOut);
  for (let k = 0; k < 3; k++) out.addScaledVector(U.lamp.value[sampleOut.i[k]], sampleOut.w[k] * 1.6); return out;
}
const LOCK_TEXT = { code: 'Code lock', power: 'No power to the lock', ward: 'Code lock' };
function buildDoor([id, axis, x, z, lock]) {
  const H = axis === 'H', X = H ? (x + .5) * CELL : x * CELL, Z = H ? z * CELL : (z + .5) * CELL;
  const roomA = H ? cellRoom[(z - 1) * GW + x] : cellRoom[z * GW + x - 1], roomB = cellRoom[z * GW + x], name = ROOMS[roomA][4] && CORR.has(roomB) ? ROOMS[roomA][4] : ROOMS[roomB][4];
  const heavy = lock === 'power' || lock === 'ward' || roomA === 'morgue', c = lock === 'ward' ? '#74302a' : heavy ? '#5a625c' : pick(['#6d7565', '#747a69', '#667067']);
  const d = { id, axis, x: X, z: Z, lock: lock || null, shut: true, ang: 0, goal: 0, roomA, roomB, name, busy: 0 };
  curChunk = { mats: {} }; setBase(X, Z, H ? 0 : 3); // local +x runs along the wall
  box('metal', c, 1.18, 2.26, .055, 0, 1.15, 0);
  for (const s of [-1, 1]) {
    box('metal', '#8d8f86', .5, .16, .012, 0, .16, s * .03); box('metal', '#8d8f86', .035, .3, .012, .5, 1.05, s * .03); tube('metal', '#a3a499', .014, .5, 1.05, s * .07, .36, 1.05, s * .07);
    box('metal', '#101514', .24, .56, .01, .2, 1.65, s * .029); // dark wired glass
    base.multiply(tmpM.makeRotationY(s < 0 ? Math.PI : 0)); if (name) sign(name, s * -.2, 1.98 + (heavy ? .05 : 0), .031, .62, .16); if (rand() < .4 || lock === 'ward') { decal(lock === 'ward' ? 5 : 4, s * .15, 1.2, .033, .6, .6); } setBase(X, Z, H ? 0 : 3);
  }
  const pivot = new THREE.Group(), hx = H ? X - .59 : X, hz = H ? Z : Z - .59; pivot.position.set(hx, 0, hz);
  for (const k in curChunk.mats) { const g = toGeometry(curChunk.mats[k], null); g.translate(-hx, 0, -hz); const m = new THREE.Mesh(g, M[k]); m.castShadow = k === 'metal'; m.receiveShadow = true; pivot.add(m); }
  d.pivot = pivot; world.add(pivot);
  d.col = H ? addCol(X - .6, Z - .05, X + .6, Z + .05) : addCol(X - .05, Z - .6, X + .05, Z + .6);
  if (H) EH[ehi(x, z)] = d; else EV[evi(x, z)] = d; doors[id] = d;
  interact.push({ pos: new V3(X, 1.2, Z), r: 2, door: d, label: () => d.busy > 0 ? null : d.lock ? (d.lock === 'power' ? 'Locked: no power' : 'Use keypad') : d.shut ? 'Open door' : 'Close door', act: () => useDoor(d) });
  return d;
}
function openDoor(d, fx, fz, fast) { d.shut = false; d.col.on = false; const s = d.axis === 'H' ? (fz < d.z ? -1 : 1) : (fx < d.x ? 1 : -1); d.goal = s * 1.72; d.speed = fast ? 9 : 2.6; Sound.play(fast ? 'slam' : 'creak', d, fast ? .7 : .8); }
function shutDoor(d, slam) { d.goal = 0; d.speed = slam ? 14 : 4; d.closing = true; if (!slam) Sound.play('creak', d, .4); else d.slam = true; }
function useDoor(d) {
  if (d.lock === 'code') return UI.keypad({ hint: 'Medical office. Three digits.', code: G.run.officeCode, ok: () => { d.lock = null; openDoor(d, P.pos.x, P.pos.z); Missions.on('officeOpen'); } });
  if (d.lock === 'ward') return UI.keypad({ hint: 'The last ward. Four digits.', code: G.run.A + G.run.B, ok: () => { d.lock = null; openDoor(d, P.pos.x, P.pos.z); Missions.on('wardOpen'); } });
  if (d.lock) { Sound.play('locked', d); UI.toast(LOCK_TEXT[d.lock]); return; }
  noiseAt(d.x, d.z, 5); if (d.shut) { openDoor(d, P.pos.x, P.pos.z); Missions.on('door', d); Director.doorOpened(d); } else shutDoor(d);
}
function updateDoors(dt) {
  for (const id in doors) { const d = doors[id]; if (d.busy > 0) d.busy -= dt; if (d.ang === d.goal) continue;
    const s = d.speed * dt; d.ang = Math.abs(d.goal - d.ang) <= s ? d.goal : d.ang + Math.sign(d.goal - d.ang) * s; d.pivot.rotation.y = d.ang; G.shadowDirty = true;
    if (d.closing && d.ang === 0) { d.closing = false; // never close on top of someone
      const near = q => Math.abs(q.x - d.x) < .75 && Math.abs(q.z - d.z) < .75; if (near(P.pos) || (N.active && near(N.pos))) { d.goal = 1.72; d.speed = 4; continue; }
      d.shut = true; d.col.on = true; if (d.slam) { d.slam = false; Sound.play('slam', d, 1); if (Math.hypot(d.x - P.pos.x, d.z - P.pos.z) < 9) P.shake = Math.max(P.shake, .35); } else Sound.play('latch', d); } }
}
/** The lobby exit and the fire shutter used in the final chase. */
function buildExit() {
  const X = 20 * CELL, Z = 26 * CELL; curChunk = { mats: {} }; setBase(X, Z, 2);
  for (const s of [-1, 1]) { box('metal', '#5b2a22', 1.33, 2.26, .07, s * .67, 1.15, 0); box('metal', '#a5a69b', 1.05, .07, .06, s * .67, 1.05, .07); box('metal', '#0f1413', .3, .5, .01, s * .67, 1.66, .04); }
  for (let i = 0; i < 6; i++) tube('metal', '#5b5b55', .02, -.5 + i * .17, 1.12 - (i % 2) * .16, .12, -.33 + i * .17, 1.12 - ((i + 1) % 2) * .16, .12); box('metal', '#77736a', .16, .2, .07, .05, .9, .14); decal(5, .7, 1.3, .045, .7, .7);
  const g = new THREE.Group(); for (const k in curChunk.mats) { const m = new THREE.Mesh(toGeometry(curChunk.mats[k], 'lobby'), M[k]); m.receiveShadow = true; g.add(m); } world.add(g);
  exitDoor = { group: g, col: addCol(X - 1.35, Z - .06, X + 1.35, Z + .06) }; EH[ehi(19, 26)] = EH[ehi(20, 26)] = 1;
  interact.push({ pos: new V3(X, 1.2, Z - .1), r: 2.3, label: () => G.step === 12 ? 'Unlock the exit' : 'Try the exit', act: () => Missions.on('exit') });
  // Shutter across the south corridor, at the left edge of column 30.
  curChunk = { mats: {} }; setBase(30 * CELL, 19 * CELL, 1); for (let i = 0; i < 14; i++) box('metal', i % 2 ? '#5c625b' : '#4f554e', 3, .215, .05 + (i % 2) * .02, 0, .11 + i * .214, 0); decal(4, .4, 1.3, -.05, .5, .5);
  const sg = new THREE.Group(); for (const k in curChunk.mats) { const m = new THREE.Mesh(toGeometry(curChunk.mats[k], 'cS'), M[k]); m.castShadow = true; sg.add(m); } sg.position.y = 3; sg.visible = false; world.add(sg);
  shutter = { group: sg, down: false, y: 3, col: addCol(30 * CELL - .06, 18 * CELL, 30 * CELL + .06, 20 * CELL) }; shutter.col.on = false;
}
function dropShutter() { shutter.down = true; shutter.col.on = true; shutter.group.visible = true; const e = { shut: true, lock: 'fire' }; EV[evi(30, 18)] = EV[evi(30, 19)] = e; Nav.block(30 * CELL - .4, 18 * CELL, 30 * CELL + .4, 20 * CELL); Sound.play('shutter', { x: 45, z: 28.5 }, 1); }

function buildWheelchairs() {
  wheelchairs = [['cN', 24, 1.9, .4], ['cW', 2.2, 8.4, 2.6], ['cS', 25, .7, 1.2], ['w303', 3.4, 6.4, 3.6]].map(([r, dx, dz, a]) => {
    const mats = dynMats(), g = dynGroup(() => {
      for (const s of [-1, 1]) { const o = 14; for (let i = 0; i < o; i++) { const a = i / o * TAU, b = (i + 1) / o * TAU; tube('metal', '#26241f', .016, s * .29, .3 + Math.sin(a) * .29, Math.cos(a) * .29 - .05, s * .29, .3 + Math.sin(b) * .29, Math.cos(b) * .29 - .05); if (i % 2) tube('metal', '#77756b', .004, s * .29, .3, -.05, s * .29, .3 + Math.sin(a) * .29, Math.cos(a) * .29 - .05); }
        cyl('metal', '#26241f', .08, .03, s * .24, .08, .38, 0, Math.PI / 2, 1, 10); tube('metal', '#8b8980', .013, s * .24, .08, .36, s * .24, .52, .24); tube('metal', '#8b8980', .013, s * .24, .3, -.25, s * .24, .98, -.3); tube('metal', '#8b8980', .013, s * .24, .72, -.26, s * .24, .72, .16); tube('metal', '#8b8980', .013, s * .24, .72, .16, s * .24, .5, .26); tube('metal', '#8b8980', .013, s * .24, .98, -.3, s * .24, 1, -.42); box('metal', '#55534b', .15, .02, .16, s * .12, .14, .5, .3); }
      box('soft', '#2f332c', .46, .04, .44, 0, .52, 0); box('soft', '#2f332c', .46, .42, .03, 0, .77, -.27, -.08);
    }, mats); const R = ROOMS[r]; g.position.set(R[0] * CELL + dx, 0, R[1] * CELL + dz); g.rotation.y = a; world.add(g); return { g, mats, v: 0, dir: a, roll: 0 };
  });
}
/** Wheelchairs can be bumped by the player and pushed by nothing at all. */
function updateWheelchairs(dt) {
  for (const w of wheelchairs) { const p = w.g.position, dx = p.x - P.pos.x, dz = p.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d < .55 && !P.hidden) { const k = (.55 - d) / (d || 1); p.x += dx * k; p.z += dz * k; if (P.speed > .5 && w.v < .3) { w.v = Math.min(1.2, P.speed * .35); w.dir = Math.atan2(dx, dz); if (!(w.squeak > 0)) { Sound.play('squeak', p, .4); w.squeak = 1; noiseAt(p.x, p.z, 5); } } }
    if (w.squeak > 0) w.squeak -= dt;
    if (w.v > .01) { p.x += Math.sin(w.dir) * w.v * dt; p.z += Math.cos(w.dir) * w.v * dt; w.v = Math.max(0, w.v - dt * .38); w.g.rotation.y += angDiff(w.dir, w.g.rotation.y) * Math.min(1, dt * w.v * 1.4); G.shadowDirty = true; }
    if (d < .8 || w.v > .01) collide(p, .36);
    if (d < 20) lightAt(p.x, .6, p.z, w.mats.u.value); }
}

// ---- Items ----------------------------------------------------------------------------
let itemMats, glintTex;
const ITEM_BUILD = {
  flashlight: () => { cyl('metal', '#5a5f5c', .022, .2, 0, .03, 0, Math.PI / 2, 0, 1, 10); cyl('metal', '#6d726e', .036, .07, 0, .036, .12, Math.PI / 2, 0, .7, 12); cyl('soft', '#fff6d8', .03, .008, 0, .036, .157, Math.PI / 2, 0, 1, 12); },
  battery: () => { for (const s of [-1, 1]) { cyl('metal', '#b5872c', .021, .1, s * .026, .05, 0, 0, 0, 1, 10); cyl('metal', '#d8d8d0', .008, .012, s * .026, .106, 0, 0, 0, 1, 8); } },
  key: () => { for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, b = (i + 1) / 10 * TAU; tube('metal', '#c09a4a', .006, Math.cos(a) * .03 - .06, .01, Math.sin(a) * .03, Math.cos(b) * .03 - .06, .01, Math.sin(b) * .03); } tube('metal', '#c09a4a', .006, -.03, .01, 0, .08, .01, 0); box('metal', '#c09a4a', .012, .006, .03, .07, .01, .015); box('metal', '#c09a4a', .012, .006, .022, .045, .01, .012); box('soft', '#a02a1c', .07, .005, .04, -.12, .01, .02, 0, .5); },
  fuse: () => { cyl('soft', '#d3cbb4', .032, .15, 0, .035, 0, 0, Math.PI / 2, 1, 12); for (const s of [-1, 1]) cyl('metal', '#c7a15a', .036, .035, s * .075, .035, 0, 0, Math.PI / 2, 1, 12); },
  medkit: () => { box('metal', '#d5d1c4', .28, .18, .1, 0, .09, 0); box('soft', '#b3211a', .1, .03, .004, 0, .09, .052); box('soft', '#b3211a', .03, .1, .004, 0, .09, .052); },
  paper: () => { box('soft', '#e9e0c4', .21, .004, .29, 0, .004, 0, 0, .3); box('soft', '#dcd2b2', .21, .004, .29, .03, .009, .01, 0, .05); },
  chart: () => { box('metal', '#8d8f88', .24, .33, .012, 0, 0, 0, -.12); box('soft', '#efe7cd', .21, .28, .004, 0, -.01, .009, -.12); box('metal', '#c2c2b8', .1, .03, .02, 0, .15, .02, -.12); }
};
const ITEM_NAME = { flashlight: 'flashlight', battery: 'batteries', key: 'exit key', fuse: 'fuse', medkit: 'first aid kit' };
function spawnItem(kind, x, y, z, doc, ry = rand(TAU)) {
  const id = doc || kind + '@' + x.toFixed(1) + ',' + z.toFixed(1); if (G.taken.has(id)) return;
  const g = dynGroup(ITEM_BUILD[doc ? (doc.startsWith('chart') ? 'chart' : 'paper') : kind], itemMats, false); g.position.set(x, y, z); g.rotation.y = ry;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); s.scale.setScalar(.34); s.position.y = .08; g.add(s); world.add(g);
  const it = { id, kind, doc, g, s, pos: new V3(x, y + .05, z), ph: rand(6) }; items.push(it);
  const e = { pos: it.pos, r: 2.1, item: it, label: () => doc ? 'Read' : 'Take ' + ITEM_NAME[kind], act: () => { take(it); } }; it.e = e; interact.push(e); return it;
}
function removeItem(it) { world.remove(it.g); items.splice(items.indexOf(it), 1); interact.splice(interact.indexOf(it.e), 1); }
/** Places everything that can be collected. Seeded, so Continue finds the same layout. */
function placeItems(r) {
  const p = (room, dx, dz, y, kind, doc, ry) => spawnItem(kind, ROOMS[room][0] * CELL + dx, y, ROOMS[room][1] * CELL + dz, doc, ry);
  p('station', 5.5, 2, 1.11, 'flashlight', null, .8); p('station', 4.6, 2.05, 1.11, 'paper', 'memo', 0);
  p('w301', 2.26, 1.7, .82, 'paper', 'chart1', Math.PI / 2); p('w302', 2.26, 6.4, .82, 'paper', 'chart2', Math.PI / 2); p('w303', 5.24, 2, .82, 'paper', 'chart3', -Math.PI / 2);
  p('office', 5.4, 2.1, .8, 'key', null, .3);
  p('archive', 8.7, 2.45, .8, 'paper', 'truth1', .1); p('last', 4.5, 7.7, .62, 'paper', 'truth3', Math.PI);
  p('w301', 6.4, 5, .5, 'paper', 'n1'); p('theatre', 3, 2.8, .37, 'paper', 'n2'); p('children', 5.35, 1.35, .53, 'paper', 'n3'); p('pharmacy', 2.7, 3.5, .8, 'paper', 'n4'); p('morgue', 6, 4.7, .85, 'paper', 'n5'); p('chapel', 3.75, 6.6, .985, 'paper', 'n6'); p('laundry', .5, 3.2, 1.01, 'paper', 'n7'); p('lobby', 3.6, 5.2, 1.135, 'paper', 'n8');
  for (const f of G.run.fuses) p(f, ...FUSE_SPOTS[f], 'fuse');
  const bat = [['w302', 6.35, 5.8, .67], ['w303', 7.1, 3.7, .75], ['theatre', 5.8, 4.6, .87], ['sterile', 6, 6.8, .87], ['station', 7, 2.1, 1.11], ['children', 2.4, 5, .52], ['pharmacy', 2.7, 2.8, .8], ['radiology', 7.2, .5, .8], ['archive', 8.2, 2.3, .8], ['director', 3.2, 3, .8], ['laundry', .5, 5.1, 1.01], ['lobby', 13.1, 4.4, .48], ['maint', 5.5, 2.8, .8], ['morgue', 1.6, 7.6, .87], ['chapel', 2, 3.4, .48], ['electrical', 2.2, 5.3, 1.28]];
  for (const b of r.shuffle(bat).slice(0, 9)) p(b[0], b[1], b[2], b[3], 'battery');
  for (const b of r.shuffle([['w303', 1.15, 6.2, .66], ['theatre', 3, 2.5, .87], ['pharmacy', 2.7, 4, .8], ['maint', 5.5, 4, .8], ['radiology', 7.6, .45, .8], ['lobby', 3.6, 7.2, 1.135]]).slice(0, 4)) p(b[0], b[1], b[2], b[3], 'medkit');
}
const FUSE_SPOTS = { theatre: [4.5, 4.8, .945], sterile: [6.2, 6.7, .87], morgue: [2.2, 1.2, .75], pharmacy: [2.7, 3.8, .8], laundry: [6.6, 6.7, 1.04], chapel: [4.1, 6.55, .985], children: [7.1, .9, .5], maint: [5.5, 3.6, .8] };

/** Creates a fresh hospital for the current run. */
async function buildWorld(progress) {
  if (world) { scene.remove(world); world.traverse(o => { if (o.geometry && o.geometry !== boxG) o.geometry.dispose(); }); }
  world = new THREE.Group(); chunks = {}; lamps = []; hides = []; interact = []; items = []; doors = {}; cols.length = 0; colGrid.clear();
  buildShell(); furnish(); await progress(.45);
  U.zoneSize.value.set(GW * CELL, GH * CELL);
  lamps.forEach((L, i) => U.lampPos.value[i].set(L.x, L.z)); buildZoneMap();
  let k = 0; const ids = Object.keys(chunks);
  for (const id of ids) { const c = chunks[id]; for (const m in c.mats) { const mesh = new THREE.Mesh(toGeometry(c.mats[m], id), M[m]); mesh.castShadow = ['metal', 'soft', 'curtain', 'wall'].includes(m); mesh.receiveShadow = m !== 'glow'; c.group.add(mesh); c.meshes.push(mesh); } c.mats = null; world.add(c.group); if (++k % 4 === 0) await progress(.45 + .4 * k / ids.length); }
  for (const d of DOORS) buildDoor(d); buildExit(); buildWheelchairs();
  itemMats = itemMats || dynMats(); itemMats.u.value.set(.35, .33, .28); placeItems(rng(G.run.seed + 5));
  buildFixtures(); Nav.build(); scene.add(world); await progress(.95);
}
function buildZoneMap() {
  const w = GW * 2, h = GH * 2, d = new Uint8Array(w * h * 4), zid = {}; let n = 1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const id = cellRoom[(j >> 1) * GW + (i >> 1)], k = (j * w + i) * 4; if (!id) continue; const z = OPEN.has(id) ? 'open' : id; zid[z] = zid[z] || n++; d[k + 1] = zid[z] * 8;
    const x = (i + .5) * .75, y = (j + .5) * .75; let bd = 3.2; for (const L of lamps) { if (!L.mirror || (OPEN.has(L.room) ? !OPEN.has(id) : L.room !== id)) continue; const q = Math.hypot(L.x - x, L.z - y); if (q < bd) { bd = q; d[k] = L.i + 1; } } }
  const t = new THREE.DataTexture(d, w, h); t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true; if (U.zone.value) U.zone.value.dispose(); U.zone.value = t;
}
/** Keypads, radiology films and the fuse box: interactive things that are not items. */
function buildFixtures() {
  const run = G.run, c = canvas(768, 230), x = c.getContext('2d'); x.fillStyle = '#04080b'; x.fillRect(0, 0, 768, 230);
  for (let i = 0; i < 3; i++) { x.save(); x.translate(i * 256, 0); x.beginPath(); x.rect(8, 6, 240, 218); x.clip(); x.fillStyle = '#0b1c24'; x.fillRect(8, 6, 240, 218); x.filter = 'blur(2px)'; x.strokeStyle = 'rgba(170,210,225,.55)'; x.lineCap = 'round';
    if (i === 0) { x.lineWidth = 16; for (let k = 0; k < 7; k++) { x.beginPath(); x.ellipse(128, 10 + k * 30, 100 - k * 2, 32, 0, .15, Math.PI - .15); x.stroke(); } x.lineWidth = 24; x.beginPath(); x.moveTo(128, 0); x.lineTo(128, 230); x.stroke(); }
    else if (i === 1) { x.lineWidth = 10; x.beginPath(); x.ellipse(128, 92, 78, 84, 0, 0, TAU); x.stroke(); x.fillStyle = '#02060a'; for (const e of [-32, 32]) { x.beginPath(); x.ellipse(128 + e, 92, 21, 26, 0, 0, TAU); x.fill(); } x.lineWidth = 12; for (let k = 0; k < 7; k++) { x.beginPath(); x.moveTo(92 + k * 12, 150); x.lineTo(92 + k * 12, 206); x.stroke(); } }
    else { for (let k = 0; k < 5; k++) for (let j = 0; j < 4; j++) { x.lineWidth = 15 - j * 2; const a = -1.0 + k * .42, r0 = 60 + j * 42; x.beginPath(); x.moveTo(110 + Math.sin(a) * r0, 250 - Math.cos(a) * r0); x.lineTo(110 + Math.sin(a) * (r0 + 32), 250 - Math.cos(a) * (r0 + 32)); x.stroke(); } }
    x.filter = 'none'; x.fillStyle = '#eafcff'; x.font = '92px "Special Elite", monospace'; x.fillText(run.safe[i], 184, 96); x.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const fm = new THREE.Mesh(new THREE.PlaneGeometry(3.05, .88), new THREE.MeshBasicMaterial({ map: t, color: '#000' })); fm.position.set(films.x, films.y, films.z); fm.rotation.y = Math.PI; world.add(fm); films.mesh = fm;
  interact.push({ pos: new V3(films.x, films.y, films.z), r: 2.4, label: () => G.power ? 'Study the films' : 'Study the dark films', act: () => { if (!G.power) return UI.say('Three films on a dead lightbox. I cannot see a thing without power.'); UI.say(`Three films. Someone has written a number on each one: ${run.safe.split('').join(', ')}.`, 6); G.flags.films = 1; UI.objective(); } });
  interact.push({ pos: fuseBoxPos, r: 2.2, label: () => G.power ? null : G.inv.fuse >= 3 || G.flags.fused ? 'Restore the power' : 'Inspect the fuse box', act: () => Missions.on('fusebox') });
  const safe = new V3(28 * CELL + .3, 1.5, 14 * CELL + 2.4); interact.push({ pos: safe, r: 2.4, label: () => G.docs.has('truth2') ? null : 'Open the safe', act: () => UI.keypad({ hint: 'Wall safe. Three numbers.', code: run.safe, ok: () => { Sound.play('latch', safe); addDoc('truth2'); } }) });
  // Lit keypad next to each code lock.
  for (const [id, dx, dz, ry] of [['dOff', -.13, -.9, -Math.PI / 2], ['dLast', -.9, -.13, Math.PI]]) { const d = doors[id], g = dynGroup(() => { box('metal', '#3c413d', .16, .24, .05, 0, 0, 0); box('soft', '#0f1a12', .12, .05, .01, 0, .07, .026); for (let i = 0; i < 9; i++) box('metal', '#8f9088', .026, .022, .01, -.036 + (i % 3) * .036, .02 - Math.floor(i / 3) * .036, .028); }, itemMats, false); g.position.set(d.x + dx, 1.35, d.z + dz); g.rotation.y = ry; const led = new THREE.Mesh(new THREE.SphereGeometry(.008), new THREE.MeshBasicMaterial({ color: '#ff2211' })); led.position.set(.05, .1, .03); g.add(led); d.led = led; world.add(g); }
}

/* ===== 7. Sound: everything is synthesised with Web Audio ================= */
const Sound = {
  ctx: null, loops: {},
  /** Must be called from a click, tap or key press. */
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    let c; try { c = this.ctx = new AC(); } catch (e) { return; }
    this.master = c.createGain(); const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 7; comp.attack.value = .003; this.master.connect(comp).connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master); this.mus = c.createGain(); this.mus.connect(this.master);
    // Long concrete corridor reverb.
    const L = c.sampleRate * 2.6, ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let lp = 0; for (let i = 0; i < L; i++) { const t = i / L; lp += ((Math.random() * 2 - 1) - lp) * lerp(.75, .12, t); d[i] = lp * Math.pow(1 - t, 2.6); } }
    const conv = c.createConvolver(); conv.buffer = ir; this.rev = c.createGain(); this.rev.gain.value = .8; this.rev.connect(conv); const rg = c.createGain(); rg.gain.value = .75; conv.connect(rg).connect(this.master);
    const n = c.sampleRate * 2; this.noiseBuf = c.createBuffer(1, n, c.sampleRate); const nd = this.noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) nd[i] = Math.random() * 2 - 1;
    this.levels(); this.ambience();
  },
  levels() { if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(settings.mute ? 0 : settings.vol / 100, t, .05); this.mus.gain.setTargetAtTime(settings.mus / 100, t, .05); },
  /** Output chain for one sound. at = {x, z} places it in the world. */
  out(vol, at, wet = .35, bus) {
    const c = this.ctx, g = c.createGain(); g.gain.value = vol; let e = g;
    if (at) {
      const dx = at.x - P.pos.x, dz = at.z - P.pos.z, d = Math.hypot(dx, dz), rel = Math.atan2(dx, -dz) + P.yaw, blocked = d > 1.5 && !los(P.pos.x, P.pos.z, at.x, at.z);
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = (blocked ? 900 : 9000) / (1 + d * .06) * (Math.cos(rel) < 0 ? .7 : 1); const p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (p.pan) p.pan.value = Math.sin(rel) * clamp(d / 2) * .85;
      g.gain.value = vol / (1 + Math.pow(d / 4.5, 1.6)) * (blocked ? .7 : 1); g.connect(f).connect(p); e = p; wet = Math.min(1, wet + d * .03);
    }
    e.connect(bus || this.sfx); const w = c.createGain(); w.gain.value = wet; e.connect(w).connect(this.rev); return g;
  },
  env(p, pts) { const t0 = this.ctx.currentTime; p.cancelScheduledValues(t0); p.setValueAtTime(Math.max(pts[0][1], .0001), t0 + pts[0][0]); for (const [t, v] of pts.slice(1)) p.linearRampToValueAtTime(Math.max(v, .0001), t0 + t); },
  noise(dst, type, freq, q, pts, rate = 1) { const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.playbackRate.value = rate; const f = c.createBiquadFilter(); f.type = type; Array.isArray(freq) ? this.env(f.frequency, freq) : f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); this.env(g.gain, pts); s.connect(f).connect(g).connect(dst); s.start(c.currentTime, Math.random()); s.stop(c.currentTime + pts[pts.length - 1][0] + .05); return f; },
  tone(dst, type, freq, pts, detune = 0) { const c = this.ctx, o = c.createOscillator(); o.type = type; Array.isArray(freq) ? this.env(o.frequency, freq) : o.frequency.value = freq; o.detune.value = detune; const g = c.createGain(); this.env(g.gain, pts); o.connect(g).connect(dst); o.start(); o.stop(c.currentTime + pts[pts.length - 1][0] + .05); return o; },
  play(name, at, vol = 1) { if (!this.ctx || this.ctx.state === 'closed') return; try { this.bank[name].call(this, at, vol); } catch (e) { if (DEBUG) console.error('sound', name, e); } },
  bank: {
    step(at, v) { const o = this.out(v, at, .25), w = rand(.85, 1.15); this.noise(o, 'lowpass', 520 * w, .8, [[0, 0], [.008, .55], [.09, 0]]); this.tone(o, 'sine', [[0, 95 * w], [.07, 48]], [[0, 0], [.005, .5], [.1, 0]]); if (Math.random() < .25) this.noise(o, 'highpass', 3200, 1, [[0, 0], [.02, .06], [.07, 0]]); },
    heel(at, v) { const o = this.out(v, at, .6), w = rand(.92, 1.08); this.tone(o, 'square', [[0, 420 * w], [.02, 160]], [[0, 0], [.002, .28], [.035, 0]]); this.noise(o, 'bandpass', 1900 * w, 2, [[0, 0], [.002, .9], [.05, 0]]); this.tone(o, 'sine', [[0, 110], [.09, 50]], [[0, 0], [.004, .7], [.12, 0]]); this.noise(o, 'bandpass', 700, 1.5, [[.16, 0], [.24, .16], [.42, 0]]); },
    creak(at, v) { const o = this.out(v, at, .5), c = this.ctx, L = rand(.8, 1.3), f = c.createBiquadFilter(), f2 = c.createBiquadFilter(); f.type = f2.type = 'bandpass'; f.frequency.value = rand(700, 1000); f2.frequency.value = rand(1700, 2300); f.Q.value = 7; f2.Q.value = 9; f.connect(o); f2.connect(o); const pts = [[0, rand(50, 80)]]; for (let i = 1; i < 9; i++) pts.push([L * i / 8, rand(45, 190)]); for (const q of [f, f2]) this.tone(q, 'sawtooth', pts, [[0, 0], [.08, .8], [L * .7, .55], [L, 0]]); },
    slam(at, v) { const o = this.out(v * 1.5, at, .9); this.tone(o, 'sine', [[0, 120], [.25, 34]], [[0, 0], [.004, 1], [.4, 0]]); this.noise(o, 'lowpass', [[0, 3500], [.2, 200]], .7, [[0, 0], [.003, 1], [.35, 0]]); this.noise(o, 'bandpass', 1300, 5, [[.05, 0], [.06, .35], [.3, 0]]); },
    latch(at, v) { const o = this.out(v * .6, at, .3); for (const t of [0, .07]) this.noise(o, 'bandpass', 2400 - t * 9000, 4, [[t, 0], [t + .004, .7], [t + .05, 0]]); },
    locked(at, v) { const o = this.out(v * .8, at, .4); for (let i = 0; i < 4; i++) this.noise(o, 'bandpass', 1500 + i * 150, 5, [[i * .09, 0], [i * .09 + .005, .8], [i * .09 + .06, 0]]); },
    click(at, v) { const o = this.out(v * .5, at, .1); this.noise(o, 'bandpass', 2900, 3, [[0, 0], [.002, .9], [.02, 0]]); this.noise(o, 'highpass', 5200, 1, [[.02, 0], [.05, .07], [.35, 0]]); },
    pickup(at, v) { const o = this.out(v * .5, at, .3); this.noise(o, 'bandpass', 1800, 1, [[0, 0], [.03, .4], [.12, 0]]); this.tone(o, 'triangle', 330, [[0, 0], [.02, .3], [.5, 0]]); this.tone(o, 'triangle', 392, [[.09, 0], [.12, .25], [.7, 0]]); },
    paper(at, v) { const o = this.out(v * .5, at, .15); for (let i = 0; i < 3; i++) this.noise(o, 'highpass', 2600, .6, [[i * .1, 0], [i * .1 + .03, .35], [i * .1 + .12, 0]]); },
    beep(at, v) { this.tone(this.out(v * .22, at, .1), 'square', 1180, [[0, 0], [.004, .5], [.07, .5], [.08, 0]]); },
    good(at, v) { const o = this.out(v * .25, at, .2); [0, .11, .22].forEach((t, i) => this.tone(o, 'square', 880 + i * 220, [[t, 0], [t + .005, .5], [t + .09, 0]])); },
    bad(at, v) { this.tone(this.out(v * .35, at, .2), 'sawtooth', 130, [[0, 0], [.01, .6], [.4, .6], [.45, 0]]); },
    drip(at, v) { const o = this.out(v, at, 1), f = rand(900, 1700); this.tone(o, 'sine', [[0, f], [.05, f * 1.7]], [[0, 0], [.004, .22], [.09, 0]]); },
    groan(at, v) { const o = this.out(v * .7, at, 1), f = rand(48, 80); this.tone(o, 'sawtooth', [[0, f], [1.4, f * 1.35], [3, f * .8]], [[0, 0], [.9, .16], [3, 0]]); this.noise(o, 'bandpass', [[0, 260], [1.5, 420], [3, 200]], 12, [[0, 0], [1, .5], [3, 0]]); },
    knock(at, v) { const o = this.out(v * 1.2, at, .7); [0, .28, .56].forEach(t => { this.tone(o, 'sine', 130, [[t, 0], [t + .004, .9], [t + .12, 0]]); this.noise(o, 'lowpass', 900, 1, [[t, 0], [t + .003, .5], [t + .06, 0]]); }); },
    squeak(at, v) { const o = this.out(v * .5, at, .6); for (let i = 0; i < 4; i++) this.tone(o, 'triangle', [[i * .3, 1500 + rand(300)], [i * .3 + .16, 2100 + rand(300)]], [[i * .3, 0], [i * .3 + .05, .3], [i * .3 + .2, 0]]); this.noise(o, 'lowpass', 300, 1, [[0, 0], [.2, .5], [1.3, 0]]); },
    whisper(at, v) { const o = this.out(v * .9, at, .5); let t = 0; for (let i = 0; i < rand(6, 11); i++) { const L = rand(.07, .2); this.noise(o, 'bandpass', rand(1300, 3600), 5, [[t, 0], [t + L * .4, rand(.5, 1)], [t + L, 0]]); t += L + rand(.02, .12); } },
    voice(dst, f0, L, vib, amp, formants, noiseAmt) { const c = this.ctx; for (const [f, q, a] of formants) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = a; b.connect(g).connect(dst); const pts = f0.map(([t, v]) => [t * L, v]); const osc = this.tone(b, 'sawtooth', pts, [[0, 0], [L * .08, amp], [L * .7, amp * .8], [L, 0]]); const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = vib[0]; lg.gain.value = vib[1]; lfo.connect(lg).connect(osc.detune); lfo.start(); lfo.stop(c.currentTime + L + .1); if (noiseAmt) this.noise(b, 'bandpass', f, 1, [[0, 0], [L * .1, amp * noiseAmt], [L, 0]]); } },
    scream(at, v) { const o = this.out(v * 1.3, at, 1), f = rand(560, 760); this.bank.voice.call(this, o, [[0, f * .7], [.12, f * 1.25], [.6, f * 1.1], [1, f * .5]], rand(1.3, 2), [9, 90], .5, [[1050, 5, 1], [2700, 8, .7], [3900, 9, .35]], .4); },
    growl(at, v) { const o = this.out(v * 1.3, at, .5), c = this.ctx, am = c.createGain(); am.gain.value = .5; const l = c.createOscillator(), lg = c.createGain(); l.type = 'square'; l.frequency.value = rand(19, 28); lg.gain.value = .5; l.connect(lg).connect(am.gain); l.start(); l.stop(c.currentTime + 1.8); am.connect(o); this.bank.voice.call(this, am, [[0, 70], [.3, 96], [1, 52]], 1.6, [5, 60], .9, [[320, 4, 1], [850, 6, .8], [2300, 7, .4]], .8); },
    shriek(at, v) { const o = this.out(v * 1.5, at, .6); this.bank.voice.call(this, o, [[0, 420], [.1, 1250], [.5, 1050], [1, 380]], 1.5, [31, 220], .75, [[1400, 3, 1], [3100, 5, .9], [5200, 6, .5]], .9); this.bank.growl.call(this, at, v * .6); },
    sting(at, v) { const o = this.out(v * 1.1, null, .5); for (const f of [233, 247, 370, 392, 1046, 1109, 1480, 2217]) this.tone(o, 'sawtooth', [[0, f], [1.2, f * rand(.94, 1.06)]], [[0, 0], [.004, .17], [.22, .12], [1.4, 0]]); this.noise(o, 'highpass', 1800, .6, [[0, 0], [.003, .9], [.5, 0]]); this.tone(o, 'sine', [[0, 140], [.8, 26]], [[0, 0], [.004, 1], [1.2, 0]]); },
    jumpscare(at, v) { this.bank.sting.call(this, null, v * 1.2); this.bank.shriek.call(this, null, v * 1.2); },
    swell(at, v) { const o = this.out(v * .5, null, .8, this.mus); for (const f of [98, 103.8, 146.8, 311, 329]) this.tone(o, 'sawtooth', f, [[0, 0], [2.4, .11], [2.6, 0]], rand(-12, 12)); },
    boom(at, v) { const o = this.out(v, at, 1); this.tone(o, 'sine', [[0, 70], [1.4, 24]], [[0, 0], [.01, 1], [1.8, 0]]); this.noise(o, 'lowpass', 180, 1, [[0, 0], [.02, .8], [1, 0]]); },
    spark(at, v) { const o = this.out(v * .6, at, .5); for (let i = 0; i < 7; i++) { const t = rand(.6); this.noise(o, 'highpass', rand(2500, 6000), 1, [[t, 0], [t + .002, rand(.4, 1)], [t + rand(.02, .08), 0]]); } this.tone(o, 'sawtooth', 100, [[0, 0], [.01, .4], [.3, 0]]); },
    pop(at, v) { const o = this.out(v, at, .8); this.noise(o, 'highpass', 1500, 1, [[0, 0], [.002, 1], [.09, 0]]); this.noise(o, 'highpass', 5000, 3, [[.05, 0], [.08, .3], [.5, 0]]); },
    power(at, v) { const o = this.out(v, at, .8); this.tone(o, 'sawtooth', [[0, 18], [2.6, 100], [4, 100]], [[0, 0], [1, .22], [3, .16], [4.5, 0]]); this.tone(o, 'sine', [[0, 60], [.6, 30]], [[0, 0], [.01, 1], [.9, 0]]); this.noise(o, 'lowpass', [[0, 100], [3, 900]], 1, [[0, 0], [1.4, .5], [4.5, 0]]); },
    shutter(at, v) { const o = this.out(v * 1.3, at, .9); for (let i = 0; i < 12; i++) this.noise(o, 'bandpass', 800 + rand(900), 3, [[i * .09, 0], [i * .09 + .005, .7], [i * .09 + .07, 0]]); this.tone(o, 'sine', [[1.1, 90], [1.6, 30]], [[1.1, 0], [1.11, 1], [1.8, 0]]); this.noise(o, 'lowpass', 2500, 1, [[1.1, 0], [1.11, 1], [1.5, 0]]); },
    phone(at, v) { const o = this.out(v * .4, at, .6); for (let k = 0; k < 2; k++) for (let i = 0; i < 16; i++) this.tone(o, 'triangle', i % 2 ? 1250 : 1480, [[k * 1.6 + i * .05, 0], [k * 1.6 + i * .05 + .004, .5], [k * 1.6 + i * .05 + .05, 0]]); },
    musicbox(at, v) { const o = this.out(v * .6, at, .8); LULLABY.forEach(([n, t]) => { const f = 880 * Math.pow(2, n / 12); this.tone(o, 'sine', f, [[t * .42, 0], [t * .42 + .004, .4], [t * .42 + 1.1, 0]]); this.tone(o, 'sine', f * 3.01, [[t * .42, 0], [t * .42 + .003, .1], [t * .42 + .25, 0]]); }); },
    hum(at, v) { const o = this.out(v * .85, at, .8), c = this.ctx, f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 720; f.Q.value = 3; f.connect(o); const s = Math.floor(rand(2)) * 7; LULLABY.slice(s, s + 7).forEach(([n, t], i, a) => { const t0 = (t - a[0][1]) * .62, L = .62 * ((a[i + 1] ? a[i + 1][1] : t + 2) - t), hz = 220 * Math.pow(2, n / 12); const osc = this.tone(f, 'triangle', [[t0, hz * .97], [t0 + .12, hz], [t0 + L, hz * .985]], [[t0, 0], [t0 + .12, .5], [t0 + L * .8, .4], [t0 + L, 0]]); const l = c.createOscillator(), g = c.createGain(); l.frequency.value = 5.2; g.gain.value = 24; l.connect(g).connect(osc.detune); l.start(); l.stop(c.currentTime + t0 + L); this.noise(f, 'bandpass', hz * 2, 3, [[t0, 0], [t0 + .1, .14], [t0 + L, 0]]); }); },
    beat(at, v) { const o = this.out(v, null, .05); for (const [t, a, f] of [[0, 1, 62], [.17, .7, 52]]) this.tone(o, 'sine', [[t, f], [t + .11, f * .6]], [[t, 0], [t + .012, a], [t + .15, 0]]); },
    breath(at, v) { const o = this.out(v, null, .05); this.noise(o, 'bandpass', [[0, 700], [.5, 1500]], 1.4, [[0, 0], [.3, .3], [.55, 0]]); this.noise(o, 'bandpass', [[.6, 1100], [1.2, 480]], 1.2, [[.62, 0], [.75, .36], [1.3, 0]]); },
    rasp(at, v) { const o = this.out(v, at, .5); this.noise(o, 'bandpass', [[0, 380], [.9, 620]], 6, [[0, 0], [.5, .9], [1, 0]]); this.noise(o, 'bandpass', [[1.1, 520], [2.2, 260]], 5, [[1.1, 0], [1.3, 1], [2.3, 0]]); this.tone(o, 'sawtooth', [[1.1, 44], [2.2, 31]], [[1.1, 0], [1.3, .13], [2.3, 0]]); },
    hurt(at, v) { const o = this.out(v, null, .1); this.noise(o, 'lowpass', 1200, 1, [[0, 0], [.004, 1], [.18, 0]]); this.tone(o, 'sine', [[0, 150], [.2, 40]], [[0, 0], [.004, 1], [.3, 0]]); }
  },
  /** Continuous beds: drone, wind, lamp hum, flashlight buzz, chase music, siren. */
  ambience() {
    const c = this.ctx, loop = (name, build, bus) => { const g = c.createGain(); g.gain.value = 0; build(g); g.connect(bus || this.mus); this.loops[name] = g; };
    const osc = (g, t, f, a, d = 0) => { const o = c.createOscillator(), q = c.createGain(); o.type = t; o.frequency.value = f; o.detune.value = d; q.gain.value = a; o.connect(q).connect(g); o.start(); return [o, q]; };
    const nz = (g, t, f, q, a, r = 1) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), k = c.createGain(); s.buffer = this.noiseBuf; s.loop = true; s.playbackRate.value = r; b.type = t; b.frequency.value = f; b.Q.value = q; k.gain.value = a; s.connect(b).connect(k).connect(g); s.start(); return [b, k]; };
    const lfo = (p, f, a, type = 'sine') => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.value = a; o.connect(g).connect(p); o.start(); };
    loop('drone', g => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 170; f.connect(g); osc(f, 'sawtooth', 41.2, .35); osc(f, 'sawtooth', 41.7, .35); osc(f, 'sine', 61.9, .3); lfo(f.frequency, .06, 70); const [b] = nz(g, 'bandpass', 320, 3, .28, .6); lfo(b.frequency, .043, 170); const [, k] = nz(g, 'bandpass', 900, 9, .05); lfo(k.gain, .09, .05); });
    loop('tension', g => { for (const [f, d] of [[233, 0], [246.9, 6], [349, -7], [370, 4]]) { const [, q] = osc(g, 'sawtooth', f, .035, d); lfo(q.gain, .11 + f / 3000, .02); } });
    loop('chase', g => { const t = c.createGain(); t.gain.value = .5; t.connect(g); lfo(t.gain, 5.6, .5, 'square'); osc(t, 'sawtooth', 55, .5); osc(t, 'sawtooth', 58.3, .4); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 1; f.connect(g); lfo(f.frequency, .5, 700); for (const h of [622, 659, 932, 988]) osc(f, 'sawtooth', h, .13, rand(-9, 9)); });
    loop('buzz', g => { osc(g, 'sawtooth', 100, .06); nz(g, 'bandpass', 4200, 8, .1); }, this.sfx);
    loop('lamp', g => { osc(g, 'square', 120, .05); osc(g, 'sawtooth', 240, .03); nz(g, 'highpass', 6000, 1, .02); }, this.sfx);
    loop('siren', g => { const [o] = osc(g, 'sawtooth', 520, .16); lfo(o.frequency, .55, 150); }, this.sfx);
    loop('gen', g => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; f.connect(g); osc(f, 'sawtooth', 50, .5); osc(f, 'square', 25, .3); }, this.sfx);
  },
  loop(name, v, tc = .4) { const g = this.loops[name]; if (g) g.gain.setTargetAtTime(v, this.ctx.currentTime, tc); },
  quiet() { for (const k in this.loops) this.loop(k, 0, .2); },
  suspend(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }
};
// An original lullaby in A minor: [semitones from A, start beat].
const LULLABY = [[0, 0], [3, 1], [7, 2], [5, 3.5], [3, 4], [2, 5], [0, 6], [-4, 8], [0, 9], [3, 10], [2, 11.5], [0, 12], [-1, 13], [0, 14]];

/* ===== 8. The Nurse ======================================================= */
/* --- Navigation: A* on a half-metre grid --- */
const Nav = {
  C: .5, W: GW * 3, H: GH * 3, free: null, door: null,
  build() {
    const { C, W, H } = this; this.free = new Uint8Array(W * H); this.door = Array(W * H).fill(null); const R = .27;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = (i + .5) * C, z = (j + .5) * C; if (!roomAt(x, z)) continue; const list = []; for (const [a, b] of [[-R, -R], [R, -R], [-R, R], [R, R]]) { const l = colGrid.get(Math.floor((z + b) / CELL) * 64 + Math.floor((x + a) / CELL)); if (l) list.push(...l); }
      let ok = 1, dr = null; for (const c of list) { const nx = clamp(x, c.x0, c.x1), nz = clamp(z, c.z0, c.z1); if ((x - nx) ** 2 + (z - nz) ** 2 >= R * R) continue; const d = c.door || (c.door === undefined ? (c.door = Object.values(doors).find(q => q.col === c) || null) : null); if (d) dr = d; else if (c.on) { ok = 0; break; } } this.free[j * W + i] = ok; this.door[j * W + i] = ok ? dr : null; }
    // Drop pockets behind furniture that nothing can walk into.
    const seen = new Uint8Array(W * H), q = [Math.floor(13.5 / C) * W + Math.floor(12 / C)]; seen[q[0]] = 1; while (q.length) { const k = q.pop(); for (const d of [1, -1, W, -W]) { const n = k + d; if (n >= 0 && n < seen.length && !seen[n] && this.free[n]) { seen[n] = 1; q.push(n); } } } this.free = seen;
    this.g = new Float32Array(W * H); this.from = new Int32Array(W * H); this.mark = new Int32Array(W * H); this.shut = new Int32Array(W * H); this.run = 0;
  },
  block(x0, z0, x1, z1) { for (let j = Math.floor(z0 / this.C); j <= z1 / this.C; j++) for (let i = Math.floor(x0 / this.C); i <= x1 / this.C; i++) this.free[j * this.W + i] = 0; },
  pass(k) { return this.free[k] && !(this.door[k] && this.door[k].lock); },
  /** Closest walkable cell to a point, in the same line of sight when possible. */
  near(x, z) { const { C, W, H } = this; const ci = Math.floor(x / C), cj = Math.floor(z / C); let best = -1, bd = 1e9; for (let r = 0; r <= 5; r++) { for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= W || j >= H) continue; const k = j * W + i; if (!this.pass(k)) continue; const px = (i + .5) * C, pz = (j + .5) * C, d = Math.hypot(px - x, pz - z) + (los(x, z, px, pz) ? 0 : 5); if (d < bd) { bd = d; best = k; } } if (best >= 0 && bd < r * C + .3) break; } return best; },
  path(ax, az, bx, bz) {
    const { C, W } = this, s = this.near(ax, az), e = this.near(bx, bz); if (s < 0 || e < 0) return null; const run = ++this.run, g = this.g, ei = e % W, ej = Math.floor(e / W);
    const heap = [], push = (k, f) => { let i = heap.length; heap.push([f, k]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t[1]; };
    const h = k => { const a = Math.abs(k % W - ei), b = Math.abs(Math.floor(k / W) - ej); return Math.max(a, b) + .414 * Math.min(a, b); };
    g[s] = 0; this.mark[s] = run; this.from[s] = -1; push(s, h(s)); let found = false;
    while (heap.length) { const k = pop(); if (k === e) { found = true; break; } if (this.shut[k] === run) continue; this.shut[k] = run; const i = k % W;
      for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { if (!di && !dj) continue; const n = k + dj * W + di; if (n < 0 || n >= this.free.length || Math.abs(n % W - i) > 1 || !this.pass(n)) continue; if (di && dj && (!this.pass(k + di) || !this.pass(k + dj * W))) continue; const c = g[k] + (di && dj ? 1.414 : 1) + (this.door[n] && this.door[n].shut ? 1.5 : 0); if (this.mark[n] !== run || c < g[n]) { this.mark[n] = run; g[n] = c; this.from[n] = k; push(n, c + h(n)); } } }
    if (!found) return null; const cells = []; for (let k = e; k >= 0; k = this.from[k]) cells.push(k); cells.reverse();
    // String pulling, keeping a stop in front of every door.
    const out = []; let a = 0; for (let b = 1; b < cells.length; b++) if (!this.clear(cells[a], cells[b])) { out.push(cells[b - 1]); a = b - 1; } out.push(cells[cells.length - 1]);
    const pts = out.map(k => ({ x: (k % W + .5) * C, z: (Math.floor(k / W) + .5) * C, door: this.door[k] })); pts.cells = cells; pts.length_ = g[e] * C; return pts;
  },
  clear(a, b) { const W = this.W, ax = a % W, az = Math.floor(a / W), bx = b % W, bz = Math.floor(b / W), n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 3; for (let i = 0; i <= n; i++) { const x = lerp(ax, bx, i / n), z = lerp(az, bz, i / n); for (const [q, w] of [[Math.floor(x), Math.floor(z)], [Math.ceil(x), Math.ceil(z)]]) { const k = w * W + q; if (!this.pass(k)) return false; } } return true; }
};

/* --- Model: over two metres of bandage, bone and starched linen --- */
let nurse;
function headGeometry() {
  const g = new THREE.SphereGeometry(1, 56, 44), p = g.attributes.position, col = [], open = [], gape = [], v = new V3(), c = new THREE.Color();
  const bump = (x, y, bx, by, sx, sy) => Math.exp(-(((x - bx) / sx) ** 2 + ((y - by) / sy) ** 2));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const x = v.x, y = v.y, front = smooth(-.1, .5, v.z);
    const eyes = (bump(x, y, -.36, .16, .19, .17) + bump(x, y, .36, .14, .2, .2)) * front, mouth = bump(x, y, .02, -.5, .3, .13) * front, jawOpen = clamp(bump(x, y, .02, -.6, .4, .27) * 1.5) * front;
    let r = 1 - eyes * .42 - mouth * .2 - (bump(x, y, -.6, -.28, .22, .3) + bump(x, y, .6, -.28, .22, .3)) * .17 * front + bump(x, y, 0, -.08, .09, .2) * .13 * front + bump(x, y, 0, .4, .5, .1) * .05 * front;
    r += (noise(v.x * 6 + 20, v.y * 6 + 20, 256) - .5) * .05; const sx = .098 * (1 - .28 * smooth(0, -1, y)), sy = .15, sz = .122;
    p.setXYZ(i, v.x * r * sx, v.y * r * sy, v.z * r * sz);
    const r2 = Math.max(.42, r - jawOpen * .5), drop = smooth(-.52, -.78, y) * .095; open.push(v.x * r2 * sx * (1 - jawOpen * .1), v.y * r2 * sy - drop, v.z * r2 * sz);
    const vein = smooth(.03, 0, Math.abs(fbm(x * .2 + .5, y * .2 + .5, 16) - .5)), k = .1 + smooth(.25, .75, fbm(x * .35 + .5, y * .35 + .5, 16)) * .75;
    c.setRGB(.56 * k, .56 * k, .48 * k); c.lerp(tmpC.setRGB(.2, .12, .17), vein * .85); c.lerp(tmpC.setRGB(.012, .006, .005), clamp(eyes * 1.9 + mouth * 1.9)); c.lerp(tmpC.setRGB(.17, .012, .008), clamp((bump(x, y, -.36, -.18, .07, .3) + bump(x, y, .33, -.2, .06, .34) + bump(x, y, .05, -.85, .24, .2)) * front * .9 - eyes)); col.push(c.r, c.g, c.b); c.lerp(tmpC.setRGB(.008, .003, .003), smooth(.45, .8, jawOpen)); gape.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.morphAttributes.position = [new THREE.Float32BufferAttribute(open, 3)]; g.morphAttributes.color = [new THREE.Float32BufferAttribute(gape, 3)]; g.computeVertexNormals(); return g;
}
function buildNurse() {
  const mats = dynMats(); mats.soft.side = THREE.DoubleSide; const SK = '#6f675b', DR = '#7b796b', J = {}; const n = new THREE.Group();
  const part = (fn, parent, x, y, z, name) => { const g = dynGroup(fn, mats); g.position.set(x, y, z); parent.add(g); if (name) J[name] = g; return g; };
  const stain = (geo, lo, hi) => { const p = geo.attributes.position, c = []; for (let i = 0; i < p.count; i++) { const f = fbm(p.getX(i) * .8 + .5, p.getY(i) * .4, 8), a = Math.atan2(p.getX(i), p.getZ(i)); tmpC.set(DR).multiplyScalar(.45 + f * .5); const b = smooth(.36, .56, f + .22 * Math.exp(-a * a * 1.6)) * smooth(lo, hi, p.getY(i)); tmpC.lerp(new THREE.Color('#2c0503'), b * .92); c.push(tmpC.r, tmpC.g, tmpC.b); } geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return geo; };
  const hips = new THREE.Group(); hips.position.y = 1.2; n.add(hips); J.hips = hips;
  // Skirt with a torn, uneven hem.
  const sk = new THREE.LatheGeometry([[.13, .12], [.17, .02], [.2, -.12], [.225, -.35], [.25, -.6], [.27, -.76]].map(a => new THREE.Vector2(...a)), 26); { const p = sk.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 + Math.sin(a * 9) * .07 * smooth(.1, -.7, y); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f * .85); if (y < -.7) p.setY(i, y + Math.sin(a * 7) * .06 + Math.sin(a * 17) * .05); } sk.computeVertexNormals(); }
  const skirt = new THREE.Mesh(stain(sk, -.8, -.1), mats.soft); skirt.castShadow = true; hips.add(skirt); J.skirt = skirt;
  const chest = new THREE.Group(); chest.position.y = .1; hips.add(chest); J.chest = chest;
  const tg = new THREE.LatheGeometry([[.13, -.02], [.115, .1], [.14, .27], [.165, .42], [.15, .5], [.07, .56], [.045, .6]].map(a => new THREE.Vector2(...a)), 20); { const p = tg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * .68); tg.computeVertexNormals(); } const torso = new THREE.Mesh(stain(tg, .5, .0), mats.soft); torso.castShadow = true; chest.add(torso);
  part(() => { for (let i = 0; i < 5; i++) box('soft', '#4d4a40', .012, .012, .01, 0, .1 + i * .075, .118 - Math.abs(i - 2.5) * .006);  }, chest, 0, 0, 0);
  // Arms that reach past the knees.
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R', sh = part(() => { ball('soft', DR, 0, -.03, 0, .066, .085, .066); cyl('soft', DR, .05, .2, 0, -.13, 0, 0, 0, 1.15, 9); tube('soft', SK, .0235, 0, -.1, 0, 0, -.5, 0); }, chest, s * .175, .47, 0, 'sh' + k);
    const el = part(() => { ball('soft', SK, 0, 0, 0, .025); tube('soft', SK, .02, 0, 0, 0, 0, -.52, 0); for (let i = 0; i < 4; i++) cyl('soft', '#8a8370', .0245, .05, 0, -.1 - i * .046, 0, .05, .06 * (i % 2 ? 1 : -1)); }, sh, 0, -.5, 0, 'el' + k);
    const hd = part(() => { ball('soft', SK, 0, -.05, 0, .034, .06, .02); }, el, 0, -.53, 0, 'hd' + k); J['f' + k] = [];
    for (let i = 0; i < 5; i++) { const th = i === 4, f = part(() => { tube('soft', SK, .008, 0, 0, 0, 0, -.1, 0); ball('soft', SK, 0, -.1, 0, .0095); }, hd, th ? s * -.03 : -.024 + i * .016, th ? -.03 : -.1, th ? .015 : 0), f2 = part(() => { tube('soft', SK, .0065, 0, 0, 0, 0, -.085, 0); tube('soft', '#1c1410', .004, 0, -.08, 0, 0, -.125, .008); }, f, 0, -.1, 0); if (th) f.rotation.z = s * -.7; J['f' + k].push([f, f2]); }
  }
  for (const s of [-1, 1]) { const k = s < 0 ? 'L' : 'R', th = part(() => tube('soft', SK, .036, 0, 0, 0, 0, -.58, 0), hips, s * .085, -.02, 0, 'th' + k); part(() => { ball('soft', SK, 0, 0, 0, .034); tube('soft', SK, .029, 0, 0, 0, 0, -.55, 0); box('soft', '#17130f', .08, .07, .22, 0, -.57, .05); box('soft', '#17130f', .05, .06, .05, 0, -.58, -.05); }, th, 0, -.58, 0, 'kn' + k); }
  // Neck and head.
  const neck = part(() => { tube('soft', SK, .033, 0, 0, 0, 0, .15, -.02); for (const s of [-1, 1]) tube('soft', '#857b6b', .008, s * .02, 0, .02, s * .028, .15, .0); }, chest, 0, .55, 0, 'neck');
  const head = new THREE.Group(); head.position.set(0, .29, .02); neck.add(head); J.head = head; const fm = mats.soft.clone(); fm.map = null; fm.bumpScale = 1.2; fm.roughness = .75; patch(fm, 'dyn'); { const f = fm.onBeforeCompile; fm.onBeforeCompile = s => { f(s); s.uniforms.uDyn = mats.u; }; }
  const face = new THREE.Mesh(headGeometry(), fm); face.castShadow = true; head.add(face); J.face = face;
  J.jaw = part(() => { for (let i = 0; i < 9; i++) { const a = (i / 8 - .5) * 1.7; tube('soft', '#6e6242', .0042, Math.sin(a) * .032, 0, Math.cos(a) * .03, Math.sin(a) * .03, .02, Math.cos(a) * .03); } }, head, 0, -.098, .066); part(() => { for (let i = 0; i < 10; i++) { const a = (i / 9 - .5) * 1.8; tube('soft', '#7a6d4a', .0042, Math.sin(a) * .033, 0, Math.cos(a) * .03, Math.sin(a) * .032, -.018 - (i % 3) * .003, Math.cos(a) * .031); } }, head, 0, -.058, .068);
  J.hole = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshBasicMaterial({ color: '#050101' })); head.add(J.hole);
  const em = new THREE.MeshBasicMaterial({ color: '#e8e4d8' }); J.eyes = [-1, 1].map(s => { const e = new THREE.Mesh(new THREE.SphereGeometry(.0034, 8, 6), em); e.position.set(s * .034, .02, .09); head.add(e); return e; });
  part(() => { // lank hair and cap
    ball('soft', '#050403', 0, .045, -.022, .103, .125, .115); for (let i = 0; i < 46; i++) { const a = lerp(.62, TAU - .62, i / 45) + rand(-.05, .05), L = rand(.25, .5); tube('soft', i % 3 ? '#050403' : '#0a0806', rand(.004, .008), Math.sin(a) * .09, rand(.03, .1), Math.cos(a) * .1 - .015, Math.sin(a) * rand(.1, .15), -L, Math.cos(a) * .11 - .03); }
    for (let i = 0; i < 18; i++) { const s = i % 2 ? 1 : -1, a = s * rand(.62, 1.05), L = rand(.12, .3); tube('soft', '#050403', rand(.003, .006), Math.sin(a) * .07, .12, Math.cos(a) * .085, Math.sin(a) * .098, -.02, Math.cos(a) * .118); tube('soft', '#050403', rand(.002, .004), Math.sin(a) * .098, -.02, Math.cos(a) * .118, Math.sin(a) * rand(.07, .1), -L, Math.cos(a) * .11); }
    box('soft', '#85816f', .2, .085, .1, 0, .165, -.01, -.25); box('soft', '#8d1710', .055, .016, .006, 0, .17, .047, -.25); box('soft', '#8d1710', .016, .055, .006, 0, .17, .047, -.25);
  }, head, 0, 0, 0);
  n.visible = false; scene.add(n); nurse = { root: n, J, mats, mouth: 0, gape(m) { J.face.morphTargetInfluences[0] = m; J.jaw.position.y = -.098 - m * .062; J.hole.position.set(.001, -.077 - m * .036, .062); J.hole.scale.set(.031 + m * .006, .01 + m * .046, .024); } };
}

/* --- Behaviour --- */
const N = {
  active: false, pos: new V3(), yaw: 0, state: 'off', path: null, speed: 0, see: 0, t: 0, phase: 0, twitch: 0, hold: 0, lostT: 0, chaseT: 0, cool: 0, last: new V3(), stepD: 0, reveal: null,
  spawn(x, z, state = 'patrol') { this.active = true; this.pos.set(x, 0, z); this.state = state; this.path = null; this.see = 0; this.t = 0; this.hold = 0; this.stun = 0; this.lean = 0; nurse.root.visible = true; nurse.root.scale.setScalar(1); nurse.root.rotation.set(0, 0, 0); },
  vanish(cool = 30) { this.active = false; this.state = 'off'; this.path = null; this.cool = cool; this.see = 0; nurse.root.visible = false; Sound.loop('chase', 0, .8); },
  /** Appears somewhere far from the player and out of view. */
  spawnFar(min = 16, state = 'patrol') { const s = PATROL.filter(p => { const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z); return d > min && d < 40 && !los(p.x, p.z, P.pos.x, P.pos.z) && Nav.near(p.x, p.z) >= 0; }); const p = s.length ? pick(s) : PATROL[0]; this.spawn(p.x, p.z, state); this.next(); },
  go(x, z, speed) { const p = Nav.path(this.pos.x, this.pos.z, x, z); this.path = p; this.speed = speed; this.pi = 0; return !!p; },
  /** Next patrol stop: she drifts around the player, never straight at them. */
  next() { const s = PATROL.filter(p => { const d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z); return d > 3 && d < 24 && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > 5; }); for (let i = 0; i < 6; i++) { const p = pick(s.length ? s : PATROL); if (this.go(p.x, p.z, 1.35)) return; } },
  hear(x, z, r) { if (!this.active || this.stun > 0 || !['patrol', 'search', 'look', 'inv'].includes(this.state)) return; const d = Math.hypot(x - this.pos.x, z - this.pos.z) * (los(x, z, this.pos.x, this.pos.z) ? 1 : 1.35); if (d < r) { this.state = 'inv'; this.go(x + rand(-1, 1), z + rand(-1, 1), 2.1); this.see = Math.min(.8, this.see + .15); if (!(this.vocT > 0)) { Sound.play('growl', this.pos, .5); this.vocT = 6; } } },
  sees() {
    if (P.hidden || P.dead) return 0; const dx = P.pos.x - this.pos.x, dz = P.pos.z - this.pos.z, d = Math.hypot(dx, dz); const lit = P.light && P.bat > 0 ? 15 : clamp(6 + P.lum * 14, 6, 12); if (d > lit) return 0;
    const a = Math.abs(angDiff(Math.atan2(dx, dz), this.yaw + (this.state === 'look' ? Math.sin(this.t * 1.6) * .9 : 0))); if (a > (d < 2.2 ? 2.4 : 1.0) || !los(this.pos.x, this.pos.z, P.pos.x, P.pos.z)) return 0; return .35 + 2.6 * Math.pow(1 - d / lit, 1.3) + (d < 2.5 ? 3 : 0);
  },
  chase() { if (this.state === 'chase') return; this.state = 'chase'; this.chaseT = 0; this.lostT = 0; this.repath = 0; this.hold = .55; Sound.play('shriek', this.pos, 1); Sound.play('sting', null, .6); P.shake = Math.max(P.shake, .5); P.fear = Math.min(100, P.fear + 22); G.stats.chases++; if (!G.flags.toldRun) { G.flags.toldRun = 1; UI.say('Run. Break her line of sight, then hide.', 4); } },
  lose() { this.state = 'search'; this.searchN = 2; this.see = 0; this.go(this.last.x, this.last.z, 2.6); Sound.loop('chase', 0, 1.2); },
  update(dt) {
    if (!this.active) { this.think(dt); return; }
    this.t += dt; if (this.vocT > 0) this.vocT -= dt; const d = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z); this.dist = d;
    if (this.stun > 0) { this.stun -= dt; this.animate(dt, 0); return; }
    if (this.state === 'watch') { this.watch(dt, d); this.animate(dt, 0); return; }
    if (this.state === 'script') { this.reveal && this.reveal(dt); this.follow(dt); this.animate(dt, this.moving); if (this.canCatch !== false) { const s = this.sees(); if (s) { this.see += s * dt; if (this.see > 1) this.chase(); } } return; }
    const s = this.sees(); if (s) { this.see = Math.min(1.2, this.see + s * dt); this.last.copy(P.pos); } else this.see = Math.max(0, this.see - dt * .3);
    if (this.state === 'chase') {
      this.chaseT += dt; const vis = !P.hidden && los(this.pos.x, this.pos.z, P.pos.x, P.pos.z); if (vis) { this.lostT = 0; this.last.copy(P.pos); } else this.lostT += dt;
      this.repath -= dt; if (this.repath <= 0) { this.repath = .3; const q = (G.step === 12 || this.lostT < 1.6) && !P.hidden ? P.pos : this.last; this.go(q.x, q.z, G.step === 12 ? 4.2 + clamp((d - 7) * .3, 0, 2.4) : 4.05); }
      if (P.hidden && P.seenHiding) { const h = P.hidden.out; if (Math.hypot(h.x - this.pos.x, h.z - this.pos.z) < 1.1) { UI.say('She saw you go in.', 3); P.unhide(true); this.attack(); return; } this.last.set(h.x, 0, h.z); this.lostT = 0; }
      if (G.step !== 12 && (this.lostT > 3.4 || this.chaseT > 40)) this.lose(); else if (d < 1.0 && !P.hidden && vis) { this.attack(); return; }
      if (!(this.vocT > 0)) { Sound.play(pick(['growl', 'shriek', 'rasp']), this.pos, .8); this.vocT = rand(2.4, 4.5); }
    } else {
      if (this.see >= 1) this.chase();
      if (!(this.vocT > 0)) { Sound.play(this.state === 'patrol' ? pick(['hum', 'hum', 'rasp']) : 'rasp', this.pos, .9); this.vocT = rand(7, 12); }
      if (!this.path && this.hold <= 0) { // arrived somewhere
        if (this.state === 'look') { this.lookT -= dt; if (this.lookT <= 0) { if (this.searchN-- > 0) { this.state = 'search'; const h = this.searchSpot(); this.go(h.x, h.z, 1.9); } else { this.state = 'patrol'; if (d > 7 && Math.random() < .5 && !los(this.pos.x, this.pos.z, P.pos.x, P.pos.z)) this.vanish(rand(18, 34)); else this.next(); } } }
        else { if (this.state === 'inv') this.searchN = 1; else if (this.state === 'patrol') this.searchN = 0; this.state = 'look'; this.lookT = rand(2, 3.6); if (this.state !== 'patrol') Sound.play('rasp', this.pos, .8); }
      }
      // A gasp of panic gives away a hiding place.
      if (P.hidden && d < 3 && P.fear >= 100 && (this.state === 'look' || this.state === 'search')) { UI.say('She heard you breathe.', 3); P.unhide(true); this.attack(); return; }
    }
    this.follow(dt); this.animate(dt, this.moving);
  },
  searchSpot() { const near = hides.map(h => ({ h, d: Math.hypot(h.out.x - this.pos.x, h.out.z - this.pos.z) })).filter(q => q.d < 11 && q.d > 1.6).sort((a, b) => a.d - b.d).slice(0, 5); return near.length ? pick(near).h.out : pick(PATROL); },
  follow(dt) {
    this.moving = 0; if (this.hold > 0) { this.hold -= dt; return; } if (!this.path) return; const w = this.path[this.pi]; if (!w) { this.path = null; return; }
    // Open a closed door in the way.
    for (const id in doors) { const q = doors[id]; if (q.shut && !q.lock && Math.hypot(q.x - this.pos.x, q.z - this.pos.z) < 1.05) { const tx = q.x - this.pos.x, tz = q.z - this.pos.z, dx = w.x - this.pos.x, dz = w.z - this.pos.z; if (tx * dx + tz * dz > 0 && (q.axis === 'H' ? (w.z - q.z) * (this.pos.z - q.z) < .02 : (w.x - q.x) * (this.pos.x - q.x) < .02)) { const c = this.state === 'chase'; openDoor(q, this.pos.x, this.pos.z, c); q.busy = .5; this.hold = c ? .38 : .9; return; } } }
    const dx = w.x - this.pos.x, dz = w.z - this.pos.z, d = Math.hypot(dx, dz), st = this.speed * dt; this.yaw += angDiff(Math.atan2(dx, dz), this.yaw) * Math.min(1, dt * 7);
    if (d <= st) { this.pos.x = w.x; this.pos.z = w.z; if (++this.pi >= this.path.length) this.path = null; } else { this.pos.x += dx / d * st; this.pos.z += dz / d * st; } this.moving = this.speed;
    this.stepD += st; const L = this.state === 'chase' ? 1.15 : .78; if (this.stepD > L) { this.stepD = 0; Sound.play('heel', this.pos, this.state === 'chase' ? 1.1 : .85); }
  },
  /** Standing far away, staring. Gone when the player looks too long or comes close. */
  watch(dt, d) { this.yaw = Math.atan2(P.pos.x - this.pos.x, P.pos.z - this.pos.z); const seen = P.looking(this.pos, .55) && los(this.pos.x, this.pos.z, P.pos.x, P.pos.z); if (seen) { if (!this.watched) { this.watched = true; Sound.play('swell', null, 1); P.fear = Math.min(100, P.fear + 14); } this.watchT += dt; } this.life -= dt; if (d < 7.5 || this.watchT > 2.6 || this.life < 0) { if (seen) { Director.blackout(.7, 14); Sound.play('pop', this.pos, .8); } later(seen ? .12 : 0, () => { if (this.state === 'watch') this.vanish(rand(16, 30)); }); this.life = 9; this.watchT = -9; } },
  attack() {
    if (P.dead || G.mode !== 'play') return; const kill = P.health <= 50; P.health -= 50; G.stats.caught++; Director.scare('nurse', kill ? 2.1 : 1.35, () => {
      if (kill) return Missions.die(); P.fear = 70; const f = G.step === 12; if (f) { this.stun = 2.6; } else { this.vanish(rand(22, 32)); if (G.step === 4) Missions.on('nurseGone'); }
      P.stam = 100; UI.say(f ? 'Get up. RUN.' : 'You tore yourself loose. You will not manage that twice.', 4);
    });
  },
  /** While she is away: decide when to come back, and when to just stand and stare. */
  think(dt) { if (!Missions.hunting()) return; this.cool -= dt; if (this.cool > 0 || G.mode !== 'play') return; if (Math.random() < .3 && Director.placeWatcher()) return; this.spawnFar(15); },
  /** Jerky, stop-motion movement: the pose only updates twelve times a second. */
  animate(dt, sp) {
    const { root, J, mats } = nurse; root.position.set(this.pos.x, 0, this.pos.z); lightAt(this.pos.x, 1.5, this.pos.z, mats.u.value); G.shadowDirty = true; this.phase += dt * (sp > 3 ? 8.6 : sp > 0 ? 3.4 : 0); this.poseT = (this.poseT || 0) - dt; if (this.poseT > 0) return; this.poseT = sp > 3 ? 1 / 20 : 1 / 12; const t = this.t, p = this.phase, run = sp > 3 ? 1 : 0, w = sp > 0 ? 1 : 0;
    root.rotation.y = this.yaw + (w ? 0 : Math.sin(t * .7) * .04); if (Math.random() < .06) this.twitch = rand(-1, 1); else this.twitch *= .72;
    const A = run ? .75 : .36 * w; J.thL.rotation.x = Math.sin(p) * -A; J.thR.rotation.x = Math.sin(p) * A * (run ? 1 : .55); J.knL.rotation.x = Math.max(0, Math.sin(p + 1.9)) * A * 1.5; J.knR.rotation.x = Math.max(0, Math.sin(p + 1.9 + Math.PI)) * A * (run ? 1.5 : .3); J.hips.position.y = 1.2 + Math.abs(Math.cos(p)) * .035 * w - run * .1; J.hips.rotation.z = Math.sin(p) * .07 * w; J.skirt.rotation.x = Math.sin(p) * .06 * w;
    J.chest.rotation.x = .12 + run * .42 + (this.lean || 0); J.chest.rotation.z = -Math.sin(p) * .09 * w + this.twitch * .05; J.neck.rotation.x = -.05 - run * .3; J.head.rotation.z = .3 + Math.sin(t * .9) * .1 + this.twitch * .8; J.head.rotation.y = (this.state === 'look' ? Math.sin(t * 1.6) * .9 : 0) + this.twitch * .5; J.head.rotation.x = .08 - (this.lean || 0) * .5 + Math.abs(this.twitch) * .2;
    const reach = run || this.reach || 0; for (const [k, s] of [['L', -1], ['R', 1]]) { J['sh' + k].rotation.x = lerp(Math.sin(p) * s * .22 * w + .06, -1.35 + Math.sin(p * 1.3 + s) * .2, reach); J['sh' + k].rotation.z = s * lerp(.1, .22, reach); J['el' + k].rotation.x = lerp(-.22 - this.twitch * s * .3, -.35, reach); J['hd' + k].rotation.x = lerp(.1, -.5, reach); J['f' + k].forEach(([a, b], i) => { const c = .12 + .2 * Math.sin(t * 3 + i * 1.1 + s) * (1 - reach * .6); a.rotation.x = -c - reach * .1; b.rotation.x = -.25 - c; }); }
    const m = clamp(run * .8 + Math.abs(this.twitch) * .4 + (this.gape || 0)); nurse.mouth = lerp(nurse.mouth, m, .5); nurse.gape(nurse.mouth);
  }
};
let PATROL = [];
function buildPatrol() { const r = ['w301', 'w302', 'w303', 'theatre', 'sterile', 'morgue', 'station', 'children', 'pharmacy', 'radiology', 'electrical', 'chapel', 'laundry', 'lobby', 'maint']; PATROL = r.map(id => { const q = ROOMS[id]; return { x: (q[0] + q[2] / 2) * CELL, z: (q[1] + q[3] / 2) * CELL }; }); for (const x of [7, 16, 25, 33, 42, 52]) PATROL.push({ x, z: 13.5 }, { x, z: 28.5 }); PATROL.push({ x: 7.5, z: 20 }, { x: 30, z: 20 }, { x: 52.5, z: 20 }); PATROL = PATROL.map(p => { const k = Nav.near(p.x, p.z); return { x: (k % Nav.W + .5) * Nav.C, z: (Math.floor(k / Nav.W) + .5) * Nav.C }; }); }
/** Sound made by the player or the building. The Nurse listens. */
function noiseAt(x, z, r) { N.hear(x, z, r); }

/* ===== 9. Player ========================================================== */
const G = { mode: 'loading', step: 0, inv: {}, docs: new Set(), taken: new Set(), flags: {}, stats: {}, power: false, run: null, timers: [], time: 0, shadowDirty: true };
/** Runs a callback after some seconds of game time (stops with the pause menu). */
function later(t, fn) { G.timers.push({ t, fn }); }
const P = {
  pos: new V3(), yaw: 0, pitch: 0, vel: new V3(), speed: 0, bob: 0, stepD: 0, health: 100, stam: 100, tired: false, fear: 0, bat: 100, hasLight: false, light: false, lum: 0, shake: 0, hidden: null, hideT: 0, dead: false, roll: 0, runLatch: false, beatT: 0, breathT: 0,
  reset() { Object.assign(this, { health: 100, stam: 100, tired: false, fear: 10, bat: 100, hasLight: false, light: false, shake: 0, hidden: null, dead: false, speed: 0, pitch: 0, wake: 0, seenHiding: false, runLatch: false }); this.vel.set(0, 0, 0); this.visited = new Set(); $('locker').style.opacity = 0; },
  looking(p, tol) { return Math.abs(angDiff(Math.atan2(-(p.x - this.pos.x), -(p.z - this.pos.z)), this.yaw)) < tol; },
  toggleLight() { if (!this.hasLight) return; if (this.hidden) { UI.toast('Not in here. She would see it.'); return; } if (!this.light && this.bat <= 0 && G.inv.battery > 0) this.reload(); this.light = !this.light; Sound.play('click', null, 1); },
  reload() { if (!this.hasLight) return; if (!(G.inv.battery > 0)) { UI.toast('No spare batteries'); return; } if (this.bat > 92) { UI.toast('The battery is still full'); return; } G.inv.battery--; this.bat = 100; Sound.play('latch', this.pos, .6); UI.toast('Battery replaced'); },
  heal() { if (!(G.inv.medkit > 0)) return; if (this.health >= 100) { UI.toast('You are not hurt'); return; } G.inv.medkit--; this.health = 100; this.fear = Math.max(0, this.fear - 25); Sound.play('pickup'); UI.toast('Wounds bandaged'); },
  hideCandidate() { let b = null, bd = 1e9; for (const h of hides) { const d = Math.hypot(h.out.x - this.pos.x, h.out.z - this.pos.z); if (d < 1.15 && d < bd && los(this.pos.x, this.pos.z, h.out.x, h.out.z)) { bd = d; b = h; } } return b; },
  toggleHide() { if (this.hidden) return this.unhide(); if (G.mode !== 'play' || this.wake > 0) return; const h = this.hideCandidate(); if (!h) { UI.toast('Nowhere to hide here'); return; }
    this.hidden = h; this.hideT = 0; this.from = camera.position.clone(); this.wasLight = this.light; this.light = false; this.seenHiding = N.active && ((N.state === 'chase' && N.lostT < .5 && N.dist < 11) || (N.sees() > 0 && N.dist < 6)); this.yaw0 = h.yaw; Sound.play(h.type === 'bed' ? 'paper' : 'creak', h.pos, .5); G.stats.hides++; $('locker').className = 'fx ' + h.type; if (!G.flags.toldFear) { G.flags.toldFear = 1; UI.toast('Keep your fear down. If your heart races while she is close, she will hear you.'); } },
  unhide(forced) { const h = this.hidden; if (!h) return; this.hidden = null; this.seenHiding = false; this.pos.set(h.out.x, 0, h.out.z); collide(this.pos, .28); this.yaw = h.yaw; this.pitch = 0; if (this.wasLight && !forced) this.light = true; $('locker').style.opacity = 0; if (!forced) Sound.play(h.type === 'bed' ? 'paper' : 'creak', h.pos, .4); },
  update(dt) {
    const inp = Input; if (this.wake > 0) { this.wake -= dt; return; }
    if (this.hidden) { const h = this.hidden; this.hideT = Math.min(1, this.hideT + dt * 2.6); this.yaw = h.yaw + clamp(angDiff(this.yaw, h.yaw), -.62, .62); this.pitch = clamp(this.pitch, -.3, .3); if (this.hideT < 1) this.yaw = h.yaw + angDiff(this.yaw, h.yaw) * .8; $('locker').style.opacity = smooth(.5, 1, this.hideT); this.speed = 0; this.pos.set(h.pos.x, 0, h.pos.z); }
    else {
      let mx = inp.mx, mz = inp.mz; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; } const moving = l > .08; let run = (inp.run || this.runLatch) && moving && mz < .3 && !this.tired; if (!moving) this.runLatch = false;
      const max = (run ? (G.step === 12 ? 4.9 : 4.55) : 2.45) * (this.health <= 50 ? .96 : 1), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      this.vel.x = damp(this.vel.x, (mx * c + mz * s) * max, 11, dt); this.vel.z = damp(this.vel.z, (-mx * s + mz * c) * max, 11, dt);
      const ox = this.pos.x, oz = this.pos.z, steps = Math.ceil(Math.hypot(this.vel.x, this.vel.z) * dt / .12) || 1; for (let i = 0; i < steps; i++) { this.pos.x += this.vel.x * dt / steps; this.pos.z += this.vel.z * dt / steps; collide(this.pos, .28); }
      const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz); this.speed = moved / Math.max(dt, 1e-4); if (run && this.speed < 1) run = false; this.running = run;
      if (run) { this.stam -= dt * (G.step === 12 ? 5 : 15); if (this.stam <= 0) { this.stam = 0; this.tired = true; this.runLatch = false; } } else { this.stam = Math.min(100, this.stam + dt * (moving ? 10 : 17)); if (this.stam > 28) this.tired = false; }
      this.stepD += moved; this.bob += moved * (run ? 2.5 : 3.1); const L = run ? 1.35 : .95; if (this.stepD > L) { this.stepD = 0; Sound.play('step', null, run ? .8 : .38); noiseAt(this.pos.x, this.pos.z, run ? 10 : 3.2); }
      this.visited.add(roomAt(this.pos.x, this.pos.z));
    }
    // Flashlight battery.
    if (this.light) { this.bat = Math.max(0, this.bat - dt * .42); if (this.bat <= 0 && !this.flat) { this.flat = true; UI.toast(G.inv.battery > 0 ? 'Battery dead. Insert a spare.' : 'Battery dead. Find another.'); Sound.play('click'); } if (this.bat > 0) this.flat = false; }
    // Fear: the dark and the Nurse raise it, light and distance lower it.
    lightAt(this.pos.x, 1.4, this.pos.z, tmpV); this.lum = damp(this.lum, tmpV.x + tmpV.y + tmpV.z, 4, dt);
    let f = -3.2; const lit = (this.light && this.bat > 0) || this.lum > .22; if (!lit && !this.hidden) f = this.fear < 48 ? 2.6 : -1; else if (this.lum > .3) f = -4.6;
    if (N.active && N.dist !== undefined) { const see = los(this.pos.x, this.pos.z, N.pos.x, N.pos.z); if (this.hidden) f = N.dist < 2.5 ? 4 : N.dist < 5 ? .5 : -5; else if (N.state === 'chase') f = 8; else if (N.dist < 5) f = 14; else if (N.dist < 12) f = see ? 10 : 3; }
    this.fear = clamp(this.fear + f * dt, 0, 100); if (this.health < 100 && !(N.active && N.state === 'chase')) this.health = Math.min(this.health <= 50 ? 50 : 100, this.health + dt * .6);
    // Heartbeat and breathing follow fear and exhaustion.
    const near = N.active ? clamp(1 - N.dist / 13) : 0, k = Math.max(this.fear / 100, near); this.beatT -= dt; if (this.beatT <= 0) { this.beatT = 60 / lerp(62, 158, k); if (k > .28) Sound.play('beat', null, smooth(.2, .95, k) * 1.1); this.pulse = 1; }
    const br = Math.max(smooth(.5, 1, this.fear / 100), 1 - this.stam / 55); this.breathT -= dt; if (br > .1 && this.breathT <= 0) { Sound.play('breath', null, br * .55); this.breathT = lerp(3, 1.35, br); }
  },
  camera(dt) {
    const c = camera; this.shake = Math.max(0, this.shake - dt * 1.25); const k = settings.calm ? .25 : 1, sh = this.shake * this.shake * .11 * k, ner = smooth(.55, 1, this.fear / 100) * .006 * k;
    if (this.hidden) { const h = this.hidden, t = smooth(0, 1, this.hideT); c.position.lerpVectors(this.from, h.pos, t); c.position.y += Math.sin(G.time * 1.7) * .006; }
    else { const b = clamp(this.speed / 4) * (settings.calm ? .4 : 1); c.position.set(this.pos.x + Math.cos(this.yaw) * Math.sin(this.bob) * .022 * b, 1.62 + Math.abs(Math.sin(this.bob)) * -.055 * b + Math.sin(G.time * 1.4) * .005, this.pos.z - Math.sin(this.yaw) * Math.sin(this.bob) * .022 * b); }
    this.roll = damp(this.roll, -Input.mx * .012 * clamp(this.speed / 3), 5, dt);
    let up = 0; if (this.wake > 0) { const t = smooth(3.6, .3, this.wake); c.position.set(lerp(this.bedX, this.pos.x, t), lerp(.86, 1.62, t), lerp(this.bedZ, this.pos.z, t)); up = lerp(1.15, 0, t); this.roll = lerp(.35, 0, t); }
    c.rotation.set(this.pitch + up + (rand(-1, 1) * sh) + Math.sin(G.time * 9) * ner, this.yaw + rand(-1, 1) * sh + Math.sin(G.time * 7.3) * ner, this.roll + rand(-1, 1) * sh * .6);
  }
};

/* ===== 10. Horror director ================================================ */
/** Paces the scares: long quiet, small wrong things, then something worse. */
const Director = {
  next: 25, micro: 5, big: 120, recent: [], ghosts: [], fig: null, scareO: null, seen: null,
  reset() { this.next = rand(22, 34); this.micro = 5; this.big = rand(110, 170); this.recent = []; this.seen = new Set(); this.clearGhosts(); this.scareO = null; },
  update(dt) {
    this.micro -= dt; if (this.micro <= 0) { this.micro = rand(4, 11); const a = rand(TAU), d = rand(5, 14); Sound.play(pick(['drip', 'drip', 'drip', 'groan', 'latch']), { x: P.pos.x + Math.cos(a) * d, z: P.pos.z + Math.sin(a) * d }, rand(.3, .7)); }
    this.big -= dt; this.updateGhosts(dt); if (G.step === 12 || G.step === 4 || (N.active && (N.state === 'chase' || N.dist < 9))) return;
    const room = roomAt(P.pos.x, P.pos.z); if (room && !this.seen.has(room)) { this.seen.add(room); if (this.enter[room] && G.step >= 1) later(rand(.6, 1.8), () => { if (roomAt(P.pos.x, P.pos.z) === room) this.enter[room](); }); }
    this.next -= dt; if (this.next > 0) return; this.next = rand(17, 40) * (G.step < 5 ? 1.15 : 1);
    if (this.big <= 0 && G.step >= 2 && P.fear > 18 && !P.hidden && Math.random() < .6) { this.big = rand(150, 260); return this.rush(); }
    const list = Object.keys(this.events).filter(e => !this.recent.includes(e)); for (let i = 0; i < 6; i++) { const e = pick(list); if (this.events[e].call(this) !== false) { this.recent.push(e); if (this.recent.length > 5) this.recent.shift(); G.lastEvent = e; return; } }
  },
  behind(d) { return { x: P.pos.x + Math.sin(P.yaw) * d, z: P.pos.z + Math.cos(P.yaw) * d }; },
  fright(n) { P.fear = Math.min(100, P.fear + n); },
  events: {
    footsteps() { for (let i = 0; i < 7; i++) later(i * .52, () => Sound.play('heel', this.behind(8 - i * 1.05), .8)); later(4.4, () => { Sound.play('rasp', this.behind(1.2), .55); this.fright(12); }); },
    slam() { const c = Object.values(doors).filter(d => !d.shut && d.goal !== 0 && Math.hypot(d.x - P.pos.x, d.z - P.pos.z) > 3 && Math.hypot(d.x - P.pos.x, d.z - P.pos.z) < 18); if (!c.length) return false; shutDoor(pick(c), true); this.fright(12); },
    scream() { const a = rand(TAU); Sound.play('scream', { x: P.pos.x + Math.cos(a) * 24, z: P.pos.z + Math.sin(a) * 24 }, 1.6); this.fright(8); },
    whisper() { Sound.play('whisper', this.behind(.9), .9); this.fright(7); },
    lampPop() { const L = this.lampNear(12); if (!L) return false; Sound.play('pop', L, 1); L.off = 1e9; this.fright(9); if (L.i % 3) later(rand(20, 40), () => { L.off = 0; }); },
    ghost() { return this.ghostAhead(rand(8, 14)); },
    wheelchair() { const w = wheelchairs.map(q => ({ q, d: Math.hypot(q.g.position.x - P.pos.x, q.g.position.z - P.pos.z) })).filter(q => q.d > 2.5 && q.d < 15 && los(P.pos.x, P.pos.z, q.q.g.position.x, q.q.g.position.z))[0]; if (!w) return false; const p = w.q.g.position; w.q.dir = Math.atan2(P.pos.x - p.x, P.pos.z - p.z) + rand(-.5, .5); w.q.v = 1.35; Sound.play('squeak', p, 1); later(1, () => Sound.play('squeak', p, .8)); this.fright(8); },
    knock() { const h = hides.filter(q => q.type === 'locker' && Math.hypot(q.pos.x - P.pos.x, q.pos.z - P.pos.z) < 9 && q !== P.hidden)[0]; if (!h) return false; Sound.play('knock', h.pos, 1.1); this.fright(9); },
    phone() { if (Math.hypot(P.pos.x - 25, P.pos.z - 17) > 22) return false; Sound.play('phone', { x: 25.4, z: 17 }, 1.4); later(4.5, () => Sound.play('phone', { x: 25.4, z: 17 }, 1.4)); },
    lights() { this.blackout(rand(1.6, 3), 16); Sound.play('spark', this.lampNear(16) || P.pos, .6); this.fright(8); later(1.2, () => Sound.play('whisper', this.behind(1.5), .5)); },
    musicbox() { Sound.play('musicbox', { x: 12, z: 22 }, 1.2); }, groan() { Sound.play('groan', null, 1); Sound.play('boom', this.behind(12), .4); },
    curtains() { U.sway.value = 4; Sound.play('whisper', null, .3); },
    watcher() { return (Missions.hunting() || G.step === 2) && !N.active && this.placeWatcher(); },
    ringer() { const L = lamps.filter(l => l.room === roomAt(P.pos.x, P.pos.z) || CORR.has(l.room)); L.forEach(l => { l.glitch = 2.2; }); Sound.play('swell'); }
  },
  /** First visit to a room. */
  enter: {
    children() { Sound.play('musicbox', { x: 11, z: 22 }, 1.3); Director.fright(10); }, morgue() { Sound.play('knock', { x: 52, z: 3.6 }, 1.3); later(1.8, () => { Sound.play('slam', { x: 52, z: 3.6 }, 1); P.shake = .3; Director.fright(15); }); },
    laundry() { U.sway.value = 4; Director.ghostAt(1, 18, 36.6, 1.1); }, chapel() { Sound.play('hum', { x: 9.7, z: 36 }, 1.1); }, theatre() { Sound.play('spark', { x: 33, z: 7 }, .9); Director.blackout(1.4, 7); }, radiology() { Sound.play('whisper', null, .6); }, last() { Sound.play('musicbox', { x: 51.7, z: 38 }, .9); }
  },
  lampNear(r) { return lamps.filter(L => L.cur > .1 && L.mode !== 'moon' && L.mode !== 'candle' && Math.hypot(L.x - P.pos.x, L.z - P.pos.z) < r).sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0]; },
  blackout(t, r) { for (const L of lamps) if (L.off < 1e8 && Math.hypot(L.x - P.pos.x, L.z - P.pos.z) < r) L.off = Math.max(L.off, t * rand(.8, 1.2)); if (P.light) P.stutter = Math.min(t, 1.2); },
  /** A clear spot in the player's view, preferring long corridors. */
  spotAhead(min, max) { let best = null; for (let i = 0; i < 26; i++) { const a = P.yaw + rand(-.5, .5), d = rand(min, max), x = P.pos.x - Math.sin(a) * d, z = P.pos.z - Math.cos(a) * d; if (!roomAt(x, z) || !los(P.pos.x, P.pos.z, x, z)) continue; const k = Nav.near(x, z); if (k < 0 || !Nav.free[k]) continue; const q = { x: (k % Nav.W + .5) * Nav.C, z: (Math.floor(k / Nav.W) + .5) * Nav.C }; if (!los(P.pos.x, P.pos.z, q.x, q.z)) continue; q.d = Math.hypot(q.x - P.pos.x, q.z - P.pos.z); if (q.d > min - 1 && (!best || q.d > best.d)) best = q; } return best; },
  placeWatcher() { const q = this.spotAhead(11, 24); if (!q) return false; N.spawn(q.x, q.z, 'watch'); N.watchT = 0; N.life = 11; N.watched = false; const L = lamps.filter(l => l.mode !== 'candle').sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0]; if (L && L.off < 1e8) { L.off = 0; L.glitch = 5; L.boost = 5; } return true; },
  // --- Ghosts: brief, blurred, gone when you look properly ---
  ghostAt(kind, x, z, life = 1.6, h = 1.8) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.ghosts[kind], transparent: true, opacity: 0, depthWrite: false, color: '#5d6664' })); m.scale.set(h / 2, h, 1); m.position.set(x, h / 2 - .02, z); scene.add(m); const g = { m, life, t: 0, max: .5 }; this.ghosts.push(g); return g; },
  ghostAhead(d) { const q = this.spotAhead(d * .7, d); if (!q) return false; this.ghostAt(Math.floor(rand(3)), q.x, q.z, rand(.9, 1.7)); Sound.play('swell', null, .7); this.fright(14); },
  updateGhosts(dt) { for (const g of this.ghosts.slice()) { g.t += dt; const d = Math.hypot(g.m.position.x - P.pos.x, g.m.position.z - P.pos.z); if (g.near && d < g.near) g.life = Math.min(g.life, g.t + .12); g.m.material.opacity = g.max * smooth(0, .15, g.t) * smooth(g.life, g.life - .3, g.t) * (.75 + Math.random() * .25) * smooth(26, 10, d); if (g.rush) { const k = Math.min(1, g.t / g.life), c = camera.position; g.m.position.lerpVectors(g.from, tmpV.set(c.x, .9, c.z), k * k * .93); g.m.material.opacity = .9; } if (g.t > g.life) { scene.remove(g.m); g.m.material.dispose(); this.ghosts.splice(this.ghosts.indexOf(g), 1); g.end && g.end(); } } },
  clearGhosts() { for (const g of this.ghosts) scene.remove(g.m); this.ghosts = []; },
  /** The sudden one: something runs straight at you out of the dark. */
  rush() { const q = this.spotAhead(3, 6); if (!q) return false; this.blackout(.9, 10); G.stats.scares++; later(.55, () => { const g = this.ghostAt(pick([0, 2]), q.x, q.z, .42, 1.9); g.from = g.m.position.clone(); g.rush = true; g.m.material.color.set('#c9c4ba'); g.end = () => { P.shake = 1; UI.flash(.55); this.fright(35); buzz([90, 40, 160]); }; Sound.play('jumpscare', null, .85); }); },
  doorOpened(d) { if (G.step >= 2 && this.big < 60 && !N.active && Math.random() < .09) { this.big = rand(150, 240); const s = d.axis === 'H' ? { x: d.x, z: d.z + Math.sign(d.z - P.pos.z) * 1.1 } : { x: d.x + Math.sign(d.x - P.pos.x) * 1.1, z: d.z }; const g = this.ghostAt(2, s.x, s.z, .8, 1.95); g.max = .95; g.m.material.color.set('#aaa79c'); Sound.play('jumpscare', null, .7); P.shake = .9; this.fright(30); G.stats.scares++; buzz([80, 30, 120]); } },
  /** Face to face with the Nurse. Freezes the world until it is over. */
  scare(kind, dur, cb) { this.scareO = { t: 0, dur, cb }; G.mode = 'scare'; Sound.play('jumpscare', null, 1.15); Sound.play('hurt', null, 1); buzz([200, 60, 300]); UI.flash(.8); Input.clear(); $('locker').style.opacity = 0; nurse.root.visible = true; },
  updateScare(dt) {
    const s = this.scareO; s.t += dt; const { root, J, mats } = nurse, c = camera, k = settings.calm ? .2 : 1, j = Math.max(0, 1 - s.t / s.dur) * .05 * k; mats.u.value.set(.16, .12, .1);
    c.position.set(P.pos.x, 1.6, P.pos.z); c.rotation.set(rand(-j, j), P.yaw + rand(-j, j), rand(-j, j) * 2);
    const close = lerp(.62, .36, smooth(0, .22, s.t)) + Math.sin(s.t * 38) * .008, fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); root.rotation.set(0, Math.atan2(-fx, -fz), 0); N.lean = 0; J.chest.rotation.set(.25, 0, 0); J.neck.rotation.x = -.1; J.head.rotation.set(-.12 + rand(-.05, .05) * k, rand(-.05, .05) * k, .22 + Math.sin(s.t * 26) * .16 * k); J.hips.position.y = 1.2;
    nurse.mouth = 1; nurse.gape(.82 + Math.sin(s.t * 47) * .18); for (const q of ['L', 'R']) { J['sh' + q].rotation.x = -1.25 - .3 * smooth(0, .3, s.t); J['sh' + q].rotation.z = q === 'L' ? -.55 : .55; J['el' + q].rotation.x = -.75; }
    root.position.set(0, 0, 0); root.updateMatrixWorld(true); J.head.getWorldPosition(tmpV); root.position.set(c.position.x + fx * close - tmpV.x, c.position.y - .025 - tmpV.y, c.position.z + fz * close - tmpV.z);
    faceLight.position.set(c.position.x + Math.cos(P.yaw) * .25, c.position.y - .3, c.position.z - Math.sin(P.yaw) * .25); faceLight.intensity = (settings.calm ? .11 : (Math.random() < .2 ? .02 : .15)); faceLight.color.set('#e6ecdf');
    if (s.t >= s.dur) { this.scareO = null; faceLight.intensity = 0; G.mode = 'play'; N.poseT = 0; s.cb && s.cb(); }
  }
};
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* not supported */ } };

/* ===== 11. Missions, puzzles, saving and endings ========================== */
const STEP_MISSION = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 4, 5];
const charts = () => ['chart1', 'chart2', 'chart3'].filter(c => G.docs.has(c)).length;
const Missions = {
  hunting: () => G.step >= 5 && G.step <= 10 && !G.flags.calm,
  text() { switch (G.step) {
    case 0: return 'Get out of the ward';
    case 1: return 'Find a light. The nurses\' station is down the corridor';
    case 2: return !G.docs.has('memo') ? 'Get into the medical office. Look for the door code at the nurses\' station' : charts() < 3 ? `Search wards 301 to 303 for the patient charts (${charts()} of 3)` : 'Open the medical office: three bed numbers, in the order that they died';
    case 3: return 'Find the exit key in the medical office';
    case 4: return P.hidden ? 'Do not move. Do not breathe' : IS_TOUCH ? 'She is coming. Get to the locker or the bed and press HIDE' : 'She is coming. Get to the locker or the bed and press C to hide';
    case 5: return 'Take the key to the emergency exit in the lobby';
    case 6: return !G.docs.has('fuselog') ? 'The exit has no power. Find the electrical room' : G.inv.fuse >= 3 ? 'Bring the fuses to the electrical room' : `Find the three missing fuses (${G.inv.fuse || 0} of 3)`;
    case 7: return 'Balance the breakers in the electrical room';
    case 8: return 'The exit is in lockdown until Ward 13 is opened. Search the archive';
    case 9: return !G.flags.films ? 'Find the safe combination on the films in Radiology' : `Open the safe in the director's office (${G.run.safe.split('').join('-')})`;
    case 10: return `Enter the last ward. Code ${G.run.A} ${G.run.B}`;
    case 11: return 'Find out what happened to Bed 13';
    default: return 'RUN. Get to the lobby exit'; } },
  target() { const c = r => { const q = ROOMS[r]; return { x: (q[0] + q[2] / 2) * CELL, z: (q[1] + q[3] / 2) * CELL }; }; return [c('cN'), c('station'), G.docs.has('memo') && charts() >= 3 ? c('office') : null, c('office'), null, c('lobby'), G.docs.has('fuselog') && !(G.inv.fuse >= 3) ? null : c('electrical'), c('electrical'), c('archive'), c(G.flags.films ? 'director' : 'radiology'), c('last'), c('last'), c('lobby')][G.step]; },
  set(s) { const a = STEP_MISSION[G.step], b = STEP_MISSION[s], first = G.step !== s && a !== b; G.step = s; UI.objective(); if (first) UI.card(b); if (s !== 4 && s !== 12) this.save(); },
  /** Everything that moves the story forward arrives here. */
  on(ev, x) {
    const s = G.step;
    if (ev === 'door' && s === 0) { this.set(1); later(2, () => UI.say('It is so quiet. There is a lamp still burning at the nurses\' station.')); }
    else if (ev === 'flashlight') { if (s < 2) { this.set(2); UI.toast(IS_TOUCH ? 'Tap LIGHT to switch the flashlight on and off' : 'Press F to switch the flashlight on and off'); later(9, () => { if (!N.active && G.step === 2) Director.placeWatcher(); }); } }
    else if (ev === 'officeOpen') { if (s < 3) this.set(3); }
    else if (ev === 'key') this.encounter();
    else if (ev === 'nurseGone' && s === 4) { this.set(5); N.cool = 26; later(2, () => UI.say('She is gone. That was a nurse. That was a nurse once.', 5)); }
    else if (ev === 'exit') this.exit();
    else if (ev === 'fusebox') this.fusebox();
    else if (ev === 'doc') { if (x === 'truth1' && s === 8) this.set(G.docs.has('truth2') ? 10 : 9); else if (x === 'truth2' && s === 9) { this.set(10); N.active || (N.cool = Math.min(N.cool, 10)); } else if (x === 'truth3') this.finale(); else { UI.objective(); this.save(); } }
    else if (ev === 'wardOpen') { this.set(11); if (N.active) N.vanish(999); G.flags.calm = 1; UI.say('Every bed is made. Every bed is full.', 5); }
  },
  /** Mission 3: the key wakes her. */
  encounter() {
    this.set(4); Sound.play('boom', null, 1); Director.blackout(2.6, 60); const d = doors.dOff; if (!d.shut) shutDoor(d, true); P.fear = Math.max(P.fear, 45);
    later(1.4, () => Sound.play('hum', { x: 7.5, z: 27 }, 1.7)); later(2.6, () => UI.say('Someone is humming in the corridor.', 4)); later(7, () => Sound.play('heel', { x: 7.5, z: 24 }, 1));
    later(12, () => { if (G.step !== 4) return; N.spawn(7.25, 25.75, 'script'); N.canCatch = true; N.go(12.75, 18.25, 1.25); let ph = 0, t = 0; Sound.play('hum', N.pos, 1.3);
      N.reveal = dt => { t += dt; if (t > 9) { t = 0; if (ph === 0) Sound.play('hum', N.pos, 1.1); }
        if (ph === 0 && !N.path) { ph = 1; t = 0; Sound.play('rasp', N.pos, 1); const h = P.hidden && P.hidden.room === 'office' ? P.hidden.out : { x: 17.5, z: 18.7 }; later(1.8, () => N.active && N.go(h.x, h.z, .8)); }
        else if (ph === 1 && t > 3 && !N.path) { ph = 2; t = 0; N.reach = .5; N.lean = .35; N.gape = 1; if (P.hidden) N.yaw = Math.atan2(P.hidden.pos.x - N.pos.x, P.hidden.pos.z - N.pos.z); Sound.play('growl', N.pos, 1.1); }
        else if (ph === 2 && t > 4) { ph = 3; t = 0; N.reach = N.lean = N.gape = 0; N.go(7.25, 16, 1.3); Sound.play('hum', N.pos, 1); }
        else if (ph === 3 && (!N.path || t > 12)) { ph = 4; N.reveal = null; N.vanish(26); Missions.on('nurseGone'); } }; });
  },
  exit() {
    const s = G.step; if (s === 12) { if (G.exiting) return; G.exiting = true; Sound.play('locked', { x: 30, z: 39 }, 1); UI.say('The key. Turn. TURN.', 2); later(.9, () => { if (P.dead || G.mode !== 'play') { G.exiting = false; return; } Sound.play('slam', null, 1); Endings.start(); }); return; }
    Sound.play('locked', { x: 30, z: 39 }, 1); noiseAt(30, 39, 8);
    if (s < 5) UI.say('Chained, and locked with a key. There must be one somewhere.'); else if (s === 5) { UI.say('The key turns, but the magnetic lock is dead shut. It needs power.', 5); this.set(6); } else if (s < 8) UI.say('No power to the lock.'); else UI.say('The panel reads: LOCKDOWN. RELEASE IN WARD 13.');
  },
  fusebox() {
    if (G.power) return; if (G.flags.fused) return UI.breaker(); if (!(G.inv.fuse >= 3)) { if (!G.docs.has('fuselog')) return addDoc('fuselog'); return UI.say(`Three empty sockets. I have ${G.inv.fuse || 0} of 3 fuses.`); }
    if (G.step < 5) return UI.say('Not yet. I should find a way out before I wake this place up.'); G.inv.fuse = 0; G.flags.fused = 1; Sound.play('latch', fuseBoxPos, 1); Sound.play('spark', fuseBoxPos, .6); this.set(7); UI.breaker();
  },
  powerOn() { G.power = true; for (const id in doors) if (doors[id].lock === 'power') doors[id].lock = null; this.applyPower(); Sound.play('power', null, 1); P.shake = .5; for (const L of lamps) { L.off = rand(.4, 3.2); L.glitch = 3.6; } this.set(8); later(3.4, () => { Sound.play('scream', { x: P.pos.x - 22, z: P.pos.z - 6 }, 2); UI.say('The whole building is humming. She will have heard that.', 5); N.active || (N.cool = 9); if (N.active) N.hear(P.pos.x, P.pos.z, 99); }); },
  applyPower() { films.mesh.material.color.set(G.power ? '#c8c8c8' : '#090b0c'); },
  /** Mission 6: the final chase. */
  finale() {
    G.flags.calm = 0; G.finale = true; this.set(12); this.save(); if (!shutter.down) dropShutter(); Sound.loop('siren', .5); Sound.play('scream', { x: 52, z: 38 }, 2); P.stam = 100; P.fear = 80; for (const L of lamps) L.off = L.mode === 'candle' ? 1e9 : 0;
    UI.say('Behind the photograph is the lockdown release. You pull it.', 3); const d = doors.dLast; if (d.shut || d.lock) { d.lock = null; openDoor(d, 50, 32, true); } for (const q of ['dElE', 'dElN', 'dRaN', 'dRaW']) if (doors[q].shut) openDoor(doors[q], 0, 0);
    // The patients line the route and turn to watch.
    const row = [[52, 24.5], [51.4, 20], [52, 15.6], [46, 12.6], [42, 14.4], [36.5, 12.7], [33, 14.2], [28.7, 17], [31.3, 21], [28.7, 25], [26, 30.6], [34, 30.8]]; row.forEach(([x, z], i) => { const g = Director.ghostAt(i % 3, x, z, 400, 1.85); g.near = 2.6; g.max = .75; });
    later(2.6, () => { N.spawn(51.75, 37.6, 'script'); N.canCatch = false; N.pos.x = 47.75; N.reveal = null; const k = Nav.near(51.7, 36.4); N.pos.set((k % Nav.W + .5) * .5, 0, (Math.floor(k / Nav.W) + .5) * .5); N.yaw = Math.atan2(P.pos.x - N.pos.x, P.pos.z - N.pos.z); N.gape = 1; Sound.play('shriek', N.pos, 1.4); UI.say('"There you are, Bed 13."', 3); P.shake = .7; });
    later(5, () => { N.gape = 0; N.canCatch = true; N.state = 'off'; N.chase(); });
  },
  die() { P.dead = true; Input.clear(); Input.unlock(); Sound.quiet(); G.mode = 'over'; G.stats.deaths = (G.stats.deaths || 0) + 1; const s = store.get('save'); if (s) { s.stats.deaths = G.stats.deaths; store.set('save', s); } $('overText').textContent = pick(['She pulls the sheet up to your chin. She smooths it flat. She switches off the light.', 'Nineteen beds. Nineteen patients. All of them quiet.', 'You feel a needle, and then you feel nothing, and then you hear her humming.', 'She was only finishing her rounds.']); UI.fade(1, .1); setTimeout(() => { UI.show('over'); }, 1300); },
  save() {
    if (P.dead || G.mode === 'cine') return; const h = P.hidden ? P.hidden.out : P.pos; const ok = store.set('save', { v: 1, run: G.run, step: G.step, inv: G.inv, docs: [...G.docs], taken: [...G.taken], flags: G.flags, power: G.power, hp: Math.max(60, P.health), bat: P.bat, has: P.hasLight, on: P.light, x: h.x, z: h.z, yaw: P.yaw, locks: Object.values(doors).filter(d => !d.lock).map(d => d.id), visited: [...P.visited], stats: G.stats }); if (ok) UI.saved();
  }
};
function newRun() {
  const seed = (Math.random() * 1e9) | 0, r = rng(seed), beds = r.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 3), mins = r.shuffle([4, 11, 17, 23, 29, 36, 42]).slice(0, 3); const order = [0, 1, 2].sort((a, b) => mins[a] - mins[b]);
  const loads = r.shuffle([3, 5, 7, 8, 11, 12, 14, 17, 19]).slice(0, 6), sel = r.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 3);
  return { seed, beds, mins, officeCode: order.map(i => beds[i]).join(''), safe: [0, 0, 0].map(() => r.int(1, 9)).join(''), A: '' + r.int(11, 99), B: '' + r.int(11, 99), fuses: r.shuffle(Object.keys(FUSE_SPOTS)).slice(0, 3), loads, target: sel.reduce((a, i) => a + loads[i], 0) };
}
function fill(t) { const R = G.run; return t.replace(/\{(\w)(\d?)\}/g, (m, k, i) => k === 'b' ? R.beds[i] : k === 't' ? '2:' + String(R.mins[i]).padStart(2, '0') + ' AM' : k === 'f' ? RNAME[R.fuses[i]] : R[k] !== undefined ? R[k] : m); }
function addDoc(id) { G.docs.add(id); UI.doc(id, () => Missions.on('doc', id)); }
function take(it) {
  G.taken.add(it.id); removeItem(it); noiseAt(P.pos.x, P.pos.z, 2.5); if (it.doc) return addDoc(it.doc); Sound.play('pickup');
  if (it.kind === 'flashlight') { P.hasLight = P.light = true; Sound.play('click'); return Missions.on('flashlight'); }
  G.inv[it.kind] = (G.inv[it.kind] || 0) + 1; if (it.kind === 'key') return Missions.on('key');
  UI.toast(it.kind === 'fuse' ? `Fuse ${G.inv.fuse} of 3` : it.kind === 'battery' ? 'Spare battery' : 'First aid kit. Use it from the bag'); if (it.kind === 'fuse') { UI.objective(); Missions.save(); const r = roomAt(P.pos.x, P.pos.z); if (Math.random() < .7) later(rand(.8, 2), () => { if (r === 'morgue') { Sound.play('slam', { x: 50, z: 4 }, 1.2); P.shake = .5; } Director.blackout(2, 12); Sound.play(pick(['whisper', 'rasp', 'scream']), Director.behind(1.5), .9); Director.fright(18); }); }
}
/** Starts a new game or restores the last checkpoint. */
async function startGame(save) {
  UI.fade(1, .1); UI.show('loading'); G.mode = 'loading'; Sound.quiet(); Director.reset(); N.vanish(999); N.reveal = null; N.reach = N.lean = N.gape = 0; N.canCatch = true; P.reset();
  Object.assign(G, { timers: [], step: 0, inv: { battery: 0, medkit: 0, fuse: 0, key: 0 }, docs: new Set(), taken: new Set(), flags: {}, power: false, finale: false, exiting: false, stats: { time: 0, chases: 0, caught: 0, hides: 0, scares: 0, deaths: 0 } });
  if (save) { Object.assign(G, { run: save.run, inv: save.inv, docs: new Set(save.docs), taken: new Set(save.taken), flags: save.flags, power: save.power, stats: save.stats }); } else G.run = newRun();
  await buildWorld(UI.progress); buildPatrol(); Ext.hide();
  P.pos.set(ROOMS.w301[0] * CELL + 2.6, 0, ROOMS.w301[1] * CELL + 1.8);
  if (save) { G.step = save.step; Object.assign(P, { health: save.hp, bat: save.bat, hasLight: save.has, light: save.has && save.on, yaw: save.yaw }); P.visited = new Set(save.visited); P.pos.set(save.x, 0, save.z); collide(P.pos, .28); for (const id of save.locks) if (doors[id] && doors[id].lock) doors[id].lock = null; N.cool = 22; }
  else { P.yaw = -Math.PI / 2; P.wake = 4.4; P.bedX = ROOMS.w301[0] * CELL + .75; P.bedZ = ROOMS.w301[1] * CELL + 1.7; }
  Missions.applyPower(); updateLamps(.016, true); UI.show(null); UI.objective(); G.mode = 'play'; UI.fade(0, save ? 1.2 : 3); Sound.loop('drone', .55, 2); Input.lock();
  if (save) { UI.toast('Checkpoint loaded'); if (G.step === 12) { G.step = 11; Missions.finale(); } }
  else { later(.8, () => UI.card(0)); later(5, () => UI.say('This is a hospital. I do not remember coming here.', 5)); later(11, () => UI.toast(IS_TOUCH ? 'Left thumb to walk. Drag on the right side to look.' : 'WASD to walk, mouse to look, Shift to run, E to interact')); }
}

/* --- Endings --- */
/** The world outside: fog, a road that goes nowhere, and the building behind you. */
const Ext = {
  g: null, win: [],
  build() {
    if (this.g) return; const g = this.g = new THREE.Group(); g.position.set(500, 0, 0); const gm = new THREE.MeshStandardMaterial({ map: TEX.floor.map, color: '#454f52', roughness: 1 }), G2 = new THREE.PlaneGeometry(160, 160); G2.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 30; }); const gr = new THREE.Mesh(G2, gm); gr.rotation.x = -Math.PI / 2; g.add(gr);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(46, 15, 1), new THREE.MeshStandardMaterial({ map: TEX.wall.map, color: '#59615f', roughness: 1 })); wall.geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? 4 : 12); }); wall.position.set(0, 7.5, -9); g.add(wall); this.win = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 13; i++) { if (j === 0 && i === 6) continue; const m = new THREE.Mesh(planeG, new THREE.MeshBasicMaterial({ color: '#d9a95e' })); m.scale.set(1.3, 1.9, 1); m.position.set((i - 6) * 3.3, 2.4 + j * 3.4, -8.48); g.add(m); for (const [w, h] of [[1.3, .07], [.07, 1.9]]) { const b = new THREE.Mesh(planeG, new THREE.MeshBasicMaterial({ color: '#0a0a0a' })); b.scale.set(w, h, 1); b.position.copy(m.position); b.position.z += .02; g.add(b); } this.win.push(m); }
    const door = new THREE.Mesh(planeG, new THREE.MeshBasicMaterial({ color: '#160504' })); door.scale.set(2.6, 2.6, 1); door.position.set(0, 1.3, -8.47); g.add(door);
    for (let i = 0; i < 46; i++) { const h = rand(6, 13), a = rand(-1.5, 1.5) + Math.PI / 2, d = rand(22, 48), t = new THREE.Mesh(new THREE.CylinderGeometry(.04, rand(.16, .3), h, 5), new THREE.MeshBasicMaterial({ color: '#07090a' })); t.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d - 2); t.rotation.z = rand(-.08, .08); g.add(t); for (let k = 0; k < 5; k++) { const L = rand(1.2, 3), b = new THREE.Mesh(new THREE.CylinderGeometry(.01, .05, L, 4), t.material); b.position.set(t.position.x, h * rand(.45, .95), t.position.z); b.rotation.set(rand(-1.2, 1.2), 0, rand(-1.2, 1.2)); b.translateY(L / 2); g.add(b); } }
    this.fig = new THREE.Mesh(planeG, new THREE.MeshBasicMaterial({ map: TEX.ghosts[2], transparent: true, color: '#000' })); this.fig.scale.set(1.05, 2.1, 1); this.fig.position.set(9.9, 9.1, -8.44); g.add(this.fig); const h = new THREE.HemisphereLight('#7f98a6', '#1a2022', 1.1); g.add(h); scene.add(g);
  },
  show() { this.build(); this.g.visible = true; world.visible = false; scene.fog.color.set('#2b3438'); scene.background.set('#2b3438'); scene.fog.density = .02; this.win.forEach(w => { w.visible = true; w.material.color.set('#d9a95e'); }); },
  hide() { if (this.g) this.g.visible = false; if (world) world.visible = true; scene.fog.color.set('#040505'); scene.background.set('#020202'); scene.fog.density = .062; }
};
const Endings = {
  t: 0, on: null,
  start() { G.mode = 'cine'; store.del('save'); Input.clear(); N.vanish(1e9); Director.clearGhosts(); Sound.quiet(); P.light = false; this.good = NOTE_IDS.every(n => G.docs.has(n)); this.t = 0; this.k = 0; UI.fade(1, .15, '#dfe6e4'); $('hud').classList.add('cine'); this.on = this.outside; later(.7, () => { Ext.show(); UI.fade(0, 2.4); Sound.loop('drone', .2, 2); }); },
  once(i, t, fn) { if (this.t > t && this.k === i) { this.k++; fn(); } },
  outside(t) { // walk out, stop, look back
    const c = camera, w = Math.min(t, 6.5), turn = smooth(7.2, 9.6, t); c.position.set(500 + Math.sin(t * 2.4) * .03 * (t < 6.5 ? 1 : 0), 1.62 + Math.abs(Math.sin(t * 2.4)) * -.05 * (t < 6.5 ? 1 : 0), -6 + w * 2); c.rotation.set(lerp(0, .27, smooth(9, 11.5, t)), Math.PI + turn * Math.PI, 0);
    if (t > 11 && t < 16) { const n = Math.floor((t - 11) / 5 * Ext.win.length); Ext.win.forEach((m, i) => { const far = (i * 37) % Ext.win.length; if (far < n && !(Math.abs(m.position.x - 9.9) < .1 && Math.abs(m.position.y - 9.2) < .1)) m.material.color.set('#0b0d0e'); }); }
    this.once(0, 1.6, () => UI.say('Air. Cold air. Grass.', 3)); this.once(1, 5, () => UI.say('Ninety-eight. Ninety-nine.', 3)); this.once(2, 9.8, () => UI.say('Every window is lit.', 2.5)); this.once(3, 14, () => { UI.say('One window stays on. She is standing in it.', 4); Sound.play('hum', null, .8); });
    this.once(4, 18.5, () => { if (this.good) { UI.say('She lifts one hand. She is waving goodbye.', 5); Sound.play('musicbox', null, .8); } else { UI.say('She lifts one hand. She is not waving. She is counting.', 4); } });
    this.once(5, this.good ? 25 : 22.5, () => { UI.fade(1, this.good ? 3 : .05, this.good ? '#dfe6e4' : '#000'); Sound.quiet(); if (this.good) later(4, () => this.finish()); else { Sound.play('boom', null, 1); later(2.6, () => { this.on = this.bed; this.t = 0; this.k = 0; Ext.hide(); P.yaw = 0; Director.blackout(0, 1); G.finale = false; UI.fade(0, 1.6); UI.say('3:00 AM', 3); }); } });
  },
  bed(t) { // the terrible part
    const R = ROOMS.last, c = camera, x = R[0] * CELL + 4.5, z = R[1] * CELL + 7.9; c.position.set(x, .95, z + .45); c.rotation.set(lerp(1.05, .32, smooth(2.5, 5, t)), Math.sin(t * .4) * .06, 0); for (const L of lamps) if (L.room === 'last') L.off = 0;
    this.once(0, 1.4, () => Sound.play('hum', null, 1)); this.once(1, 3.4, () => { N.spawn(x, z - 1.7, 'cine'); N.yaw = 0; N.dist = 2; UI.say('"One hundred."', 3); Sound.play('rasp', null, 1); });
    if (t > 3.4 && t < 8) { N.t += .016; N.lean = lerp(0, .75, smooth(4.5, 7.4, t)); N.reach = smooth(5, 7.6, t) * .6; N.gape = smooth(6.4, 7.8, t); N.animate(.016, 0); nurse.mats.u.value.set(.11, .08, .055); } this.once(2, 6, () => UI.say('"Lights out, Bed 13."', 2.4));
    this.once(3, 8, () => { this.on = null; P.pos.set(x, 0, z + .3); P.yaw = 0; Director.scare('nurse', 1.5, () => { G.mode = 'cine'; N.vanish(1e9); N.lean = N.reach = N.gape = 0; UI.fade(1, .03, '#000'); later(2.4, () => this.finish()); }); });
  },
  finish() { G.mode = 'win'; this.on = null; Input.unlock(); $('hud').classList.remove('cine'); $('winTitle').textContent = this.good ? 'You can rest now' : 'You escaped'; $('winText').textContent = this.good ? 'You read every page that she left behind. You remembered her name. Ruth Calloway checked the last bed, found it empty, and finally slept.' : 'They found you on the hospital road at sunrise, counting. The doctors say that you are safe. They have given you a bed by the window. The night sister here is very tall.'; const s = G.stats, m = Math.floor(s.time / 60), notes = NOTE_IDS.filter(n => G.docs.has(n)).length; $('winStats').innerHTML = [['Time', `${m} min ${Math.floor(s.time % 60)} s`], ['Times caught', s.caught], ['Times hidden', s.hides], ['Stories found', `${notes} of ${NOTE_IDS.length}${this.good ? '' : '. Find them all to change the ending'}`]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(''); UI.show('win'); UI.fade(0, 1); Sound.play('musicbox', null, .7); },
  update(dt) { this.t += dt; if (this.on) this.on(this.t); }
};

/* ===== 12. Input ========================================================== */
const Input = {
  mx: 0, mz: 0, run: false, keys: {}, stick: null, look: null, locked: false,
  clear() { this.keys = {}; this.mx = this.mz = 0; this.run = false; this.endStick(); this.look = null; },
  endStick() { this.stick = null; $('knob').style.transform = ''; if (IS_TOUCH) this.mx = this.mz = 0; },
  /** Mouse capture can be refused inside embedded pages; dragging then works instead. */
  lock() { if (IS_TOUCH || this.locked) return; try { const p = view.requestPointerLock(); if (p && p.catch) p.catch(() => this.dragHint()); } catch (e) { this.dragHint(); } },
  dragHint() { if (!this.hinted) { this.hinted = true; later(2, () => { if (!this.locked) UI.toast('Click the game to capture the mouse, or hold and drag to look'); }); } },
  unlock() { this.locked = false; if (document.pointerLockElement) document.exitPointerLock(); },
  turn(dx, dy, k) { if (G.mode !== 'play' || P.wake > 0) return; const s = settings.sens / 100 * k; P.yaw -= dx * s; P.pitch = clamp(P.pitch - dy * s, -1.35, 1.35); },
  axis() { const k = this.keys; if (this.stick) return; this.mx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0); this.mz = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0); this.run = !!(k.ShiftLeft || k.ShiftRight); },
  init() {
    addEventListener('keydown', e => {
      if (UI.key(e)) { e.preventDefault(); return; } if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && G.mode === 'play') e.preventDefault(); if (e.repeat || G.mode !== 'play') return; this.keys[e.code] = true; this.axis();
      if (e.code === 'KeyE') this.use(); else if (e.code === 'KeyF') P.toggleLight(); else if (e.code === 'KeyC') P.toggleHide(); else if (e.code === 'KeyR') P.reload(); else if (e.code === 'Tab' || e.code === 'KeyI') UI.inventory(); else if (e.code === 'KeyM') UI.inventory('map'); else if (e.code === 'Escape' || e.code === 'KeyP') UI.pause();
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; if (G.mode === 'play') this.axis(); });
    addEventListener('blur', () => { this.keys = {}; this.axis(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') UI.pause(); });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === view; if (was && !this.locked && G.mode === 'play') UI.pause(); });
    document.addEventListener('mousemove', e => { if (this.locked) this.turn(e.movementX, e.movementY, .0021); });
    // Touch and drag: left third is the joystick, everything else looks around.
    const down = e => { if (G.mode !== 'play') return; if (e.pointerType === 'mouse') { if (this.locked) { if (e.button === 0) this.use(); return; } this.lock(); this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; } e.preventDefault();
      if (!this.stick && e.clientX < innerWidth * .42 && e.clientY > innerHeight * .3) { const r = $('stick').getBoundingClientRect(); this.stick = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; if (Math.hypot(e.clientX - this.stick.x, e.clientY - this.stick.y) > r.width * .8) { this.stick.x = e.clientX; this.stick.y = e.clientY; } this.moveStick(e); }
      else if (!this.look) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; };
    view.addEventListener('pointerdown', down);
    addEventListener('pointermove', e => { if (this.stick && e.pointerId === this.stick.id) this.moveStick(e); else if (this.look && e.pointerId === this.look.id && !this.locked) { this.turn(e.clientX - this.look.x, e.clientY - this.look.y, e.pointerType === 'mouse' ? .004 : .0062); this.look.x = e.clientX; this.look.y = e.clientY; } }, { passive: false });
    const up = e => { if (this.stick && e.pointerId === this.stick.id) this.endStick(); if (this.look && e.pointerId === this.look.id) this.look = null; }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
    // Buttons react on touch-down and can also be dragged to look around.
    const tap = (id, fn) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (G.mode !== 'play') return; if (!this.look) { this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; } buzz(12); fn(); }); b.addEventListener('click', e => { if (e.detail === 0 && G.mode === 'play') fn(); }); };
    tap('tUse', () => this.use()); tap('tLight', () => P.toggleLight()); tap('tHide', () => P.toggleHide()); tap('tRun', () => { P.runLatch = !P.runLatch && !P.tired; }); tap('tPause', () => UI.pause()); tap('tBag', () => UI.inventory()); tap('pUse', () => this.use()); tap('pHide', () => P.toggleHide()); tap('battery', () => P.reload());
    for (const ev of ['touchmove', 'gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) document.addEventListener(ev, e => { if (ev !== 'touchmove' || !e.target.closest || !e.target.closest('.screen')) { if (e.cancelable) e.preventDefault(); } }, { passive: false });
  },
  moveStick(e) { const s = this.stick; let dx = (e.clientX - s.x) / s.r, dy = (e.clientY - s.y) / s.r; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } $('knob').style.transform = `translate(${dx * s.r * .7}px,${dy * s.r * .7}px)`; const q = l < .16 ? 0 : 1; this.mx = dx * q; this.mz = dy * q; },
  use() { if (G.mode !== 'play' || P.wake > 0) return; if (P.hidden) return P.unhide(); const t = this.target; if (t && t.label()) t.act(); },
  /** Picks the thing that the player is looking at. */
  scan() {
    let best = null, bs = -1; if (!P.hidden && !(P.wake > 0)) { const c = camera.position, cp = Math.cos(P.pitch), fx = -Math.sin(P.yaw) * cp, fy = Math.sin(P.pitch), fz = -Math.cos(P.yaw) * cp; for (const o of interact) { const dx = o.pos.x - c.x, dy = o.pos.y - c.y, dz = o.pos.z - c.z, h = Math.hypot(dx, dz); if (h > o.r) continue; const d = Math.hypot(dx, dy, dz) || 1, dot = (dx * fx + dy * fy + dz * fz) / d, flat = h > .1 ? (dx * -Math.sin(P.yaw) + dz * -Math.cos(P.yaw)) / h : 1; const sc = Math.max(dot, flat - .12) - h * .06 + (o.item ? .08 : 0); if (sc < .66 || sc < bs || !o.label() || !los(P.pos.x, P.pos.z, o.pos.x, o.pos.z)) continue; bs = sc; best = o; } }
    this.target = best; const h = P.hidden ? null : P.hideCandidate(), K = (k, t) => IS_TOUCH ? `Tap to ${t.charAt(0).toLowerCase() + t.slice(1)}` : `<kbd>${k}</kbd>${t}`; UI.prompt('pUse', P.hidden ? K('E', 'Get out') : best ? K('E', best.label()) : ''); UI.prompt('pHide', h ? K('C', 'Hide ' + h.label) : '');
    if (IS_TOUCH) { $('tUse').classList.toggle('hot', !!best || !!P.hidden); $('tHide').classList.toggle('hot', !!h); $('tRun').classList.toggle('on', P.runLatch); $('tLight').classList.toggle('on', P.light); } $('cross').classList.toggle('on', !!best);
  }
};

/**
 * Full screen. Esc leaves full screen as well as pausing, so the choice is remembered:
 * leaving in the middle of play pauses the game, and Resume fills the screen again.
 */
const Full = {
  root: document.documentElement, want: false, auto: true, out: false, left: -1e4, hint: 0, o: {},
  get on() { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
  get can() { return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) && (this.root.requestFullscreen || this.root.webkitRequestFullscreen)); },
  /** iPhones have no full screen for pages, but a game opened from the Home Screen has no browser bars. */
  get shown() { return this.can || (/iPhone|iPod/.test(navigator.userAgent) && !navigator.standalone); },
  get label() { return this.hint ? 'Tap Share, then Add to Home Screen' : this.on ? 'Exit full screen' : this.want ? 'Stay out of full screen' : 'Full screen'; },
  /** Options: playing() and pause() for the game, touch() for phones, landscape to turn the screen, keys to capture. */
  init(o) {
    this.o = o; const changed = () => this.changed();
    for (const t of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(t, changed);
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) this.left = performance.now(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && o.playing()) this.left = performance.now(); }, true); this.refresh();
  },
  enter() {
    const was = this.want, no = () => { this.want = was; this.refresh(); }; this.want = true;
    try {
      const p = (this.root.requestFullscreen || this.root.webkitRequestFullscreen).call(this.root, { navigationUI: 'hide' });
      if (p && p.then) p.then(() => { const s = screen.orientation, k = navigator.keyboard; if (this.o.landscape && this.o.touch() && s && s.lock) s.lock('landscape').catch(() => { }); if (this.o.keys && k && k.lock) k.lock(this.o.keys).catch(() => { }); }).catch(no);
    } catch (e) { no(); /* the browser said no, play in the page */ }
  },
  toggle() {
    if (!this.can) { clearTimeout(this.hint); this.hint = setTimeout(() => { this.hint = 0; this.refresh(); }, 7000); }
    else if (this.on) { this.want = false; this.out = true; (document.exitFullscreen || document.webkitExitFullscreen).call(document); }
    else if (this.want) this.want = false; else { this.enter(); return; }
    this.refresh();
  },
  /** Call when play starts or resumes. Phones go full screen the first time without being asked. */
  resume() { if (this.can && !this.on && (this.want || (this.auto && this.o.touch()))) this.enter(); },
  changed() {
    this.auto = false; if (this.on) this.want = true;
    else if (!this.out) { if (this.o.playing()) { this.left = performance.now(); this.o.pause(); } else if (!document.pointerLockElement && performance.now() - this.left > 3000) this.want = false; }
    this.out = false; this.refresh();
  },
  refresh() { for (const b of document.querySelectorAll('[data-full]')) { b.style.display = this.shown ? '' : 'none'; b.textContent = this.label; } }
};

/* ===== 13. Interface ====================================================== */
const UI = {
  screens: ['loading', 'menu', 'pause', 'settings', 'credits', 'doc', 'keypad', 'breaker', 'inv', 'over', 'win'], cur: 'loading', cache: {},
  show(id) { for (const s of this.screens) $(s).hidden = s !== id; this.cur = id; $('hud').hidden = id !== null; $('touch').hidden = !(IS_TOUCH && id === null); if (id) { const f = $(id).querySelector('nav button:not([hidden])'); if (f && !IS_TOUCH) f.focus({ preventScroll: true }); $(id).scrollTop = 0; } },
  progress(v) { $('loadBar').style.width = v * 100 + '%'; return new Promise(r => setTimeout(r, 0)); },
  fade(o, t, col = '#000') { const f = $('fade'); f.style.transition = `opacity ${t}s`; f.style.background = col; f.style.opacity = o; },
  flash(v) { this.flashV = settings.calm ? v * .2 : v; },
  timed(id, t, d) { const e = $(id); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), d * 1000); },
  toast(t, d = 3.6) { this.timed('toast', t, d); }, say(t, d = 4.2) { this.timed('subtitle', t, d); },
  card(i) { const c = $('card'); c.children[0].textContent = 'Mission ' + (i + 1); c.children[1].textContent = MISSIONS[i]; c.classList.add('on'); clearTimeout(c._t); c._t = setTimeout(() => c.classList.remove('on'), 2800); Sound.play('boom', null, .5); },
  objective() { const t = Missions.text(), e = $('objText'); $('objMission').textContent = 'Mission ' + (STEP_MISSION[G.step] + 1); if (e.textContent !== t) { e.textContent = t; const o = $('objective'); o.classList.remove('new'); void o.offsetWidth; o.classList.add('new'); } },
  saved() { /* the objective animation doubles as the save cue */ },
  prompt(id, h) { if (this.cache[id] === h) return; this.cache[id] = h; const e = $(id); e.hidden = !h; e.innerHTML = h; },
  /** Freezes the game behind a full-screen panel. */
  modal(id) { G.mode = 'modal'; Input.clear(); this.show(id); Input.unlock(); },
  close() { this.show(null); G.mode = 'play'; Input.lock(); },
  doc(id, done) { const d = DOCS[id]; $('docTitle').textContent = d.t; $('docBody').innerHTML = d.b.map(p => `<p>${fill(p)}</p>`).join(''); this.docDone = done; this.docFrom = this.cur === 'inv'; Sound.play('paper'); this.modal('doc'); },
  docClose() { const f = this.docDone; this.docDone = null; Sound.play('paper', null, .6); if (this.docFrom) return this.inventory('papers'); this.close(); f && f(); },
  keypad(o) { this.kp = o; this.kpV = ''; $('kpHint').textContent = o.hint; this.kpDraw(); this.modal('keypad'); },
  kpDraw(t) { const n = this.kp.code.length; $('kpOut').textContent = t || (this.kpV + '____').slice(0, n); },
  kpPress(k) { if (this.kpWait) return; Sound.play('beep'); if (k === 'del') this.kpV = this.kpV.slice(0, -1); else if (this.kpV.length < this.kp.code.length) this.kpV += k; this.kpDraw(); if (this.kpV.length === this.kp.code.length) { const ok = this.kpV === this.kp.code; this.kpWait = true; $('kpOut').className = ok ? '' : 'bad'; setTimeout(() => { Sound.play(ok ? 'good' : 'bad'); if (!ok) $('kpOut').textContent = 'WRONG'.slice(0, 5); setTimeout(() => { this.kpWait = false; $('kpOut').className = ''; this.kpV = ''; if (G.mode !== 'modal' || this.cur !== 'keypad') return; if (ok) { this.close(); this.kp.ok(); } else { this.kpDraw(); this.kpBad = true; } }, 650); }, 180); } },
  breaker() { this.brOn = G.run.loads.map(() => false); $('brTarget').textContent = G.run.target; this.brDraw(); this.modal('breaker'); },
  brDraw() { $('brRow').innerHTML = G.run.loads.map((l, i) => `<button type="button" data-i="${i}" class="${this.brOn[i] ? 'on' : ''}" aria-pressed="${this.brOn[i]}">${l}<small>kW</small></button>`).join(''); $('brLoad').textContent = this.brSum(); },
  brSum() { return G.run.loads.reduce((a, l, i) => a + (this.brOn[i] ? l : 0), 0); },
  brMain() { if (this.brSum() === G.run.target) { this.close(); Missions.powerOn(); } else { Sound.play('spark', null, 1); this.flash(.5); this.brOn = this.brOn.map(() => false); this.brDraw(); this.close(); P.shake = .6; this.toast('It tripped. That was loud.'); noiseAt(P.pos.x, P.pos.z, 26); if (!N.active) N.cool = Math.min(N.cool, 7); } },
  inventory(tab = 'items') {
    if (G.mode !== 'modal') this.modal('inv'); else this.show('inv'); document.querySelectorAll('.tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab)); $('tabItems').hidden = tab !== 'items'; $('tabPapers').hidden = tab !== 'papers'; $('tabMap').hidden = tab !== 'map'; const v = G.inv, it = [];
    if (P.hasLight) it.push(['Flashlight', `${Math.ceil(P.bat)}% charge`]); if (v.battery) it.push([`Spare batteries: ${v.battery}`, 'Fresh power for the flashlight', 'bat', 'Insert one']); if (v.medkit) it.push([`First aid kits: ${v.medkit}`, `Health ${Math.round(P.health)}%`, 'med', 'Use one']); if (v.key) it.push(['Exit key', 'A red tag: LOBBY, EMERGENCY EXIT']); if (v.fuse) it.push([`Fuses: ${v.fuse} of 3`, 'Ceramic, heavy, still warm']); if (!it.length) it.push(['Nothing', 'Only a paper gown and a wristband. The name on it has been scratched out.']);
    $('tabItems').innerHTML = it.map(([a, b, k, l]) => `<div class="it"><b>${a}</b><span>${b}</span>${k ? `<button type="button" data-use="${k}">${l}</button>` : ''}</div>`).join(''); $('tabPapers').innerHTML = [...G.docs].map(d => `<button type="button" data-doc="${d}">${DOCS[d].t}</button>`).join('') || '<span>You have not found any papers yet.</span>'; if (tab === 'map') this.map();
  },
  /** Floor plan: visited rooms are drawn solid, places named in papers are marked. */
  map() {
    const c = $('mapCv'), x = c.getContext('2d'), S = 36, ox = 24 - 4 * S, oz = 14 - 2 * S; x.fillStyle = '#12100e'; x.fillRect(0, 0, c.width, c.height); const hot = new Set(); if (G.docs.has('fuselog') && !G.power) G.run.fuses.forEach(f => { if (!G.flags.fused && ![...G.taken].some(t => t.startsWith('fuse@') && roomAt(...t.slice(5).split(',').map(Number)) === f)) hot.add(f); });
    for (const id in ROOMS) { const [a, b, w, h] = ROOMS[id], v = P.visited.has(id), k = CORR.has(id); x.fillStyle = k ? '#3a3430' : v ? '#59504a' : '#221e1b'; x.fillRect(ox + a * S, oz + b * S, w * S, h * S); if (!k) { x.strokeStyle = '#0b0908'; x.lineWidth = 4; x.strokeRect(ox + a * S, oz + b * S, w * S, h * S); } }
    x.textAlign = 'center'; for (const id in RNAME) { const [a, b, w, h] = ROOMS[id], cx = ox + (a + w / 2) * S, cy = oz + (b + h / 2) * S; x.fillStyle = hot.has(id) ? '#ff5a48' : '#d9d3c3'; x.font = '500 28px "Barlow Condensed", Arial'; const L = RNAME[id].split(' '); const lines = L.length > 1 && x.measureText(RNAME[id]).width > w * S - 12 ? [L.slice(0, -1).join(' '), L[L.length - 1]] : [RNAME[id]]; lines.forEach((t, i) => x.fillText(t, cx, cy + 8 + (i - (lines.length - 1) / 2) * 29)); if (hot.has(id)) x.fillText('fuse', cx, cy + 36 + lines.length * 8); }
    for (const [id, a, dx, dz] of DOORS) { const d = doors[id]; x.fillStyle = d.lock ? '#d8261c' : '#c9bd9d'; a === 'H' ? x.fillRect(ox + (dx + .2) * S, oz + dz * S - 3, S * .6, 6) : x.fillRect(ox + dx * S - 3, oz + (dz + .2) * S, 6, S * .6); }
    const t = Missions.target(); if (t) { const px = ox + t.x / CELL * S, py = oz + t.z / CELL * S; x.strokeStyle = '#ff5a48'; x.lineWidth = 4; x.beginPath(); x.arc(px, py, 38, 0, TAU); x.stroke(); }
    const q = P.hidden ? P.hidden.out : P.pos; x.save(); x.translate(ox + q.x / CELL * S, oz + q.z / CELL * S); x.rotate(-P.yaw); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, -15); x.lineTo(10, 11); x.lineTo(0, 5); x.lineTo(-10, 11); x.fill(); x.restore(); x.fillStyle = '#9a9588'; x.textAlign = 'left'; x.font = '500 24px "Barlow Condensed", Arial'; x.fillText('White arrow: you.  Red circle: objective.  Red door: locked.', ox + 4 * S, oz + 26.9 * S);
  },
  pause() { if (G.mode !== 'play') return; G.mode = 'pause'; Input.clear(); $('pauseObj').textContent = Missions.text(); $('bReload').hidden = !store.get('save'); this.show('pause'); Input.unlock(); setTimeout(() => { if (G.mode === 'pause') Sound.suspend(true); }, 60); },
  resume() { Sound.suspend(false); this.close(); Full.resume(); },
  menu() { G.mode = 'menu'; Sound.suspend(false); Sound.quiet(); Sound.loop('drone', .5, 1); $('bContinue').hidden = !store.get('save'); this.show('menu'); this.fade(0, 1); Input.unlock(); Director.clearGhosts(); Ext.hide(); G.finale = false; N.vanish(1e9); },
  settings(back) { this.back = back; $('sVol').value = settings.vol; $('sMus').value = settings.mus; $('sSens').value = settings.sens; $('sBri').value = settings.bri; $('sQual').value = settings.qual; $('sMute').checked = settings.mute; $('sFlash').checked = settings.calm; this.show('settings'); },
  /** Keyboard handling while a panel is open. Returns true when the key was used. */
  key(e) { if (e.repeat) return false; const c = this.cur, k = e.key; if (c === 'keypad') { if (/^\d$/.test(k)) { this.kpPress(k); return true; } if (k === 'Backspace') { this.kpPress('del'); return true; } } if (c === 'breaker' && /^[1-6]$/.test(k)) { this.brOn[k - 1] = !this.brOn[k - 1]; this.brDraw(); return true; }
    if (c === 'doc' && (k === 'Escape' || k === 'e' || k === 'E')) { this.docClose(); return true; } if (k === 'Escape' || (c === 'inv' && (k === 'Tab' || k === 'i' || k === 'm'))) { if (['keypad', 'breaker', 'inv'].includes(c)) { this.close(); return true; } if (c === 'pause') { this.resume(); return true; } if (c === 'settings') { this.show(this.back); return true; } if (c === 'credits') { this.show('menu'); return true; } } return false; },
  init() {
    const on = (id, f) => $(id).addEventListener('click', () => { Sound.init(); Sound.play('click', null, .7); f(); }); const go = s => { this.fullscreen(); startGame(s); };
    on('bStart', () => go(null)); on('bContinue', () => go(store.get('save'))); on('bSettings', () => this.settings('menu')); on('bPSettings', () => { Sound.suspend(false); this.settings('pause'); }); on('bSetBack', () => this.show(this.back)); on('bCredits', () => this.show('credits')); on('bCredBack', () => this.show('menu')); on('bResume', () => this.resume()); on('bReload', () => { Sound.suspend(false); go(store.get('save')); }); on('bQuit', () => this.menu()); on('bFull', () => Full.toggle()); on('bPFull', () => Full.toggle()); on('bDoc', () => this.docClose()); on('bKpBack', () => this.close()); on('bBrBack', () => this.close()); on('bBrMain', () => this.brMain()); on('bInvBack', () => this.close()); on('bRetry', () => go(store.get('save'))); on('bOverQuit', () => this.menu()); on('bAgain', () => go(null)); on('bWinQuit', () => this.menu());
    $('kpKeys').innerHTML = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0'].map(k => `<button type="button" data-k="${k}">${k === 'del' ? 'Clear' : k}</button>`).join(''); $('kpKeys').addEventListener('click', e => { const k = e.target.dataset.k; if (k) this.kpPress(k); }); $('brRow').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i; this.brOn[i] = !this.brOn[i]; Sound.play('latch'); this.brDraw(); });
    $('inv').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab) { Sound.play('paper', null, .5); this.inventory(b.dataset.tab); } else if (b.dataset.doc) this.doc(b.dataset.doc); else if (b.dataset.use) { b.dataset.use === 'bat' ? P.reload() : P.heal(); this.inventory(); } });
    const bind = (id, k, f) => $(id).addEventListener('input', e => { settings[k] = f(e.target); store.set('settings', settings); Sound.levels(); Render.quality(); }); for (const [i, k] of [['sVol', 'vol'], ['sMus', 'mus'], ['sSens', 'sens'], ['sBri', 'bri']]) bind(i, k, t => +t.value); bind('sQual', 'qual', t => t.value); bind('sMute', 'mute', t => t.checked); bind('sFlash', 'calm', t => t.checked);
    if (IS_TOUCH) document.body.classList.add('touch');
    Full.init({ playing: () => G.mode === 'play', pause: () => this.pause(), touch: () => IS_TOUCH, landscape: true });
  },
  /** Fills the screen when play starts, and reminds phones to turn sideways. */
  fullscreen() { Full.resume(); if (IS_TOUCH && innerHeight > innerWidth) setTimeout(() => this.toast('Turn your phone sideways for the best view'), 2500); },
  /** Heart monitor, meters and battery. */
  hud(dt) {
    const c = $('ecg'), x = c.getContext('2d'), v = P.fear / 100; this.ex = (this.ex || 0) + dt * 95; if (P.pulse) { this.beatAt = this.ex; P.pulse = 0; } if (this.ex >= 220) { this.ex -= 220; this.beatAt -= 220; this.py = null; } const q = (this.ex - (this.beatAt ?? -99)) / 5.2, y = 32 - (q > 0 && q < 1 ? Math.sin(q * Math.PI) * 6 : q < 2 && q >= 1 ? -Math.sin((q - 1) * Math.PI) * 7 : q >= 2 && q < 3 ? Math.sin((q - 2) * Math.PI) * 27 : q >= 3 && q < 4 ? -Math.sin((q - 3) * Math.PI) * 14 : q >= 5 && q < 7 ? Math.sin((q - 5) * Math.PI / 2) * 6 : 0) * (.6 + v * .4); x.clearRect(this.ex, 0, 26, 56); if (this.py != null) { x.strokeStyle = `rgb(${lerp(150, 255, v)},${lerp(205, 50, v)},${lerp(165, 36, v)})`; x.lineWidth = 2.4; x.beginPath(); x.moveTo(this.px, this.py); x.lineTo(this.ex, y); x.stroke(); } this.px = this.ex; this.py = y;
    const set = (k, val, f) => { if (this.cache[k] !== val) { this.cache[k] = val; f(val); } }; set('hp', Math.round(P.health), h => { $('mHealth').style.transform = `scaleX(${h / 100})`; }); set('st', Math.round(P.stam / 2) / 50, s => { $('mStam').style.transform = `scaleX(${s})`; }); set('bt', P.hasLight ? Math.ceil(P.bat / 20) : -1, n => { $('battery').style.visibility = n < 0 ? 'hidden' : ''; [...$('batCells').children].forEach((e, i) => e.classList.toggle('on', i < n)); $('battery').classList.toggle('low', n >= 0 && n <= 1); }); set('sp', G.inv.battery | 0, n => { $('batSpare').textContent = n + ' spare'; }); $('hurt').style.opacity = clamp((100 - P.health) / 100 * 1.1 + smooth(.7, 1, v) * .25 * (.7 + .3 * Math.sin(G.time * 6)));
    if (G.step === 4) this.objective();
  }
};

/* ===== 14. Rendering and main loop ======================================== */
const view = $('view'); let renderer, scene, camera, flash, flashTarget, faceLight, hemi, torch, motes;
const Render = {
  scale: 1, level: 'high', ms: 16, frames: 0,
  init() {
    renderer = new THREE.WebGLRenderer({ canvas: view, antialias: false, powerPreference: 'high-performance', stencil: false }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
    scene = new THREE.Scene(); scene.background = new THREE.Color('#020202'); scene.fog = new THREE.FogExp2('#040505', .062); camera = new THREE.PerspectiveCamera(72, 1, .05, 90); camera.rotation.order = 'YXZ'; scene.add(camera);
    hemi = new THREE.HemisphereLight('#6f8190', '#2a221c', .055); scene.add(hemi);
    flash = new THREE.SpotLight('#fff1d6', 0, 30, .56, .5, .95); flash.map = TEX.beam; flash.castShadow = true; flash.shadow.camera.near = .25; flash.shadow.camera.far = 18; flash.shadow.bias = -.004; flash.shadow.normalBias = .02; flashTarget = new THREE.Object3D(); flash.target = flashTarget; scene.add(flash, flashTarget); faceLight = new THREE.PointLight('#fff', 0, 4, 1.4); scene.add(faceLight);
    // The flashlight in your hand.
    torch = dynGroup(() => { cyl('metal', '#3a3f3d', .017, .17, 0, 0, 0, Math.PI / 2, 0, 1, 10); cyl('metal', '#4d5350', .028, .055, 0, 0, -.1, -Math.PI / 2, 0, .65, 12); ball('soft', '#8a7565', 0, -.012, .035, .032, .03, .05); for (let i = 0; i < 4; i++) ball('soft', '#8a7565', -.012, .012, -.005 + i * .02, .022, .012, .0095); cyl('soft', '#5d6a66', .04, .2, .012, -.03, .16, Math.PI / 2 - .2, 0, 1.1, 10); }, { metal: new THREE.MeshBasicMaterial({ map: TEX.metal.map, vertexColors: true }), soft: new THREE.MeshBasicMaterial({ map: TEX.soft.map, vertexColors: true }) }, false); torch.position.set(.21, -.2, -.42); torch.rotation.set(.06, .1, 0); torch.traverse(o => { o.receiveShadow = false; o.frustumCulled = false; }); camera.add(torch);
    this.makeMotes(); this.makePost(); this.quality(); addEventListener('resize', () => this.resize()); if (window.visualViewport) visualViewport.addEventListener('resize', () => this.resize());
  },
  /** Dust and low mist, lit by the beam and by nearby lamps. */
  makeMotes() {
    const n = 190, m = 16, p = [], s = []; for (let i = 0; i < n + m; i++) { const mist = i >= n; p.push(rand(), mist ? rand(.03, .16) : rand(), rand()); s.push(mist ? 2 : rand(.006, .016)); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: U.time, uC: { value: new V3() }, uF: { value: new V3() }, uD: { value: new V3() }, uI: { value: 0 }, uA: { value: new V3() }, uH: { value: 800 } },
      vertexShader: 'attribute float aS; uniform vec3 uC,uF,uD,uA; uniform float uT,uI,uH; varying vec3 vC; varying float vM; void main(){ vM=step(1.,aS); vec3 b=vec3(mix(9.,14.,vM),3.,mix(9.,14.,vM)); vec3 w=position*b+uT*vec3(.05,mix(-.03,0.,vM),.03)*(1.+aS*20.*(1.-vM)); w.x=mod(w.x-uC.x,b.x)-b.x*.5+uC.x; w.z=mod(w.z-uC.z,b.z)-b.z*.5+uC.z; w.y=mod(w.y,3.); vec3 d=w-uF; float l=length(d); float cone=smoothstep(.84,.97,dot(d/l,uD))*uI; vec4 v=viewMatrix*vec4(w,1.); float fade=smoothstep(mix(.25,1.6,vM),mix(.9,4.,vM),-v.z)*smoothstep(b.x*.5,b.x*.34,length(w.xz-uC.xz)); vC=(vec3(1.,.93,.8)*cone/(1.+l*l*.18)*mix(.55,.05,vM)+uA*mix(.35,.045,vM))*fade; gl_Position=projectionMatrix*v; gl_PointSize=min(aS*uH/-v.z,uH*.7); }',
      fragmentShader: 'varying vec3 vC; varying float vM; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=mix(smoothstep(1.,.3,r),exp(-r*r*4.)*smoothstep(1.,.6,r),vM); gl_FragColor=vec4(vC*a,1.); }' }); motes = new THREE.Points(g, mat); motes.frustumCulled = false; scene.add(motes);
  },
  /** One full-screen pass: bloom, lens, grain, fear and tone mapping. */
  makePost() {
    const u = this.u = { tex: { value: null }, t: { value: 0 }, fear: { value: 0 }, flash: { value: 0 }, bri: { value: 1 }, px: { value: new THREE.Vector2() }, bloom: { value: 1 }, red: { value: 0 }, stat: { value: 0 } };
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.postScene = new THREE.Scene(); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `varying vec2 v; uniform sampler2D tex; uniform float t,fear,flash,bri,bloom,red,stat; uniform vec2 px;
      float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      vec3 bl(vec2 c,float l){ vec2 o=px*exp2(l)*.5; return (textureLod(tex,c+o,l).rgb+textureLod(tex,c-o,l).rgb+textureLod(tex,c+vec2(o.x,-o.y),l).rgb+textureLod(tex,c+vec2(-o.x,o.y),l).rgb)*.25; }
      void main(){ vec2 c=v-.5; float r2=dot(c,c); vec2 w=v+c*r2*(.045+fear*.05)+vec2(sin(v.y*9.+t*2.1),cos(v.x*7.+t*1.7))*.0028*fear; w.x+=(h(vec2(floor(v.y*90.),floor(t*24.)))-.5)*.035*stat;
      float ca=(.0012+.0065*fear+.02*stat)*(.2+r2*3.); vec3 col=vec3(texture2D(tex,w+c*ca).r,texture2D(tex,w).g,texture2D(tex,w-c*ca).b);
      if(bloom>.5) col+=bl(w,3.)*.10+bl(w,4.)*.12+bl(w,5.)*.13;
      col*=bri*1.55; float g=dot(col,vec3(.3,.59,.11)); col=mix(col,vec3(g),.16+fear*.3); col=mix(col,vec3(g*1.35,g*.3,g*.25),red);
      col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14); col*=1.-smoothstep(.12,.62,r2)*(.72+fear*.35);
      col=pow(clamp(col,0.,1.),vec3(1./2.2)); float n=h(v*vec2(913.,717.)+fract(t)*31.); col+=(n-.5)*(.045+fear*.03+stat*.25); col=mix(col,vec3(.92,.88,.82),flash); gl_FragColor=vec4(col,1.); }` })); q.frustumCulled = false; this.postScene.add(q);
  },
  quality() {
    const auto = IS_TOUCH ? 'medium' : 'high'; this.level = settings.qual === 'auto' ? (this.autoLevel || auto) : settings.qual; const L = { low: [.75, 0, 0], medium: [1.25, 512, 0], high: [1.75, 1024, 4] }[this.level]; this.maxDpr = L[0]; this.samples = L[2]; this.scale = 1; flash.castShadow = L[1] > 0; if (L[1] && flash.shadow.mapSize.x !== L[1]) { flash.shadow.mapSize.set(L[1], L[1]); if (flash.shadow.map) { flash.shadow.map.dispose(); flash.shadow.map = null; } }
    this.u.bloom.value = this.level === 'low' ? 0 : 1; this.u.bri.value = settings.bri / 100; this.resize();
  },
  resize() {
    const w = Math.max(1, view.clientWidth || innerWidth), h = Math.max(1, view.clientHeight || innerHeight), d = Math.min(devicePixelRatio || 1, this.maxDpr) * this.scale; renderer.setPixelRatio(d); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 82 : 68; camera.updateProjectionMatrix(); const W = Math.floor(w * d), H = Math.floor(h * d); if (this.rt) this.rt.dispose();
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.samples, generateMipmaps: this.level !== 'low', minFilter: this.level !== 'low' ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.u.tex.value = this.rt.texture; this.u.px.value.set(1 / W, 1 / H); motes.material.uniforms.uH.value = H * .75;
  },
  /** Lowers resolution, then quality, when the device cannot keep up. */
  adapt(dt) { if (settings.qual !== 'auto' || G.mode !== 'play' || dt > .3) return; this.ms = lerp(this.ms, dt * 1000, .03); if (++this.frames < 150) return; if (this.ms > 27) { this.frames = 0; this.ms = 18; if (this.scale > .72) { this.scale -= .14; this.resize(); } else if (this.level !== 'low') { this.autoLevel = this.level === 'high' ? 'medium' : 'low'; this.quality(); } } else this.frames = 60; },
  /** Rooms behind closed doors are not drawn at all. */
  cull() {
    const c = camera.position, here = roomAt(c.x, c.z), vis = new Set([here]); if (!here || G.mode === 'cine') vis.add('last'); const open = here && (OPEN.has(here)), add = () => { for (const r of OPEN) vis.add(r); }; if (open || !here) add(); for (let k = 0; k < 2; k++) for (const id in doors) { const d = doors[id]; if (d.shut) continue; if (vis.has(d.roomA) || vis.has(d.roomB)) { for (const r of [d.roomA, d.roomB]) OPEN.has(r) ? add() : vis.add(r); } }
    const F = 30; for (const id in chunks) { const R = ROOMS[id], dx = Math.max(R[0] * CELL - c.x, 0, c.x - (R[0] + R[2]) * CELL), dz = Math.max(R[1] * CELL - c.z, 0, c.z - (R[1] + R[3]) * CELL); chunks[id].group.visible = vis.has(id) && dx * dx + dz * dz < F * F; }
    for (const id in doors) { const d = doors[id]; d.pivot.visible = Math.hypot(d.x - c.x, d.z - c.z) < 26 && (vis.has(d.roomA) || vis.has(d.roomB)); } for (const it of items) it.g.visible = Math.hypot(it.pos.x - c.x, it.pos.z - c.z) < 16; for (const w of wheelchairs) w.g.visible = Math.hypot(w.g.position.x - c.x, w.g.position.z - c.z) < 24;
  },
  light(dt) { // flashlight follows the view with a little weight
    const c = camera, t = G.time; let on = P.light && !P.hidden && G.mode !== 'cine' && G.mode !== 'menu'; let k = on ? (P.bat <= 0 ? .1 : P.bat < 18 ? .55 : 1) : 0; if (P.stutter > 0) { P.stutter -= dt; k *= Math.random() < .5 ? .05 : .7; } if (P.bat < 18 && Math.sin(t * 13) * Math.sin(t * 5.3) > .72) k *= .25; if (N.active && N.dist < 8 && N.state !== 'watch' && Math.random() < .16) k *= .35; if (settings.calm && on) k = Math.max(k, .5); this.fl = damp(this.fl || 0, k, 26, dt);
    const f = tmpV.set(0, 0, -1).applyQuaternion(c.quaternion); this.fd = this.fd || f.clone(); this.fd.lerp(f, 1 - Math.exp(-13 * dt)).normalize(); const rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw); flash.position.set(c.position.x + rx * .2, c.position.y - .2, c.position.z + rz * .2); flashTarget.position.copy(flash.position).addScaledVector(this.fd, 5).add(new V3(-rx * .16, .16, -rz * .16)); { let d = .5; while (d < 4.5 && los(c.position.x, c.position.z, c.position.x + f.x * d, c.position.z + f.z * d)) d += .5; if (N.active && N.dist < d + 1 && P.looking(N.pos, .5)) d = Math.min(d, Math.max(.4, N.dist * .55 - .5)); this.fnear = damp(this.fnear || 4, d, 6, dt); } flash.intensity = this.fl * lerp(3.2, 23, smooth(.4, 4.5, this.fnear)); flash.visible = true;
    torch.children.forEach(q => q.material.color.setRGB(.05 + P.lum * .16 + this.fl * .05, .05 + P.lum * .15 + this.fl * .045, .045 + P.lum * .13 + this.fl * .04)); torch.visible = P.hasLight && !P.hidden && ['play', 'modal', 'pause'].includes(G.mode); torch.position.x = .21 + Math.sin(P.bob) * .008; torch.position.y = -.2 + Math.abs(Math.sin(P.bob)) * .008; const u = motes.material.uniforms; u.uC.value.copy(c.position); u.uF.value.copy(flash.position); u.uD.value.copy(this.fd); u.uI.value = this.fl; lightAt(c.position.x, 1.4, c.position.z, u.uA.value); motes.visible = G.mode !== 'cine' || !Ext.g || !Ext.g.visible;
  },
  draw(dt) {
    const u = this.u; u.t.value = G.time % 100; const chase = N.active && N.state === 'chase' ? 1 : 0; u.fear.value = damp(u.fear.value, G.mode === 'menu' ? .1 : smooth(.35, 1, P.fear / 100) * .8 + chase * .15, 3, dt); UI.flashV = Math.max(0, (UI.flashV || 0) - dt * 3.2); u.flash.value = UI.flashV * .8; u.red.value = damp(u.red.value, Director.scareO ? .28 : 0, 14, dt); u.stat.value = damp(u.stat.value, Director.scareO ? (settings.calm ? .05 : .22) : N.active && N.dist < 4 ? .12 : 0, 10, dt);
    renderer.info.reset(); renderer.setRenderTarget(this.rt); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(this.postScene, this.postCam);
  }
};
/** Every lamp has its own temper. The Nurse makes all of them nervous. */
function updateLamps(dt, snap) {
  const t = G.time; for (const L of lamps) {
    let v = G.power ? L.post : L.pre, c = G.power ? L.postColor || L.color : L.preColor || L.color; if (L.boost > 0) { L.boost -= dt; v = Math.max(v, .7); }
    if (G.finale && L.mode !== 'candle' && L.mode !== 'moon') { c = REDL; v = .3 + .75 * Math.pow(.5 + .5 * Math.sin(t * 4.2 - L.x * .05), 2); }
    else if (L.mode === 'buzz') { const n = Math.sin(t * 1.7 + L.ph) + Math.sin(t * 3.1 + L.ph * 2); if (n > 1.72) v *= Math.random() < .5 ? .25 : .9; } else if (L.mode === 'dying') { const n = noise(t * 1.3 + L.ph, L.ph, 256); v *= n > .56 ? (Math.random() < .35 ? .1 : .8) : n < .24 ? .12 : 1; } else if (L.mode === 'candle') v *= .78 + .22 * noise(t * 5 + L.ph, 3, 256) + .1 * Math.sin(t * 11 + L.ph);
    if (L.off > 0) { L.off -= dt; v = 0; } else if (L.glitch > 0) { L.glitch -= dt; v *= Math.random() < .45 ? .08 : 1.1; } else if (N.active && L.mode !== 'candle' && L.mode !== 'moon') { const d = Math.hypot(L.x - N.pos.x, L.z - N.pos.z); if (d < 8 && Math.random() < .55 * (1 - d / 8)) v *= settings.calm ? .6 : .1; }
    L.cur = snap ? v : damp(L.cur, v, settings.calm ? 9 : 34, dt); U.lamp.value[L.i].set(c[0], c[1], c[2]).multiplyScalar(L.cur * 1.35);
  }
}
let last = 0;
function frame(now) { requestAnimationFrame(frame); if (DEBUG && window.LW.halt) { last = now; return; } const real = (now - last) / 1000; last = now; Render.adapt(real); tick(clamp(real, .001, .05)); }
/** One step of the game. Split from the browser clock so that it can be tested. */
function tick(dt, draw = true) {
  const m = G.mode; if (m === 'loading' || !world) return; const run = m === 'play' || m === 'cine';
  if (m !== 'pause' && m !== 'modal') { G.time += dt; U.time.value = G.time; U.sway.value = damp(U.sway.value, .5, .5, dt); }
  if (run) { for (const q of G.timers.slice()) { q.t -= dt; if (q.t <= 0) { G.timers.splice(G.timers.indexOf(q), 1); q.fn(); if (G.mode !== m) break; } } }
  if (G.mode === 'play') { G.stats.time += dt; P.update(dt); if (G.mode === 'play') N.update(dt); if (G.mode === 'play') Director.update(dt); updateWheelchairs(dt); updateDoors(dt); P.camera(dt); Input.scan(); UI.hud(dt); for (const it of items) { const d = Math.hypot(it.pos.x - P.pos.x, it.pos.z - P.pos.z); it.s.material.opacity = smooth(7, 2, d) * (.16 + .13 * Math.sin(G.time * 3 + it.ph)); } mix(); }
  else if (m === 'scare') Director.updateScare(dt); else if (m === 'cine') { Endings.update(dt); updateDoors(dt); }
  else if (m === 'menu') menuScene(dt);
  if (m !== 'pause' && m !== 'modal') updateLamps(dt); if (Ext.g && Ext.g.visible) { /* interior is hidden */ } else Render.cull(); Render.light(dt); if (draw) Render.draw(dt);
}
/** Keeps the continuous sound beds in step with the danger. */
function mix() { if (!Sound.ctx || (mix.t = (mix.t || 0) + 1) % 8) return; const ch = N.active && N.state === 'chase'; Sound.loop('chase', ch ? .5 : 0, ch ? .15 : 1); Sound.loop('tension', N.active && !ch ? clamp(1 - N.dist / 15) * .8 : 0, .6); Sound.loop('drone', .55); Sound.loop('buzz', P.light ? (P.bat < 18 ? .2 : .06) : 0, .1); const L = Director.lampNear(5); Sound.loop('lamp', L ? clamp(1 - Math.hypot(L.x - P.pos.x, L.z - P.pos.z) / 5) * L.cur * .5 : 0, .1); Sound.loop('gen', G.power ? clamp(1 - Math.hypot(P.pos.x - 43, P.pos.z - 19) / 16) * .5 : 0, .3); Sound.loop('siren', G.finale ? .4 : 0, .3); }
/** Behind the main menu: a corridor that is not quite empty. */
function menuScene(dt) { const c = camera, t = G.time; c.position.set(9 + (t * .16) % 4, 1.5 + Math.sin(t * .5) * .02, 13.3); c.rotation.set(.0, -Math.PI / 2 - .13 + Math.sin(t * .13) * .05, Math.sin(t * .2) * .01); P.pos.set(c.position.x, 0, c.position.z); const cyc = t % 17; const on = cyc > 8 && cyc < 14.5; if (on && !N.active) { N.spawn(c.position.x + 7.5, 13.9, 'menu'); N.yaw = -Math.PI / 2 - .1; N.dist = 20; } else if (!on && N.active) { N.vanish(1e9); for (const L of lamps) if (L.x < 24) L.off = .25; } if (N.active) { N.t += dt; N.animate(dt, 0); const w = lamps.filter(l => l.room === 'cN')[2]; if (w) w.boost = .1; } }

async function boot() {
  UI.init(); UI.show('loading');
  try {
    if (typeof THREE === 'undefined') throw new Error('three.js did not load'); for (let i = 0; i < texJobs.length; i++) { if (i === 3 && document.fonts) await Promise.race([Promise.all([document.fonts.load('40px Anton'), document.fonts.load('40px "Special Elite"'), document.fonts.load('500 20px "Barlow Condensed"')]).catch(() => 0), new Promise(r => setTimeout(r, 2500))]); texJobs[i](); await UI.progress(.05 + .3 * (i + 1) / texJobs.length); }
    makeMaterials(); { const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff8e0'); g.addColorStop(.3, '#fff0c03a'); g.addColorStop(1, '#0000'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); glintTex = new THREE.CanvasTexture(c); }
    Render.init(); buildNurse(); G.run = newRun(); P.reset(); Director.reset(); G.stats = {}; await buildWorld(UI.progress); buildPatrol(); Missions.applyPower(); G.time = 4; Input.init(); UI.menu();
    view.addEventListener('webglcontextlost', e => { e.preventDefault(); if (G.mode === 'play') UI.pause(); }); requestAnimationFrame(t => { last = t; frame(t); });
  } catch (e) { console.error(e); $('loadText').textContent = 'This browser could not start the 3D view. Try the latest Chrome, Safari, Edge or Firefox with hardware acceleration switched on.'; }
}
if (DEBUG) window.LW = { G, P, N, Nav, Missions, Director, UI, Input, Sound, Endings, Render, tick, los, settings, store, startGame, get doors() { return doors; }, get items() { return items; }, get interact() { return interact; }, get hides() { return hides; }, get lamps() { return lamps; }, get renderer() { return renderer; }, get camera() { return camera; }, take, roomAt, ROOMS, get PATROL() { return PATROL; }, get cols() { return cols; } };
boot();
})();
