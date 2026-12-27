/** Shader code shared by every surface in the office. Written for WebGL 2, output is linear HDR. */
export const HEAD_V = /* glsl */ `precision highp float; precision highp int; precision highp sampler2DArray;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition;
`;
export const HEAD_F = /* glsl */ `precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler3D; precision highp samplerCube; precision highp sampler2DShadow;
uniform mat4 viewMatrix; uniform vec3 cameraPosition; uniform float uTime;
layout(location = 0) out vec4 outColor;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
float luma(vec3 c) { return dot(c, vec3(.2627, .678, .0593)); }
/** The main picture is stored squeezed, so that a tiny bright edge cannot win the anti-aliasing average. post.ts undoes it. */
uniform float uPack; vec4 put(vec3 c) { return vec4(c / (1. + uPack * .35 * max(c.r, max(c.g, c.b))), 1.); }
`;

/** Lighting: baked diffuse light, box-projected reflections from the room's own cube map, and a few moving lights. */
export const LIGHT = /* glsl */ `
uniform samplerCube uEnv; uniform vec3 uBoxMin, uBoxMax, uEnvAt; uniform float uHaze; uniform vec3 uHazeColor;
uniform vec4 uLampPos[4]; uniform vec3 uLampColor[4]; uniform int uLamps;
uniform vec4 uTorchPos; uniform vec3 uTorchDir, uTorchColor; uniform mat4 uTorchMatrix; uniform sampler2DShadow uTorchMap;
vec3 boxed(vec3 r, vec3 p) { vec3 a = (uBoxMax - p) / r, b = (uBoxMin - p) / r, m = max(a, b); float d = min(min(m.x, m.y), m.z); return p + r * max(d, 0.) - uEnvAt; }
vec2 brdf(float rough, float nv) { vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; return vec2(-1.04, 1.04) * a + r.zw; }
vec3 lampLight(vec3 L, vec3 N, vec3 V, vec3 dif, vec3 f0, float rough) {
  float nl = max(dot(N, L), 0.); vec3 H = normalize(L + V); float a = rough * rough + .002, nh = max(dot(N, H), 0.), k = nh * nh * (a * a - 1.) + 1.;
  float spec = a * a / (3.14159 * k * k) * .25 / max(.1, dot(L, H) * dot(L, H) * (rough + .5)); return (dif * .31831 + f0 * min(spec, 24.)) * nl;
}
float torchShadow(vec3 P, vec3 N) { vec4 q = uTorchMatrix * vec4(P + N * .02, 1.); vec3 s = q.xyz / q.w * .5 + .5; if (q.w <= 0. || any(lessThan(s.xy, vec2(.002))) || any(greaterThan(s.xy, vec2(.998)))) return 1.;
  float t = 0.; for (int i = 0; i < 4; i++) t += texture(uTorchMap, vec3(s.xy + (vec2(i & 1, i >> 1) - .5) * .0022, s.z - .0006)); return t * .25; }
/** \`irr\` is the light arriving at the surface (divided by pi). */
vec3 shade(vec3 P, vec3 N, vec3 V, vec3 alb, float rough, float metal, vec3 irr) {
  vec3 f0 = mix(vec3(.04), alb, metal), dif = alb * (1. - metal); float nv = clamp(dot(N, V), .02, 1.);
  vec3 nx = dFdx(N), ny = dFdy(N); rough = sqrt(min(1., rough * rough + min(.35, 1.6 * (dot(nx, nx) + dot(ny, ny))))); // thin curved edges would sparkle otherwise
  vec3 r = boxed(reflect(-V, N), P); float lod = 6.5 * sqrt(rough); vec3 env = min(textureLod(uEnv, r, lod).rgb, vec3(12.));
  // Darken reflections where the baked light says little light arrives
  float ref = luma(textureLod(uEnv, N, 6.).rgb) + .004, occ = clamp((luma(irr) + .002) / ref, .06, 1.25); occ = mix(1., occ, clamp(rough * 2.2, .25, 1.));
  vec2 ab = brdf(rough, nv); vec3 c = dif * irr + env * occ * (f0 * ab.x + ab.y);
  for (int i = 0; i < uLamps; i++) { vec3 d = uLampPos[i].xyz - P; float l = length(d), w = clamp(1. - pow(l / uLampPos[i].w, 4.), 0., 1.); if (w > 0.) c += lampLight(d / l, N, V, dif, f0, rough) * uLampColor[i] * w * w / (l * l + .05); }
  if (uTorchPos.w > 0.) { vec3 d = uTorchPos.xyz - P; float l = length(d), cone = dot(-d / l, uTorchDir), w = smoothstep(.86, .985, cone) + smoothstep(.62, .95, cone) * .16; if (w > .001) { vec3 q = lampLight(d / l, N, V, dif, f0, max(rough, .2)) * uTorchColor * w / (l * l * .6 + 1.3); c += q * torchShadow(P, N); } }
  return c;
}
vec3 haze(vec3 c, float d) { return mix(c, uHazeColor, 1. - exp(-d * uHaze)); }
`;

export const TANGENT = /* glsl */ `
vec3 bumped(vec3 N, vec3 P, vec2 uv, vec2 n) { vec3 a = dFdx(P), b = dFdy(P); vec2 s = dFdx(uv), t = dFdy(uv); vec3 p = cross(b, N), q = cross(N, a), T = p * s.x + q * t.x, B = p * s.y + q * t.y; float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20)); return normalize(N + (T * n.x + B * n.y) * k); }
`;

/** Walls, floors, furniture and doors. */
export const STATIC_V = HEAD_V + /* glsl */ `
in vec3 position; in vec3 normal; in vec2 uv; in vec4 color; in vec4 mat;
#ifdef LIGHTMAP
in vec2 lm; out vec2 vLm;
#endif
#ifdef BAKED
in vec4 bakeA, bakeB; out vec4 vA, vB;
#endif
out vec3 vP, vN; out vec2 vUv; out vec4 vColor; flat out vec4 vMat;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; vUv = uv; vColor = vec4(color.rgb * color.rgb * (color.rgb * .305 + .695), color.a); vMat = mat;
#ifdef LIGHTMAP
  vLm = lm;
#endif
#ifdef BAKED
  vA = bakeA; vB = bakeB;
#endif
  gl_Position = projectionMatrix * viewMatrix * w; }`;

export const PROBE = /* glsl */ `
uniform sampler3D uProbeR, uProbeG, uProbeB; uniform vec3 uGridAt, uGridSize; uniform vec4 uGridY;
vec3 probeUv(vec3 p) { float y = p.y < uGridY.y ? (p.y - uGridY.x) / (uGridY.y - uGridY.x) : p.y < uGridY.z ? 1. + (p.y - uGridY.y) / (uGridY.z - uGridY.y) : 2. + (p.y - uGridY.z) / (uGridY.w - uGridY.z); return vec3((p.x - uGridAt.x) / uGridAt.z + .5, (p.z - uGridAt.y) / uGridAt.z + .5, clamp(y, 0., 3.) + .5) / uGridSize; }
vec3 probeLight(vec3 p, vec3 n) { vec3 q = probeUv(p); vec4 k = vec4(1., n * .6667), r = texture(uProbeR, q), g = texture(uProbeG, q), b = texture(uProbeB, q); return max(vec3(dot(r, k), dot(g, k), dot(b, k)), vec3(r.x, g.x, b.x) * .12); }
`;

export const STATIC_F = HEAD_F + LIGHT + TANGENT + PROBE + /* glsl */ `
uniform sampler2DArray uAlbedo, uNormal; uniform vec3 uGroup[8]; uniform float uGlow[8]; uniform float uWet;
#ifdef LIGHTMAP
uniform sampler2D uLightA, uLightB; in vec2 vLm;
#endif
#ifdef BAKED
in vec4 vA, vB;
#endif
in vec3 vP, vN; in vec2 vUv; in vec4 vColor; flat in vec4 vMat;
void main() {
  float layer = floor(vMat.x * 255. + .5), rough = vMat.y, metal = vMat.z; int g = int(vMat.w * 255. + .5); vec3 N = normalize(vN), V = normalize(cameraPosition - vP), alb = vColor.rgb; float dist = length(cameraPosition - vP);
  if (layer > .5) { vec3 t = texture(uAlbedo, vec3(vUv, layer)).rgb; alb *= t * t * (t * .305 + .695); if (layer < 13.5) { vec3 n = texture(uNormal, vec3(vUv, layer)).rgb; rough = clamp(rough * (.55 + .75 * n.z), .05, 1.); N = bumped(N, vP, vUv, (n.xy * 2. - 1.) * smoothstep(16., 3., dist) * 1.1); } }
  vec3 irr;
#ifdef LIGHTMAP
  vec4 a = texture(uLightA, vLm), b = texture(uLightB, vLm);
#endif
#ifdef BAKED
  vec4 a = vA, b = vB;
#endif
#ifdef MOVING
  irr = probeLight(vP + N * .15, N);
#else
  a *= a; b *= b; irr = uGroup[0] * a.x + uGroup[1] * a.y + uGroup[2] * a.z + uGroup[3] * a.w + uGroup[4] * b.x + uGroup[5] * b.y + uGroup[6] * b.z + uGroup[7] * b.w;
#endif
  if (uWet > 0.) { // rain on the terrace: puddles, and rings where drops land
    float pud = smoothstep(.42, .62, fbm(vP.xz * .7)) * step(.8, vN.y); alb *= mix(.62, .4, pud); rough = mix(rough * .62, .05, pud); if (N.y > .8) { vec2 rip = vec2(0.); for (int i = 0; i < 2; i++) { vec2 q = vP.xz * (5. + float(i) * 2.3) + float(i) * 7.7, c = floor(q), f = fract(q) - .5; float h = hash(c + float(i)), t = fract(uTime * 1.4 + h), d = length(f - (vec2(hash(c + 3.), hash(c + 9.)) - .5) * .5); rip += normalize(f + 1e-4) * sin((d - t * .5) * 42.) * smoothstep(.09, 0., abs(d - t * .5)) * (1. - t); } N = normalize(mix(vec3(0., 1., 0.), N, 1. - pud) + vec3(rip.x, 0., rip.y) * .22); }
  }
  vec3 c = shade(vP, N, V, alb, rough, metal, irr);
  if (vColor.a > .002) c += alb * vColor.a * vColor.a * 26. * uGlow[g];
  outColor = put(haze(c, dist));
}`;

/** A cheap pass that only writes depth, for the torch's shadow map. */

/** Displays: a character grid with real text, charts, camera pictures and small apps, all drawn on the GPU. */
export const SCREEN_V = HEAD_V + /* glsl */ `in vec3 position; in vec3 normal; in vec2 uv; in vec4 info; out vec3 vP, vN; out vec2 vUv; flat out vec4 vInfo; void main() { vP = position; vN = normal; vUv = uv; vInfo = info; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
export const SCREEN_F = HEAD_F + LIGHT + /* glsl */ `
uniform sampler2D uGlyphs, uDocs, uLive, uCctv; uniform float uPower, uRelease, uNoise, uAlarm; in vec3 vP, vN; in vec2 vUv; flat in vec4 vInfo;
const vec3 INK[8] = vec3[8](vec3(.72, .78, .84), vec3(.36, .42, .5), vec3(.86, .48, .38), vec3(.93, .74, .42), vec3(.5, .78, .56), vec3(.42, .7, .92), vec3(.78, .55, .85), vec3(1., .3, .24));
/** How much one pixel covers of \`p\`, measured once at the start: inside branches the hardware's answer cannot be trusted. */
vec2 gPix;
/** One letter from the distance field. \`px\` is the height of a line in pixels: sharp when large, a calm grey when too small to read. */
float glyph(float code, vec2 f, float px) { float i = code - 32.; vec2 c = vec2(mod(i, 16.), floor(i / 16.)), u = vec2((c.x + .125 + clamp(f.x, 0., 1.) * .75) / 16., 1. - (c.y + .125 + clamp(1. - f.y, 0., 1.) * .75) / 6.); float d = textureLod(uGlyphs, u, 0.).r, w = clamp(3.4 / px, .012, .42); return mix(.2, smoothstep(.5 - w, .5 + w, d), smoothstep(3.5, 9., px)); }
/** Text from a document: \`p\` is in characters and lines, y down. */
vec4 text(sampler2D doc, vec2 p, float top, float rows) { vec2 c = floor(p), f = fract(p); ivec2 s = textureSize(doc, 0); if (c.x < 0. || c.x >= float(s.x) || p.y < 0.) return vec4(0.); vec4 t = texelFetch(doc, ivec2(int(c.x), int(mod(c.y + top, float(s.y)))), 0) * 255.; if (t.r < 33.) return vec4(0.); return vec4(INK[int(t.g + .5) & 7], glyph(floor(t.r + .5), vec2(f.x, 1. - f.y), 1. / (rows * gPix.y))); }
/** One line of live text (clock, release percentage and so on), \`h\` high, with its left end at \`o\`. */
float live(vec2 p, vec2 o, float h, float row, float n) { vec2 q = (p - o) / vec2(h * .52, h); if (q.x < 0. || q.x >= n || q.y < 0. || q.y >= 1.) return 0.; float c = texelFetch(uLive, ivec2(int(q.x), int(row)), 0).r * 255.; return c < 33. ? 0. : glyph(floor(c + .5), fract(q), h / gPix.y); }
/** 1 between two edges, with a soft pixel on each side. */
float span(float v, float a, float b, float px) { return clamp((v - a) / px + .5, 0., 1.) * clamp((b - v) / px + .5, 0., 1.); }
float rect(vec2 p, vec2 a, vec2 b) { return span(p.x, a.x, b.x, gPix.x) * span(p.y, a.y, b.y, gPix.y); }
/** Thin rules every \`every\` units that fade out instead of flickering when they are thinner than a pixel. */
float rules(float v, float every, float wide, float px) { float d = abs(fract(v / every + .5) - .5) * every; return clamp((wide * .5 - d) / px + .5, 0., 1.) * min(1., wide / px); }
vec3 chart(vec2 p, float s, vec3 ink, vec2 px) { float t = uTime * .12, x = p.x * 3. + t + s * 13., y = .18 + .5 * fbm(vec2(x, s)) + .25 * uAlarm * smoothstep(.5, 1., p.x) + .12 * noise(vec2(x * 7., s)), e = p.y - y; vec3 c = ink * .16 * smoothstep(.0, -.5, e) * step(e, 0.) + ink * span(e, -.012 - px.y * .5, .012 + px.y * .5, px.y * 1.6); c += vec3(.02, .025, .03) * max(rules(p.x, 1. / 6., .006, px.x), rules(p.y, .25, .008, px.y)); return c; }
void main() {
  int kind = int(vInfo.x + .5); float seed = vInfo.y, asp = vInfo.z; vec2 uv = vUv; vec3 V = normalize(cameraPosition - vP), N = normalize(vN), c = vec3(0.); vec2 p = vec2(uv.x * asp, uv.y), q = vec2(p.x, 1. - uv.y); gPix = max(vec2(length(vec2(dFdx(p.x), dFdy(p.x))), length(vec2(dFdx(p.y), dFdy(p.y)))), 1e-5); vec2 U = vec2(gPix.x / asp, gPix.y);
  float t = uTime + seed;
  if (kind == 0 || kind == 1) { // code or logs
    float rows = kind == 0 ? 27. : 24.; vec2 g = q * rows * vec2(1.92, 1.); float top = kind == 0 ? floor(seed * 37.) + floor(t * .12) * 2. : floor(t * (2.2 + fract(seed * .37) * 3.)); c = kind == 0 ? vec3(.012, .015, .021) : vec3(.006, .009, .011);
    if (kind == 0) { if (g.y < 1.4) { c = vec3(.028, .034, .045); g.y = -1.; } else { g.y -= 1.4; float L = floor(g.y); if (L == 9.) c += .014; vec4 n = text(uDocs, vec2(g.x - 1. + 60., g.y), mod(top, 380.), rows); if (g.x < 5.) c = mix(c, n.rgb * .3, n.a); else { vec4 d = text(uDocs, vec2(g.x - 5.5, g.y), mod(top, 380.), rows); if (g.x - 5.5 < 58.) c = mix(c, d.rgb, d.a); } if (L == 9. && abs(g.x - 24.) < .12 && fract(t) < .55) c = vec3(.9); } }
    else { vec4 d = text(uDocs, vec2(g.x - .8, g.y), 400. + mod(top, 364.), rows); if (g.x - .8 < 63.) c = mix(c, d.rgb * (uAlarm > .5 && hash(vec2(floor(g.y) + top, 3.)) > .5 ? vec3(1.5, .5, .4) : vec3(1.)), d.a); }
  } else if (kind == 2) { // graphs
    c = vec3(.012, .016, .022); vec2 g = vec2(uv.x * 2., uv.y * 2.), id = floor(g), f = fract(g), m = smoothstep(.03, .04, f) * smoothstep(.97, .96, f); vec3 ink = INK[2 + int(mod(id.x + id.y * 2. + seed, 4.))]; vec2 r = (f - vec2(.07, .1)) / vec2(.86, .66); c = mix(c, vec3(.022, .028, .036), m.x * m.y); if (all(greaterThan(r, vec2(0.))) && all(lessThan(r, vec2(1.)))) { if (mod(id.x + id.y + seed, 3.) < 1.) { float b = floor(r.x * 14.), h = .15 + .75 * hash(vec2(b + floor(t * .8), seed + id.x)); c += ink * span(r.y, -.1, h, U.y * 3.03) * span(fract(r.x * 14.), .2, .98, U.x * 32.6) * .75; } else c += chart(r, seed + id.x + id.y * 3., ink, U * vec2(2.33, 3.03)); } c += ink * .7 * span(f.y, .852, .888, U.y * 2.) * span(f.x, .07, .3 + .2 * hash(id + seed), U.x * 2.);
  } else if (kind == 3) { // chat
    c = vec3(.03, .034, .045); if (p.x < asp * .24) c = vec3(.045, .03, .06); vec2 g = q * 20. * vec2(1.92, 1.); float o = asp * .24 * 38.4 + 3.; if (g.x > o) { vec4 d = text(uDocs, vec2(g.x - o, g.y - .5), 790. + floor(t * .15), 20.); if (g.x - o < 48.) c = mix(c, d.rgb, d.a); } else { float y = fract(g.y * .5), b = floor(g.y * .5); c += vec3(.25) * step(abs(y - .5), .16) * step(1.5, g.x) * step(g.x, 3. + 5. * hash(vec2(b, seed))); }
  } else if (kind == 4) { // a broken shop page
    c = vec3(.86, .87, .88); if (uv.y > .9) c = vec3(.22, .24, .27); else { c = mix(c, vec3(.75, .16, .12), live(p, vec2(asp * .5 - .39, .46), .28, 3., 5.)); c = mix(c, vec3(.2), live(p, vec2(asp * .5 - .5, .3), .075, 4., 26.)); }
  } else if (kind == 5) { // locked
    c = mix(vec3(.02, .045, .06), vec3(.09, .06, .07), uv.y) + .05 * fbm(p * 3. + seed); c = mix(c, vec3(.85, .9, .95), live(p, vec2(asp * .5 - .26, .5), .2, 0., 5.)); c += vec3(.35) * live(p, vec2(asp * .5 - .29, .4), .055, 5., 20.);
  } else if (kind == 6) { vec2 g = uv * 2., f = fract(g); c = texture(uCctv, uv).rgb; float l = luma(c); c = mix(vec3(l), c, .35) * vec3(.92, 1.06, 1.) * (.92 + .08 * sin(uv.y * 720.) * smoothstep(.0045, .0015, U.y)); c *= rect(f * vec2(asp, 1.), vec2(.012 * asp, .015), vec2(.988 * asp, .985)); c = mix(c, vec3(1., .2, .15), clamp((.025 - length((f - vec2(.93, .9)) * vec2(asp, 1.))) / (gPix.y * 2.) + .5, 0., 1.) * step(.5, fract(uTime * .8))); gPix *= 2.; c = mix(c, vec3(.9), live(vec2(f.x * asp, f.y), vec2(.06, .05), .09, 6. + floor(g.x) + floor(g.y) * 2., 16.));
    if (uNoise > .5) { c = vec3(hash(floor(uv * vec2(180., 120.)) + floor(uTime * 24.))) * .22; }
  } else if (kind == 7) { // the release board
    c = vec3(.01, .016, .022) + .012 * max(rules(p.x, 1. / 6., .003, gPix.x), rules(p.y, 1. / 6., .003, gPix.y)); vec3 ink = uNoise > .5 ? vec3(.5) : mix(vec3(1., .42, .25), vec3(.35, .9, .6), uRelease); c += ink * live(p, vec2(asp * .06, .42), .4, 1., 4.); c += vec3(.75, .8, .85) * live(p, vec2(asp * .06, .85), .085, 10., 24.); c += vec3(.95, .8, .5) * live(p, vec2(asp * .62, .52), .2, 0., 5.); c += vec3(.5, .55, .6) * live(p, vec2(asp * .62, .44), .06, 5., 20.);
    float x0 = asp * .06, x1 = asp * .94, xr = mix(x0, x1, uRelease); c = mix(c, vec3(.045, .056, .064), rect(p, vec2(x0, .15), vec2(x1, .25))); c = mix(c, ink * (.82 + .18 * smoothstep(.35, 0., abs(fract(uTime * .12) * 1.6 - .3 - (p.x - x0) / (x1 - x0)))), rect(p, vec2(x0, .15), vec2(xr, .25))); c += vec3(.5, .55, .6) * live(p, vec2(asp * .06, .05), .055, 11., 30.);
  } else if (kind == 9) { // phones running the shop app
    float k = hash(vec2(seed, 2.)); vec3 a = INK[2 + int(k * 5.)]; c = k < .15 ? vec3(.02) : vec3(.8, .8, .78); if (k >= .15) { if (uv.y > .86) c = a * .7; vec2 g = vec2(uv.x * 2., uv.y * 4.6 + floor(t * .3) * .37 * step(.5, k)), f = fract(g); float h = hash(floor(g) + seed); if (uv.y <= .86 && uv.y > .09) c = mix(c, mix(vec3(.55), INK[int(h * 7.)], .6), step(.12, f.x) * step(f.x, .88) * step(.3, f.y) * step(f.y, .9)); if (uv.y < .09) c = vec3(.9); if (k > .82) c = mix(vec3(.6, .1, .08), vec3(.9), step(abs(uv.y - .5), .06) * step(abs(uv.x - .5), .3)); }
  } else if (kind == 10) { // arcade: bugs marching down
    c = vec3(.004, .004, .012); vec2 g = vec2(uv.x * 11. + sin(floor(t * 2.) * .7) * .6, uv.y * 10. + fract(floor(t * 2.) * .02) * 2.), id = floor(g), f = floor(fract(g) * 9.); if (id.y > 4. && id.y < 9. && id.x > .5 && id.x < 9.5) { float mx = abs(f.x - 4.); bool on = (f.y > 1. && f.y < 7. && mx < 3. && !(f.y == 5. && mx == 1.)) || (f.y == 7. && mx == 2.) || (f.y == 1. && mx == (fract(t) > .5 ? 3. : 1.)) || (mx == 3. && f.y > 2. && f.y < 5.); if (on) c = INK[2 + int(mod(id.y, 4.))] * 1.3; } c = mix(c, vec3(.4, 1., .6), rect(uv - vec2(.5 + .3 * sin(t * .9), 0.), vec2(-.05, .06), vec2(.05, .11))); if (abs(uv.x - .5 - .3 * sin(floor(t * 1.2) / 1.2 * .9)) < .006 && abs(uv.y - .12 - fract(t * 1.2)) < .03) c = vec3(1.); c += vec3(1., .8, .3) * live(p, vec2(.04, .92), .06, 12., 14.); c *= .9 + .1 * sin(uv.y * 420.) * smoothstep(.006, .002, U.y);
  } else if (kind == 11) { c = vec3(.012, .006, .002) + vec3(1., .5, .1) * live(p, vec2(asp * .5 - .5, .1), .85, 2., 2.) * 1.3; }
  c *= 1.55 * uPower; if (kind == 8) c = vec3(0.);
  if (uNoise > .5 && (kind == 1 || kind == 2)) c *= .35 + .65 * step(.35, hash(vec2(floor(uv.y * 26.), floor(uTime * 9.))));
  c += shade(vP, N, V, vec3(.012), .16, 0., vec3(.02)) * .55; outColor = put(haze(c, length(cameraPosition - vP)));
}`;
