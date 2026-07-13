// WebAudio port of the procedural sound engine — same DSP as src/sound.js.
import { clamp, pev } from '../src/util.js';

const RATE = 22050;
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
    y += (x - y) * 0.22;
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
      if (start + i < out.length) out[start + i] += Math.sin(ph) * Math.sin(Math.PI * t) * amp;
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
  const out = secs(8);
  let brown = 0;
  let lp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    brown = clamp(brown + (Math.random() * 2 - 1) * 0.02, -1, 1);
    lp += (brown - lp) * 0.06;
    out[i] = lp * 0.5 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 0.13 * t));
  }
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
  const fade = Math.round(0.25 * RATE);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = out[i] * k + out[out.length - fade + i] * (1 - k);
  }
  return out;
}

const GENERATORS = { bloop, plop, blub, splash, chirp, bird, chime, ambience };

export class Sound {
  constructor(enabled) {
    this.enabled = enabled;
    this.ctx = null;
    this.buffers = {};
    this.lastPlay = {};
  }

  // must be called from a user gesture the first time
  ensure() {
    if (this.ctx) return;
    try {
      this.ctx = new AudioContext({ sampleRate: RATE });
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 1 : 0;
      this.master.connect(this.ctx.destination);
      for (const [name, gen] of Object.entries(GENERATORS)) {
        const data = gen();
        const buf = this.ctx.createBuffer(1, data.length, RATE);
        buf.getChannelData(0).set(data);
        this.buffers[name] = buf;
      }
      const amb = this.ctx.createBufferSource();
      amb.buffer = this.buffers.ambience;
      amb.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0.5;
      amb.connect(g).connect(this.master);
      amb.start();
    } catch (e) {
      console.warn('audio unavailable', e);
    }
  }

  play(name, vol = 0.25) {
    if (!this.enabled || !this.ctx || !this.buffers[name]) return;
    const now = performance.now();
    if (now - (this.lastPlay[name] || 0) < 150) return;
    this.lastPlay[name] = now;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[name];
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.master);
    src.start();
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.ctx) this.master.gain.linearRampToValueAtTime(this.enabled ? 1 : 0, this.ctx.currentTime + 0.15);
    return this.enabled;
  }

  tick(world, dtReal, crickets) {
    if (!this.enabled || !this.ctx) return;
    const light = world.light;
    if (light < 0.25 && crickets > 0 && pev(0.06, dtReal)) this.play('chirp', 0.16);
    if (light > 0.05 && light < 0.5 && world.tod < 0.5 && pev(0.02, dtReal)) this.play('bird', 0.14);
    if (pev(0.03, dtReal)) this.play('blub', 0.1);
  }
}
