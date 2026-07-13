// HUD bars, help overlay, inspector card.
import { SPECIES, FLORA } from './species.js';
import { clamp, dimc, rgb } from './util.js';

const BAR_BG = rgb([22, 26, 34]);
const BAR_FG = rgb([170, 180, 195]);
const DIMTXT = rgb([110, 118, 132]);
const ACCENT = rgb([120, 200, 255]);

export function drawTop(scr, world, S) {
  scr.fill(0, 0, scr.w, 1, ' ', BAR_FG, BAR_BG);
  const icon = world.light > 0 ? '☀' : '☾';
  const rain = world.rain > 0 ? ' ≋' : '';
  const speed = S.paused ? '⏸ paused' : `⏵ ×${S.mult}`;
  let x = scr.text(1, 0, `◉ terminarium  `, ACCENT, BAR_BG) + 1;
  x += scr.text(x, 0, `${speed}  day ${world.day}  ${icon} ${world.todStr()}${rain}`, BAR_FG, BAR_BG);
  const msg = world.msgs[world.msgs.length - 1];
  if (msg && world.time - msg.t < 60) {
    const s = msg.s.length > scr.w - x - 4 ? msg.s.slice(0, scr.w - x - 5) + '…' : msg.s;
    scr.text(scr.w - s.length - 2, 0, s, rgb([235, 220, 160]), BAR_BG);
  }
}

export function drawBottom(scr, world, S, hoverText) {
  const y = scr.h - 1;
  scr.fill(0, y, scr.w, 1, ' ', BAR_FG, BAR_BG);
  const pop = world.popSummary();
  const nT = Math.round(world.nutrients.terra);
  const nA = Math.round(world.nutrients.aqua);
  let x = scr.text(1, y, `⌂ ${pop.terraAnimals}  ≋ ${pop.aquaAnimals}  ❦ ${pop.plants}  ⚘ ${nT}/${nA}`, BAR_FG, BAR_BG) + 2;
  if (hoverText) {
    const s = hoverText.length > scr.w - x - 30 ? hoverText.slice(0, scr.w - x - 31) + '…' : hoverText;
    scr.text(x, y, s, ACCENT, BAR_BG);
  }
  const keys = `♪${S.soundOn ? '✓' : '✗'}  [A/T/Z]view [±]speed [S]ound [?]help [Q]uit`;
  if (scr.w > x + keys.length + 20 || !hoverText) scr.text(scr.w - keys.length - 1, y, keys, DIMTXT, BAR_BG);
}

export function drawHelp(scr) {
  const lines = [
    ' terminarium — a small glass world ',
    '',
    ' A          dive into the aquarium',
    ' T          climb into the terrarium',
    ' Z          zoom back out to both worlds',
    ' + / -      speed up / slow down time',
    ' 1          back to real time (×1)',
    ' SPACE      pause the simulation',
    ' S          toggle sound',
    ' D          debug overlay',
    ' Q          save & quit',
    '',
    ' mouse      hover to inspect any being',
    ' click      sprinkle food (water: flakes, land: crumbs)',
    ' click plant  shake it (berries & leaves fall)',
    ' right-click  plant a seed there',
    ' wheel      change time speed',
    '',
    ' Everything eats, grows, breeds and dies —',
    ' even while you are away.        [any key]',
  ];
  const w = Math.max(...lines.map((l) => l.length)) + 4;
  const h = lines.length + 2;
  const x0 = Math.max(0, (scr.w - w) >> 1);
  const y0 = Math.max(0, (scr.h - h) >> 1);
  const bg = rgb([14, 18, 26]);
  const bfg = rgb([90, 140, 190]);
  scr.fill(x0, y0, w, h, ' ', BAR_FG, bg);
  for (let x = x0; x < x0 + w; x++) {
    scr.set(x, y0, x === x0 ? '╭' : x === x0 + w - 1 ? '╮' : '─', bfg, bg);
    scr.set(x, y0 + h - 1, x === x0 ? '╰' : x === x0 + w - 1 ? '╯' : '─', bfg, bg);
  }
  for (let y = y0 + 1; y < y0 + h - 1; y++) {
    scr.set(x0, y, '│', bfg, bg);
    scr.set(x0 + w - 1, y, '│', bfg, bg);
  }
  lines.forEach((l, i) => scr.text(x0 + 2, y0 + 1 + i, l, i === 0 ? ACCENT : BAR_FG, bg));
}

export function drawDebug(scr, world, S) {
  const s = ` fps ${S.fps}  animals ${world.animals.length}  plants ${world.plants.length}  detritus ${world.detritus.length}  nutrients t${world.nutrients.terra.toFixed(1)} a${world.nutrients.aqua.toFixed(1)} `;
  scr.text(1, 1, s, rgb([140, 250, 140]), rgb([10, 30, 10]));
}

export function drawCard(scr, hit, world, mx, my) {
  let lines;
  if (hit.kind === 'animal') {
    const a = hit.a;
    const d = SPECIES[a.sp];
    const stage = a.age < d.adultD ? 'juvenile' : a.age > a.lifeMax * 0.82 ? 'elder' : 'adult';
    const eFrac = clamp(a.e / d.eMax, 0, 1);
    const bar = '█'.repeat(Math.round(eFrac * 10)).padEnd(10, '░');
    lines = [
      `${d.name}`,
      `${stage} · ${a.age.toFixed(1)}d old`,
      `energy ${bar}`,
      d.blurb || '',
    ];
  } else if (hit.kind === 'plant') {
    const p = hit.p;
    const f = FLORA[p.sp];
    const state = p.age > p.lifeMax ? 'withering' : p.stage > 0.95 ? 'in full glory' : p.stage > 0.6 ? 'mature' : p.stage > 0.25 ? 'growing' : 'seedling';
    lines = [
      `${f.name}`,
      `${state} · ${Math.round(clamp(p.stage, 0, 1.15) * 100)}% grown · ${p.age.toFixed(1)}d`,
      f.blurb || '',
    ];
  } else return;
  const w = Math.min(scr.w - 2, Math.max(...lines.map((l) => l.length)) + 4);
  const h = lines.length + 2;
  let x0 = mx + 3;
  if (x0 + w > scr.w) x0 = mx - w - 2;
  x0 = clamp(x0, 0, scr.w - w);
  const y0 = clamp(my - 1, 1, scr.h - h - 1);
  const bg = rgb([16, 20, 30]);
  scr.fill(x0, y0, w, h, ' ', BAR_FG, bg);
  const bfg = rgb([90, 140, 190]);
  for (let x = x0; x < x0 + w; x++) {
    scr.set(x, y0, x === x0 ? '╭' : x === x0 + w - 1 ? '╮' : '─', bfg, bg);
    scr.set(x, y0 + h - 1, x === x0 ? '╰' : x === x0 + w - 1 ? '╯' : '─', bfg, bg);
  }
  for (let y = y0 + 1; y < y0 + h - 1; y++) {
    scr.set(x0, y, '│', bfg, bg);
    scr.set(x0 + w - 1, y, '│', bfg, bg);
  }
  lines.forEach((l, i) => scr.text(x0 + 2, y0 + 1 + i, l.slice(0, w - 4), i === 0 ? ACCENT : BAR_FG, bg));
}
