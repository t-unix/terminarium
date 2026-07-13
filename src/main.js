#!/usr/bin/env node
// terminarium — a living aquarium + terrarium in your terminal.
import fs from 'node:fs';
import { Term } from './term.js';
import { Screen } from './screen.js';
import { World } from './world.js';
import { Scene } from './scene.js';
import { Sound } from './sound.js';
import * as ui from './ui.js';
import { load, save, defaultStatePath } from './persist.js';
import { SPECIES, FLORA, DAY } from './species.js';
import { clamp } from './util.js';

const MULTS = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64];
const OFFLINE_CAP_DAYS = 30;

// ---- args -------------------------------------------------------------------
const argv = process.argv.slice(2);
const opts = { size: null, state: null, selftest: null, dump: false, reset: false, noSound: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--reset') opts.reset = true;
  else if (a === '--dump') opts.dump = true;
  else if (a === '--no-sound') opts.noSound = true;
  else if (a === '--state') opts.state = argv[++i];
  else if (a === '--size') opts.size = argv[++i];
  else if (a === '--mode') opts.mode = argv[++i];
  else if (a === '--selftest') opts.selftest = +(argv[i + 1]) > 0 ? +argv[++i] : 20;
  else if (a === '--help' || a === '-h') {
    console.log(`terminarium — a living ecosystem in your terminal

usage: terminarium [--reset] [--state <file>] [--no-sound]
       terminarium --selftest [days]   run headless ecology check
       terminarium --dump [--size WxH] render one frame to stdout

keys: A aquarium · T terrarium · Z both · +/- speed · SPACE pause · S sound · ? help · Q quit
mouse: hover inspect · click feed/shake · right-click plant seed · wheel speed`);
    process.exit(0);
  }
}

// ---- headless: selftest -------------------------------------------------------
function selftest(days) {
  console.log(`terminarium selftest: simulating ${days} days of ecology…`);
  const world = new World();
  const step = 0.5;
  let ok = true;
  const fail = (msg) => {
    ok = false;
    console.error(`  FAIL: ${msg}`);
  };
  const snapshot = (label) => {
    const c = Object.entries(world.counts || {}).sort((a, b) => b[1] - a[1]);
    const top = c.slice(0, 8).map(([sp, n]) => `${sp}:${n}`).join(' ');
    const pop = world.popSummary();
    console.log(
      `  d${String(label).padStart(3)}  animals ${String(world.animals.length).padStart(3)} (T${pop.terraAnimals}/A${pop.aquaAnimals})  plants ${String(world.plants.length).padStart(3)}  detritus ${String(world.detritus.length).padStart(3)}  N t${world.nutrients.terra.toFixed(0)}/a${world.nutrients.aqua.toFixed(0)}  | ${top}`
    );
  };
  snapshot(0);
  const t0 = Date.now();
  for (let d = 1; d <= days; d++) {
    for (let i = 0; i < DAY / step; i++) world.tick(step);
    if (d % 5 === 0 || d === days) snapshot(d);
    for (const a of world.animals) {
      if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.e)) {
        fail(`non-finite state on ${a.sp}`);
        break;
      }
    }
    if (world.animals.length > 600) fail(`animal explosion: ${world.animals.length}`);
    if (world.plants.length > 300) fail(`plant explosion: ${world.plants.length}`);
  }
  console.log(`  simulated in ${((Date.now() - t0) / 1000).toFixed(1)}s real`);
  if (world.animals.length < 12) fail(`ecosystem collapsed: only ${world.animals.length} animals left`);
  if (world.plants.length < 8) fail(`flora collapsed: only ${world.plants.length} plants left`);
  const aqua = world.animals.filter((a) => a.zone === 'aqua').length;
  const terra = world.animals.filter((a) => a.zone === 'terra').length;
  if (!aqua) fail('aquarium is lifeless');
  if (!terra) fail('terrarium is lifeless');

  // persistence round-trip
  const ser = JSON.parse(JSON.stringify(world.serialize()));
  const w2 = new World(ser);
  if (w2.animals.length !== world.animals.length) fail(`save/load animal mismatch ${w2.animals.length} != ${world.animals.length}`);
  if (w2.plants.length !== world.plants.length) fail(`save/load plant mismatch`);
  if (Math.abs(w2.time - world.time) > 1) fail('save/load time mismatch');
  w2.tick(0.5); // must not throw

  // render smoke test in all view modes
  const scr = new Screen();
  scr.resize(120, 36);
  const scene = new Scene();
  try {
    for (const mode of ['both', 'terra', 'aqua']) {
      scene.draw(scr, world, mode);
      ui.drawTop(scr, world, { mult: 1, paused: false, soundOn: true });
      ui.drawBottom(scr, world, { soundOn: true }, 'hover');
      ui.drawHelp(scr);
      scr.render();
      for (let x = 0; x < 120; x += 7)
        for (let y = 0; y < 36; y += 5) {
          const hit = scene.hitTest(world, x, y);
          if (hit && hit.kind === 'animal') ui.drawCard(scr, hit, world, x, y);
        }
    }
  } catch (e) {
    fail(`render threw: ${e.stack}`);
  }
  console.log(ok ? 'selftest OK — the ecosystem holds together.' : 'selftest FAILED');
  process.exit(ok ? 0 : 1);
}

// ---- headless: dump one frame ---------------------------------------------------
function dump() {
  const [w, h] = (opts.size || '140x40').split('x').map(Number);
  const world = new World();
  for (let i = 0; i < (3 * DAY) / 0.5; i++) world.tick(0.5); // grow in a few days
  const scr = new Screen();
  scr.resize(w, h);
  const scene = new Scene();
  scene.draw(scr, world, opts.mode || 'both');
  ui.drawTop(scr, world, { mult: 1, paused: false, soundOn: true });
  ui.drawBottom(scr, world, { soundOn: true }, null);
  console.log(scr.toText());
  const pop = world.popSummary();
  console.log(`\n[animals T${pop.terraAnimals}/A${pop.aquaAnimals} plants ${pop.plants}]`);
  process.exit(0);
}

if (opts.selftest != null) selftest(opts.selftest);
if (opts.dump) dump();

// ---- interactive ------------------------------------------------------------------
const statePath = opts.state || defaultStatePath();
if (opts.reset) {
  try {
    fs.rmSync(statePath);
    console.log('terminarium: state reset.');
  } catch {}
}

const saved = opts.reset ? null : load(statePath);
let settings = { sound: !opts.noSound, mult: 1, mode: 'both' };
let world;
if (saved) {
  world = new World(saved.world);
  settings = { ...settings, ...saved.settings };
  if (opts.noSound) settings.sound = false;
  const elapsedS = Math.max(0, (Date.now() - saved.savedAt) / 1000);
  if (elapsedS > 45) {
    const simS = Math.min(elapsedS, OFFLINE_CAP_DAYS * DAY);
    const days = simS / DAY;
    process.stdout.write(`terminarium: life went on — simulating ${days >= 1 ? days.toFixed(1) + ' days' : Math.round(simS / 60) + ' min'} away…`);
    world.stats.born = 0;
    world.stats.died = 0;
    const step = simS > 2 * DAY ? 1.0 : 0.4;
    for (let s = 0; s < simS; s += step) world.tick(step);
    world.events.length = 0;
    const capped = elapsedS > simS + 60 ? ' (capped)' : '';
    world.log(`While you were away${capped}: ${world.stats.born} born, ${world.stats.died} passed on.`);
    process.stdout.write(' done.\n');
  }
} else {
  world = new World();
}

const term = new Term();
const screen = new Screen();
const scene = new Scene();
const sound = new Sound(settings.sound);
sound.init();

let mode = ['both', 'terra', 'aqua'].includes(settings.mode) ? settings.mode : 'both';
let multIdx = MULTS.reduce((best, m, i) => (Math.abs(m - settings.mult) < Math.abs(MULTS[best] - settings.mult) ? i : best), 2);
let paused = false;
let helpOpen = false;
let debug = false;
let mouse = null;
let sticky = null; // clicked inspect target
let acc = 0;
let lastT = Date.now();
let lastSave = Date.now();
let frames = 0;
let fps = 0;
let fpsT = Date.now();

function doSave() {
  save(statePath, { world: world.serialize(), settings: { sound: sound.enabled, mult: MULTS[multIdx], mode } });
  lastSave = Date.now();
}

function quit() {
  clearInterval(loop);
  doSave();
  sound.dispose();
  term.stop();
  console.log(`terminarium: world saved to ${statePath} — see you soon.`);
  process.exit(0);
}

process.on('uncaughtException', (e) => {
  try {
    sound.dispose();
    term.stop();
  } catch {}
  console.error(e);
  process.exit(1);
});
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
process.on('SIGHUP', () => {
  doSave();
  process.exit(0);
});

try {
  term.start();
} catch (e) {
  console.error(String(e.message || e));
  process.exit(1);
}

term.on('key', (k) => {
  if (helpOpen) {
    helpOpen = false;
    screen.invalidate();
    return;
  }
  switch (k) {
    case 'a': case 'A': mode = 'aqua'; screen.invalidate(); break;
    case 't': case 'T': mode = 'terra'; screen.invalidate(); break;
    case 'z': case 'Z': mode = 'both'; screen.invalidate(); break;
    case 's': case 'S': {
      const on = sound.toggle();
      world.log(on ? 'Sound on. ♪' : 'Sound off.');
      break;
    }
    case ' ': paused = !paused; break;
    case '+': case '=': multIdx = Math.min(MULTS.length - 1, multIdx + 1); break;
    case '-': case '_': multIdx = Math.max(0, multIdx - 1); break;
    case '1': multIdx = 2; break;
    case '?': case 'h': case 'H': helpOpen = true; break;
    case 'd': case 'D': debug = !debug; screen.invalidate(); break;
    case 'q': case 'Q': case 'C-c': quit(); break;
  }
});

term.on('mouse', (m) => {
  if (m.type === 'move' || m.type === 'drag') {
    mouse = { x: m.x, y: m.y };
    return;
  }
  if (m.type === 'wheel') {
    multIdx = clamp(multIdx + (m.dy < 0 ? 1 : -1), 0, MULTS.length - 1);
    return;
  }
  if (m.type !== 'down') return;
  mouse = { x: m.x, y: m.y };
  if (helpOpen) {
    helpOpen = false;
    screen.invalidate();
    return;
  }
  const hit = scene.hitTest(world, m.x, m.y);
  if (!hit) return;
  if (m.btn === 2) {
    // plant a seed wherever you click
    if (hit.kind === 'plant') world.plantSeed(hit.p.zone, hit.p.x + 2);
    else if (hit.kind === 'animal') world.plantSeed(hit.a.zone, hit.a.x);
    else if (hit.zone === 'surface') world.plantSeed('aqua', hit.x, true);
    else if (hit.kind === 'space') world.plantSeed(hit.zone, hit.x);
    return;
  }
  if (hit.kind === 'animal') {
    sticky = { hit, until: Date.now() + 4000 };
    return;
  }
  if (hit.kind === 'plant') {
    world.shake(hit.p);
    return;
  }
  if (hit.zone === 'surface') {
    world.scare(hit.x);
    return;
  }
  world.feed(hit.zone, hit.x, hit.y);
});

term.on('resize', () => screen.invalidate());

function sfx(ev) {
  switch (ev.t) {
    case 'splash': sound.play('splash', 0.22); break;
    case 'bloop': sound.play('bloop', 0.25); break;
    case 'plop': sound.play('plop', 0.25); break;
    case 'eat': if (Math.random() < 0.35) sound.play('blub', 0.12); break;
    case 'chime': sound.play('chime', 0.2); break;
    case 'bird': sound.play('bird', 0.2); break;
  }
}

function hoverInfo() {
  if (sticky && Date.now() < sticky.until && !sticky.hit.a?.dead && world.animals.includes(sticky.hit.a)) return sticky.hit;
  if (sticky && Date.now() >= sticky.until) sticky = null;
  if (!mouse) return null;
  const hit = scene.hitTest(world, mouse.x, mouse.y);
  if (hit && (hit.kind === 'animal' || hit.kind === 'plant')) return hit;
  return null;
}

function hoverHint() {
  if (!mouse) return null;
  const hit = scene.hitTest(world, mouse.x, mouse.y);
  if (!hit) return null;
  if (hit.kind === 'animal') return SPECIES[hit.a.sp].name;
  if (hit.kind === 'plant') return FLORA[hit.p.sp].name;
  if (hit.zone === 'surface') return 'water surface — click to tap the glass';
  if (hit.zone === 'aqua') return 'click: drop flakes · right-click: plant';
  return 'click: scatter crumbs · right-click: plant';
}

const loop = setInterval(() => {
  const now = Date.now();
  let dtR = Math.min((now - lastT) / 1000, 0.5);
  lastT = now;
  frames++;
  if (now - fpsT >= 1000) {
    fps = frames;
    frames = 0;
    fpsT = now;
  }

  const mult = MULTS[multIdx];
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
    if (acc > 3) acc = 0; // shed lag rather than spiral
  }
  for (const ev of world.events) {
    scene.onEvent(ev);
    sfx(ev);
  }
  world.events.length = 0;

  const w = term.cols;
  const h = term.rows;
  screen.resize(w, h);
  if (w < 50 || h < 14) {
    screen.clear(0);
    screen.text(1, 1, 'terminal too small for a whole ecosystem…', -1, null);
    screen.text(1, 2, 'please enlarge (min 50x14). Q quits.', -1, null);
  } else {
    scene.update(paused ? 0 : dtR * Math.min(mult, 6), world);
    scene.draw(screen, world, mode);
    ui.drawTop(screen, world, { mult, paused, soundOn: sound.enabled });
    ui.drawBottom(screen, world, { mult, paused, soundOn: sound.enabled }, hoverHint());
    if (debug) ui.drawDebug(screen, world, { fps });
    const info = hoverInfo();
    if (info && !helpOpen) {
      const pos = mouse || { x: 2, y: 2 };
      ui.drawCard(screen, info, world, pos.x, pos.y);
    }
    if (helpOpen) ui.drawHelp(screen);
  }
  const out = screen.render();
  if (out) term.write('\x1b[?2026h' + out + '\x1b[?2026l');

  sound.tick(world, dtR, world.count('cricket'));
  if (now - lastSave > 20000) doSave();
}, 33);
