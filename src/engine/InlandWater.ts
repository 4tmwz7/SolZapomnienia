/**
 * InlandWater.ts — wody śródlądowe województwa: rzeki, strumienie, stawy i jeziora na jednym materiale.
 *
 * Siatka terenu ma oczko 20 m, więc samo przecięcie z nią daje kanciasty brzeg. Dlatego każdy
 * wierzchołek tafli zna głębokość pod sobą (`aWater.x`), a linię wody rysuje dopiero piksel: szum
 * cofa ją nieregularnie, a między nią i gruntem zostaje mokre błoto. Gęsta siatka powstaje dopiero,
 * gdy gracz jest blisko; z daleka wystarcza prosta wstęga ze stałą głębokością.
 */

import * as THREE from 'three';
import { ATMOSPHERE, ATMOSPHERE_GLSL, NOISE_GLSL, PALETTE, SKY_GLSL } from './Shaders';
import { getTerrainHeight } from './Terrain';
import { pointInPoly, polyDist } from './wildTerrain';

const VERTEX = /* glsl */ `
/** x głębokość [m], y wzdłuż nurtu, z w poprzek, w prędkość (0 = woda stojąca) */
attribute vec4 aWater;
varying vec3 vPos;
varying vec4 vWater;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPos = w.xyz;
  vWater = aWater;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform float uNight;
varying vec3 vPos;
varying vec4 vWater;
${NOISE_GLSL}
${ATMOSPHERE_GLSL}
${SKY_GLSL}

void main() {
  vec2 p = vPos.xz;
  vec3 toCam = cameraPosition - vPos;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float near = 1.0 - smoothstep(90.0, 320.0, dist);
  float flow = vWater.w;

  // linia wody: szum cofa ją od kanciastej krawędzi gruntu
  float n0 = vnoise(p * 0.11), n1 = vnoise(p * 0.43 + 3.1), n2 = near > 0.0 ? vnoise(p * 1.9) : 0.5;
  float depth = vWater.x - 0.10 - 0.42 * n0 - 0.24 * n1 - 0.10 * n2 - 0.015 * sin(uTime * 1.1 + n1 * 9.0);
  float wet = smoothstep(-0.05, 0.22, vWater.x);
  float body = smoothstep(0.0, 0.07 + 0.2 * (1.0 - near), depth);
  if (wet <= 0.0) discard;

  // zmarszczki: na rzece ciągną się z prądem, na stawie stoją i drżą
  vec2 q = flow > 0.01 ? vec2(vWater.y * 0.22 - uTime * flow * 0.55, vWater.z * 0.75) : p * 0.5 + vec2(uTime * 0.13, -uTime * 0.09);
  float e = 0.3, a0 = vnoise(q);
  vec2 slope = vec2(vnoise(q + vec2(e, 0.0)) - a0, vnoise(q + vec2(0.0, e)) - a0) * (flow > 0.01 ? 0.26 : 0.15);
  if (near > 0.0) {
    vec2 q2 = q * 3.7 + vec2(-uTime * 0.31, uTime * 0.22);
    float b0 = vnoise(q2);
    slope += vec2(vnoise(q2 + vec2(e, 0.0)) - b0, vnoise(q2 + vec2(0.0, e)) - b0) * 0.11 * near;
  }
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float NoV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = 0.03 + 0.97 * pow(1.0 - NoV, 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.004;
  R = normalize(R);
  vec3 refl = skyGradient(R, uSkyZenith, uSkyHorizon);
  float cl = smoothstep(0.42, 0.75, vnoise(R.xz / (R.y + 0.22) * 1.3 + 4.0 + uTime * 0.006) * 0.65 + vnoise(R.xz / (R.y + 0.22) * 3.1) * 0.35);
  refl = mix(refl, vec3(0.78, 0.68, 0.56) * uAtTint, cl * smoothstep(0.02, 0.18, R.y) * 0.4);
  // drzewa i zbocza na drugim brzegu odbijają się ciemnym pasem
  float ang = atan(R.z, R.x);
  float skyline = 0.05 + 0.10 * vnoise(vec2(ang * 9.0, p.x * 0.004)) + 0.05 * vnoise(vec2(ang * 34.0, 2.0));
  refl = mix(vec3(0.055, 0.075, 0.045) * (0.4 + uAtTint * 0.8), refl, smoothstep(skyline - 0.03, skyline + 0.04, R.y));

  float dim = mix(1.0, 0.2, uNight);
  vec3 absorb = exp(-max(depth, 0.0) * vec3(1.9, 1.05, 1.25));
  vec3 inner = mix(uDeep, uShallow, absorb) * (0.86 + 0.28 * n0) * mix(vec3(1.0), uAtTint, 0.5) * dim;
  vec3 col = mix(inner, refl, clamp(fresnel * 0.9, 0.0, 0.72));

  vec3 H = normalize(normalize(uAtSunDir) + V);
  float nh = max(dot(N, H), 0.0);
  col += uAtSunColor * vec3(1.0, 0.76, 0.48) * (pow(nh, 300.0) * 1.8 + pow(nh, 46.0) * 0.12) * uAtClear;

  if (flow > 0.01) {
    // smugi piany w nurcie i przy brzegu
    float st = vnoise(vec2(vWater.y * 0.09 - uTime * flow * 0.22, vWater.z * 0.5)) * 0.6 + vnoise(vec2(vWater.y * 0.35 - uTime * flow * 0.6, vWater.z * 1.7)) * 0.4;
    float foam = smoothstep(0.74, 0.92, st + 0.16 * smoothstep(0.35, 0.05, depth)) * (0.25 + 0.5 * near);
    col = mix(col, vec3(0.62, 0.64, 0.58) * mix(vec3(1.0), uAtTint, 0.6) * dim, foam * 0.34);
  } else {
    // rzęsa i grążele przy brzegu
    float bed = smoothstep(0.05, 0.3, depth) * (1.0 - smoothstep(0.7, 1.35, depth)) * smoothstep(0.50, 0.66, vnoise(p * 0.052 + 9.0));
    if (bed > 0.0) {
      vec3 lit = (0.5 + 0.5 * uAtClear) * mix(vec3(1.0), uAtTint, 0.6) * dim;
      float weed = bed * smoothstep(0.52, 0.62, n1 * 0.45 + n2 * 0.35 + 0.2 * (near > 0.0 ? vnoise(p * 9.0) : 0.5));
      col = mix(col, vec3(0.115, 0.165, 0.035) * lit, weed * 0.85);
      if (dist < 70.0) {
        vec2 c = floor(p / 1.15);
        vec2 o = (c + 0.3 + 0.4 * vec2(hash21(c), hash21(c + 17.0))) * 1.15;
        vec2 d = p - o;
        float r = 0.2 + 0.26 * hash21(c + 5.0), a = hash21(c + 9.0) * 6.28;
        float pad = step(length(d), r) * step(0.42, bed * hash21(c + 31.0) + 0.25) * step(0.02 * r, abs(dot(d, vec2(cos(a), sin(a)))) + max(0.0, dot(d, vec2(-sin(a), cos(a)))));
        col = mix(col, mix(vec3(0.05, 0.12, 0.03), vec3(0.13, 0.17, 0.05), hash21(c + 3.0)) * lit * (0.75 + 0.5 * length(d) / r), pad * (1.0 - smoothstep(45.0, 70.0, dist)));
      }
    }
  }

  vec3 mud = vec3(0.060, 0.050, 0.032) * (0.7 + 0.6 * n2) * mix(vec3(1.0), uAtTint, 0.6) * dim;
  float clearW = mix(0.42, 1.0, 1.0 - exp(-max(depth, 0.0) * 2.6));
  float alpha = max(clearW, fresnel);
  col = mix(mud, col, body);
  alpha = mix(0.55 * wet, alpha, body);
  float fogF = atmosAmount(vPos, dist);
  col = mix(col, atmosColor(-V), fogF);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

let shared: THREE.ShaderMaterial | null = null;
let turquoise: THREE.ShaderMaterial | null = null;

function make(deep: number, shallow: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SolInlandWater',
    uniforms: {
      ...ATMOSPHERE,
      uTime: { value: 0 },
      uSkyZenith: { value: new THREE.Color(PALETTE.skyZenith) },
      uSkyHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
      uDeep: { value: new THREE.Color(deep) },
      uShallow: { value: new THREE.Color(shallow) },
      uNight: { value: 0 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

/** Wspólny materiał rzek, strumieni, stawów i jezior; żyje tak długo jak gra. */
export const inlandWater = (): THREE.ShaderMaterial => (shared ??= make(0x182a22, 0x4a4d30));
/** Mleczny turkus zalanego wyrobiska. */
export const quarryWater = (): THREE.ShaderMaterial => (turquoise ??= make(0x0f7f80, 0x5cc4b4));

export function updateInlandWater(t: number, night: number): void {
  for (const m of [shared, turquoise]) {
    if (!m) continue;
    m.uniforms.uTime.value = t % 3600;
    m.uniforms.uNight.value = night;
  }
}

/** Wysokość trójkątów terenu (20 m) z pamięcią podręczną rogów na czas budowy jednej tafli. */
function groundSampler(): (x: number, z: number) => number {
  const cache = new Map<number, number>();
  const at = (i: number, j: number): number => {
    const k = (i + 1000) * 4000 + (j + 1000);
    let h = cache.get(k);
    if (h === undefined) cache.set(k, (h = getTerrainHeight(i * 20, j * 20)));
    return h;
  };
  return (x, z) => {
    const i = Math.floor(x / 20), j = Math.floor(z / 20);
    const u = x / 20 - i, v = z / 20 - j;
    if (u + v <= 1) {
      const a = at(i, j);
      return a + (at(i + 1, j) - a) * u + (at(i, j + 1) - a) * v;
    }
    const e = at(i + 1, j + 1);
    return e + (at(i, j + 1) - e) * (1 - u) + (at(i + 1, j) - e) * (1 - v);
  };
}

function geometry(pos: number[], water: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aWater', new THREE.Float32BufferAttribute(water, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export interface FlowOptions {
  /** wysokość lustra w punkcie linii; bez niej tafla leży na gruncie (`lift` nad nim) */
  y?: ArrayLike<number>;
  lift?: number;
  half: number;
  /** połowa szerokości, w której na pewno jest głęboko (pod mostem grunt podaje pokład) */
  bed: number;
  speed: number;
  /** podział między punktami linii i w poprzek; 1 i 1 daje daleką wstęgę */
  along: number;
  across: number;
  skip?: (x: number, z: number) => boolean;
  /** punkt pod taflą większej wody: tu ta wstęga znika, bo dwie półprzezroczyste tafle dają ciemną plamę */
  covered?: (x: number, z: number) => boolean;
}

/** Odcinek rzeki lub strumienia między punktami `from` i `to` łamanej. */
export function flowGeometry(xz: ArrayLike<number>, from: number, to: number, o: FlowOptions): THREE.BufferGeometry {
  const n = xz.length / 2;
  const ground = groundSampler();
  const pos: number[] = [], water: number[] = [], idx: number[] = [];
  const rows = (to - from) * o.along;
  const fine = o.across > 2;
  const keep: boolean[] = [];
  // krzywizna linii (dodatnia = skręt w stronę dodatniego odsunięcia): po wewnętrznej stronie zakola wstęga nie
  // może być szersza niż jego promień, bo zawija się i nakłada na siebie ciemnym wielokątem
  const bend = new Float32Array(n);
  for (let i = 1; i < n - 1; i++) {
    const ax = xz[i * 2] - xz[i * 2 - 2], az = xz[i * 2 + 1] - xz[i * 2 - 1], bx = xz[i * 2 + 2] - xz[i * 2], bz = xz[i * 2 + 3] - xz[i * 2 + 1];
    bend[i] = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / Math.max(1, (Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2);
  }
  const reach = (s: number, side: number): number => {
    let k = 0;
    for (let i = Math.max(1, Math.floor(s) - 1); i <= Math.min(n - 2, Math.floor(s) + 2); i++) k = Math.max(k, bend[i] * side * Math.max(0, 1 - Math.max(0, Math.abs(i - s) - 1)));
    return Math.min(o.half, 0.9 / Math.max(1e-4, k));
  };
  for (let r = 0; r <= rows; r++) {
    const s = from + r / o.along;
    const i = Math.min(n - 2, Math.floor(s)), t = s - i;
    const cx = xz[i * 2] + (xz[i * 2 + 2] - xz[i * 2]) * t, cz = xz[i * 2 + 1] + (xz[i * 2 + 3] - xz[i * 2 + 1]) * t;
    // normalna z sąsiednich punktów, mieszana, żeby zakola nie miały załamań
    const dir = (k: number): [number, number] => {
      const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
      const dx = xz[b * 2] - xz[a * 2], dz = xz[b * 2 + 1] - xz[a * 2 + 1], l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l];
    };
    const [ax, az] = dir(i), [bx, bz] = dir(Math.min(n - 1, i + 1));
    const dx = ax + (bx - ax) * t, dz = az + (bz - az) * t, l = Math.hypot(dx, dz) || 1;
    const y = o.y ? o.y[i] + (o.y[Math.min(n - 1, i + 1)] - o.y[i]) * t : 0;
    keep.push(!o.skip?.(cx, cz));
    const left = reach(s, -1), right = reach(s, 1);
    for (let c = 0; c <= o.across; c++) {
      const v = c / o.across * 2 - 1, off = v * (v < 0 ? left : right);
      const x = cx - (dz / l) * off, z = cz + (dx / l) * off;
      const u = Math.abs(off) / o.half;
      let h = y, depth: number;
      if (o.y) {
        depth = fine ? y - ground(x, z) : 1.6 * (1 - u) + 0.35;
        if (Math.abs(off) < o.bed) depth = Math.max(depth, 0.9);
      } else {
        h = ground(x, z) + (o.lift ?? 0.12);
        depth = 1.15 * (1 - u * u);
      }
      if (o.covered?.(x, z)) depth = -80; // bardzo głęboko „pod ziemią”: cięcie ma być ostre, bez pasa błota na wodzie
      pos.push(x, h, z);
      water.push(depth, s * 20, off, o.speed);
    }
  }
  const w = o.across + 1;
  for (let r = 0; r < rows; r++) {
    if (!keep[r] || !keep[r + 1]) continue;
    for (let c = 0; c < o.across; c++) {
      const a = r * w + c;
      if (Math.max(water[a * 4], water[a * 4 + 4], water[(a + w) * 4], water[(a + w) * 4 + 4]) < 0) continue;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  return geometry(pos, water, idx);
}

type Poly = ReadonlyArray<readonly [number, number]>;

/** Staw lub jezioro: siatka co `step` metrów, sięgająca `reach` poza obrys, dopóki grunt leży pod wodą. */
export function lakeGeometry(poly: Poly, level: number, step: number, reach: number, inside?: (x: number, z: number) => boolean): THREE.BufferGeometry {
  const ground = groundSampler();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of poly) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  x0 -= reach; z0 -= reach;
  const nx = Math.ceil((x1 + reach - x0) / step), nz = Math.ceil((z1 + reach - z0) / step);
  const pos: number[] = [], water: number[] = [], idx: number[] = [];
  const at = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + i * step, z = z0 + j * step;
    if (inside && !inside(x, z)) continue;
    if (!pointInPoly(x, z, poly) && polyDist(x, z, poly) > reach) continue;
    at[j * (nx + 1) + i] = pos.length / 3;
    pos.push(x, level, z);
    water.push(level - ground(x, z), x, z, 0);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = at[j * (nx + 1) + i], b = at[j * (nx + 1) + i + 1], c = at[(j + 1) * (nx + 1) + i], d = at[(j + 1) * (nx + 1) + i + 1];
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    if (Math.max(water[a * 4], water[b * 4], water[c * 4], water[d * 4]) < 0) continue;
    idx.push(a, c, b, b, c, d);
  }
  return geometry(pos, water, idx);
}
