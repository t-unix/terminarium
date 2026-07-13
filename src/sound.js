// Procedurally synthesized sounds, played via afplay on macOS.
// All samples are generated once into the cache dir; no assets shipped.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { pev, rnd, clamp } from './util.js';

const RATE = 22050;

function wavFile(samples) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(clamp(samples[i], -1, 1) * 32767), 44 + i * 2);
  }
  return buf;
}

const secs = (s) => new Float32Array(Math.round(s * RATE));

function bloop() {
  const out = secs(0.2);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const f = 480 * Math.exp(-t * 9) + 140;
    ph += (2 * Math.PI * f) / RATE;
    out[i] = Math.sin(ph) * Math.exp(-t * 13) * 0.8;
  }
  return out;
}

function plop() {
  const out = secs(0.09);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const f = 300 * Math.exp(-t * 18) + 90;
    ph += (2 * Math.PI * f) / RATE;
    out[i] = Math.sin(ph) * Math.exp(-t * 26) * 0.7;
  }
  return out;
}

function blub() {
  const out = secs(0.1);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const f = 250 * Math.exp(-t * 12) + 110;
    ph += (2 * Math.PI * f) / RATE;
    out[i] = Math.sin(ph) * Math.exp(-t * 20) * 0.45;
  }
  return out;
}

function splash() {
  const out = secs(0.42);
  let y = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const x = (Math.random() * 2 - 1) * Math.exp(-t * 7);
    y += (x - y) * 0.22; // crude lowpass
    out[i] = y * 1.6;
  }
  return out;
}

function chirp() {
  const out = secs(0.75);
  for (let g = 0; g < 3; g++) {
    const t0 = g * 0.24;
    for (let p = 0; p < 5; p++) {
      const start = Math.round((t0 + p * 0.028) * RATE);
      const len = Math.round(0.014 * RATE);
      for (let i = 0; i < len; i++) {
        const t = i / RATE;
        const env = Math.sin((Math.PI * i) / len);
        if (start + i < out.length) out[start + i] += Math.sin(2 * Math.PI * 4300 * t) * env * 0.22;
      }
    }
  }
  return out;
}

function bird() {
  const out = secs(0.5);
  const note = (t0, f0, f1, dur, amp) => {
    const start = Math.round(t0 * RATE);
    const len = Math.round(dur * RATE);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const f = f0 + (f1 - f0) * t;
      ph += (2 * Math.PI * f) / RATE;
      const env = Math.sin(Math.PI * t);
      if (start + i < out.length) out[start + i] += Math.sin(ph) * env * amp;
    }
  };
  note(0, 1900, 2700, 0.11, 0.3);
  note(0.16, 3100, 2200, 0.13, 0.28);
  note(0.34, 2400, 2600, 0.09, 0.25);
  return out;
}

function chime() {
  const out = secs(0.9);
  [880, 1320, 1760].forEach((f, k) => {
    const start = Math.round(k * 0.12 * RATE);
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / RATE;
      out[i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 5) * 0.18;
    }
  });
  return out;
}

function ambience() {
  const dur = 8;
  const out = secs(dur);
  let brown = 0;
  let lp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    brown = clamp(brown + (Math.random() * 2 - 1) * 0.02, -1, 1);
    lp += (brown - lp) * 0.06;
    const wobble = 0.6 + 0.4 * Math.sin(2 * Math.PI * 0.13 * t);
    out[i] = lp * 0.5 * wobble;
  }
  // bake in a few soft bubbles
  for (const t0 of [1.3, 3.1, 5.6, 6.9]) {
    let ph = 0;
    const start = Math.round(t0 * RATE);
    for (let i = 0; i < 0.15 * RATE; i++) {
      const t = i / RATE;
      const f = 380 * Math.exp(-t * 8) + 120;
      ph += (2 * Math.PI * f) / RATE;
      if (start + i < out.length) out[start + i] += Math.sin(ph) * Math.exp(-t * 12) * 0.1;
    }
  }
  // crossfade the loop seam
  const fade = Math.round(0.25 * RATE);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = out[i] * k + out[out.length - fade + i] * (1 - k);
  }
  return out;
}

const GENERATORS = { bloop, plop, blub, splash, chirp, bird, chime, ambience };

export class Sound {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.available = process.platform === 'darwin';
    this.dir = path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'terminarium');
    this.ready = false;
    this.ambProc = null;
    this.lastPlay = {};
    this.live = 0;
    this.disposed = false;
  }

  init() {
    if (!this.available) return;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      for (const [name, gen] of Object.entries(GENERATORS)) {
        const f = path.join(this.dir, `${name}.wav`);
        if (!fs.existsSync(f)) fs.writeFileSync(f, wavFile(gen()));
      }
      this.ready = true;
    } catch {
      this.available = false;
    }
  }

  play(name, vol = 0.25) {
    if (!this.enabled || !this.ready || this.disposed) return;
    const now = Date.now();
    if (now - (this.lastPlay[name] || 0) < 150 || this.live >= 6) return;
    this.lastPlay[name] = now;
    try {
      const p = spawn('afplay', [path.join(this.dir, `${name}.wav`), '-v', String(vol)], { stdio: 'ignore' });
      this.live++;
      p.on('exit', () => this.live--);
      p.on('error', () => this.live--);
    } catch {}
  }

  _ensureAmbience() {
    if (!this.enabled || !this.ready || this.disposed || this.ambProc) return;
    try {
      const p = spawn('afplay', [path.join(this.dir, 'ambience.wav'), '-v', '0.4'], { stdio: 'ignore' });
      this.ambProc = p;
      const done = () => {
        if (this.ambProc === p) this.ambProc = null;
      };
      p.on('exit', done);
      p.on('error', done);
    } catch {
      this.ambProc = null;
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) this._stopAmbience();
    return this.enabled;
  }

  _stopAmbience() {
    if (this.ambProc) {
      try {
        this.ambProc.kill();
      } catch {}
      this.ambProc = null;
    }
  }

  // ambience loop + circadian one-shots (crickets at night, birds at dawn)
  tick(world, dtReal, cricketCount) {
    if (!this.enabled || !this.ready) return;
    this._ensureAmbience();
    const light = world.light;
    if (light < 0.25 && cricketCount > 0 && pev(0.06, dtReal)) this.play('chirp', 0.16);
    if (light > 0.05 && light < 0.5 && world.tod < 0.5 && pev(0.02, dtReal)) this.play('bird', 0.14);
    if (pev(0.03, dtReal)) this.play('blub', 0.1);
  }

  dispose() {
    this.disposed = true;
    this._stopAmbience();
  }
}
