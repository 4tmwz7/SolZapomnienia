/**
 * Grunt miasta między budynkami, liczony w shaderze terenu (bez dodatkowych wywołań rysowania).
 * Maska dzielnic w teksturze: R = trawa, G = bruk, B = płyty i parkingi, A = plac przemysłowy.
 * Granice są rozmyte i poszarpane szumem.
 */
import { meadowGlsl } from './weathering';
import * as THREE from 'three';
import { cityAreaAt, inCity } from '../data/cityStreets';

const X0 = 1500, Z0 = -7500, SIZE = 10240, N = 512;

let mask: THREE.DataTexture | null = null;

function cityMask(): THREE.DataTexture {
  if (mask) return mask;
  const data = new Uint8Array(N * N * 4);
  const step = SIZE / N;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = X0 + (i + 0.5) * step, z = Z0 + (j + 0.5) * step;
      if (!inCity(x, z)) continue;
      const style = cityAreaAt(x, z)?.style ?? 'green';
      const k = style === 'oldtown' ? 1 : style === 'center' || style === 'commerce' ? 2 : style === 'industry' ? 3 : style === 'park' ? -1 : 0;
      if (k >= 0) data[(j * N + i) * 4 + k] = 255;
    }
  }
  mask = new THREE.DataTexture(data, N, N);
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;
  return mask;
}

/** Czy w polu 34 × 24 m jest parking — ten sam wynik w shaderze i tutaj (auta stają na liniach). */
export function parkingLot(lx: number, lz: number): boolean {
  let h = Math.imul(lx, 374761393) ^ Math.imul(lz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296 < 0.38;
}

const fract = (v: number): number => v - Math.floor(v);
/** Te same szumy co w shaderze: trawa ma rosnąć dokładnie na zielonych łatach. */
function cgHash(x: number, y: number): number {
  const a = fract(x * 0.1031), b = fract(y * 0.1031);
  const d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33);
  return fract((a + d + b + d) * (a + d));
}
function cgNoise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v);
  return (cgHash(i, j) * (1 - f) + cgHash(i + 1, j) * f) * (1 - g) + (cgHash(i, j + 1) * (1 - f) + cgHash(i + 1, j + 1) * f) * g;
}

/** Czy grunt miasta w tym punkcie jest trawą (nie brukiem, płytami, żużlem ani gołą ziemią). */
export function cityTurf(x: number, z: number): boolean {
  const { data } = cityMask().image as unknown as { data: Uint8Array };
  const sx = x + (cgNoise(x / 23, z / 23) - 0.5) * 26, sz = z + (cgNoise(x / 23 + 17, z / 23 + 17) - 0.5) * 26;
  const u = ((sx - X0) / SIZE) * N - 0.5, v = ((sz - Z0) / SIZE) * N - 0.5;
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 1 || j < 1 || i >= N - 2 || j >= N - 2) return false;
  let green = 0, hard = 0;
  for (const [a, b, w] of [[i, j, (1 - u + i) * (1 - v + j)], [i + 1, j, (u - i) * (1 - v + j)], [i, j + 1, (1 - u + i) * (v - j)], [i + 1, j + 1, (u - i) * (v - j)]]) {
    const o = (b * N + a) * 4;
    green += w * data[o];
    hard += w * (data[o + 1] + data[o + 2] + data[o + 3]);
  }
  // park nie ma wpisu w masce: tam zieleń maluje sam teren
  return hard < 40 && (green < 128 || cgNoise(x / 11 + 5, z / 11 + 5) * 0.75 + cgNoise(x / 6, z / 6) * 0.25 < 0.67);
}

const FRAG = /* glsl */ `
uniform sampler2D uCityMask;
varying vec2 vCityXZ;
float cgHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cgNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cgHash(i), cgHash(i + vec2(1, 0)), f.x), mix(cgHash(i + vec2(0, 1)), cgHash(i + vec2(1, 1)), f.x), f.y);
}
bool cgLot(vec2 lot) {
  uint h = (uint(int(lot.x)) * 374761393u) ^ (uint(int(lot.y)) * 668265263u);
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float(h ^ (h >> 16u)) / 4294967296.0 < 0.38;
}
/* fuga wokół płyty o boku s; znika z odległością, żeby nie migotać */
float cgJoint(vec2 p, vec2 s, float w) {
  vec2 d = min(fract(p / s), 1.0 - fract(p / s)) * s;
  float px = max(fwidth(p.x), fwidth(p.y));
  return (1.0 - smoothstep(w, w + px, min(d.x, d.y))) * (1.0 - smoothstep(s.x * 0.12, s.x * 0.5, px));
}
float cgHard = 0.0;
vec3 cgCol = vec3(0.0);
vec3 cityGround(vec3 base, vec2 p) {
  vec2 warp = vec2(cgNoise(p / 23.0), cgNoise(p / 23.0 + 17.0)) - 0.5;
  vec2 uv = (p + warp * 26.0 - vec2(${X0.toFixed(1)}, ${Z0.toFixed(1)})) / ${SIZE.toFixed(1)};
  // poza maską nie ma miasta: przyciąganie do krawędzi tekstury malowało trawnik aż po plażę
  vec2 edge = min(uv, 1.0 - uv) * ${SIZE.toFixed(1)};
  vec4 m = texture2D(uCityMask, uv) * smoothstep(0.0, 12.0, min(edge.x, edge.y));
  // trawnik miasta przechodzi w łąkę płatami, inaczej na polach widać prostą krawędź tekstury
  m.r *= smoothstep(8.0, 42.0, min(edge.x, edge.y) + (warp.x + cgNoise(p / 6.0) * 0.35 - 0.2) * 60.0);
  float sum = m.r + m.g + m.b + m.a;
  if (sum < 0.01) return base;
  float near = 1.0 - smoothstep(0.08, 0.6, max(fwidth(p.x), fwidth(p.y)));
  float big = cgNoise(p / 31.0), mid = cgNoise(p / 6.0), fine = mix(0.5, cgNoise(p * 2.3), near);

  // trawa z gołymi łatami
  vec3 grass = mix(vec3(0.085, 0.14, 0.035), vec3(0.19, 0.23, 0.06), big) * (0.78 + 0.3 * mid + 0.22 * fine);
  grass = mix(grass, vec3(0.2, 0.16, 0.09) * (0.8 + 0.4 * fine), smoothstep(0.62, 0.78, cgNoise(p / 11.0 + 5.0) * 0.75 + mid * 0.25));

  // bruk: kostka w przesuniętych rzędach
  vec2 cq = p + vec2(mod(floor(p.y / 0.42), 2.0) * 0.21, 0.0) + (mid - 0.5) * 0.12;
  vec3 cobble = vec3(0.2, 0.175, 0.15) * mix(1.0, 0.7 + 0.6 * cgHash(floor(cq / 0.42)), near) * (0.85 + 0.3 * big);
  cobble *= 1.0 - 0.5 * cgJoint(cq, vec2(0.42), 0.035);

  // płyty chodnikowe, a miejscami parkingi z liniami
  vec3 slab = vec3(0.27, 0.26, 0.23) * (0.88 + 0.24 * cgHash(floor(p / 1.5))) * (0.92 + 0.16 * mid);
  slab *= 1.0 - 0.4 * cgJoint(p, vec2(1.5), 0.025);
  vec2 lot = floor(p / vec2(34.0, 24.0)), lp = p - lot * vec2(34.0, 24.0);
  if (cgLot(lot) && lp.x > 3.0 && lp.x < 31.0 && lp.y > 4.0 && lp.y < 20.0) {
    vec3 asphalt = vec3(0.075, 0.075, 0.078) * (0.8 + 0.4 * fine + 0.2 * mid);
    float px = max(fwidth(p.x), fwidth(p.y));
    float stall = 1.0 - smoothstep(0.06, 0.06 + px, abs(mod(lp.x - 3.0, 2.8) - 1.4));
    stall *= step(lp.y, 9.0) + step(15.0, lp.y);
    slab = mix(asphalt, vec3(0.62, 0.6, 0.54), stall * (1.0 - smoothstep(0.2, 0.9, px)) * 0.85);
  }

  // żużel i beton, plamy oleju, chwasty
  vec3 slag = vec3(0.12, 0.103, 0.088) * (0.7 + 0.6 * fine + 0.2 * mid);
  vec3 concrete = vec3(0.23, 0.22, 0.2) * (0.85 + 0.25 * mid) * (1.0 - 0.45 * cgJoint(p, vec2(5.0), 0.05));
  vec3 yard = mix(slag, concrete, smoothstep(0.48, 0.54, cgNoise(p / 19.0 + 40.0)));
  yard = mix(yard, vec3(0.022, 0.02, 0.022), smoothstep(0.7, 0.82, cgNoise(p / 3.4 + 9.0)) * 0.8);
  yard = mix(yard, vec3(0.11, 0.16, 0.04) * (0.7 + 0.6 * fine), smoothstep(0.68, 0.8, cgNoise(p / 4.7 + 71.0)) * smoothstep(0.35, 0.7, fine + mid * 0.4));

  // trawnik kończy się poszarpaną krawędzią, a nie zieloną mgiełką na płytach
  float hard = m.g + m.b + m.a, paved = smoothstep(0.42, 0.56, hard / sum + (mid - 0.5) * 0.3 + (fine - 0.5) * 0.12);
  vec3 c = mix(grass, (cobble * m.g + slab * m.b + yard * m.a) / max(hard, 0.001), paved);
  // łatki łąk i ściółki działają po tej funkcji i barwiły płyty na zielono: twardy grunt wraca na końcu
  cgHard = paved * smoothstep(0.0, 0.7, sum);
  cgCol = c;
  return mix(base, c, smoothstep(0.0, 0.7, sum));
}

/** Pas przy Autostradzie i Górze Solnej: ta sama trawa co po drugiej stronie granicy (mottleGround). */
vec3 borderMeadow(vec3 base, vec2 p) {
  vec2 a = abs(p - vec2(10.0, -1582.5)) - vec2(240.0, 1037.5), b = abs(p - vec2(-1182.5, -2550.0)) - vec2(1077.5, 1010.0);
  float edge = min(length(max(a, 0.0)), length(max(b, 0.0)));
  if (edge > 90.0) return base;
  float n = cgNoise(p / 23.0) * 0.6 + cgNoise(p / 6.1) * 0.4;
  float mid = cgNoise(p * 0.31 + 9.0) * 0.6 + cgNoise(p * 0.83) * 0.4;
  float fine = (cgNoise(p * 3.1) * 0.55 + cgNoise(p * 9.0) * 0.45) - 0.5;
  float green = smoothstep(0.02, 0.16, (base.g - base.b) / max(base.g, 0.001));
  float far = smoothstep(0.03, 0.16, max(fwidth(p.x), fwidth(p.y)));
  vec3 meadow = ${meadowGlsl('mid', 'n', 'p')} * (1.0 + fine * 0.5 * (1.0 - far));
  return mix(base, meadow, green * (1.0 - smoothstep(-0.12, 0.12, edge / 80.0 - n * 1.05 + 0.1)));
}
`;

/** Dokłada grunt miasta do materiału terenu (po innych łatkach). */
export function patchCityGround<T extends THREE.Material>(mat: T): T {
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.uniforms.uCityMask = { value: cityMask() };
    shader.vertexShader = 'varying vec2 vCityXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCityXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG)
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = cityGround(diffuseColor.rgb, vCityXZ);')
      .replace('#include <roughnessmap_fragment>', '  diffuseColor.rgb = mix(borderMeadow(diffuseColor.rgb, vCityXZ), cgCol, cgHard);\n#include <roughnessmap_fragment>');
  };
  mat.customProgramCacheKey = () => key + '|city-ground5';
  return mat;
}
