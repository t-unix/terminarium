// The living world: ecology, behavior, life cycles, nutrients, weather.
import { DAY, SPECIES, FLORA, dietOf, predsOf } from './species.js';
import { clamp, lerp, rnd, irnd, pick, pev, dist2, TAU } from './util.js';

export const YS = 24; // vertical scale: 1.0 of zone height ~ 24 horizontal units
const EAT_R2 = 1.9 * 1.9;
const ZONE_ANIMAL_CAP = 230;

const SEED_WEIGHTS = {
  terra: [['grass', 3], ['clover', 2], ['flower', 2], ['fern', 1.5], ['moss', 1.5], ['bush', 0.7], ['tree', 0.3]],
  aqua: [['vallisneria', 2], ['sword', 1.5], ['hornwort', 1.5], ['algae', 1], ['lily', 0.7]],
};

function weighted(list) {
  let tot = 0;
  for (const [, w] of list) tot += w;
  let r = Math.random() * tot;
  for (const [id, w] of list) {
    r -= w;
    if (r <= 0) return id;
  }
  return list[0][0];
}

export class World {
  constructor(state) {
    this.time = 0;
    this.nextId = 1;
    this.animals = [];
    this.plants = [];
    this.detritus = [];
    this.msgs = [];
    this.events = [];
    this.nutrients = { terra: 60, aqua: 60 };
    this.counts = {};
    this.rain = 0; // seconds of rain remaining
    this._upkeepT = 0;
    this._prevCounts = {};
    this.stats = { born: 0, died: 0 };
    if (state) this._hydrate(state);
    else this._genesis();
    this._rebuild();
  }

  // ---- time ----------------------------------------------------------------
  get day() {
    return Math.floor(this.time / DAY);
  }
  get tod() {
    return (this.time % DAY) / DAY; // 0 = midnight
  }
  get light() {
    const t = this.tod;
    if (t < 0.25 || t > 0.75) return 0;
    return clamp(Math.sin(((t - 0.25) / 0.5) * Math.PI), 0, 1);
  }
  todStr() {
    const mins = Math.floor(this.tod * 24 * 60);
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }

  log(s) {
    this.msgs.push({ t: this.time, s });
    if (this.msgs.length > 8) this.msgs.shift();
  }
  ev(t, zone, x, y = 0.5) {
    if (this.events.length < 40) this.events.push({ t, zone, x, y });
  }

  count(sp) {
    return this.counts[sp] || 0;
  }

  // ---- creation --------------------------------------------------------------
  spawnAnimal(sp, opts = {}) {
    const d = SPECIES[sp];
    const zone = opts.zone || d.zone;
    const layer = d.layer;
    let y = opts.y;
    if (y == null) y = layer === 'ground' || layer === 'bed' || layer === 'soil' ? 1 : rnd(d.band[0], d.band[1]);
    const a = {
      id: this.nextId++,
      sp,
      zone,
      x: clamp(opts.x ?? rnd(4, 96), 1, 99),
      y,
      vx: 0,
      vy: 0,
      age: opts.age ?? 0,
      lifeMax: d.lifeD * rnd(0.85, 1.2),
      e: d.eMax * rnd(0.5, 0.72),
      cd: d.repro.cdD * DAY * rnd(0.3, 1),
      think: rnd(0.5),
      st: 'wander',
      tgt: null,
      wx: null,
      wy: null,
      ph: rnd(TAU),
      diveT: 0,
    };
    this.animals.push(a);
    this.counts[sp] = (this.counts[sp] || 0) + 1; // keep same-tick breeding honest
    return a;
  }

  spawnPlant(sp, opts = {}) {
    const f = FLORA[sp];
    const p = {
      id: this.nextId++,
      sp,
      zone: opts.zone || f.zone,
      x: clamp(opts.x ?? rnd(3, 97), 1, 99),
      stage: opts.stage ?? 0.04,
      age: opts.age ?? 0,
      lifeMax: f.lifeD * rnd(0.85, 1.25),
      ph: rnd(TAU),
    };
    this.plants.push(p);
    return p;
  }

  addDetritus(zone, x, y, amt, kind) {
    this.detritus.push({ zone, x: clamp(x, 1, 99), y: clamp(y, 0, 1), amt, kind });
    if (this.detritus.length > 170) this.detritus.splice(0, 10);
  }

  _genesis() {
    const T = (sp, n, o = {}) => { for (let i = 0; i < n; i++) this.spawnAnimal(sp, { age: SPECIES[sp].adultD * rnd(0.5, 2), ...o }); };
    const F = (sp, n, st) => { for (let i = 0; i < n; i++) this.spawnPlant(sp, { stage: st ?? rnd(0.4, 0.95), age: FLORA[sp].lifeD * rnd(0.1, 0.4) }); };
    // aquarium flora & fauna
    F('algae', 8); F('vallisneria', 4); F('hornwort', 2); F('sword', 3); F('lily', 1); F('duckweed', 5);
    T('tetra', 6); T('guppy', 4); T('shrimp', 4); T('snail', 2); T('catfish', 1); T('angelfish', 1);
    T('tadpole', 2, { age: 0.2 }); T('mosqlarva', 4, { age: 0.1 }); T('nymph', 1, { age: 0.3 });
    // terrarium flora & fauna
    F('moss', 5); F('grass', 10); F('clover', 4); F('fern', 3); F('flower', 4); F('bush', 1, 0.7); F('tree', 1, 0.45);
    T('springtail', 6); T('ant', 5); T('cricket', 3); T('grasshopper', 2); T('caterpillar', 2, { age: 0.1 });
    T('beetle', 2); T('worm', 3); T('firefly', 3); T('butterfly', 1); T('mosquito', 2); T('dragonfly', 1);
    T('frog', 1); T('gecko', 1);
    this.log('A new world settles into its glass…');
  }

  // ---- persistence -----------------------------------------------------------
  serialize() {
    return {
      time: this.time,
      nextId: this.nextId,
      nutrients: this.nutrients,
      rain: this.rain,
      animals: this.animals.map((a) => ({ sp: a.sp, zone: a.zone, x: +a.x.toFixed(2), y: +a.y.toFixed(3), age: +a.age.toFixed(3), lifeMax: +a.lifeMax.toFixed(2), e: +a.e.toFixed(1), cd: Math.round(a.cd), diveT: Math.round(a.diveT || 0) })),
      plants: this.plants.map((p) => ({ sp: p.sp, zone: p.zone, x: +p.x.toFixed(2), stage: +p.stage.toFixed(3), age: +p.age.toFixed(2), lifeMax: +p.lifeMax.toFixed(1), ph: +p.ph.toFixed(2) })),
      detritus: this.detritus.map((d) => ({ zone: d.zone, x: +d.x.toFixed(1), y: +d.y.toFixed(2), amt: +d.amt.toFixed(1), kind: d.kind })),
      msgs: this.msgs.slice(-5),
    };
  }

  _hydrate(s) {
    this.time = s.time || 0;
    this.nextId = s.nextId || 1;
    this.nutrients = s.nutrients || { terra: 60, aqua: 60 };
    this.rain = s.rain || 0;
    this.msgs = s.msgs || [];
    for (const a of s.animals || []) {
      if (!SPECIES[a.sp]) continue;
      const na = this.spawnAnimal(a.sp, { zone: a.zone, x: a.x, y: a.y, age: a.age });
      na.lifeMax = a.lifeMax;
      na.e = a.e;
      na.cd = a.cd;
      na.diveT = a.diveT || 0;
    }
    for (const p of s.plants || []) {
      if (!FLORA[p.sp]) continue;
      const np = this.spawnPlant(p.sp, { zone: p.zone, x: p.x, stage: p.stage, age: p.age });
      np.lifeMax = p.lifeMax;
      np.ph = p.ph;
    }
    for (const d of s.detritus || []) this.addDetritus(d.zone, d.x, d.y, d.amt, d.kind);
  }

  // ---- user interaction -------------------------------------------------------
  feed(zone, x, y) {
    if (zone === 'aqua') {
      for (let i = 0; i < 6; i++) this.addDetritus('aqua', x + rnd(-2.5, 2.5), Math.max(0.02, y + rnd(-0.03, 0.03)), 5, 'flake');
      this.ev('bloop', zone, x, y);
    } else {
      for (let i = 0; i < 5; i++) this.addDetritus('terra', x + rnd(-2.5, 2.5), Math.min(y, 0.9), 5, 'crumb');
      this.ev('plop', zone, x, y);
    }
    this.log(zone === 'aqua' ? 'Flakes drift down through the water…' : 'Crumbs scatter across the ground…');
  }

  plantSeed(zone, x, surface = false) {
    let sp;
    if (surface) sp = 'duckweed';
    else sp = weighted(SEED_WEIGHTS[zone]);
    const f = FLORA[sp];
    if (this.plants.filter((p) => p.sp === sp).length >= f.cap) {
      this.log(`No room for more ${f.name.toLowerCase()} here.`);
      return null;
    }
    this.spawnPlant(sp, { zone, x: x + rnd(-1, 1) });
    this.ev('plop', zone, x, 1);
    this.log(`You planted ${f.name.toLowerCase()}. 🌱`);
    return sp;
  }

  shake(p) {
    const f = FLORA[p.sp];
    if (p.sp === 'bush' && p.stage > 0.65) {
      for (let i = 0; i < irnd(1, 2); i++) this.addDetritus('terra', p.x + rnd(-2, 2), 0.9, 6, 'berry');
      this.log('Ripe berries tumble from the bush.');
    } else if (p.sp === 'tree' && p.stage > 0.4) {
      for (let i = 0; i < irnd(1, 3); i++) this.addDetritus('terra', p.x + rnd(-4, 4), rnd(0.3, 0.6), 4, 'leaf');
      this.log('Leaves flutter down from the oak.');
    } else {
      this.log(`The ${f.name.toLowerCase()} rustles softly.`);
    }
    this.ev('plop', p.zone, p.x, 1);
  }

  scare(x) {
    for (const a of this.animals) {
      if (a.zone !== 'aqua') continue;
      if (Math.abs(a.x - x) < 14 && a.y < 0.4) {
        a.st = 'flee';
        a.fx = clamp(a.x + (a.x < x ? -20 : 20), 1, 99);
        a.fy = clamp(a.y + 0.3, 0, 1);
        a.think = 1.2;
      }
    }
    this.ev('splash', 'aqua', x, 0);
  }

  // ---- main tick ---------------------------------------------------------------
  tick(dt) {
    this.time += dt;
    const light = this.light;

    // weather
    if (this.rain > 0) {
      this.rain -= dt;
      this.nutrients.terra += 0.9 * (dt / DAY) * 40;
      this.nutrients.aqua += 0.9 * (dt / DAY) * 18;
      if (this.rain <= 0) this.log('The rain eases off.');
    } else if (pev(1 / (2.5 * DAY), dt)) {
      this.rain = rnd(40, 130);
      this.log('Rain patters on the canopy… 🌧');
    }
    // baseline nutrient regeneration
    this.nutrients.terra += 3 * (dt / DAY);
    this.nutrients.aqua += 3 * (dt / DAY);

    this._rebuild();
    this._tickPlants(dt, light);
    this._tickDetritus(dt);
    this._tickAnimals(dt, light);

    this._upkeepT -= dt;
    if (this._upkeepT <= 0) {
      this._upkeepT = 2;
      this._upkeep();
    }

    this.nutrients.terra = clamp(this.nutrients.terra, 0, 150);
    this.nutrients.aqua = clamp(this.nutrients.aqua, 0, 150);
  }

  _rebuild() {
    this.zl = { aqua: [], terra: [] };
    this.counts = {};
    for (const a of this.animals) {
      this.zl[a.zone].push(a);
      this.counts[a.sp] = (this.counts[a.sp] || 0) + 1;
    }
    this.pl = { aqua: [], terra: [] };
    for (const p of this.plants) this.pl[p.zone].push(p);
  }

  // ---- plants -----------------------------------------------------------------
  _tickPlants(dt, light) {
    const gone = [];
    for (const p of this.plants) {
      const f = FLORA[p.sp];
      p.age += dt / DAY;
      const lightF = p.zone === 'aqua' ? 0.3 + 0.7 * light : 0.15 + 0.85 * light;
      const pool = this.nutrients[p.zone];
      const nutF = pool > 2 ? 1 : pool / 2;
      if (p.age < p.lifeMax && p.stage < 1.15) {
        const g = (dt / (f.growD * DAY)) * lightF * nutF;
        p.stage = Math.min(1.15, p.stage + g);
        this.nutrients[p.zone] -= g * f.nut;
      }
      if (p.age >= p.lifeMax) {
        p.stage -= dt / (0.3 * DAY);
        if (p.stage <= 0.03) {
          gone.push(p);
          this.addDetritus(p.zone, p.x, p.zone === 'terra' ? 0.95 : 0.9, f.nut * 2.5, 'leaf');
          continue;
        }
      } else if (p.stage <= 0.015) {
        gone.push(p);
        continue;
      }
      // seeding
      if (p.stage > 0.72 && pev(1 / (f.seedD * DAY), dt)) {
        if (this.counts && this.pl[p.zone].filter((q) => q.sp === p.sp).length < f.cap) {
          this.spawnPlant(p.sp, { zone: p.zone, x: p.x + rnd(-14, 14) });
        }
      }
      // mature trees shed leaves; bushes drop the odd berry
      if (p.sp === 'tree' && p.stage > 0.5 && pev(1.6 / DAY, dt)) {
        this.addDetritus('terra', p.x + rnd(-5, 5), rnd(0.3, 0.6), 4, 'leaf');
      }
      if (p.sp === 'bush' && p.stage > 0.8 && pev(0.8 / DAY, dt)) {
        this.addDetritus('terra', p.x + rnd(-2, 2), 0.9, 6, 'berry');
      }
    }
    if (gone.length) this.plants = this.plants.filter((p) => !gone.includes(p));
  }

  // ---- detritus -----------------------------------------------------------------
  _tickDetritus(dt) {
    const gone = [];
    for (const d of this.detritus) {
      if (d.y < 1) d.y = Math.min(1, d.y + (d.zone === 'aqua' ? 0.06 : 0.35) * dt);
      if (pev(1 / (1.6 * DAY), dt)) {
        this.nutrients[d.zone] += d.amt * 0.15;
        gone.push(d);
      } else if (d.amt <= 0.3) gone.push(d);
    }
    if (gone.length) this.detritus = this.detritus.filter((d) => !gone.includes(d));
  }

  // ---- animals --------------------------------------------------------------------
  _tickAnimals(dt, light) {
    const dead = [];
    for (const a of this.animals) {
      const d = SPECIES[a.sp];
      a.age += dt / DAY;
      // activity: nocturnal rest by day, diurnal rest by night
      let act = 1;
      if (d.flags.noct) act = light > 0.3 ? 0.25 : 1;
      else if (d.flags.diurnal) act = light < 0.15 ? 0.2 : 1;
      a.e -= (d.metabD / DAY) * dt * (a.st === 'flee' ? 1.5 : 0.55 + 0.45 * act);
      a.cd -= dt;

      // metamorphosis (crowding delays it; the pond decides who gets to grow up)
      if (d.meta && a.age >= d.meta.atD) {
        if (this.count(d.meta.to) < SPECIES[d.meta.to].repro.cap * 2.5) {
          this._metamorph(a, d);
          continue;
        }
      }
      // amphibians commute between land and water
      if (d.flags.amphib) {
        if (a.zone === 'terra' && (a.wantSpawn || pev(1 / (0.7 * DAY), dt))) {
          a.zone = 'aqua';
          a.y = 0.12;
          a.diveT = rnd(18, 45);
          a.st = 'wander';
          a.tgt = null;
          this.ev('splash', 'aqua', a.x, 0);
        } else if (a.zone === 'aqua') {
          a.diveT -= dt;
          if (a.diveT <= 0) {
            a.zone = 'terra';
            a.y = 1;
            a.wantSpawn = false;
            this.ev('splash', 'aqua', a.x, 0);
          }
        }
      }
      // huge visiting predators leave when the hunting turns poor
      if (d.flags.immigrant && d.size >= 3 && a.e < d.eMax * 0.22) {
        a.dead = 'left';
        dead.push(a);
        this.log(`The ${d.name.toLowerCase()}, finding the hunting poor, slipped away.`);
        continue;
      }
      // the clumsy fall in
      if (d.flags.fallsInWater && pev(1 / (2.2 * DAY), dt)) {
        dead.push(a);
        a.dead = 'fell';
        this.addDetritus('aqua', a.x, 0.05, d.nut, 'corpse');
        this.ev('bloop', 'aqua', a.x, 0);
        continue;
      }

      a.think -= dt;
      if (a.think <= 0) this._decide(a, d, light);
      this._move(a, d, dt, act);
      this._eat(a, d);
      if (a.st !== 'seek' && a.cd <= 0 && a.age >= d.adultD && a.e > d.repro.minF * d.eMax) this._breed(a, d);

      // death
      if (a.dead || a.e <= 0 || a.age > a.lifeMax) {
        dead.push(a);
        if (!a.dead) {
          a.dead = a.e <= 0 ? 'starved' : 'age';
          if (d.flags.visitor) {
            this.log(`The ${d.name.toLowerCase()} flew away, well fed.`);
          } else {
            this.addDetritus(a.zone, a.x, a.zone === 'aqua' ? Math.min(a.y + 0.1, 1) : 0.95, d.nut * 0.8, 'corpse');
            if (d.size >= 2) this.log(`The ${d.name.toLowerCase()} ${a.dead === 'starved' ? 'starved' : 'died of old age'}.`);
          }
        }
      }
    }
    if (dead.length) {
      this.stats.died += dead.length;
      this.animals = this.animals.filter((a) => !dead.includes(a));
    }
  }

  _metamorph(a, d) {
    const to = d.meta.to;
    const nd = SPECIES[to];
    if (d.meta.msg) this.log(d.meta.msg);
    a.sp = to;
    a.zone = nd.zone;
    a.age = nd.adultD;
    a.lifeMax = nd.lifeD * rnd(0.85, 1.2);
    a.e = nd.eMax * 0.65;
    a.cd = nd.repro.cdD * DAY * rnd(0.4, 1);
    a.y = nd.layer === 'ground' || nd.layer === 'bed' || nd.layer === 'soil' ? 1 : rnd(nd.band[0], nd.band[1]);
    a.st = 'wander';
    a.tgt = null;
    this.ev('chime', a.zone, a.x, a.y);
    if (d.zone === 'aqua' && nd.zone === 'terra') this.ev('splash', 'aqua', a.x, 0);
  }

  _decide(a, d, light) {
    a.think = 0.3 + Math.random() * 0.55;
    const zl = this.zl[a.zone];
    const diet = dietOf[a.sp];
    const preds = predsOf[a.sp];

    // 1. fear
    if (preds.size && d.flee > 0) {
      let best = null;
      let bd = d.flee * d.flee;
      for (const o of zl) {
        if (!preds.has(o.sp) || o.age < SPECIES[o.sp].adultD * 0.6) continue;
        const q = dist2(a.x, a.y * YS, o.x, o.y * YS);
        if (q < bd) {
          bd = q;
          best = o;
        }
      }
      if (best) {
        a.st = 'flee';
        a.fx = clamp(a.x + (a.x - best.x) * 3, 1, 99);
        a.fy = clamp(a.y + (a.y - best.y) * 2, d.band[0], d.band[1]);
        a.think = 0.25;
        a.tgt = null;
        return;
      }
    }
    // 2. hunger (big predators wait until properly hungry)
    if (a.e < d.eMax * (d.size >= 3 ? 0.52 : 0.62)) {
      const tgt = this._findFood(a, d, diet);
      if (tgt) {
        a.st = 'seek';
        a.tgt = tgt;
        return;
      }
    }
    // 3. wander
    a.st = 'wander';
    a.tgt = null;
    if (a.wx == null || Math.random() < 0.35) {
      if (d.flags.school && Math.random() < 0.6) {
        const mates = this.zl[a.zone].filter((o) => o.sp === a.sp && o !== a);
        if (mates.length) {
          const m = pick(mates);
          a.wx = clamp(m.x + rnd(-4, 4), 1, 99);
          a.wy = clamp(m.y + rnd(-0.08, 0.08), d.band[0], d.band[1]);
          return;
        }
      }
      a.wx = clamp(a.x + rnd(-18, 18), 2, 98);
      a.wy = d.layer === 'water' || d.layer === 'air' ? rnd(d.band[0], d.band[1]) : 1;
    }
  }

  _findFood(a, d, diet) {
    let best = null;
    let bd = d.sense * d.sense;
    // detritus
    if (diet.anyDet || diet.det.size) {
      for (const dd of this.detritus) {
        if (dd.zone !== a.zone || dd.amt <= 0) continue;
        if (!diet.anyDet && !diet.det.has(dd.kind)) continue;
        const q = dist2(a.x, a.y * YS, dd.x, dd.y * YS);
        if (q < bd) {
          bd = q;
          best = { t: 'd', o: dd };
        }
      }
    }
    // plants
    if (diet.plants.size) {
      for (const p of this.pl[a.zone]) {
        const f = FLORA[p.sp];
        // young plants are too small to graze — the regrowth refuge
        if (p.stage < 0.2 || !f.tags.some((t) => diet.plants.has(t))) continue;
        const py = this._plantY(p, f);
        const q = dist2(a.x, a.y * YS, p.x, py * YS);
        if (q < bd) {
          bd = q;
          best = { t: 'p', o: p };
        }
      }
    }
    // prey
    if (diet.prey.size) {
      for (const o of this.zl[a.zone]) {
        if (o === a || o.dead) continue;
        if (!SPECIES[o.sp].tags.some((t) => diet.prey.has(t))) continue;
        const q = dist2(a.x, a.y * YS, o.x, o.y * YS);
        if (q < bd) {
          bd = q;
          best = { t: 'a', o };
        }
      }
    }
    return best;
  }

  _plantY(p, f) {
    if (p.zone === 'terra') return 1;
    return clamp(1 - f.maxH * p.stage * 0.6, 0.05, 1);
  }

  _tgtPos(a) {
    const t = a.tgt;
    if (!t) return null;
    if (t.t === 'p') return { x: t.o.x, y: this._plantY(t.o, FLORA[t.o.sp]) };
    return { x: t.o.x, y: t.o.y };
  }

  _tgtValid(a) {
    const t = a.tgt;
    if (!t) return false;
    if (t.t === 'd') return t.o.amt > 0 && this.detritus.includes(t.o);
    if (t.t === 'p') return t.o.stage > 0.08 && this.plants.includes(t.o);
    return !t.o.dead && t.o.zone === a.zone;
  }

  _move(a, d, dt, act) {
    const swimming = d.flags.amphib && a.zone === 'aqua';
    const layer = swimming ? 'water' : d.layer;
    const speed = d.speed * (a.st === 'flee' ? 1.55 : act) * (a.age < d.adultD ? 0.7 : 1);
    let tx = null;
    let ty = null;
    if (a.st === 'seek' && this._tgtValid(a)) {
      const p = this._tgtPos(a);
      tx = p.x;
      ty = p.y;
    } else if (a.st === 'flee') {
      tx = a.fx;
      ty = a.fy;
    } else if (a.wx != null) {
      tx = a.wx;
      ty = a.wy;
    }

    if (layer === 'water' || layer === 'air') {
      if (tx == null) {
        a.vx *= 0.92;
        a.vy *= 0.92;
      } else {
        const dx = tx - a.x;
        const dyU = ((ty ?? a.y) - a.y) * YS;
        const len = Math.hypot(dx, dyU) || 1;
        if (len < 0.8 && a.st === 'wander') {
          a.wx = null;
          a.vx *= 0.8;
          a.vy *= 0.8;
        } else {
          a.vx = (speed * dx) / len;
          a.vy = (speed * (dyU / len)) / YS;
        }
      }
      a.x += a.vx * dt;
      a.y += a.vy * dt + Math.sin(this.time * 1.6 + a.ph) * 0.012 * dt;
      const lo = a.st === 'seek' || a.st === 'flee' ? 0.02 : d.band[0];
      a.y = clamp(a.y, lo, Math.max(d.band[1], a.st === 'seek' ? 1 : d.band[1]));
    } else {
      // ground / bed / soil walkers
      if (tx == null) a.vx = 0;
      else {
        const dx = tx - a.x;
        if (Math.abs(dx) < 0.6 && a.st === 'wander') {
          a.wx = null;
          a.vx = 0;
        } else a.vx = Math.sign(dx) * speed;
      }
      let v = a.vx;
      if (d.flags.hop && v !== 0) {
        const cyc = (this.time * 2.1 + a.ph) % 1;
        v = cyc < 0.38 ? v * 2.4 : 0;
      }
      if (layer === 'soil') v *= 0.5;
      a.x += v * dt;
      a.y = 1;
    }
    if (a.x < 1) {
      a.x = 1;
      a.wx = null;
    }
    if (a.x > 99) {
      a.x = 99;
      a.wx = null;
    }
  }

  _eat(a, d) {
    if (a.st !== 'seek') return;
    if (!this._tgtValid(a)) {
      a.st = 'wander';
      a.tgt = null;
      return;
    }
    const pos = this._tgtPos(a);
    if (dist2(a.x, a.y * YS, pos.x, pos.y * YS) > EAT_R2) return;
    const t = a.tgt;
    if (t.t === 'd') {
      const take = Math.min(t.o.amt, 7);
      t.o.amt -= take;
      a.e = Math.min(d.eMax, a.e + take);
      this.nutrients[a.zone] += take * 0.04;
    } else if (t.t === 'p') {
      const f = FLORA[t.o.sp];
      const nectar = f.tags.includes('nectar') && dietOf[a.sp].plants.has('nectar');
      a.e = Math.min(d.eMax, a.e + d.bite);
      t.o.stage -= ((d.bite * 0.007) / (0.3 + f.maxH)) * (nectar ? 0.15 : 1);
    } else {
      const prey = t.o;
      const pd = SPECIES[prey.sp];
      const catchP = d.flags.ambush ? 0.8 : 0.45;
      if (Math.random() < catchP) {
        prey.dead = 'eaten';
        a.e = Math.min(d.eMax, a.e + pd.nut);
        this.ev('eat', a.zone, a.x, a.y);
        if (pd.size >= 2) this.log(`The ${d.name.toLowerCase()} caught a ${pd.name.toLowerCase()}!`);
        if (Math.random() < 0.25) this.addDetritus(a.zone, a.x, a.zone === 'aqua' ? a.y : 0.95, pd.nut * 0.2, 'corpse');
      } else {
        prey.st = 'flee';
        prey.fx = clamp(prey.x + (prey.x - a.x) * 4, 1, 99);
        prey.fy = clamp(prey.y + (prey.y - a.y) * 2, 0.02, 1);
        prey.think = 0.8;
      }
      a.st = 'wander';
      a.tgt = null;
      return;
    }
    if (a.e > d.eMax * 0.92) {
      a.st = 'wander';
      a.tgt = null;
    }
  }

  _breed(a, d) {
    const r = d.repro;
    if (r.litter[1] <= 0) return;
    if (r.inWater && a.zone !== 'aqua') {
      a.wantSpawn = true;
      return;
    }
    const targetSp = r.spawns || a.sp;
    const td = SPECIES[targetSp];
    if (this.count(targetSp) >= r.cap && !r.spawns) return;
    if (this.count(targetSp) >= td.repro.cap && r.spawns) return;
    const zone = td.zone;
    if (this.zl[zone].length >= ZONE_ANIMAL_CAP) return;
    const n = irnd(r.litter[0], r.litter[1]);
    for (let i = 0; i < n; i++) {
      this.spawnAnimal(targetSp, {
        zone,
        x: a.x + rnd(-3, 3),
        y: td.layer === 'water' || td.layer === 'air' ? clamp(a.zone === zone ? a.y : rnd(td.band[0], td.band[1]), td.band[0], td.band[1]) : 1,
      });
    }
    this.stats.born += n;
    a.e -= r.cost * d.eMax;
    a.cd = r.cdD * DAY * rnd(0.85, 1.3);
    if (d.size >= 2 || r.spawns) {
      const what = r.spawns ? td.name.toLowerCase() + (n > 1 ? 's' : '') : `${d.name.toLowerCase()} fry`;
      if (Math.random() < 0.5) this.log(`New life: ${n} ${what} appeared.`);
    }
    if (a.wantSpawn) a.wantSpawn = false;
  }

  // ---- homeostasis, visitors, drama -----------------------------------------------
  _upkeep() {
    const c = this.counts;
    // keystone flora keep the base of the food chain alive
    const floraFloor = [['algae', 5], ['duckweed', 2], ['grass', 5], ['moss', 3], ['clover', 2], ['flower', 2]];
    for (const [sp, min] of floraFloor) {
      const n = this.plants.filter((p) => p.sp === sp).length;
      if (n < min && pev(1 / 60, 2)) this.spawnPlant(sp, { stage: 0.3 });
    }
    // keystone fauna drift back in
    for (const sp of ['springtail', 'worm', 'ant', 'shrimp', 'snail']) {
      if (!c[sp] && pev(1 / 90, 2)) {
        this.spawnAnimal(sp);
        this.spawnAnimal(sp);
        this.log(`A few ${SPECIES[sp].name.toLowerCase()}s wandered in.`);
      }
    }
    // an empty tank gets quietly restocked, like any good fishkeeper would
    const fishN = (c.tetra || 0) + (c.guppy || 0) + (c.angelfish || 0);
    if (fishN === 0 && pev(1 / 200, 2)) {
      const sp = pick(['tetra', 'tetra', 'guppy', 'guppy', 'angelfish']);
      const n = sp === 'angelfish' ? 2 : irnd(3, 4);
      const x = rnd(20, 80);
      for (let i = 0; i < n; i++) this.spawnAnimal(sp, { x: x + rnd(-4, 4), age: SPECIES[sp].adultD * rnd(0.8, 1.5) });
      this.log(`A bag of new ${SPECIES[sp].name.toLowerCase()}s was gently poured in. 🐟`);
      this.ev('splash', 'aqua', x, 0);
    }
    // dramatic visitors, when the table is set for them
    const bugN = (c.cricket || 0) + (c.ant || 0) + (c.grasshopper || 0) + (c.beetle || 0) + (c.butterfly || 0);
    if (fishN >= 22 && !c.pike && pev(1 / 500, 2)) {
      this.spawnAnimal('pike', { x: pick([2, 98]) });
      this.log('A dark shape slid in with the fresh water — a pike! 🎣');
      this.ev('chime', 'aqua', 50, 0.5);
    }
    if (bugN >= 16 && (c.robin || 0) < 1 && pev(1 / 260, 2)) {
      this.spawnAnimal('robin', { x: pick([2, 98]), y: 0.15 });
      this.log('A robin flutters down to hunt. 🐦');
      this.ev('bird', 'terra', 50, 0.2);
    }
    if (((c.frog || 0) + (c.gecko || 0)) >= 4 && !c.snake && pev(1 / 700, 2)) {
      this.spawnAnimal('snake', { x: pick([2, 98]) });
      this.log('The grass parts silently… a snake has arrived. 🐍');
    }
    // rare random drifters keep the gene pool fresh (pairs settle better)
    if (pev(1 / 700, 2)) {
      const sp = pick(['tetra', 'guppy', 'cricket', 'butterfly', 'beetle', 'dragonfly', 'grasshopper', 'firefly', 'frog', 'gecko']);
      if ((c[sp] || 0) < SPECIES[sp].repro.cap) {
        const x = pick([4, 96]);
        this.spawnAnimal(sp, { x, age: SPECIES[sp].adultD * 1.1 });
        this.spawnAnimal(sp, { x: x + rnd(-3, 3), age: SPECIES[sp].adultD * 1.2 });
        this.log(`A pair of ${SPECIES[sp].name.toLowerCase()}s found their way in.`);
      }
    }
    // extinction notices
    for (const [sp, prev] of Object.entries(this._prevCounts)) {
      if (prev > 0 && !c[sp] && SPECIES[sp].size >= 1 && !SPECIES[sp].flags.visitor) {
        this.log(`The last ${SPECIES[sp].name.toLowerCase()} is gone…`);
      }
    }
    this._prevCounts = { ...c };
  }

  popSummary() {
    const t = this.zl.terra.length;
    const a = this.zl.aqua.length;
    return { terraAnimals: t, aquaAnimals: a, plants: this.plants.length };
  }
}
