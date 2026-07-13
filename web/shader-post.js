// Post pass: HDR -> canvas with underwater refraction wobble, ACES tonemap,
// subtle chromatic aberration, vignette and film grain.
export const POST_WGSL = /* wgsl */ `
@group(0) @binding(2) var hdrTex: texture_2d<f32>;
@group(0) @binding(3) var hdrSamp: sampler;

struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f }

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var quad = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VOut;
  o.pos = vec4f(quad[vi], 0.0, 1.0);
  o.uv = quad[vi] * vec2f(0.5, -0.5) + 0.5;
  return o;
}

fn aces(x: vec3f) -> vec3f {
  let a = 2.51; let b = 0.03; let c = 2.43; let d = 0.59; let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}

@fragment
fn fs(inp: VOut) -> @location(0) vec4f {
  let t = u.A.z;
  var uv = inp.uv;
  let w = worldOf(uv);
  // underwater shimmer — refraction wobble grows with depth
  let uw = smoothstep(WS, WS + 0.02, w.y);
  if (uw > 0.0) {
    let depth = clamp((w.y - WS) / (1.0 - WS), 0.0, 1.0);
    uv.x += sin(w.y * 260.0 + t * 1.8) * 0.0009 * uw * (0.4 + depth);
    uv.y += sin(w.x * 1.3 + t * 1.2) * 0.0006 * uw;
  }
  // mild chromatic aberration, only toward the edges
  let edge = smoothstep(0.25, 0.7, distance(uv, vec2f(0.5)));
  let off = (uv - 0.5) * 0.0016 * edge;
  var col: vec3f;
  col.r = textureSample(hdrTex, hdrSamp, uv + off).r;
  col.g = textureSample(hdrTex, hdrSamp, uv).g;
  col.b = textureSample(hdrTex, hdrSamp, uv - off).b;

  // exposure: opens up at night so moonlight scenes stay readable
  let exposure = mix(1.7, 1.25, smoothstep(0.0, 0.5, u.B.x));
  col = aces(col * exposure);
  // gentle lift + saturation
  let lum = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  col = mix(vec3f(lum), col, 1.12);
  // vignette
  let d2 = distance(uv, vec2f(0.5, 0.5));
  col *= 1.0 - 0.32 * smoothstep(0.42, 0.85, d2);
  // faint diagonal glass glare
  let glare = smoothstep(0.25, 0.0, abs(uv.x * 0.7 + uv.y * 0.4 - 0.42)) * 0.030;
  col += vec3f(glare);
  // film grain
  let g = hash21(uv * u.A.xy + fract(t) * 100.0) - 0.5;
  col += g * 0.014;
  return vec4f(pow(max(col, vec3f(0.0)), vec3f(1.0 / 2.2)), 1.0);
}
`;
