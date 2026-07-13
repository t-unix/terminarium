// Entity pass: every creature and plant is an SDF drawn on an instanced quad,
// shaded in 2.5D with sun/moon light, wet caustics underwater, emissive glows.
export const ENTITIES_WGSL = /* wgsl */ `
struct Inst {
  pos: vec2f,   // diorama coords (x 0..100, y 0..1)
  size: vec2f,  // half extents in diorama-y units
  fam: f32, dir: f32, phase: f32, aux: f32,
  colA: vec4f, colB: vec4f,
}
@group(0) @binding(1) var<storage, read> insts: array<Inst>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) wpos: vec2f,
  @location(2) @interpolate(flat) fam: u32,
  @location(3) misc: vec4f, // phase, aux, dir, unused
  @location(4) colA: vec4f,
  @location(5) colB: vec4f,
}

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var corners = array<vec2f, 4>(vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0), vec2f(1.0, 1.0));
  let inst = insts[ii];
  let c = corners[vi];
  let res = u.A.xy;
  let scale = res.y / u.cam.w; // px per world-y unit; used for x too, so shapes stay undistorted
  let centerPx = vec2f(
    (inst.pos.x - u.cam.x) / u.cam.z * res.x,
    (inst.pos.y - u.cam.y) / u.cam.w * res.y);
  let cornerPx = centerPx + c * inst.size * scale;
  let ndc = vec2f(cornerPx.x / res.x * 2.0 - 1.0, 1.0 - cornerPx.y / res.y * 2.0);
  var o: VOut;
  o.pos = vec4f(ndc, 0.0, 1.0);
  o.uv = vec2f(c.x * inst.dir, c.y);
  o.wpos = vec2f(
    inst.pos.x + c.x * inst.size.x * scale / res.x * u.cam.z,
    inst.pos.y + c.y * inst.size.y);
  o.fam = u32(inst.fam + 0.5);
  o.misc = vec4f(inst.phase, inst.aux, inst.dir, 0.0);
  o.colA = inst.colA;
  o.colB = inst.colB;
  return o;
}

// ---------------------------------------------------------------- sdf utils
fn rot2(p: vec2f, a: f32) -> vec2f {
  let c = cos(a); let s = sin(a);
  return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}
fn sdEll(p: vec2f, r: vec2f) -> f32 { return (length(p / r) - 1.0) * min(r.x, r.y); }
fn sdSeg(p: vec2f, a: vec2f, b: vec2f, r: f32) -> f32 {
  let pa = p - a; let ba = b - a;
  let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
fn smin(a: f32, b: f32, k: f32) -> f32 {
  let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// ---------------------------------------------------------------- lighting
struct Mat { sd: f32, col: vec3f, gloss: f32, glow: vec3f, trans: f32 }
fn matMix(a: Mat, b: Mat) -> Mat {
  if (b.sd < a.sd) { return b; }
  return a;
}
fn newMat(sd: f32, col: vec3f, gloss: f32) -> Mat {
  return Mat(sd, col, gloss, vec3f(0.0), 0.0);
}

fn shade(m: Mat, wY: f32, tA: f32, wX: f32) -> vec4f {
  // derivatives first — they must stay in uniform control flow
  let px = max(fwidth(m.sd), 1e-4);
  let gx = dpdx(m.sd);
  let gy = dpdy(m.sd);
  let a = clamp(smoothstep(px, -px, m.sd), 0.0, 1.0);
  let L = u.B.x;
  let sdir = normalize(vec3f((u.sun.x - 0.5) * 1.2, -0.75, 0.62));
  let n = normalize(vec3f(gx, gy, px * 2.6));
  let diff = clamp(dot(n, sdir), 0.0, 1.0);
  let sunCol = mix(vec3f(0.10, 0.13, 0.22), vec3f(1.05, 0.98, 0.88), L);
  let ambient = mix(vec3f(0.030, 0.038, 0.060), vec3f(0.36, 0.40, 0.46), L);
  var col = m.col * (ambient + sunCol * diff * 0.95);
  let hv = normalize(sdir + vec3f(0.0, 0.0, 1.0));
  col += sunCol * pow(clamp(dot(n, hv), 0.0, 1.0), 26.0) * m.gloss;
  col += m.col * m.trans * (0.25 + 0.75 * L); // leaf translucency
  // underwater: absorption + caustic light playing on surfaces
  let uw = smoothstep(WS - 0.003, WS + 0.006, wY);
  if (uw > 0.0) {
    let depth = clamp((wY - WS) / (1.0 - WS), 0.0, 1.0);
    let tint = exp(-depth * vec3f(2.6, 1.15, 0.62));
    let ca = caustic(vec2f(wX * 0.3, wY * 2.0), tA);
    var wcol = col * tint * (0.55 + 0.45 * L);
    wcol *= 1.0 + ca * 0.9 * u.B.x * (1.0 - depth * 0.7);
    wcol += vec3f(0.0, 0.02, 0.03) * depth * L;
    col = mix(col, wcol, uw);
  }
  return vec4f(col * a + m.glow, a);
}

// ---------------------------------------------------------------- families
fn famFishS(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var p = p0;
  let wag = sin(tA * 7.0 + ph);
  p.y += wag * 0.07 * smoothstep(0.2, -1.0, p.x);
  var body = sdEll(p - vec2f(0.10, 0.0), vec2f(0.58, 0.24));
  // tail
  let q = rot2(p - vec2f(-0.50, 0.0), wag * 0.5);
  let fan = select(0.62, 1.15, cA.a > 1.5); // guppy fan
  var tail = abs(q.y) - (max(-q.x, 0.0) * fan + 0.02);
  tail = max(tail, -q.x - 0.44);
  tail = max(tail, q.x - 0.02);
  var sd = smin(body, tail, 0.05);
  var col = cA.rgb;
  // belly light, back dark
  col = mix(col * 1.12, col * 0.55, smoothstep(0.25, -0.3, p.y));
  if (cA.a > 0.5 && cA.a < 1.5) { // neon tetra: cyan lateral stripe + red rear
    let stripe = smoothstep(0.13, 0.06, abs(p.y + 0.02)) * smoothstep(-0.6, -0.3, p.x);
    col = mix(col, vec3f(0.30, 1.6, 2.0), stripe);
    let red = smoothstep(0.1, -0.25, p.x) * smoothstep(-0.05, 0.15, p.y);
    col = mix(col, vec3f(1.3, 0.12, 0.08), red * 0.9);
  }
  if (cA.a > 1.5) { // guppy: painted tail
    let tailArea = smoothstep(0.0, -0.15, q.x);
    col = mix(col, cB.rgb * (0.8 + 0.5 * vnoise(p * 9.0 + ph)), tailArea);
  }
  var m = newMat(sd, col, 0.5);
  // eye
  let ed = length(p - vec2f(0.46, -0.05)) - 0.065;
  m = matMix(m, newMat(ed, vec3f(0.02), 0.9));
  let hd = length(p - vec2f(0.475, -0.065)) - 0.022;
  m = matMix(m, newMat(hd, vec3f(0.9), 0.2));
  // gill line
  let gl = abs(length(p - vec2f(0.30, 0.0)) - 0.20) - 0.012;
  if (gl < 0.0 && sd < -0.01) { m.col *= 0.82; }
  return m;
}

fn famAngel(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var p = p0;
  p.y += sin(tA * 4.0 + ph) * 0.04 * smoothstep(0.2, -1.0, p.x);
  var body = sdEll(p, vec2f(0.40, 0.62));
  // trailing dorsal / ventral fins
  let f1 = sdSeg(p, vec2f(0.05, -0.55), vec2f(-0.55, -0.95), 0.05);
  let f2 = sdSeg(p, vec2f(0.05, 0.55), vec2f(-0.55, 0.95), 0.05);
  let tail = abs(p.y * 0.7) - (max(-(p.x + 0.35), 0.0) * 0.8 + 0.02);
  var sd = smin(body, min(min(f1, f2), max(tail, -p.x - 0.95)), 0.06);
  var col = cA.rgb * (0.75 + 0.5 * smoothstep(0.6, -0.6, p.y));
  let bands = smoothstep(0.35, 0.9, sin(p.x * 6.5 + 0.8));
  col = mix(col, vec3f(0.06, 0.05, 0.08), bands * 0.8);
  var m = newMat(sd, col, 0.55);
  let ed = length(p - vec2f(0.28, -0.10)) - 0.06;
  m = matMix(m, newMat(ed, vec3f(0.03), 0.9));
  return m;
}

fn famCatfish(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var p = p0;
  p.y += sin(tA * 5.0 + ph) * 0.04 * smoothstep(0.0, -1.0, p.x);
  var body = sdEll(p - vec2f(0.0, 0.10), vec2f(0.62, 0.30));
  body = max(body, p.y - 0.38); // flat belly for the bottom-hugger
  let q = rot2(p - vec2f(-0.55, 0.05), sin(tA * 5.0 + ph) * 0.4);
  var tail = abs(q.y) - (max(-q.x, 0.0) * 0.7 + 0.02);
  tail = max(tail, -q.x - 0.35);
  var sd = smin(body, max(tail, q.x - 0.02), 0.05);
  // whiskers
  let wisk = min(
    sdSeg(p, vec2f(0.52, 0.16), vec2f(0.85, 0.42 + sin(tA * 3.0 + ph) * 0.05), 0.016),
    sdSeg(p, vec2f(0.50, 0.22), vec2f(0.72, 0.55), 0.014));
  sd = min(sd, wisk);
  var col = cA.rgb * (0.6 + 0.6 * vnoise(p * 5.0 + ph));
  col = mix(col * 1.3, col * 0.7, smoothstep(0.3, -0.2, p.y));
  var m = newMat(sd, col, 0.35);
  let ed = length(p - vec2f(0.40, 0.02)) - 0.05;
  m = matMix(m, newMat(ed, vec3f(0.03), 0.9));
  return m;
}

fn famPike(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var p = p0;
  p.y += sin(tA * 3.5 + ph - p.x * 1.5) * 0.06 * smoothstep(0.4, -1.0, p.x);
  var body = sdEll(p, vec2f(0.70, 0.155));
  let snout = sdEll(p - vec2f(0.58, 0.02), vec2f(0.30, 0.085));
  var sd = smin(body, snout, 0.08);
  let q = rot2(p - vec2f(-0.68, 0.0), sin(tA * 3.5 + ph) * 0.5);
  var tail = abs(q.y) - (max(-q.x, 0.0) * 0.9 + 0.02);
  tail = max(max(tail, -q.x - 0.30), q.x - 0.02);
  sd = smin(sd, tail, 0.05);
  let dorsal = sdEll(p - vec2f(-0.38, -0.16), vec2f(0.16, 0.10));
  sd = smin(sd, dorsal, 0.04);
  var col = cA.rgb * (0.65 + 0.45 * smoothstep(-0.2, 0.25, p.y));
  // pale flank spots
  let v = vor(p * vec2f(6.0, 9.0) + ph);
  col = mix(col, col * 1.6, smoothstep(0.30, 0.12, v.x) * step(0.55, v.y) * 0.6);
  var m = newMat(sd, col, 0.5);
  let ed = length(p - vec2f(0.52, -0.045)) - 0.05;
  m = matMix(m, newMat(ed, vec3f(0.85, 0.7, 0.1), 0.6));
  let pd = length((p - vec2f(0.52, -0.045)) * vec2f(1.0, 2.4)) - 0.026;
  m = matMix(m, newMat(pd, vec3f(0.02), 0.8));
  return m;
}

fn famShrimp(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  var sd = 1e5;
  var seg = 0.0;
  for (var i = 0; i < 6; i++) {
    let fi = f32(i);
    let a = -0.5 + fi * 0.42 + sin(tA * 4.0 + ph) * 0.05;
    let c = vec2f(0.28 * cos(a), 0.30 * sin(a) - 0.12) * 1.5;
    let r = 0.26 - fi * 0.033;
    let d = length(p - c) - r;
    if (d < sd) { sd = d; seg = fi; }
  }
  // antennae + tail fan
  sd = min(sd, sdSeg(p, vec2f(0.42, -0.30), vec2f(0.95, -0.72 + sin(tA * 5.0 + ph) * 0.06), 0.015));
  sd = min(sd, sdSeg(p, vec2f(0.42, -0.26), vec2f(0.98, -0.40), 0.013));
  var col = cA.rgb * (0.85 + 0.3 * sin(seg * 2.4));
  col = mix(col, vec3f(1.0, 0.95, 0.9), smoothstep(0.1, -0.25, p.y) * 0.2);
  var m = newMat(sd, col, 0.55);
  m.trans = 0.25;
  let ed = length(p - vec2f(0.40, -0.34)) - 0.045;
  m = matMix(m, newMat(ed, vec3f(0.05), 0.8));
  return m;
}

fn famSnail(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  // foot
  let foot = sdEll(p - vec2f(0.12, 0.42), vec2f(0.60, 0.16));
  var m = newMat(foot, cB.rgb, 0.45);
  m.trans = 0.15;
  // eyestalks
  let st = min(
    sdSeg(p, vec2f(0.55, 0.30), vec2f(0.72, -0.05), 0.03),
    sdSeg(p, vec2f(0.60, 0.32), vec2f(0.86, 0.10), 0.028));
  m = matMix(m, newMat(st, cB.rgb, 0.3));
  // spiral shell
  let c = p - vec2f(-0.12, -0.02);
  let r = length(c);
  let a = atan2(c.y, c.x);
  let shell = r - 0.52;
  let coil = abs(fract((log(max(r, 0.03)) * 1.35 - a * 0.159) * 2.0) - 0.5) * 2.0;
  var scol = cA.rgb * (0.55 + 0.5 * coil) * (0.8 + 0.3 * vnoise(p * 8.0 + ph));
  m = matMix(m, newMat(shell, scol, 0.7));
  return m;
}

fn famTadpole(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  let head = sdEll(p - vec2f(0.30, 0.0), vec2f(0.34, 0.28));
  let yc = sin((p.x - 0.1) * 4.0 - tA * 10.0 + ph) * 0.14 * clamp(-p.x + 0.2, 0.0, 1.2);
  var tail = abs(p.y - yc) - (0.10 * clamp(p.x + 1.1, 0.0, 1.3) * 0.6 + 0.01);
  tail = max(tail, p.x - 0.25);
  tail = max(tail, -p.x - 0.95);
  let sd = smin(head, tail, 0.08);
  var col = cA.rgb * (0.7 + 0.4 * smoothstep(-0.2, 0.3, p.y));
  var m = newMat(sd, col, 0.5);
  let ed = length(p - vec2f(0.40, -0.08)) - 0.04;
  m = matMix(m, newMat(ed, vec3f(0.03), 0.8));
  return m;
}

fn famLarva(p0: vec2f, tA: f32, ph: f32, aux: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  if (aux > 0.5) { // dragonfly nymph: stocky armored crawler
    var body = sdEll(p - vec2f(-0.05, 0.05), vec2f(0.52, 0.26));
    let head = sdEll(p - vec2f(0.45, 0.0), vec2f(0.20, 0.17));
    var sd = smin(body, head, 0.06);
    for (var i = 0; i < 3; i++) {
      let fx = -0.25 + f32(i) * 0.25;
      sd = min(sd, sdSeg(p, vec2f(fx, 0.15), vec2f(fx + 0.1 * sin(tA * 8.0 + f32(i)), 0.48), 0.03));
    }
    var col = cA.rgb * (0.7 + 0.35 * vnoise(p * 7.0 + ph));
    var m = newMat(sd, col, 0.4);
    let ed = length(p - vec2f(0.50, -0.06)) - 0.05;
    m = matMix(m, newMat(ed, vec3f(0.05), 0.7));
    return m;
  }
  // mosquito larva: wriggler hanging under the surface
  let xc = sin(p.y * 4.5 + tA * 11.0 + ph) * 0.16;
  var sd = abs(p.x - xc) - (0.14 * (1.0 - abs(p.y) * 0.5));
  sd = max(sd, abs(p.y) - 0.85);
  var col = cA.rgb * (0.7 + 0.4 * sin(p.y * 16.0));
  var m = newMat(sd, col, 0.3);
  m.trans = 0.3;
  return m;
}

fn famBugCrawl(p0: vec2f, tA: f32, ph: f32, aux: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  if (aux > 0.5) { // caterpillar
    var sd = 1e5;
    var si = 0.0;
    for (var i = 0; i < 5; i++) {
      let fi = f32(i);
      let cx = -0.6 + fi * 0.30;
      let cy = 0.18 - abs(sin(tA * 5.0 + ph + fi * 1.3)) * 0.10;
      let d = length(p - vec2f(cx, cy)) - 0.20;
      if (d < sd) { sd = d; si = fi; }
    }
    var col = cA.rgb * (0.7 + 0.3 * sin(si * 2.0));
    col = mix(col, cB.rgb, smoothstep(0.0, -0.3, p.y) * 0.4);
    var m = newMat(sd, col, 0.35);
    let ed = length(p - vec2f(0.68, 0.10)) - 0.035;
    m = matMix(m, newMat(ed, vec3f(0.05), 0.6));
    return m;
  }
  // generic beetle-ish crawler
  let abd = sdEll(p - vec2f(-0.16, 0.02), vec2f(0.36, 0.26));
  let head = length(p - vec2f(0.34, 0.05)) - 0.15;
  var sd = smin(abd, head, 0.05);
  // legs, scuttling
  for (var i = 0; i < 3; i++) {
    let fi = f32(i);
    let lx = -0.30 + fi * 0.22;
    let sw = sin(tA * 18.0 + ph + fi * 2.1) * 0.08;
    sd = min(sd, sdSeg(p, vec2f(lx, 0.12), vec2f(lx + sw - 0.06, 0.45), 0.022));
    sd = min(sd, sdSeg(p, vec2f(lx + 0.06, 0.12), vec2f(lx + sw + 0.14, 0.44), 0.022));
  }
  // antennae
  sd = min(sd, sdSeg(p, vec2f(0.42, -0.02), vec2f(0.66, -0.28), 0.016));
  var col = cA.rgb * (0.75 + 0.35 * vnoise(p * 6.0 + ph));
  // elytra split
  col *= 1.0 - smoothstep(0.02, 0.0, abs(p.y - 0.02) - 0.008) * 0.35 * step(p.x, 0.2);
  var m = newMat(sd, col, 0.75);
  return m;
}

fn famBugFly(p0: vec2f, tA: f32, ph: f32, aux: f32, cA: vec4f, cB: vec4f, L: f32) -> Mat {
  let p = p0;
  if (aux < 0.5) { // mosquito
    let body = sdEll(p - vec2f(0.0, 0.05), vec2f(0.30, 0.10));
    var m = newMat(body, cA.rgb, 0.3);
    let wing = sdEll(rot2(p - vec2f(-0.02, -0.10), 0.3 * sin(tA * 60.0)), vec2f(0.30, 0.10));
    if (wing < 0.0) { m = matMix(m, Mat(wing, vec3f(0.7, 0.75, 0.8), 0.2, vec3f(0.0), 0.5)); }
    return m;
  }
  if (aux < 1.5) { // butterfly
    let flap = 0.18 + 0.82 * abs(cos(tA * 9.0 + ph));
    var sd = 1e5;
    var wingT = 0.0;
    for (var s = 0; s < 2; s++) {
      let sgn = select(-1.0, 1.0, s == 0);
      var q = vec2f(p.x * sgn, p.y);
      q.x = q.x / max(flap, 0.15);
      let up = sdEll(rot2(q - vec2f(0.36, -0.16), -0.35), vec2f(0.44, 0.30));
      let lo = sdEll(rot2(q - vec2f(0.30, 0.24), 0.45), vec2f(0.32, 0.24));
      let w = smin(up, lo, 0.06);
      if (w < sd) { sd = w; wingT = q.x; }
    }
    var col = cA.rgb * (0.8 + 0.4 * vnoise(p * 5.0 + ph));
    // dark rim + accent spots
    col = mix(col, vec3f(0.05), smoothstep(-0.10, -0.02, sd) * 0.7);
    let v = vor(p * 5.5 + ph);
    col = mix(col, cB.rgb, smoothstep(0.25, 0.1, v.x) * step(0.6, v.y) * 0.8);
    var m = newMat(sd, col, 0.3);
    let body = sdEll(p, vec2f(0.08, 0.30));
    m = matMix(m, newMat(body, vec3f(0.08, 0.06, 0.05), 0.3));
    return m;
  }
  if (aux < 2.5) { // dragonfly
    var body = sdSeg(p, vec2f(-0.85, 0.0), vec2f(0.35, 0.0), 0.055);
    let head = length(p - vec2f(0.48, 0.0)) - 0.11;
    var sd = smin(body, head, 0.04);
    var col = cA.rgb * (0.7 + 0.5 * abs(sin(p.x * 14.0)));
    var m = newMat(sd, col, 0.7);
    let flut = 0.5 + 0.5 * sin(tA * 55.0 + ph);
    for (var i = 0; i < 2; i++) {
      let fx = 0.10 - f32(i) * 0.22;
      let wu = sdEll(rot2(p - vec2f(fx, -0.16), -0.25 - flut * 0.12), vec2f(0.42, 0.055));
      let wd = sdEll(rot2(p - vec2f(fx, 0.16), 0.25 + flut * 0.12), vec2f(0.42, 0.055));
      let w = min(wu, wd);
      if (w < 0.0 && w < m.sd) {
        m = matMix(m, Mat(w, vec3f(0.75, 0.85, 0.9) + 0.2 * sin(vec3f(3.0, 4.5, 6.0) * p.x), 0.6, vec3f(0.0), 0.6));
      }
    }
    return m;
  }
  // firefly
  let body = sdEll(p - vec2f(0.10, 0.0), vec2f(0.34, 0.17));
  var m = newMat(body, cA.rgb * 0.6, 0.5);
  let night = 1.0 - smoothstep(0.0, 0.25, L);
  let pulse = pow(max(sin(tA * 2.2 + ph * 3.0), 0.0), 3.0) * night;
  let tip = length(p - vec2f(-0.28, 0.0)) - 0.16;
  m = matMix(m, Mat(tip, cB.rgb * (0.3 + pulse), 0.2, cB.rgb * pulse * 0.9, 0.0));
  // halo must die out before the quad edge or it clips as a square
  let window = smoothstep(1.05, 0.45, length(p));
  m.glow += cB.rgb * exp(-length(p + vec2f(0.28, 0.0)) * 2.4) * pulse * 0.5 * window;
  return m;
}

fn famWorm(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  let yc = sin(p.x * 3.1 + tA * 2.8 + ph) * 0.20;
  var sd = abs(p.y - yc) - 0.145 * (1.0 - p.x * p.x * 0.55);
  sd = max(sd, abs(p.x) - 0.95);
  var col = cA.rgb * (0.75 + 0.28 * sin(p.x * 26.0));
  col = mix(col, cA.rgb * 1.35, smoothstep(0.12, 0.02, abs(p.x - 0.25))); // clitellum
  var m = newMat(sd, col, 0.85);
  m.trans = 0.2;
  return m;
}

fn famFrog(p0: vec2f, tA: f32, ph: f32, aux: f32, cA: vec4f, cB: vec4f) -> Mat {
  var p = p0;
  let breathe = 1.0 + sin(tA * 2.0 + ph) * 0.02;
  p.y = p.y * breathe;
  var body = sdEll(p - vec2f(-0.08, 0.20), vec2f(0.55, 0.40));
  let head = sdEll(p - vec2f(0.30, -0.10), vec2f(0.34, 0.26));
  var sd = smin(body, head, 0.10);
  // folded rear leg
  let leg = sdEll(rot2(p - vec2f(-0.42, 0.32), 0.5), vec2f(0.28, 0.16));
  sd = smin(sd, leg, 0.05);
  let front = sdSeg(p, vec2f(0.24, 0.18), vec2f(0.30, 0.56), 0.055);
  sd = smin(sd, front, 0.04);
  var col = cA.rgb * (0.75 + 0.3 * vnoise(p * 6.0 + ph));
  col = mix(col, vec3f(0.92, 0.96, 0.82), smoothstep(0.15, 0.5, p.y) * smoothstep(-0.2, 0.4, p.x) * 0.6); // throat
  col = mix(col, cA.rgb * 0.7, smoothstep(-0.05, -0.25, sdEll(rot2(p - vec2f(-0.42, 0.32), 0.5), vec2f(0.28, 0.16))) * 0.3);
  var m = newMat(sd, col, 0.8);
  // eyes on top
  for (var i = 0; i < 2; i++) {
    let ec = vec2f(0.20 + f32(i) * 0.22, -0.34);
    let orb = length(p - ec) - 0.11;
    m = matMix(m, newMat(orb, vec3f(0.85, 0.7, 0.25), 0.9));
    let pup = length((p - ec) * vec2f(1.0, 2.0)) - 0.045;
    m = matMix(m, newMat(pup, vec3f(0.02), 0.9));
  }
  return m;
}

fn famGecko(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  var body = sdSeg(p, vec2f(-0.15, 0.10), vec2f(0.28, 0.04), 0.155);
  let head = sdEll(p - vec2f(0.48, 0.0), vec2f(0.21, 0.13));
  var sd = smin(body, head, 0.07);
  // tail whips gently
  var prev = vec2f(-0.28, 0.12);
  for (var i = 0; i < 4; i++) {
    let fi = f32(i);
    let nxt = prev + vec2f(-0.17, sin(tA * 2.5 + ph + fi * 1.2) * 0.07 + 0.02 * fi);
    sd = smin(sd, sdSeg(p, prev, nxt, 0.09 - fi * 0.018), 0.04);
    prev = nxt;
  }
  // legs
  sd = min(sd, sdSeg(p, vec2f(0.18, 0.14), vec2f(0.30, 0.34), 0.045));
  sd = min(sd, sdSeg(p, vec2f(-0.10, 0.20), vec2f(-0.22, 0.36), 0.045));
  var col = cA.rgb * (0.8 + 0.3 * vnoise(p * 7.0 + ph));
  let v = vor(p * 6.0 + ph);
  col = mix(col, cB.rgb, smoothstep(0.2, 0.08, v.x) * step(0.62, v.y) * 0.6);
  var m = newMat(sd, col, 0.6);
  let ed = length(p - vec2f(0.52, -0.05)) - 0.05;
  m = matMix(m, newMat(ed, vec3f(0.9, 0.6, 0.15), 0.9));
  let pd = length(p - vec2f(0.525, -0.05)) - 0.02;
  m = matMix(m, newMat(pd, vec3f(0.02), 0.9));
  return m;
}

fn famSnake(p0: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  let taper = smoothstep(-1.0, -0.45, p.x);
  let headZone = smoothstep(0.60, 0.92, p.x);
  let yc = sin(p.x * 3.2 - tA * 3.5 + ph) * 0.30 * taper * (1.0 - headZone);
  var w = 0.135 * taper * (1.0 - headZone * 0.35);
  w += 0.055 * exp(-pow((p.x - 0.80) * 7.0, 2.0)); // head bulge
  var sd = abs(p.y - yc) - w;
  sd = max(sd, abs(p.x) - 0.97);
  var col = cA.rgb * (0.7 + 0.4 * vnoise(p * vec2f(9.0, 6.0) + ph));
  // zigzag dorsal pattern
  let zig = step(0.5, fract(p.x * 5.5 + sin((p.y - yc) * 9.0) * 0.25 + ph));
  col = mix(col, cB.rgb, zig * 0.45 * smoothstep(0.06, 0.0, abs(p.y - yc) - 0.02));
  col = mix(col, cA.rgb * 1.5, smoothstep(0.0, 0.08, (p.y - yc)) * 0.4); // belly
  var m = newMat(sd, col, 0.65);
  let eyeP = vec2f(0.84, yc - 0.03);
  let ed = length(p - eyeP) - 0.032;
  m = matMix(m, newMat(ed, vec3f(0.8, 0.6, 0.1), 0.9));
  // tongue flick
  let flick = step(0.88, fract(tA * 0.4 + ph));
  if (flick > 0.5) {
    let tg = sdSeg(p, vec2f(0.94, yc), vec2f(1.06, yc + 0.05), 0.012);
    m = matMix(m, newMat(tg, vec3f(0.8, 0.1, 0.1), 0.4));
  }
  return m;
}

fn famBird(p0: vec2f, tA: f32, ph: f32, aux: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  var body = sdEll(p - vec2f(0.0, 0.08), vec2f(0.36, 0.25));
  let head = length(p - vec2f(0.30, -0.18)) - 0.16;
  var sd = smin(body, head, 0.08);
  // tail
  let tail = sdSeg(p, vec2f(-0.30, 0.05), vec2f(-0.62, -0.10), 0.07);
  sd = smin(sd, tail, 0.05);
  var col = cA.rgb * (0.8 + 0.25 * vnoise(p * 6.0 + ph));
  // robin breast
  col = mix(col, cB.rgb, smoothstep(0.0, 0.3, p.y) * smoothstep(-0.15, 0.35, p.x));
  var m = newMat(sd, col, 0.4);
  // wing
  let flying = aux;
  let flap = select(0.15, sin(tA * 15.0 + ph) * 0.9, flying > 0.5);
  let wing = sdEll(rot2(p - vec2f(-0.05, -0.02), 0.5 + flap), vec2f(0.40, 0.13));
  m = matMix(m, newMat(wing, cA.rgb * 0.55, 0.35));
  // beak + eye
  let bk = sdSeg(p, vec2f(0.43, -0.18), vec2f(0.58, -0.15), 0.035);
  m = matMix(m, newMat(bk, vec3f(0.85, 0.65, 0.2), 0.5));
  let ed = length(p - vec2f(0.33, -0.22)) - 0.035;
  m = matMix(m, newMat(ed, vec3f(0.03), 0.9));
  return m;
}

fn famParticle(p0: vec2f, tA: f32, ph: f32, aux: f32, cA: vec4f, cB: vec4f) -> Mat {
  let p = p0;
  let kind = i32(aux + 0.5);
  if (kind == 5) { // bubble
    let r = length(p);
    let ring = abs(r - 0.60) - 0.10;
    var m = Mat(ring, vec3f(0.75, 0.88, 0.95), 0.3, vec3f(0.0), 0.0);
    let hl = length(p - vec2f(-0.22, -0.26)) - 0.11;
    m = matMix(m, newMat(hl, vec3f(1.3), 0.1));
    return m;
  }
  if (kind == 2) { // berry
    let sd = length(p) - 0.62;
    var m = newMat(sd, cA.rgb, 0.9);
    return m;
  }
  if (kind == 3) { // leaf, tumbling
    let q = rot2(p, ph + tA * 0.8);
    var sd = sdEll(q, vec2f(0.62, 0.30));
    var col = cA.rgb * (0.8 + 0.3 * vnoise(q * 6.0 + ph));
    col = mix(col, col * 0.6, smoothstep(0.02, 0.0, abs(q.y) - 0.015));
    return newMat(sd, col, 0.25);
  }
  // flake / crumb / corpse: irregular speck
  let sd = length(p) - (0.44 + 0.28 * (vnoise(p * 3.0 + ph * 13.0) - 0.5));
  return newMat(sd, cA.rgb * (0.8 + 0.3 * vnoise(p * 9.0 + ph)), 0.15);
}

// ---------- flora ----------
fn famBlade(p: vec2f, tA: f32, ph: f32, aux: f32, cA: vec4f, cB: vec4f) -> Mat {
  let g = clamp((1.0 - p.y) * 0.5, 0.0, 1.2); // 0 at base, 1 at top
  var sd = 1e5;
  var gg = 0.0;
  let n = select(5, 3, aux > 0.5);
  for (var i = 0; i < 5; i++) {
    if (i >= n) { break; }
    let fi = f32(i);
    let seed = hash11(ph * 7.7 + fi);
    let bx = (fi - f32(n - 1) * 0.5) * 0.30 * (0.7 + 0.6 * seed);
    let len = 0.55 + 0.45 * seed;
    let sway = (sin(tA * 1.4 + ph + fi * 1.7) * 0.10 + (seed - 0.5) * 0.42) * g * g;
    let cx = bx * (1.0 - g * 0.25) + sway;
    let hw = select(0.050 * max(1.0 - g / len, 0.0) + 0.008, 0.020, aux > 0.5);
    var d = abs(p.x - cx) - hw;
    d = max(d, g - len);
    d = max(d, -g);
    if (aux > 0.5) { // clover: trefoil at each stem tip
      let tip = vec2f(cx, 1.0 - len * 2.0);
      for (var k = 0; k < 3; k++) {
        let a = f32(k) * 2.094 + 1.57;
        let lc = tip + vec2f(cos(a), sin(a)) * 0.10;
        d = min(d, length((p - lc) * vec2f(1.0, 1.2)) - 0.115);
      }
    }
    if (d < sd) { sd = d; gg = g / len; }
  }
  var col = mix(cA.rgb * 0.45, cA.rgb * 1.25, clamp(gg, 0.0, 1.0));
  var m = newMat(sd, col, 0.2);
  m.trans = 0.45;
  return m;
}

fn famFern(p: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var sd = 1e5;
  var gOut = 0.0;
  for (var i = 0; i < 3; i++) {
    let fi = f32(i) - 1.0;
    let ang = fi * 0.38 + sin(tA * 0.9 + ph + fi) * 0.04;
    let q = rot2(p - vec2f(0.0, 1.0), ang) + vec2f(0.0, 1.0);
    let g = clamp((1.0 - q.y) * 0.5, 0.0, 1.1);
    let bend = fi * 0.2 + 0.15;
    let cx = bend * g * g;
    let rachis = abs(q.x - cx) - 0.016;
    let rowc = abs(fract(g * 10.0) - 0.5) * 2.0;
    let pinLen = 0.40 * max(1.0 - g * 0.95, 0.0) * smoothstep(0.0, 0.10, g);
    var pin = abs(q.x - cx) - pinLen * smoothstep(0.85, 0.15, rowc);
    pin = max(pin, abs(q.y - (1.0 - g * 2.0)) - 0.5); // limit to frond
    var d = min(max(rachis, g - 1.0), pin);
    d = max(d, g - 1.0);
    d = max(d, -g);
    if (d < sd) { sd = d; gOut = g; }
  }
  var col = mix(cA.rgb * 0.5, cA.rgb * 1.2, gOut);
  var m = newMat(sd, col, 0.25);
  m.trans = 0.5;
  return m;
}

fn famFlower(p: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  let g = clamp((1.0 - p.y) * 0.5, 0.0, 1.2);
  let sway = sin(tA * 1.1 + ph) * 0.06 * g * g;
  let cx = sway;
  var stem = abs(p.x - cx) - 0.022;
  stem = max(stem, g - 0.86);
  stem = max(stem, -g);
  var m = newMat(stem, cA.rgb * 0.8, 0.2);
  // leaf pair
  let lf = min(
    sdEll(rot2(p - vec2f(0.10, 0.42), -0.7), vec2f(0.16, 0.05)),
    sdEll(rot2(p - vec2f(-0.10, 0.30), 0.7), vec2f(0.16, 0.05)));
  m = matMix(m, Mat(lf, cA.rgb, 0.2, vec3f(0.0), 0.4));
  // flower head
  let hc = vec2f(sway * 1.6, 1.0 - 0.86 * 2.0);
  let q = p - hc;
  let a = atan2(q.y, q.x);
  let r = length(q);
  let rr = 0.30 * (0.55 + 0.45 * pow(abs(cos(a * 2.5 + ph)), 0.5));
  let head = r - rr;
  var pcol = cB.rgb * (0.85 + 0.3 * smoothstep(0.3, 0.0, r));
  m = matMix(m, Mat(head, pcol, 0.3, vec3f(0.0), 0.35));
  let disc = r - 0.09;
  m = matMix(m, newMat(disc, vec3f(0.95, 0.8, 0.2), 0.4));
  return m;
}

fn famBush(p: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var q = p;
  q.x += sin(tA * 0.8 + ph) * 0.02 * (1.0 - p.y);
  var sd = length(q * vec2f(0.88, 1.05) - vec2f(0.0, 0.12)) - (0.70 + 0.30 * (fbm(q * 2.3 + ph) - 0.5));
  sd = max(sd, p.y - 0.99);
  let n = vnoise(q * 12.0 + ph);
  var col = mix(cA.rgb * 0.45, cA.rgb * 1.35, smoothstep(0.25, 0.85, n));
  col *= 0.8 + 0.35 * smoothstep(0.6, -0.6, p.y);
  var m = newMat(sd, col, 0.15);
  m.trans = 0.25;
  if (cB.a > 0.5 && sd < -0.03) { // berries only inside the foliage
    let v = vor(q * 4.5 + ph * 3.0);
    let bd = max(v.x - 0.14, sd + 0.03);
    if (bd < sd && v.y > 0.72) {
      m = matMix(m, newMat(bd, vec3f(0.75, 0.10, 0.12), 0.9));
    }
  }
  return m;
}

fn famTree(p: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var q = p;
  q.x += sin(tA * 0.7 + ph) * 0.012 * (1.0 - p.y);
  // trunk
  let tw = 0.040 + 0.11 * smoothstep(-0.1, 1.0, p.y);
  let tcx = 0.04 * sin(p.y * 2.2 + ph);
  var trunk = abs(q.x - tcx) - tw;
  trunk = max(trunk, -(p.y + 0.30));
  let bark = vnoise(vec2f(q.x * 26.0, q.y * 5.0) + ph);
  var m = newMat(trunk, vec3f(0.30, 0.21, 0.13) * (0.55 + 0.6 * bark), 0.1);
  // limbs
  let limb = min(
    sdSeg(q, vec2f(0.0, 0.0), vec2f(0.34, -0.35), 0.035),
    sdSeg(q, vec2f(0.02, -0.15), vec2f(-0.30, -0.44), 0.03));
  m = matMix(m, newMat(limb, vec3f(0.28, 0.20, 0.13) * (0.6 + 0.5 * bark), 0.1));
  // canopy: several foliage lobes at the branch tips, ragged and leaf-textured
  var can = 1e5;
  let lobes = array<vec3f, 4>(
    vec3f(0.0, -0.52, 0.46), vec3f(0.34, -0.30, 0.33),
    vec3f(-0.32, -0.34, 0.36), vec3f(0.05, -0.12, 0.30));
  for (var i = 0; i < 4; i++) {
    let lb = lobes[i];
    let d = length((q - lb.xy) * vec2f(0.85, 1.1)) - lb.z * (0.85 + 0.4 * (fbm(q * 3.4 + ph * 3.0 + f32(i) * 7.0) - 0.5));
    can = smin(can, d, 0.10);
  }
  can += (0.5 - vnoise(q * 9.0 + ph)) * 0.08; // ragged holes
  let ln = fbm(q * vec2f(9.0, 14.0) + vec2f(tA * 0.1, 0.0));
  let cc = q - vec2f(0.0, -0.35);
  let sunSide = clamp(dot(normalize(cc + 1e-4), vec2f((u.sun.x - 0.5) * 2.0, -0.7)), -1.0, 1.0);
  var ccol = mix(cA.rgb * 0.30, cA.rgb * 1.25, smoothstep(0.30, 0.80, ln));
  ccol *= 0.80 + 0.35 * sunSide;
  ccol *= 0.70 + 0.45 * smoothstep(0.3, -0.6, q.y); // dark under-canopy
  var cm = newMat(can, ccol, 0.10);
  cm.trans = 0.2;
  m = matMix(m, cm);
  return m;
}

fn famMat(p: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  let h = fbm(vec2f(p.x * 2.6 + ph * 7.0, 0.4)) * 0.95;
  var sd = p.y - (1.0 - h * 1.5);
  sd = max(sd, -(p.y + 1.0));
  // ragged, noisy side edges — never a hard quad boundary
  let edgeR = 0.5 + 0.45 * vnoise(vec2f(p.y * 2.5, ph * 3.0));
  sd = max(sd, (abs(p.x) - edgeR) * 0.8);
  let n = vnoise(p * vec2f(11.0, 9.0) + ph);
  var col = cA.rgb * (0.5 + 0.75 * n);
  var m = newMat(sd * 0.5, col, 0.2);
  m.trans = 0.2;
  return m;
}

fn famRibbon(p: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var sd = 1e5;
  var gOut = 0.0;
  for (var i = 0; i < 3; i++) {
    let fi = f32(i);
    let seed = hash11(ph * 3.1 + fi);
    let g = clamp((1.0 - p.y) * 0.5, 0.0, 1.2); // base at bottom
    let bx = (fi - 1.0) * 0.34 * (0.6 + 0.7 * seed);
    let sway = sin(g * 3.5 + tA * 1.7 + ph + fi * 2.4) * 0.24 * g;
    let cx = bx + sway;
    let hw = 0.06 * (1.0 - g * 0.35);
    var d = abs(p.x - cx) - hw;
    d = max(d, g - (0.72 + 0.28 * seed));
    d = max(d, -g);
    if (d < sd) { sd = d; gOut = g; }
  }
  var col = mix(cA.rgb * 0.55, cA.rgb * 1.35, gOut);
  var m = newMat(sd, col, 0.35);
  m.trans = 0.5;
  return m;
}

fn famFuzz(p: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  let g = clamp((1.0 - p.y) * 0.5, 0.0, 1.2);
  let cx = sin(g * 2.5 + tA * 1.2 + ph) * 0.10 * g;
  let feather = pow(vnoise(vec2f(p.y * 8.0 + ph * 9.0, tA * 0.2)), 1.4);
  var sd = abs(p.x - cx) - (0.03 + 0.42 * feather * (1.0 - g * 0.4));
  sd = max(sd, g - 1.0);
  sd = max(sd, -g);
  var col = cA.rgb * (0.55 + 0.6 * vnoise(p * 14.0 + ph));
  var m = Mat(sd, col, 0.2, vec3f(0.0), 0.4);
  return m;
}

fn famSword(p: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var sd = 1e5;
  var gOut = 0.0;
  for (var i = 0; i < 5; i++) {
    let fi = f32(i) - 2.0;
    let seed = hash11(ph * 5.5 + fi);
    let ang = fi * 0.26 + sin(tA * 1.3 + ph + fi) * 0.03;
    let q = rot2(p - vec2f(0.0, 1.0), ang) + vec2f(0.0, 1.0);
    let g = clamp((1.0 - q.y) * 0.5, 0.0, 1.2);
    let cx = fi * 0.04 + fi * g * g * 0.30;
    let hw = 0.13 * max(1.0 - g * 0.8, 0.05) + 0.01;
    var d = abs(q.x - cx) - hw;
    d = max(d, g - (0.62 + 0.38 * seed));
    d = max(d, -g);
    if (d < sd) { sd = d; gOut = g; }
  }
  var col = mix(cA.rgb * 0.5, cA.rgb * 1.25, gOut);
  // midrib
  var m = newMat(sd, col, 0.3);
  m.trans = 0.45;
  return m;
}

fn famLily(p: vec2f, tA: f32, ph: f32, aux: f32, cA: vec4f, cB: vec4f) -> Mat {
  if (aux < 0.5) { // stem
    let g = clamp((1.0 - p.y) * 0.5, 0.0, 1.2);
    let cx = sin(g * 2.8 + tA * 1.0 + ph) * 0.18 * g;
    var sd = abs(p.x - cx) - 0.05;
    sd = max(sd, -g);
    var m = newMat(sd, cA.rgb * (0.6 + 0.5 * g), 0.3);
    m.trans = 0.4;
    return m;
  }
  if (aux < 1.5) { // pad
    let q = p * vec2f(0.8, 1.7);
    var sd = length(q) - 0.82;
    let a = atan2(p.y, p.x);
    let wedge = smoothstep(0.34, 0.18, abs(a - 0.5)) * smoothstep(0.12, 0.3, length(q));
    sd = max(sd, (wedge - 0.5) * 0.3);
    var col = cA.rgb * (0.55 + 0.25 * pow(abs(sin(a * 8.0)), 8.0)); // radial veins
    col = mix(col, cA.rgb * 1.4, smoothstep(0.05, 0.0, abs(sd + 0.10) - 0.035)); // rim
    var m = newMat(sd, col, 0.45);
    return m;
  }
  // lotus flower
  let a = atan2(p.y, p.x);
  let r = length(p);
  let rr = 0.62 * (0.5 + 0.5 * pow(abs(cos(a * 4.0 + ph)), 0.35));
  var sd = r - rr;
  let rr2 = 0.38 * (0.5 + 0.5 * pow(abs(cos(a * 4.0 + ph + 0.78)), 0.35));
  sd = min(sd, r - rr2);
  var col = mix(vec3f(1.0, 0.85, 0.9), cB.rgb, smoothstep(0.1, 0.55, r));
  var m = newMat(sd, col, 0.3);
  m = matMix(m, newMat(r - 0.10, vec3f(1.0, 0.85, 0.25), 0.5));
  m.trans = 0.4;
  return m;
}

fn famDuck(p: vec2f, tA: f32, ph: f32, cA: vec4f, cB: vec4f) -> Mat {
  var sd = 1e5;
  for (var i = 0; i < 3; i++) {
    let fi = f32(i);
    let h = hash11(ph + fi * 2.3);
    let c = vec2f((h - 0.5) * 1.2, 0.15 + fract(h * 7.0) * 0.2);
    sd = min(sd, sdEll(p - c, vec2f(0.30, 0.22) * (0.6 + 0.5 * h)));
  }
  var col = cA.rgb * (0.8 + 0.4 * vnoise(p * 8.0 + ph));
  var m = newMat(sd, col, 0.5);
  return m;
}

@fragment
fn fs(inp: VOut) -> @location(0) vec4f {
  let p = inp.uv;
  let tA = u.A.z;
  let ph = inp.misc.x;
  let aux = inp.misc.y;
  let cA = inp.colA;
  let cB = inp.colB;
  var m: Mat;
  switch (inp.fam) {
    case 0u: { m = famFishS(p, tA, ph, cA, cB); }
    case 1u: { m = famAngel(p, tA, ph, cA, cB); }
    case 2u: { m = famCatfish(p, tA, ph, cA, cB); }
    case 3u: { m = famPike(p, tA, ph, cA, cB); }
    case 4u: { m = famShrimp(p, tA, ph, cA, cB); }
    case 5u: { m = famSnail(p, tA, ph, cA, cB); }
    case 6u: { m = famTadpole(p, tA, ph, cA, cB); }
    case 7u: { m = famLarva(p, tA, ph, aux, cA, cB); }
    case 8u: { m = famBugCrawl(p, tA, ph, aux, cA, cB); }
    case 9u: { m = famBugFly(p, tA, ph, aux, cA, cB, u.B.x); }
    case 10u: { m = famWorm(p, tA, ph, cA, cB); }
    case 11u: { m = famFrog(p, tA, ph, aux, cA, cB); }
    case 12u: { m = famGecko(p, tA, ph, cA, cB); }
    case 13u: { m = famSnake(p, tA, ph, cA, cB); }
    case 14u: { m = famBird(p, tA, ph, aux, cA, cB); }
    case 15u: { m = famParticle(p, tA, ph, aux, cA, cB); }
    case 16u: { m = famBlade(p, tA, ph, aux, cA, cB); }
    case 17u: { m = famFern(p, tA, ph, cA, cB); }
    case 18u: { m = famFlower(p, tA, ph, cA, cB); }
    case 19u: { m = famBush(p, tA, ph, cA, cB); }
    case 20u: { m = famTree(p, tA, ph, cA, cB); }
    case 21u: { m = famMat(p, tA, ph, cA, cB); }
    case 22u: { m = famRibbon(p, tA, ph, cA, cB); }
    case 23u: { m = famFuzz(p, tA, ph, cA, cB); }
    case 24u: { m = famSword(p, tA, ph, cA, cB); }
    case 25u: { m = famLily(p, tA, ph, aux, cA, cB); }
    case 26u: { m = famDuck(p, tA, ph, cA, cB); }
    default: { m = newMat(1.0, vec3f(1.0), 0.0); }
  }
  // fade the whole instance in/out via colA alpha channel? kept at 1 — use aux where needed
  let outc = shade(m, inp.wpos.y, tA, inp.wpos.x);
  if (outc.a <= 0.002 && dot(outc.rgb, outc.rgb) < 1e-6) { discard; }
  return outc;
}
`;
