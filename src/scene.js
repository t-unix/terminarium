// Scene renderer: paints the world into the framebuffer, view layouts and
// zoom modes, cosmetic particles, mouse hit-testing.
import { SPECIES, FLORA, DAY, mirror, flowerTips, flowerColors } from './species.js';
import { clamp, lerp, rnd, pick, pev, mix, dimc, rgb, hash2, TAU } from './util.js';

const SKY_DAY_TOP = [88, 148, 208];
const SKY_DAY_BOT = [168, 205, 228];
const SKY_NIGHT_TOP = [8, 12, 36];
const SKY_NIGHT_BOT = [22, 30, 62];
const DAWN = [235, 140, 80];
const WATER_TOP = [24, 88, 138];
const WATER_BOT = [6, 28, 58];
const SOIL = [86, 62, 40];
const SOIL_TOP = [96, 78, 44];
const SAND = [150, 132, 96];

export class Scene {
  constructor() {
    this.parts = [];
    this.L = null;
    this.clouds = [
      { x: 12, row: 1, w: 10, s: 0.35 },
      { x: 55, row: 3, w: 14, s: 0.22 },
      { x: 85, row: 2, w: 8, s: 0.5 },
    ];
  }

  layout(mode, w, h) {
    const y0 = 1;
    const innerH = h - 2;
    let L = { mode, w, h };
    if (mode === 'both') {
      const terraH = Math.max(8, Math.floor((innerH - 1) * 0.52));
      L.surfaceY = y0 + terraH;
      L.terra = { y0, h: terraH };
      L.aqua = { y0: L.surfaceY + 1, h: innerH - 1 - terraH };
    } else if (mode === 'terra') {
      L.terra = { y0, h: innerH };
      L.surfaceY = -1;
      L.aqua = null;
    } else {
      L.surfaceY = y0;
      L.terra = null;
      L.aqua = { y0: y0 + 1, h: innerH - 1 };
    }
    if (L.terra) {
      L.terra.soilRows = Math.max(2, Math.round(L.terra.h * 0.14));
      L.terra.groundY = L.terra.y0 + L.terra.h - L.terra.soilRows - 1;
    }
    if (L.aqua) {
      L.aqua.bedRows = Math.max(1, Math.round(L.aqua.h * 0.09));
      L.aqua.bedTop = L.aqua.y0 + L.aqua.h - L.aqua.bedRows;
    }
    this.L = L;
    return L;
  }

  w2s(zone, x, y) {
    const L = this.L;
    const sx = Math.round((x / 100) * (L.w - 1));
    if (zone === 'terra') {
      if (!L.terra) return null;
      return { sx, sy: Math.round(L.terra.y0 + y * (L.terra.groundY - L.terra.y0)) };
    }
    if (!L.aqua) return null;
    return { sx, sy: Math.round(L.aqua.y0 + y * (L.aqua.bedTop - 1 - L.aqua.y0)) };
  }

  s2w(sx, sy) {
    const L = this.L;
    const x = clamp((sx / (L.w - 1)) * 100, 0, 100);
    if (sy === L.surfaceY) return { zone: 'surface', x, y: 0 };
    if (L.terra && sy >= L.terra.y0 && sy < L.terra.y0 + L.terra.h) {
      const y = clamp((sy - L.terra.y0) / Math.max(1, L.terra.groundY - L.terra.y0), 0, 1);
      return { zone: 'terra', x, y };
    }
    if (L.aqua && sy >= L.aqua.y0 && sy < L.aqua.y0 + L.aqua.h) {
      const y = clamp((sy - L.aqua.y0) / Math.max(1, L.aqua.bedTop - 1 - L.aqua.y0), 0, 1);
      return { zone: 'aqua', x, y };
    }
    return null;
  }

  visible(zone) {
    return zone === 'terra' ? !!this.L.terra : !!this.L.aqua;
  }

  // ------------------------------------------------------------------ draw
  draw(scr, world, mode) {
    const L = this.layout(mode, scr.w, scr.h);
    const t = world.time;
    const light = world.light;
    scr.clear(rgb([0, 0, 0]));
    if (L.terra) this.drawTerra(scr, world, t, light);
    if (L.surfaceY >= 0) this.drawSurface(scr, world, t, light);
    if (L.aqua) this.drawAqua(scr, world, t, light);
    this.drawParts(scr, world);
  }

  drawTerra(scr, world, t, light) {
    const L = this.L;
    const T = L.terra;
    const skyH = Math.max(1, T.groundY - T.y0);
    const night = light < 0.28;
    // sky gradient + dawn/dusk tint
    const tod = world.tod;
    const twilight = Math.exp(-(((tod - 0.25) % 1) ** 2) / 0.002) + Math.exp(-(((tod - 0.75) % 1) ** 2) / 0.002);
    for (let y = T.y0; y <= T.groundY; y++) {
      const rowT = (y - T.y0) / skyH;
      let col = mix(mix(SKY_NIGHT_TOP, SKY_DAY_TOP, light), mix(SKY_NIGHT_BOT, SKY_DAY_BOT, light), rowT);
      if (twilight > 0.05) col = mix(col, DAWN, clamp(twilight * rowT * 0.65, 0, 0.65));
      const bgc = rgb(col);
      for (let x = 0; x < L.w; x++) {
        let ch = ' ';
        let fg = -1;
        if (night && hash2(x * 7, y * 13) > 0.986) {
          const tw = hash2(x, y + ((t * 1.5) | 0));
          ch = tw > 0.6 ? '·' : ' ';
          fg = rgb(dimc([220, 220, 255], 0.5 + tw * 0.5));
        }
        scr.set(x, y, ch, fg, bgc);
      }
    }
    // sun / moon on an arc
    const arc = (frac, glyph, col) => {
      const px = Math.round(frac * (L.w - 1));
      const py = T.y0 + Math.round((1 - Math.sin(Math.PI * frac)) * (skyH * 0.55));
      scr.set(px, clamp(py, T.y0, T.groundY - 1), glyph, rgb(col), null);
    };
    if (tod > 0.25 && tod < 0.75) arc((tod - 0.25) / 0.5, '☀', [255, 220, 90]);
    else arc(((tod + 0.25) % 1) / 0.5, '☾', [225, 225, 200]);
    // clouds
    for (const c of this.clouds) {
      const cx = Math.round((c.x + t * c.s) % (L.w + 24)) - 12;
      const cy = T.y0 + c.row;
      if (cy >= T.groundY) continue;
      const cf = rgb(dimc([228, 232, 240], 0.35 + 0.65 * light));
      for (let i = 0; i < c.w; i++) {
        const wob = hash2(i, c.row * 31);
        if (wob > 0.2) scr.set(cx + i, cy, wob > 0.72 ? '▒' : '░', cf, null);
        if (wob > 0.65 && cy + 1 < T.groundY) scr.set(cx + i - 1, cy + 1, '░', cf, null);
      }
    }
    // rain streaks
    if (world.rain > 0) {
      const rf = rgb([120, 160, 210]);
      const step = ((t * 9) | 0);
      for (let x = 0; x < L.w; x += 1) {
        const hsh = hash2(x, step);
        if (hsh < 0.16) {
          const ry = T.y0 + ((hash2(x * 3, step * 7) * skyH) | 0);
          scr.set(x, ry, '╵', rf, null);
          scr.set(x, ry + 1 <= T.groundY ? ry + 1 : ry, '·', rf, null);
        }
      }
    }
    // ground + soil
    const soilY0 = T.groundY + 1;
    for (let x = 0; x < L.w; x++) {
      scr.set(x, T.groundY, ' ', -1, rgb(dimc(SOIL_TOP, 0.5 + 0.5 * light)));
      for (let y = soilY0; y < T.y0 + T.h; y++) {
        const depth = (y - soilY0 + 1) / T.soilRows;
        const c = dimc(SOIL, (1 - depth * 0.45) * (0.45 + 0.55 * light));
        const hsh = hash2(x * 3, y * 5);
        scr.set(x, y, hsh > 0.88 ? '·' : ' ', rgb(dimc(c, 0.6)), rgb(c));
      }
    }
    this.drawPlants(scr, world, 'terra', t, light);
    this.drawDetritus(scr, world, 'terra', light);
    this.drawAnimals(scr, world, 'terra', t, light);
  }

  drawSurface(scr, world, t, light) {
    const L = this.L;
    const fg = rgb(dimc([110, 195, 235], 0.35 + 0.65 * light));
    const bg = rgb(dimc(WATER_TOP, 0.5 + 0.5 * light));
    for (let x = 0; x < L.w; x++) {
      const ph = Math.sin(x * 0.55 + t * 1.9) + Math.sin(x * 0.23 - t * 1.1);
      scr.set(x, L.surfaceY, ph > 0.5 ? '≈' : '~', fg, bg);
    }
  }

  drawAqua(scr, world, t, light) {
    const L = this.L;
    const A = L.aqua;
    const wh = Math.max(1, A.bedTop - 1 - A.y0);
    const lf = 0.35 + 0.65 * light;
    for (let y = A.y0; y < A.bedTop; y++) {
      const depth = (y - A.y0) / wh;
      const base = dimc(mix(WATER_TOP, WATER_BOT, depth), lf);
      for (let x = 0; x < L.w; x++) {
        let c = base;
        // gentle god-rays by day
        if (light > 0.3 && (x + y * 2 + ((t * 2.5) | 0)) % 19 < 2) c = dimc(base, 1.18);
        scr.set(x, y, ' ', -1, rgb(c));
      }
    }
    // sandy bed
    for (let y = A.bedTop; y < A.y0 + A.h; y++) {
      for (let x = 0; x < L.w; x++) {
        const hsh = hash2(x * 5, y * 3);
        const c = dimc(SAND, (0.75 + hsh * 0.25) * lf * 0.9);
        scr.set(x, y, hsh > 0.9 ? '∘' : hsh > 0.82 ? '·' : ' ', rgb(dimc(c, 0.55)), rgb(c));
      }
    }
    this.drawPlants(scr, world, 'aqua', t, light);
    this.drawDetritus(scr, world, 'aqua', light);
    this.drawAnimals(scr, world, 'aqua', t, light);
  }

  // ------------------------------------------------------------------ flora
  drawPlants(scr, world, zone, t, light) {
    const L = this.L;
    const base = zone === 'terra' ? L.terra.groundY : L.aqua.bedTop - 1;
    const top = zone === 'terra' ? L.terra.y0 : L.aqua.y0;
    const zoneH = base - top;
    const list = world.pl ? world.pl[zone] : world.plants.filter((p) => p.zone === zone);
    const sorted = [...list].sort((a, b) => FLORA[b.sp].maxH - FLORA[a.sp].maxH);
    for (const p of sorted) this.drawPlant(scr, p, base, top, zoneH, t, light);
  }

  drawPlant(scr, p, base, top, zoneH, t, light) {
    const f = FLORA[p.sp];
    const L = this.L;
    const px = Math.round((p.x / 100) * (L.w - 1));
    const stage = clamp(p.stage, 0, 1.15);
    const h = Math.max(1, Math.round(stage * f.maxH * zoneH));
    const withering = p.age > p.lifeMax;
    let col = mix([170, 220, 120], f.color, clamp(stage * 1.4, 0, 1));
    if (withering) col = mix(col, [150, 118, 60], 0.7);
    col = dimc(col, 0.45 + 0.55 * light);
    const fg = rgb(col);
    const S = (x, y, ch, c = fg) => {
      if (y >= top && y <= base) scr.set(x, y, ch, c, null);
    };
    switch (f.form) {
      case 'mat': {
        const w = Math.max(1, Math.round(stage * 11));
        for (let dx = -(w >> 1); dx <= w >> 1; dx++) {
          if (hash2(px + dx, p.id) > 0.15) S(px + dx, base, hash2(dx, p.id * 3) > 0.5 ? '▒' : '░');
        }
        break;
      }
      case 'duck': {
        const dx = Math.round(Math.sin(t * 0.25 + p.ph) * 3);
        const y = this.L.surfaceY >= 0 ? this.L.surfaceY : top;
        if (y >= 0) {
          scr.set(px + dx, y, '•', fg, null);
          if (stage > 0.6) scr.set(px + dx + 1, y, '•', fg, null);
        }
        break;
      }
      case 'tuft': {
        const tip = f.tip || "'";
        if (h === 1) S(px, base, tip === '♣' ? '♣' : '"');
        else {
          for (let i = 1; i < h; i++) S(px, base - i, '|');
          S(px - 1, base, '\\');
          S(px, base, '|');
          S(px + 1, base, '/');
          S(px, base - h, tip);
        }
        break;
      }
      case 'stalk': {
        for (let i = 0; i < h; i++) {
          S(px, base - i, '|');
          if (i > 0 && i % 2 === 0 && i < h - 1) S(px + (i % 4 === 0 ? -1 : 1), base - i, i % 4 === 0 ? '`' : '´');
        }
        if (stage > 0.55 && !withering) {
          const fi = p.id % flowerTips.length;
          S(px, base - h, flowerTips[fi], rgb(dimc(flowerColors[p.id % flowerColors.length], 0.5 + 0.5 * light)));
        } else S(px, base - h, '·');
        break;
      }
      case 'fern': {
        for (let i = 0; i < h; i++) {
          const y = base - i;
          S(px, y, '|');
          const k = Math.min(3, 1 + ((h - 1 - i) >> 1));
          for (let j = 1; j <= k; j++) {
            S(px - j, y, '\\');
            S(px + j, y, '/');
          }
        }
        break;
      }
      case 'bush': {
        const bh = Math.max(1, Math.min(h, 4));
        for (let dy = 0; dy < bh; dy++) {
          const halfw = Math.max(1, Math.round((bh - dy * 0.7) * 1.6));
          for (let dx = -halfw; dx <= halfw; dx++) {
            const hsh = hash2(px + dx * 3, (base - dy) * 7 + p.id);
            if (hsh > 0.3) {
              if (stage > 0.8 && hsh > 0.9 && !withering) S(px + dx, base - dy, '•', rgb(dimc([220, 60, 70], 0.5 + 0.5 * light)));
              else S(px + dx, base - dy, hsh > 0.62 ? '▒' : '░', rgb(dimc(col, 0.75 + hsh * 0.3)));
            }
          }
        }
        break;
      }
      case 'tree': {
        const trunkH = Math.max(1, Math.round(h * 0.42));
        const canopyH = Math.max(1, h - trunkH);
        const trunkC = rgb(dimc([120, 85, 50], 0.45 + 0.55 * light));
        for (let i = 0; i < trunkH + 1; i++) S(px, base - i, '║', trunkC);
        const cy = base - trunkH - Math.floor(canopyH / 2);
        const ry = Math.max(1, Math.ceil(canopyH / 2));
        const rx = Math.max(2, Math.round(canopyH * 1.5));
        for (let dy = -ry; dy <= ry; dy++) {
          const y = cy + dy;
          const halfw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / (ry + 0.4)) ** 2)));
          for (let dx = -halfw; dx <= halfw; dx++) {
            const hsh = hash2((px + dx) * 3 + p.id, y * 11);
            if (hsh > 0.14) {
              const shade = dimc(col, 0.7 + 0.3 * hsh - (dy > 0 ? 0.15 : 0));
              S(px + dx, y, hsh > 0.6 ? '▓' : '▒', rgb(shade));
            }
          }
        }
        break;
      }
      case 'ribbon': {
        for (let i = 0; i < h; i++) {
          const off = Math.sin(t * 0.85 + p.ph + i * 0.42) * (0.4 + (1.4 * i) / h);
          const x = px + Math.round(off);
          S(x, base - i, Math.abs(off) < 0.5 ? '|' : off > 0 ? ')' : '(');
        }
        break;
      }
      case 'fuzz': {
        for (let i = 0; i < h; i++) {
          const x = px + (((hash2(i * 7, p.id) * 3) | 0) - 1);
          S(x, base - i, '*', rgb(dimc(col, 0.7 + hash2(i, p.id) * 0.4)));
        }
        break;
      }
      case 'sword': {
        for (const j of [-2, -1, 0, 1, 2]) {
          const bh = Math.max(1, Math.round(h * (1 - Math.abs(j) * 0.22)));
          for (let i = 0; i < bh; i++) {
            const x = px + Math.round((j * i) / Math.max(2, bh));
            S(x, base - i, j < 0 ? '\\' : j > 0 ? '/' : '|');
          }
        }
        break;
      }
      case 'lily': {
        for (let i = 0; i < h; i++) {
          const off = Math.sin(t * 0.6 + p.ph + i * 0.3) * 1.1;
          S(px + Math.round(off), base - i, Math.abs(off) < 0.5 ? '|' : off > 0 ? ')' : '(');
        }
        if (stage > 0.62 && this.L.surfaceY >= 0) {
          const y = this.L.surfaceY;
          scr.set(px - 1, y, '▬', fg, null);
          scr.set(px, y, '▬', fg, null);
          scr.set(px + 1, y, '▬', fg, null);
          if (stage > 0.92) scr.set(px, y, '✿', rgb(dimc([255, 150, 190], 0.5 + 0.5 * light)), null);
        }
        break;
      }
    }
  }

  // ------------------------------------------------------------------ fauna
  drawDetritus(scr, world, zone, light) {
    const KIND = {
      flake: ['∙', [235, 225, 190]],
      crumb: ['∙', [215, 185, 130]],
      berry: ['•', [220, 70, 80]],
      leaf: ['~', [200, 140, 60]],
      corpse: ['×', [160, 160, 150]],
    };
    for (const d of world.detritus) {
      if (d.zone !== zone || !this.visible(zone)) continue;
      const [ch, c] = KIND[d.kind] || KIND.flake;
      const pos = this.w2s(zone, d.x, d.y);
      if (pos) scr.set(pos.sx, pos.sy, ch, rgb(dimc(c, 0.45 + 0.55 * light)), null);
    }
  }

  drawAnimals(scr, world, zone, t, light) {
    const list = (world.zl ? world.zl[zone] : world.animals.filter((a) => a.zone === zone)).slice();
    list.sort((a, b) => {
      const la = SPECIES[a.sp].layer === 'soil' ? -1 : SPECIES[a.sp].size;
      const lb = SPECIES[b.sp].layer === 'soil' ? -1 : SPECIES[b.sp].size;
      return la - lb;
    });
    for (const a of list) this.drawAnimal(scr, a, t, light, world);
  }

  animalScreenPos(a, t) {
    const d = SPECIES[a.sp];
    const pos = this.w2s(a.zone, a.x, a.y);
    if (!pos) return null;
    let { sx, sy } = pos;
    const L = this.L;
    if (a.zone === 'terra' && d.layer === 'soil' && L.terra) sy = Math.min(L.terra.y0 + L.terra.h - 1, L.terra.groundY + 1 + (a.id % Math.max(1, L.terra.soilRows - 1)));
    if (d.flags.hop && Math.abs(a.vx) > 0.05) {
      const cyc = (t * 2.1 + a.ph) % 1;
      if (cyc < 0.38) sy -= 1;
    }
    return { sx, sy };
  }

  drawAnimal(scr, a, t, light, world) {
    const d = SPECIES[a.sp];
    const pos = this.animalScreenPos(a, t);
    if (!pos) return;
    const adult = a.age >= d.adultD;
    let art = adult ? d.art.a : d.art.j;
    if (adult && (a.vx || 0) < -0.02) art = d.art.aL || mirror(art);
    let col = d.color;
    if (d.flags.glow) {
      if (light < 0.3) {
        const pulse = 0.55 + 0.45 * Math.sin(t * 3 + a.ph);
        art = pulse > 0.55 ? '✺' : '·';
        col = dimc([255, 245, 130], 0.5 + 0.5 * pulse);
      } else col = [140, 140, 120];
    } else {
      col = dimc(col, a.age > a.lifeMax * 0.82 ? 0.42 + 0.38 * light : 0.55 + 0.45 * light);
    }
    const fg = rgb(col);
    const chars = [...art];
    let width = 0;
    for (const ch of chars) width += ch.codePointAt(0) >= 0x1f000 ? 2 : 1;
    let x = pos.sx - (width >> 1);
    const L = this.L;
    const yMin = a.zone === 'terra' ? L.terra.y0 : L.aqua.y0;
    const yMax = a.zone === 'terra' ? L.terra.y0 + L.terra.h - 1 : L.aqua.y0 + L.aqua.h - 1;
    const sy = clamp(pos.sy, yMin, yMax);
    for (const ch of chars) {
      if (ch !== ' ') scr.set(x, sy, ch, fg, null);
      x += ch.codePointAt(0) >= 0x1f000 ? 2 : 1;
    }
  }

  // ------------------------------------------------------------------ particles
  onEvent(ev) {
    const add = (n, mk) => {
      for (let i = 0; i < n; i++) this.parts.push(mk(i));
    };
    switch (ev.t) {
      case 'splash':
        add(5, () => ({ zone: 'aqua', x: ev.x + rnd(-1.5, 1.5), y: 0.02, vy: -rnd(0.1, 0.3), vx: rnd(-1, 1), ttl: 0.7, ch: '˚', fg: [200, 230, 250], grav: 0.8 }));
        this.parts.push({ ripple: true, x: ev.x, r: 0, ttl: 0.9, fg: [170, 215, 240] });
        break;
      case 'bloop':
        add(4, () => ({ zone: 'aqua', x: ev.x + rnd(-1, 1), y: clamp(ev.y + rnd(0, 0.1), 0.02, 1), vy: -0.06, vx: 0, ttl: 2.2, ch: '°', fg: [190, 220, 240] }));
        break;
      case 'plop':
        add(3, () => ({ zone: 'terra', x: ev.x + rnd(-1.5, 1.5), y: 0.97, vy: -rnd(0.05, 0.15), vx: rnd(-0.8, 0.8), ttl: 0.5, ch: '·', fg: [200, 180, 140], grav: 0.6 }));
        break;
      case 'eat':
        this.parts.push({ zone: ev.zone, x: ev.x, y: ev.y, vy: -0.03, vx: 0, ttl: 0.5, ch: '✦', fg: [255, 235, 130] });
        break;
      case 'chime':
        this.parts.push({ zone: ev.zone, x: ev.x, y: clamp(ev.y, 0.05, 1), vy: -0.05, vx: 0, ttl: 1.4, ch: '✧', fg: [200, 240, 255] });
        break;
    }
  }

  update(simDt, world) {
    // ambient bubbles from the depths
    if (this.L && this.L.aqua && pev(0.7, simDt)) {
      this.parts.push({ zone: 'aqua', x: rnd(3, 97), y: rnd(0.5, 0.98), vy: -rnd(0.05, 0.09), vx: 0, ttl: rnd(4, 9), ch: pick(['°', 'º', '∘']), fg: [170, 205, 235] });
    }
    for (const p of this.parts) {
      p.ttl -= simDt;
      if (p.ripple) {
        p.r += simDt * 6;
        continue;
      }
      if (p.grav) p.vy += p.grav * simDt;
      p.x += (p.vx || 0) * simDt;
      p.y += p.vy * simDt;
      if (p.zone === 'aqua' && p.y <= 0.01 && p.vy < 0) p.ttl = Math.min(p.ttl, 0.1); // bubble pops at surface
    }
    this.parts = this.parts.filter((p) => p.ttl > 0);
    if (this.parts.length > 220) this.parts.splice(0, this.parts.length - 220);
  }

  drawParts(scr, world) {
    const light = 0.45 + 0.55 * world.light;
    for (const p of this.parts) {
      if (p.ripple) {
        if (this.L.surfaceY < 0) continue;
        const r = Math.round(p.r);
        const sx = Math.round((p.x / 100) * (this.L.w - 1));
        scr.set(sx - r, this.L.surfaceY, '∘', rgb(dimc(p.fg, light)), null);
        scr.set(sx + r, this.L.surfaceY, '∘', rgb(dimc(p.fg, light)), null);
        continue;
      }
      if (!this.visible(p.zone)) continue;
      const pos = this.w2s(p.zone, clamp(p.x, 0, 100), clamp(p.y, 0, 1));
      if (pos) scr.set(pos.sx, pos.sy, p.ch, rgb(dimc(p.fg, light)), null);
    }
  }

  // ------------------------------------------------------------------ hit testing
  hitTest(world, sx, sy) {
    const loc = this.s2w(sx, sy);
    if (!loc) return null;
    let best = null;
    let bd = 9;
    for (const a of world.animals) {
      if (!this.visible(a.zone)) continue;
      const pos = this.animalScreenPos(a, world.time);
      if (!pos) continue;
      const dx = Math.abs(pos.sx - sx);
      const dy = Math.abs(pos.sy - sy);
      const q = dx * dx + dy * dy * 4;
      if (dx <= 3 && dy <= 1 && q < bd) {
        bd = q;
        best = { kind: 'animal', a };
      }
    }
    if (best) return best;
    for (const p of world.plants) {
      if (!this.visible(p.zone)) continue;
      const f = FLORA[p.sp];
      const px = Math.round((p.x / 100) * (this.L.w - 1));
      if (Math.abs(px - sx) > 3) continue;
      const zone = p.zone;
      const base = zone === 'terra' ? this.L.terra.groundY : this.L.aqua.bedTop - 1;
      const top = zone === 'terra' ? this.L.terra.y0 : this.L.aqua.y0;
      const h = Math.max(1, Math.round(clamp(p.stage, 0, 1.15) * f.maxH * (base - top)));
      if (sy <= base && sy >= base - h) return { kind: 'plant', p };
    }
    return { kind: 'space', ...loc };
  }
}
