// Scene pass: fully procedural diorama background — sky, clouds, sun/moon,
// stars, rain, soil cross-section, water volume, god rays, caustics, sand bed.
export const COMMON_WGSL = /* wgsl */ `
struct U {
  A: vec4f,    // res.x, res.y, time, tod
  B: vec4f,    // light, rain, wind, nightGlow
  cam: vec4f,  // view rect: x0, y0, w, h   (world: x 0..100, y 0..1)
  sun: vec4f,  // sun uv.x, uv.y, elevation, visibility
  moon: vec4f, // moon uv.x, uv.y, visibility, exposure
}
@group(0) @binding(0) var<uniform> u: U;

const GROUND: f32 = 0.500;  // land surface
const SOILB: f32  = 0.552;  // bottom of the soil shelf
const WS: f32     = 0.565;  // nominal water surface
const BED: f32    = 0.955;  // top of the sand bed

fn hash21(p: vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 345.45));
  q += dot(q, q + 34.345);
  return fract(q.x * q.y);
}
fn hash11(x: f32) -> f32 { return fract(sin(x * 127.1) * 43758.5453); }

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); // quintic: smoother gradients
  let a = hash21(i);
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}
fn fbm(p: vec2f) -> f32 {
  var q = p;
  var v = 0.0;
  var amp = 0.5;
  for (var i = 0; i < 4; i++) {
    v += amp * vnoise(q);
    q = q * 2.13 + vec2f(11.7, 5.3);
    amp *= 0.5;
  }
  return v;
}
// voronoi: returns (edge distance, cell hash)
fn vor(p: vec2f) -> vec2f {
  let i = floor(p);
  let f = fract(p);
  var md = 8.0;
  var id = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y));
      let h = hash21(i + g);
      let o = g + vec2f(h, fract(h * 7.77)) - f;
      let d = dot(o, o);
      if (d < md) { md = d; id = h; }
    }
  }
  return vec2f(sqrt(md), id);
}
fn caustic(p: vec2f, t: f32) -> f32 {
  var q = p + vec2f(sin(t * 0.6 + p.y * 3.0), cos(t * 0.5 + p.x * 3.0)) * 0.12;
  let n1 = vnoise(q * 5.0 + vec2f(t * 0.45, 0.0));
  let n2 = vnoise(q * 5.3 - vec2f(0.0, t * 0.38) + 3.7);
  return pow(clamp(1.0 - abs(n1 - n2) * 2.2, 0.0, 1.0), 6.0);
}
fn groundY(x: f32) -> f32 { return GROUND + (vnoise(vec2f(x * 0.13, 3.7)) - 0.5) * 0.012; }
fn surfY(x: f32, t: f32) -> f32 {
  let chop = 1.0 + u.B.y * 2.0;
  return WS + (sin(x * 0.55 + t * 1.35) * 0.0022 + sin(x * 1.31 - t * 0.9) * 0.0015
    + sin(x * 2.7 + t * 2.2) * 0.0008 * chop
    + (vnoise(vec2f(x * 0.8, t * 0.5)) - 0.5) * 0.002 * chop);
}
fn worldOf(uv: vec2f) -> vec2f { return u.cam.xy + uv * u.cam.zw; }
fn aspect() -> f32 { return u.A.x / u.A.y; }
`;

export const SCENE_WGSL = /* wgsl */ `
${'' /* COMMON is prepended at pipeline creation */}
struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f }

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var quad = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VOut;
  o.pos = vec4f(quad[vi], 0.0, 1.0);
  o.uv = quad[vi] * vec2f(0.5, -0.5) + 0.5;
  return o;
}

fn skyGradient(w: vec2f, uv: vec2f) -> vec3f {
  let L = u.B.x;
  let elev = clamp(1.0 - w.y / GROUND, 0.0, 1.0);
  let zen = mix(vec3f(0.0020, 0.0035, 0.0110), vec3f(0.085, 0.26, 0.60), L);
  let hor = mix(vec3f(0.0085, 0.0120, 0.0260), vec3f(0.52, 0.65, 0.80), L);
  var sky = mix(hor, zen, pow(elev, 0.72));
  // dawn / dusk band when the sun sits low
  let duskW = u.sun.w * (1.0 - smoothstep(0.0, 0.38, u.sun.z));
  sky = mix(sky, vec3f(0.95, 0.42, 0.16), duskW * pow(1.0 - elev, 2.2) * 0.75);
  sky = mix(sky, vec3f(0.45, 0.22, 0.22), duskW * pow(1.0 - elev, 1.2) * 0.25);
  return sky;
}

fn airCol(w: vec2f, uv: vec2f) -> vec3f {
  let t = u.A.z;
  let L = u.B.x;
  var sky = skyGradient(w, uv);

  // stars — sparse, unevenly bright, gently twinkling
  let night = 1.0 - smoothstep(0.0, 0.22, L);
  if (night > 0.01) {
    let sp = vec2f(w.x * 1.7, w.y * 96.0);
    let cell = floor(sp);
    let h = hash21(cell);
    let f = fract(sp) - vec2f(hash21(cell + 5.0), hash21(cell + 9.0)) * 0.8 - 0.1;
    let mag = pow(hash21(cell + 3.0), 4.0); // most stars are faint
    let tw = 0.6 + 0.4 * sin(t * 1.6 + h * 40.0);
    let star = smoothstep(0.13, 0.01, length(f)) * step(0.985, h) * tw * (0.15 + 0.85 * mag);
    sky += vec3f(0.75, 0.82, 1.0) * star * night * 0.9;
  }

  // sun disc + halo (screen space, aspect corrected)
  let asp = vec2f(aspect(), 1.0);
  let sd = length((uv - u.sun.xy) * asp);
  sky += vec3f(1.0, 0.86, 0.62) * (smoothstep(0.020, 0.014, sd) * 6.0 + exp(-sd * 8.5) * 0.7 + exp(-sd * 2.2) * 0.12) * u.sun.w;

  // moon: crisp disc, soft halo, hinted maria
  let mdv = (uv - u.moon.xy) * asp;
  let md = length(mdv);
  let disc = smoothstep(0.017, 0.0145, md);
  let maria = 0.75 + 0.25 * vnoise(mdv * 300.0 + 7.0);
  sky += vec3f(0.86, 0.90, 0.98) * disc * 0.9 * u.moon.z * maria;
  sky += vec3f(0.55, 0.65, 0.9) * exp(-md * 20.0) * 0.12 * u.moon.z;

  // clouds — banded FBM with sun-facing rim light
  let band = smoothstep(0.015, 0.10, w.y) * (1.0 - smoothstep(0.26, 0.42, w.y));
  let cq = vec2f(w.x * 0.055 + t * 0.006 * (0.4 + u.B.z), w.y * 4.6);
  let cd = fbm(cq);
  let cover = mix(0.58, 0.42, u.B.y); // rain -> denser
  let cmask = smoothstep(cover, cover + 0.24, cd) * band;
  let toSun = normalize(vec2f(u.sun.x - uv.x, u.sun.y - uv.y) + 1e-4);
  let cd2 = fbm(cq + toSun * 0.08);
  let rimlit = clamp((cd - cd2) * 5.0 + 0.45, 0.0, 1.0);
  var cloudCol = mix(vec3f(0.30, 0.33, 0.40), vec3f(1.15, 1.08, 0.98), rimlit) * max(L, 0.05);
  cloudCol += vec3f(0.8, 0.35, 0.12) * u.sun.w * (1.0 - smoothstep(0.0, 0.35, u.sun.z)) * rimlit * 0.6;
  cloudCol *= 1.0 - 0.55 * u.B.y;
  sky = mix(sky, cloudCol, cmask * 0.9);

  // rain
  if (u.B.y > 0.01) {
    sky *= 1.0 - 0.30 * u.B.y;
    let rx = w.x * 5.0 + w.y * 1.4;
    let colId = floor(rx * 5.0);
    let ph = hash11(colId);
    let fy = fract(w.y * 1.8 + t * (3.2 + ph * 1.6) + ph * 9.0);
    let fx = abs(fract(rx * 5.0) - 0.5);
    let streak = smoothstep(0.07, 0.0, fx) * smoothstep(0.5, 0.02, fy) * step(ph, u.B.y * 0.45);
    sky += vec3f(0.45, 0.55, 0.70) * streak * 0.32 * max(L, 0.18);
  }
  return sky;
}

fn soilCol(w: vec2f) -> vec3f {
  let gY = groundY(w.x);
  let d = clamp((w.y - gY) / (SOILB - gY), 0.0, 1.0);
  var c = mix(vec3f(0.240, 0.168, 0.105), vec3f(0.115, 0.082, 0.058), d);
  c *= 0.78 + 0.42 * vnoise(w * vec2f(9.0, 320.0));
  c *= 0.92 + 0.16 * vnoise(w * vec2f(26.0, 700.0)); // fine grain
  // dark humus line right at the surface
  c = mix(vec3f(0.085, 0.062, 0.042), c, smoothstep(0.0, 0.16, d));
  // buried stones
  let v = vor(w * vec2f(2.3, 95.0));
  let stone = smoothstep(0.34, 0.14, v.x) * step(0.80, v.y);
  let stoneCol = vec3f(0.21, 0.195, 0.185) * (0.7 + 0.4 * vnoise(w * vec2f(34.0, 1100.0)));
  c = mix(c, stoneCol, stone * 0.85);
  // moisture darkening toward the waterline
  c *= 1.0 - 0.35 * smoothstep(0.55, 1.0, d);
  return c * max(u.B.x * 0.92 + 0.08, 0.10);
}

fn waterCol(w: vec2f, uv: vec2f, s: f32) -> vec3f {
  let t = u.A.z;
  let L = max(u.B.x, 0.045);
  let depth = clamp((w.y - s) / (1.0 - WS), 0.0, 1.0);
  let T = exp(-depth * vec3f(2.6, 1.15, 0.62) * 1.1);
  var col = vec3f(0.14, 0.40, 0.52) * T * L * 1.15 + vec3f(0.003, 0.010, 0.020) * L * 2.0;

  // god rays slanting from the sun's side
  let slant = (u.sun.x * 2.0 - 1.0) * 14.0;
  let rq = (w.x - (w.y - WS) * slant) * 0.42;
  let rays = pow(clamp(vnoise(vec2f(rq, t * 0.07)) * 1.5 - 0.25, 0.0, 1.0), 4.0) * pow(1.0 - depth, 1.4);
  col += vec3f(0.30, 0.46, 0.48) * rays * u.B.x * 0.85 * T * u.sun.w;

  // volumetric caustic shimmer near the surface
  col += vec3f(0.32, 0.5, 0.5) * caustic(vec2f(w.x * 0.35, w.y * 8.0), t) * (1.0 - depth) * L * 0.10;

  // suspended motes
  let mp = vec2f(w.x * 6.0 + t * 0.12, w.y * 120.0 - t * 0.35);
  let mc = floor(mp);
  let mh = hash21(mc);
  let mf = fract(mp) - 0.5;
  col += vec3f(0.6, 0.75, 0.8) * smoothstep(0.10, 0.02, length(mf)) * step(0.965, mh) * L * T * 0.35;

  // sand bed
  if (w.y > BED - 0.006) {
    let bedT = smoothstep(BED - 0.006, BED + 0.004, w.y);
    var sand = vec3f(0.46, 0.40, 0.29);
    sand *= 0.75 + 0.4 * vnoise(w * vec2f(14.0, 500.0));
    sand *= 0.9 + 0.16 * sin(w.x * 2.6 + vnoise(w * vec2f(3.0, 60.0)) * 4.0); // ripples
    let pv = vor(w * vec2f(4.0, 130.0));
    let peb = smoothstep(0.34, 0.12, pv.x) * step(0.72, pv.y);
    sand = mix(sand, vec3f(0.34, 0.31, 0.29) * (0.7 + 0.4 * pv.y), peb);
    let ca = caustic(vec2f(w.x * 0.55, w.y * 14.0), t);
    sand *= (0.45 + 1.0 * ca * u.B.x + 0.30 * L);
    sand *= T * 3.2;
    col = mix(col, sand, bedT);
  }

  // near-surface: refracted skylight + foam + sun glitter
  let dS = w.y - s;
  let skyRef = skyGradient(vec2f(w.x, 0.1), uv);
  col += skyRef * exp(-dS * 90.0) * 0.35;
  let crest = pow(vnoise(vec2f(w.x * 2.6 - t * 1.7, t * 0.8)), 5.0);
  let glit = exp(-pow((uv.x - u.sun.x) * 5.0, 2.0)) * u.sun.w;
  col += vec3f(1.0, 0.95, 0.8) * exp(-pow(dS * 520.0, 2.0)) * (0.25 + 2.6 * glit * crest + 0.3 * crest) * max(L, 0.1);
  // rain dimples
  if (u.B.y > 0.01 && dS < 0.01) {
    let rp = vec2f(w.x * 8.0, t * 2.0);
    let rc = floor(rp);
    let rr = fract(rp);
    let ring = abs(length(rr - 0.5) - fract(t * 2.0 + hash21(rc)) * 0.5);
    col += vec3f(0.5, 0.6, 0.7) * smoothstep(0.06, 0.0, ring) * step(0.6, hash21(rc + 9.0)) * u.B.y * 0.3;
  }
  return col;
}

@fragment
fn fs(inp: VOut) -> @location(0) vec4f {
  let w = worldOf(inp.uv);
  let t = u.A.z;
  let gY = groundY(w.x);
  let s = surfY(w.x, t);
  var col: vec3f;
  if (w.y < gY) {
    col = airCol(w, inp.uv);
  } else if (w.y < SOILB) {
    col = soilCol(w);
  } else if (w.y < s) {
    // shadowed shelf gap between land and waterline
    let k = smoothstep(SOILB, s, w.y);
    col = mix(vec3f(0.020, 0.016, 0.012), skyGradient(vec2f(w.x, 0.2), inp.uv) * 0.16, k * k) * max(u.B.x, 0.12);
  } else {
    col = waterCol(w, inp.uv, s);
  }
  return vec4f(col, 1.0);
}
`;
