// terminarium web — the same living world, rendered photo-real with WebGPU.
import { World } from '../src/world.js';
import { SPECIES, FLORA, DAY } from '../src/species.js';
import { clamp, lerp, rnd, pev } from '../src/util.js';
import { Gpu, MAX_INST, INST_FLOATS } from './gpu.js';
import { Sound } from './audio.js';

// diorama vertical layout (must match the shaders)
const GROUND = 0.5;
const WS = 0.565;
const WTOP = 0.578; // where aqua y=0 maps
const BED = 0.955;
const MULTS = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];
const SAVE_KEY = 'terminarium.v1';
const OFFLINE_CAP_DAYS = 30;

// ---- species → visual family table -------------------------------------------
const F = {
  FISH_S: 0, ANGEL: 1, CAT: 2, PIKE: 3, SHRIMP: 4, SNAIL: 5, TADPOLE: 6, LARVA: 7,
  CRAWL: 8, FLY: 9, WORM: 10, FROG: 11, GECKO: 12, SNAKE: 13, BIRD: 14, PART: 15,
  BLADE: 16, FERN: 17, FLOWER: 18, BUSH: 19, TREE: 20, MAT: 21, RIBBON: 22,
  FUZZ: 23, SWORD: 24, LILY: 25, DUCK: 26,
};

const VIS = {
  tetra:      { fam: F.FISH_S, size: 0.013, asp: 2.0, colA: [0.40, 0.62, 0.92, 1], colB: [1.0, 0.2, 0.15, 0] },
  guppy:      { fam: F.FISH_S, size: 0.012, asp: 2.1, colA: [0.92, 0.62, 0.25, 2], colB: [0.9, 0.35, 0.55, 0] },
  angelfish:  { fam: F.ANGEL, size: 0.032, asp: 0.95, colA: [0.88, 0.88, 0.92, 0], colB: [0.1, 0.1, 0.12, 0] },
  catfish:    { fam: F.CAT, size: 0.022, asp: 2.2, colA: [0.62, 0.48, 0.33, 0], colB: [0.3, 0.24, 0.18, 0] },
  pike:       { fam: F.PIKE, size: 0.036, asp: 3.4, colA: [0.45, 0.55, 0.32, 0], colB: [0.2, 0.25, 0.14, 0] },
  shrimp:     { fam: F.SHRIMP, size: 0.010, asp: 1.5, colA: [0.95, 0.30, 0.24, 0], colB: [1, 0.8, 0.7, 0] },
  snail:      { fam: F.SNAIL, size: 0.010, asp: 1.3, colA: [0.72, 0.52, 0.28, 0], colB: [0.6, 0.5, 0.45, 0] },
  tadpole:    { fam: F.TADPOLE, size: 0.009, asp: 1.8, colA: [0.42, 0.44, 0.30, 0], colB: [0, 0, 0, 0] },
  mosqlarva:  { fam: F.LARVA, size: 0.009, asp: 0.5, aux: 0, colA: [0.72, 0.72, 0.66, 0], colB: [0, 0, 0, 0] },
  nymph:      { fam: F.LARVA, size: 0.012, asp: 1.6, aux: 1, colA: [0.45, 0.50, 0.34, 0], colB: [0, 0, 0, 0] },
  springtail: { fam: F.CRAWL, size: 0.0045, asp: 1.5, colA: [0.82, 0.82, 0.76, 0], colB: [0, 0, 0, 0] },
  ant:        { fam: F.CRAWL, size: 0.005, asp: 1.6, colA: [0.38, 0.16, 0.10, 0], colB: [0, 0, 0, 0] },
  cricket:    { fam: F.CRAWL, size: 0.009, asp: 1.7, colA: [0.44, 0.37, 0.21, 0], colB: [0, 0, 0, 0] },
  grasshopper:{ fam: F.CRAWL, size: 0.011, asp: 1.9, colA: [0.55, 0.75, 0.30, 0], colB: [0, 0, 0, 0] },
  beetle:     { fam: F.CRAWL, size: 0.010, asp: 1.5, colA: [0.24, 0.26, 0.36, 0], colB: [0, 0, 0, 0] },
  caterpillar:{ fam: F.CRAWL, size: 0.007, asp: 2.1, aux: 1, colA: [0.55, 0.82, 0.30, 0], colB: [0.35, 0.55, 0.2, 0] },
  mosquito:   { fam: F.FLY, size: 0.005, asp: 1.4, aux: 0, colA: [0.55, 0.55, 0.55, 0], colB: [0, 0, 0, 0] },
  butterfly:  { fam: F.FLY, size: 0.014, asp: 1.3, aux: 1, colA: [0.95, 0.55, 0.18, 0], colB: [0.95, 0.9, 0.85, 0] },
  dragonfly:  { fam: F.FLY, size: 0.012, asp: 2.3, aux: 2, colA: [0.25, 0.85, 0.78, 0], colB: [0, 0, 0, 0] },
  firefly:    { fam: F.FLY, size: 0.006, asp: 1.5, aux: 3, colA: [0.25, 0.22, 0.18, 0], colB: [1.0, 0.9, 0.35, 0] },
  worm:       { fam: F.WORM, size: 0.007, asp: 2.7, colA: [0.85, 0.55, 0.50, 0], colB: [0, 0, 0, 0] },
  frog:       { fam: F.FROG, size: 0.021, asp: 1.3, colA: [0.38, 0.78, 0.34, 0], colB: [0, 0, 0, 0] },
  gecko:      { fam: F.GECKO, size: 0.018, asp: 2.4, colA: [0.35, 0.82, 0.48, 0], colB: [0.92, 0.6, 0.2, 0] },
  snake:      { fam: F.SNAKE, size: 0.021, asp: 4.4, colA: [0.48, 0.52, 0.28, 0], colB: [0.22, 0.25, 0.13, 0] },
  robin:      { fam: F.BIRD, size: 0.021, asp: 1.6, colA: [0.48, 0.43, 0.40, 0], colB: [0.92, 0.44, 0.18, 0] },
};

const PVIS = {
  grass:      { fam: F.BLADE, asp: 0.7, colA: [0.37, 0.64, 0.25, 0] },
  clover:     { fam: F.BLADE, asp: 0.8, aux: 1, colA: [0.31, 0.59, 0.30, 0] },
  moss:       { fam: F.MAT, asp: 3.2, colA: [0.26, 0.53, 0.23, 0] },
  fern:       { fam: F.FERN, asp: 1.0, colA: [0.26, 0.53, 0.28, 0] },
  flower:     { fam: F.FLOWER, asp: 0.65, colA: [0.33, 0.58, 0.26, 0] },
  bush:       { fam: F.BUSH, asp: 1.35, colA: [0.23, 0.44, 0.21, 0] },
  tree:       { fam: F.TREE, asp: 1.05, colA: [0.26, 0.45, 0.20, 0] },
  algae:      { fam: F.MAT, asp: 3.4, colA: [0.18, 0.41, 0.23, 0] },
  vallisneria:{ fam: F.RIBBON, asp: 0.55, colA: [0.28, 0.61, 0.30, 0] },
  hornwort:   { fam: F.FUZZ, asp: 0.62, colA: [0.31, 0.56, 0.25, 0] },
  sword:      { fam: F.SWORD, asp: 0.95, colA: [0.23, 0.54, 0.31, 0] },
  lily:       { fam: F.LILY, asp: 0.4, colA: [0.30, 0.58, 0.28, 0] },
  duckweed:   { fam: F.DUCK, asp: 1.6, colA: [0.45, 0.72, 0.29, 0] },
};
const FLOWER_PETALS = [[1.0, 0.45, 0.62], [1.0, 0.80, 0.30], [0.75, 0.55, 1.0], [0.98, 0.96, 0.92]];
const DKIND = { flake: { aux: 0, col: [0.92, 0.88, 0.78], s: 0.0035 }, crumb: { aux: 1, col: [0.85, 0.68, 0.45], s: 0.004 }, berry: { aux: 2, col: [0.85, 0.14, 0.14], s: 0.005 }, leaf: { aux: 3, col: [0.80, 0.55, 0.22], s: 0.007 }, corpse: { aux: 4, col: [0.58, 0.58, 0.52], s: 0.005 } };

// ---- world position mapping ----------------------------------------------------
function dioY(a, d, halfH) {
  if (a.zone === 'terra') {
    if (d.layer === 'soil') return GROUND + 0.018 + (a.id % 3) * 0.011;
    const y = a.y * GROUND;
    if (d.layer === 'ground' || (d.layer === 'bed' && a.zone === 'terra')) return Math.min(y, GROUND) - halfH * 0.7;
    return y;
  }
  const y = WTOP + a.y * (BED - WTOP);
  const swimming = SPECIES[a.sp]?.flags?.amphib && a.zone === 'aqua';
  if ((d.layer === 'bed' || d.layer === 'ground') && !swimming) return y - halfH * 0.6;
  return y;
}

// ---- boot ------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const overlay = $('overlay');
const ovmsg = $('ovmsg');

function fail(msg) {
  overlay.classList.remove('hidden');
  ovmsg.textContent = msg;
  ovmsg.className = 'err';
}

async function boot() {
  // --- state ---
  const params = new URLSearchParams(location.search);
  if (params.has('reset')) localStorage.removeItem(SAVE_KEY);
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(SAVE_KEY));
  } catch {}
  let settings = { sound: true, mult: 1, mode: 'both' };
  let world;
  if (saved && saved.world) {
    world = new World(saved.world);
    settings = { ...settings, ...saved.settings };
    const elapsedS = Math.max(0, (Date.now() - saved.savedAt) / 1000);
    if (elapsedS > 45) {
      const simS = Math.min(elapsedS, OFFLINE_CAP_DAYS * DAY);
      ovmsg.textContent = `life went on — simulating ${(simS / DAY).toFixed(1)} days away…`;
      await new Promise((r) => setTimeout(r, 30));
      world.stats.born = 0;
      world.stats.died = 0;
      const step = simS > 2 * DAY ? 1.0 : 0.4;
      for (let s = 0; s < simS; s += step) world.tick(step);
      world.events.length = 0;
      world.log(`While you were away: ${world.stats.born} born, ${world.stats.died} passed on.`);
    }
  } else {
    world = new World();
    world.time = 0.375 * DAY; // a new world wakes at 09:00, not midnight
  }
  const warm = parseFloat(params.get('warm') || '0');
  if (warm > 0) {
    for (let s = 0; s < warm * DAY; s += 0.5) world.tick(0.5);
    world.events.length = 0;
  }
  if (params.has('view')) settings.mode = params.get('view');

  const gpu = new Gpu();
  try {
    await gpu.init($('gpu'));
  } catch (e) {
    fail(String(e.message || e));
    return;
  }

  const sound = new Sound(settings.sound);
  let mode = ['both', 'terra', 'aqua'].includes(settings.mode) ? settings.mode : 'both';
  let multIdx = MULTS.reduce((b, m, i) => (Math.abs(m - settings.mult) < Math.abs(MULTS[b] - settings.mult) ? i : b), 2);
  let paused = false;
  let animT = 0;
  let rainAmt = 0;
  let acc = 0;
  let last = performance.now();
  let lastSave = Date.now();
  let sticky = null;
  let mouse = null;
  const bubbles = [];

  const CAMS = {
    both: { x: 0, y: 0, w: 100, h: 1 },
    terra: { x: 0, y: 0, w: 100, h: 0.578 },
    aqua: { x: 0, y: 0.555, w: 100, h: 0.445 },
  };
  const cam = { ...(CAMS[mode] || CAMS.both) };

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, savedAt: Date.now(), world: world.serialize(), settings: { sound: sound.enabled, mult: MULTS[multIdx], mode } }));
    } catch {}
    lastSave = Date.now();
  }

  // --- HUD ---
  const toasts = $('toasts');
  let lastMsgT = -1;
  function hud() {
    $('speed').textContent = paused ? '⏸ paused' : `⏵ ×${MULTS[multIdx]}`;
    $('day').textContent = `day ${world.day}`;
    $('tod').textContent = `${world.light > 0 ? '☀' : '☾'} ${world.todStr()}`;
    $('weather').textContent = world.rain > 0 ? '🌧 rain' : '';
    const pop = world.popSummary();
    $('pops').innerHTML = `<span>⌂ <b>${pop.terraAnimals}</b> land</span><span>≋ <b>${pop.aquaAnimals}</b> water</span><span>❦ <b>${pop.plants}</b> plants</span>`;
    $('snd').textContent = sound.enabled ? '♪' : '♪̸';
    const m = world.msgs[world.msgs.length - 1];
    if (m && m.t !== lastMsgT) {
      lastMsgT = m.t;
      const div = document.createElement('div');
      div.className = 'toast';
      div.textContent = m.s;
      toasts.append(div);
      setTimeout(() => div.classList.add('out'), 6000);
      setTimeout(() => div.remove(), 7000);
      while (toasts.children.length > 4) toasts.firstChild.remove();
    }
  }

  // --- picking ---
  function toWorld(px, py) {
    const r = gpu.canvas.getBoundingClientRect();
    const uvx = (px - r.left) / r.width;
    const uvy = (py - r.top) / r.height;
    return { x: cam.x + uvx * cam.w, y: cam.y + uvy * cam.h };
  }
  function pickAnimal(px, py) {
    const r = gpu.canvas.getBoundingClientRect();
    let best = null;
    let bd = 1e9;
    for (const a of world.animals) {
      const v = VIS[a.sp];
      if (!v) continue;
      const d = SPECIES[a.sp];
      const halfH = v.size * (a.age < d.adultD ? 0.55 : 1);
      const ay = dioY(a, d, halfH);
      const axPx = r.left + ((a.x - cam.x) / cam.w) * r.width;
      const ayPx = r.top + ((ay - cam.y) / cam.h) * r.height;
      const hPx = (halfH / cam.h) * r.height;
      const dx = Math.abs(axPx - px);
      const dy = Math.abs(ayPx - py);
      const q = dx * dx + dy * dy;
      if (dx < Math.max(hPx * v.asp, 8) + 6 && dy < Math.max(hPx, 7) + 6 && q < bd) {
        bd = q;
        best = a;
      }
    }
    return best;
  }
  // lower part of a plant only — clicks through the upper fronds should feed
  function pickPlant(wx, wy, frac = 0.5) {
    for (const p of world.plants) {
      if (Math.abs(p.x - wx) > 1.2) continue;
      const f = FLORA[p.sp];
      const zoneH = p.zone === 'terra' ? GROUND : BED - WTOP;
      const base = p.zone === 'terra' ? GROUND : BED;
      const h = clamp(p.stage, 0, 1.15) * f.maxH * zoneH;
      if (wy < base + 0.01 && wy > base - h * frac - 0.015) return p;
    }
    return null;
  }
  function zoneAt(wy) {
    if (wy < GROUND) return { zone: 'terra', y: wy / GROUND };
    if (wy < WS - 0.008) return { zone: 'terra', y: 1 };
    if (wy < WS + 0.012) return { zone: 'surface', y: 0 };
    return { zone: 'aqua', y: clamp((wy - WTOP) / (BED - WTOP), 0, 1) };
  }

  // --- tooltip ---
  const tip = $('tip');
  function showTip(hit, px, py) {
    let html = '';
    if (hit.a) {
      const a = hit.a;
      const d = SPECIES[a.sp];
      const stage = a.age < d.adultD ? 'juvenile' : a.age > a.lifeMax * 0.82 ? 'elder' : 'adult';
      const e = clamp(a.e / d.eMax, 0, 1);
      html = `<div class="name">${d.name}</div><div class="sub">${stage} · ${a.age.toFixed(1)} days old</div><div class="bar"><i style="width:${Math.round(e * 100)}%"></i></div><div class="blurb">${d.blurb || ''}</div>`;
    } else if (hit.p) {
      const p = hit.p;
      const f = FLORA[p.sp];
      const state = p.age > p.lifeMax ? 'withering' : p.stage > 0.95 ? 'in full glory' : p.stage > 0.6 ? 'mature' : p.stage > 0.25 ? 'growing' : 'seedling';
      html = `<div class="name">${f.name}</div><div class="sub">${state} · ${Math.round(clamp(p.stage, 0, 1.15) * 100)}% grown</div><div class="blurb">${f.blurb || ''}</div>`;
    }
    tip.innerHTML = html;
    tip.style.display = 'block';
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(px + 18, innerWidth - tw - 10)}px`;
    tip.style.top = `${Math.max(10, py - 14)}px`;
  }

  // --- input ---
  addEventListener('keydown', (e) => {
    sound.ensure();
    if ($('help').classList.contains('open') && e.key !== '?') {
      $('help').classList.remove('open');
      return;
    }
    switch (e.key.toLowerCase()) {
      case 'a': mode = 'aqua'; break;
      case 't': mode = 'terra'; break;
      case 'z': mode = 'both'; break;
      case 's': sound.ensure(); world.log(sound.toggle() ? 'Sound on. ♪' : 'Sound off.'); break;
      case ' ': paused = !paused; e.preventDefault(); break;
      case '+': case '=': multIdx = Math.min(MULTS.length - 1, multIdx + 1); break;
      case '-': case '_': multIdx = Math.max(0, multIdx - 1); break;
      case '1': multIdx = 2; break;
      case '?': $('help').classList.toggle('open'); break;
    }
  });
  $('resetBtn').addEventListener('click', () => {
    if (confirm('Really start a fresh world? The current one will be lost.')) {
      localStorage.removeItem(SAVE_KEY);
      location.reload();
    }
  });
  const canvas = gpu.canvas;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointermove', (e) => {
    mouse = { px: e.clientX, py: e.clientY };
  });
  canvas.addEventListener('pointerleave', () => {
    mouse = null;
    tip.style.display = 'none';
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    multIdx = clamp(multIdx + (e.deltaY < 0 ? 1 : -1), 0, MULTS.length - 1);
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    sound.ensure();
    const w = toWorld(e.clientX, e.clientY);
    const loc = zoneAt(w.y);
    if (e.button === 2) {
      if (loc.zone === 'surface') world.plantSeed('aqua', w.x, true);
      else world.plantSeed(loc.zone, w.x);
      return;
    }
    if (e.button !== 0) return;
    const a = pickAnimal(e.clientX, e.clientY);
    if (a) {
      sticky = { a, until: performance.now() + 4000 };
      return;
    }
    const p = pickPlant(w.x, w.y);
    if (p) {
      world.shake(p);
      return;
    }
    if (loc.zone === 'surface') {
      world.scare(w.x);
      return;
    }
    world.feed(loc.zone, w.x, loc.y);
  });
  addEventListener('resize', () => gpu.resize());
  addEventListener('beforeunload', save);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
  });

  // --- instance building ---
  const instData = new Float32Array(MAX_INST * INST_FLOATS);
  let ic = 0;
  function inst(x, y, hw, hh, fam, dir, phase, aux, cA, cB) {
    if (ic >= MAX_INST) return;
    const o = ic * INST_FLOATS;
    instData[o] = x; instData[o + 1] = y;
    instData[o + 2] = hw; instData[o + 3] = hh;
    instData[o + 4] = fam; instData[o + 5] = dir; instData[o + 6] = phase; instData[o + 7] = aux;
    instData.set(cA, o + 8);
    instData.set(cB, o + 12);
    ic++;
  }

  function buildInstances(tR) {
    ic = 0;
    // plants, big ones first (painter's order)
    const plants = [...world.plants].sort((a, b) => FLORA[b.sp].maxH - FLORA[a.sp].maxH);
    for (const p of plants) {
      const v = PVIS[p.sp];
      if (!v) continue;
      const f = FLORA[p.sp];
      const stage = clamp(p.stage, 0.03, 1.15);
      const zoneH = p.zone === 'terra' ? GROUND : BED - WTOP;
      const base = p.zone === 'terra' ? GROUND + 0.004 : BED + 0.004;
      const hh = Math.max(stage * f.maxH * zoneH * 0.5, 0.004);
      const hw = hh * v.asp + (v.fam === F.MAT ? 0.015 : 0);
      const wither = p.age > p.lifeMax ? 0.55 : 1;
      let cA = [v.colA[0] * wither, v.colA[1] * wither, v.colA[2] * (wither * wither), v.colA[3]];
      let cB = [0, 0, 0, 0];
      if (p.sp === 'flower') cB = [...FLOWER_PETALS[p.id % 4], 0];
      if (p.sp === 'bush') cB = [0, 0, 0, p.stage > 0.8 ? 1 : 0];
      if (p.sp === 'duckweed') {
        inst(p.x + Math.sin(tR * 0.25 + p.ph) * 1.2, WS - 0.003, 0.012, 0.004, F.DUCK, 1, p.ph, 0, cA, cB);
        continue;
      }
      if (p.sp === 'lily') {
        inst(p.x, base - hh, hw + 0.01, hh, F.LILY, 1, p.ph, 0, cA, cB); // stem
        if (p.stage > 0.62) inst(p.x + Math.sin(p.ph) * 0.4, WS - 0.001, 0.022, 0.006, F.LILY, 1, p.ph, 1, cA, cB);
        if (p.stage > 0.92) inst(p.x + Math.sin(p.ph) * 0.4, WS - 0.007, 0.008, 0.008, F.LILY, 1, p.ph, 2, cA, [1.0, 0.5, 0.65, 0]);
        continue;
      }
      inst(p.x, base - hh, hw, hh, v.fam, 1, p.ph, v.aux || 0, cA, cB);
    }
    // detritus
    for (const d of world.detritus) {
      const k = DKIND[d.kind] || DKIND.flake;
      const y = d.zone === 'terra' ? Math.min(d.y * GROUND, GROUND - 0.003) : WTOP + d.y * (BED - WTOP);
      inst(d.x, y, k.s, k.s, F.PART, 1, (d.x * 7.3) % 6.28, k.aux, [...k.col, 0], [0, 0, 0, 0]);
    }
    // animals, small first so predators draw over prey
    const animals = [...world.animals].sort((a, b) => SPECIES[a.sp].size - SPECIES[b.sp].size);
    for (const a of animals) {
      const v = VIS[a.sp];
      if (!v) continue;
      const d = SPECIES[a.sp];
      const grow = a.age < d.adultD ? 0.5 + 0.5 * (a.age / d.adultD) : 1;
      const hh = v.size * grow;
      const hw = hh * v.asp;
      const y = dioY(a, d, hh);
      const dir = (a.vx || 0) < -0.02 ? -1 : 1;
      const aux = a.sp === 'robin' ? (Math.abs(a.vx) > 1 ? 1 : 0) : (v.aux || 0);
      inst(a.x, y, hw, hh, v.fam, dir, a.ph, aux, v.colA, v.colB);
    }
    // cosmetic bubbles
    for (const b of bubbles) {
      const y = WTOP + b.y * (BED - WTOP);
      inst(b.x, y, b.r, b.r, F.PART, 1, b.ph, 5, [0.8, 0.9, 0.95, 0], [0, 0, 0, 0]);
    }
  }

  // --- celestial + uniforms ---
  const uni = new Float32Array(20);
  function packUniforms() {
    const tod = world.tod;
    const prog = clamp((tod - 0.25) / 0.5, 0, 1);
    const sunWX = prog * 100;
    const sunWY = (1 - Math.sin(Math.PI * prog)) * 0.30 + 0.04;
    const sunVis = clamp(Math.sin(Math.PI * prog) * 3, 0, 1) * (tod > 0.25 && tod < 0.75 ? 1 : 0);
    const mprog = ((tod + 0.25) % 1) / 0.5;
    const moonWX = clamp(mprog, 0, 1) * 100;
    const moonWY = (1 - Math.sin(Math.PI * clamp(mprog, 0, 1))) * 0.28 + 0.05;
    const moonVis = (1 - smooth01(world.light / 0.25)) * (mprog <= 1 ? 1 : 0);
    uni[0] = gpu.canvas.width; uni[1] = gpu.canvas.height; uni[2] = animT; uni[3] = tod;
    uni[4] = world.light; uni[5] = rainAmt; uni[6] = 0.5; uni[7] = 0;
    uni[8] = cam.x; uni[9] = cam.y; uni[10] = cam.w; uni[11] = cam.h;
    uni[12] = (sunWX - cam.x) / cam.w; uni[13] = (sunWY - cam.y) / cam.h; uni[14] = Math.sin(Math.PI * prog); uni[15] = sunVis;
    uni[16] = (moonWX - cam.x) / cam.w; uni[17] = (moonWY - cam.y) / cam.h; uni[18] = moonVis; uni[19] = 0;
  }
  const smooth01 = (x) => {
    const t = clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
  };

  function sfx(ev) {
    switch (ev.t) {
      case 'splash': sound.play('splash', 0.22); burst(ev.x, 0.03, 4); break;
      case 'bloop': sound.play('bloop', 0.25); burst(ev.x, ev.y ?? 0.1, 3); break;
      case 'plop': sound.play('plop', 0.25); break;
      case 'eat': if (Math.random() < 0.35) sound.play('blub', 0.12); break;
      case 'chime': sound.play('chime', 0.2); break;
      case 'bird': sound.play('bird', 0.2); break;
    }
  }
  function burst(x, y, n) {
    for (let i = 0; i < n; i++) bubbles.push({ x: x + rnd(-1.5, 1.5), y: Math.max(0.02, y + rnd(0, 0.1)), r: rnd(0.002, 0.004), vy: -rnd(0.02, 0.05), ph: rnd(6.28), ttl: rnd(3, 8) });
  }

  // --- main loop ---
  overlay.classList.add('hidden');
  setTimeout(() => overlay.remove(), 700);
  function frameLoop(now) {
    const dtR = Math.min((now - last) / 1000, 0.25);
    last = now;
    const mult = MULTS[multIdx];
    animT += dtR * clamp(mult, 0.5, 5);
    if (!paused) {
      acc += dtR * mult;
      const stepSize = mult <= 4 ? 0.1 : mult <= 16 ? 0.3 : 0.6;
      let n = 0;
      while (acc > 1e-4 && n < 90) {
        const h = Math.min(stepSize, acc);
        world.tick(h);
        acc -= h;
        n++;
      }
      if (acc > 3) acc = 0;
    }
    for (const ev of world.events) sfx(ev);
    world.events.length = 0;
    // ambient bubbles
    const simDt = paused ? 0 : dtR * clamp(mult, 0.5, 5);
    if (pev(0.7, simDt)) bubbles.push({ x: rnd(3, 97), y: rnd(0.5, 0.98), r: rnd(0.0015, 0.004), vy: -rnd(0.02, 0.05), ph: rnd(6.28), ttl: rnd(4, 9) });
    for (const b of bubbles) {
      b.ttl -= simDt;
      b.y += b.vy * simDt;
      b.x += Math.sin(animT * 2 + b.ph) * 0.3 * simDt;
      if (b.y <= 0.005) b.ttl = Math.min(b.ttl, 0);
    }
    for (let i = bubbles.length - 1; i >= 0; i--) if (bubbles[i].ttl <= 0 || bubbles.length > 90) bubbles.splice(i, 1);
    rainAmt += ((world.rain > 0 ? 1 : 0) - rainAmt) * Math.min(dtR * 1.5, 1);

    // smooth camera toward the selected view
    const tgt = CAMS[mode];
    const k = Math.min(dtR * 5, 1);
    cam.x = lerp(cam.x, tgt.x, k);
    cam.y = lerp(cam.y, tgt.y, k);
    cam.w = lerp(cam.w, tgt.w, k);
    cam.h = lerp(cam.h, tgt.h, k);

    gpu.resize();
    buildInstances(animT);
    packUniforms();
    gpu.frame(uni, instData, ic);

    // tooltip
    if (sticky && performance.now() < sticky.until && world.animals.includes(sticky.a)) {
      const v = VIS[sticky.a.sp];
      const d = SPECIES[sticky.a.sp];
      const ay = dioY(sticky.a, d, v.size);
      const r = canvas.getBoundingClientRect();
      showTip({ a: sticky.a }, r.left + ((sticky.a.x - cam.x) / cam.w) * r.width, r.top + ((ay - cam.y) / cam.h) * r.height);
    } else if (mouse) {
      sticky = null;
      const w = toWorld(mouse.px, mouse.py);
      const a = pickAnimal(mouse.px, mouse.py);
      const p = a ? null : pickPlant(w.x, w.y, 1.0); // hover-inspect works on the whole plant
      if (a || p) showTip({ a, p }, mouse.px, mouse.py);
      else tip.style.display = 'none';
    } else if (!sticky) {
      tip.style.display = 'none';
    }

    if ((hudTick++ & 7) === 0) hud();
    sound.tick(world, dtR, world.count('cricket'));
    if (Date.now() - lastSave > 20000) save();
    requestAnimationFrame(frameLoop);
  }
  let hudTick = 0;
  // debug/testing handle
  window.__t = {
    get world() { return world; },
    get mode() { return mode; },
    get cam() { return cam; },
    get mult() { return MULTS[multIdx]; },
  };
  requestAnimationFrame(frameLoop);
}

boot().catch((e) => fail(String(e.stack || e)));
