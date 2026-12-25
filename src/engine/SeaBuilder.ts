/**
 * SeaBuilder.ts — morze na zachodnim krańcu świata: linia brzegowa, profil dna i plaży,
 * tafla z falami i pianą oraz dane dla map (`SEA_MAP`).
 *
 * Wszystko (teren, shader, fizyka pływania) liczy brzeg z tych samych sinusów, więc piana
 * i głębokość zgadzają się z siatką terenu bez żadnej tekstury wysokości.
 */

import { PROMENADE } from './SeasidePlan';
import * as THREE from 'three';
import { ATMOSPHERE, ATMOSPHERE_GLSL, NOISE_GLSL, SKY_GLSL, PALETTE, applyAtmosphere } from './Shaders';

/** Stały poziom morza — niezależny od fabularnej wody w dolinie. */
export const SEA_Y = 6;
/** Na zachód od tej osi obowiązuje morski poziom wody. */
export const SEA_ZONE_X = -9500;
/** Miękka zachodnia granica dla pływających. */
export const SEA_WEST_LIMIT = -14800;
/** Wysokość tarasu kurortu i mola. */
export const RESORT_Y = SEA_Y + 2;
export const RESORT_CENTER = { x: -10600, z: 2400 } as const;
const COAST_BASE = -10700;
/** Miasteczko: prosty brzeg i płaski taras ±`half` od środka plaży, `depth` metrów w głąb lądu. */
const TOWN = { half: 920, depth: 600 } as const;

/** Molo: od promenady w morze. */
export const PIER = { z: 2400, half: 3.2, x0: -10890, x1: -10636, deckY: RESORT_Y + 0.06, headX1: -10860, headHalf: 12 } as const;

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (v: number): number => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

/** x linii wody dla danego z (w rejonie kurortu brzeg jest prosty). */
export function coastX(z: number): number {
  const amp = smooth((Math.abs(z - RESORT_CENTER.z) - TOWN.half) / 500);
  return COAST_BASE + amp * (90 * Math.sin(z / 610) + 45 * Math.sin(z / 233 + 1.7) + 14 * Math.sin(z / 71 + 0.4));
}

/** Głębokość `s` metrów od brzegu w morze. */
function offshoreDepth(s: number): number {
  return s < 40 ? s * 0.045 : Math.min(14, 1.8 + (s - 40) * 0.035);
}

/** 1 na tarasie kurortu, 0 poza nim. */
function terrace(z: number): number {
  return 1 - smooth((Math.abs(z - RESORT_CENTER.z) - TOWN.half - 20) / 160);
}

/** Metry do granicy miasteczka; 0 w środku, `Infinity` z dala od brzegu. */
export function seaTownGap(x: number, z: number): number {
  if (x > SEA_ZONE_X || x < COAST_BASE - 10) return Infinity;
  return Math.hypot(Math.max(0, x - COAST_BASE - TOWN.depth), Math.max(0, Math.abs(z - RESORT_CENTER.z) - TOWN.half));
}

/** Wysokość wybrzeża: dno → plaża → wydmy → przejście w teren `inland`. */
export function seaProfile(x: number, z: number, inland: number): number {
  const d = x - coastX(z);
  if (d >= 1080) return inland;
  if (d <= 0) return SEA_Y - offshoreDepth(-d);
  if (d < 75) return SEA_Y + d * (2 / 75);
  const flat = terrace(z);
  const ridge = (1 - flat) * (2.6 + 0.9 * Math.sin(z / 37) + 0.6 * Math.sin(z / 13 + d / 19)) * smooth((d - 75) / 30) * (1 - smooth((d - 115) / 50));
  // taras miasteczka sięga 600 m w głąb lądu
  const from = lerp(140, TOWN.depth, flat);
  const span = lerp(520, 470, flat);
  return lerp(RESORT_Y + ridge, inland, smooth((d - from) / span));
}

/** Głębokość morza w punkcie (ujemna = ląd). */
export function seaDepth(x: number, z: number): number {
  if (x > SEA_ZONE_X) return -1;
  const d = x - coastX(z);
  return d < 0 ? offshoreDepth(-d) : -d * (2 / 75);
}

/** Pokład mola pod punktem albo null. */
export function pierDeck(x: number, z: number): number | null {
  if (x < PIER.x0 || x > PIER.x1) return null;
  const half = x < PIER.headX1 ? PIER.headHalf : PIER.half;
  return Math.abs(z - PIER.z) <= half ? PIER.deckY : null;
}

// ── Droga Nadmorska ──────────────────────────────────────────────────────────

/** Od narożnika obwodnicy do parkingu kurortu (x maleje). */
export const SEA_ROAD: ReadonlyArray<readonly [number, number]> = [
  [1700, 2300], [1350, 2350], [800, 2430], [-500, 2455], [-2000, 2480], [-3600, 2440], [-5000, 2390],
  [-6200, 2420], [-7000, 2420], [-8200, 2470], [-9400, 2440], [-10100, 2430], [-10392, 2430],
];
const ROAD_X0 = SEA_ROAD[SEA_ROAD.length - 1][0];
const ROAD_X1 = SEA_ROAD[0][0];

export function seaRoadZ(x: number): number {
  for (let i = 1; i < SEA_ROAD.length; i++) {
    const [bx, bz] = SEA_ROAD[i];
    if (x >= bx) {
      const [ax, az] = SEA_ROAD[i - 1];
      return lerp(az, bz, clamp((ax - x) / (ax - bx), 0, 1));
    }
  }
  return SEA_ROAD[SEA_ROAD.length - 1][1];
}

/** Odległość od drogi (przybliżona po osi z), Infinity poza jej zakresem. */
export function seaRoadDistance(x: number, z: number): number {
  if (x < ROAD_X0 - 30 || x > ROAD_X1 + 30 || z < 2150 || z > 2650) return Infinity;
  return Math.hypot(Math.abs(z - seaRoadZ(x)), Math.max(0, ROAD_X0 - x, x - ROAD_X1));
}

/** Wygładzony profil drogi co 20 m, liczony raz z terenu pod spodem. */
export function seaRoadProfile(sample: (x: number, z: number) => number): (x: number) => number {
  const STEP = 20;
  const n = Math.ceil((ROAD_X1 - ROAD_X0) / STEP) + 1;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ROAD_X0 + i * STEP;
    raw[i] = sample(x, seaRoadZ(x));
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, i - 15); k <= Math.min(n - 1, i + 15); k++) {
      sum += raw[k];
      count++;
    }
    // końce trzymają się dokładnie terenu, żeby łączyć się z obwodnicą i parkingiem
    const edge = smooth(Math.min(i, n - 1 - i) / 16);
    out[i] = lerp(raw[i], sum / count, edge);
  }
  return (x: number) => {
    const t = clamp((x - ROAD_X0) / STEP, 0, n - 1.001);
    const i = Math.floor(t);
    return lerp(out[i], out[i + 1], t - i);
  };
}

// ── Dane dla map ─────────────────────────────────────────────────────────────

export const SEA_MAP = {
  /** Linia wody od północy do południa; wszystko na zachód od niej to morze. */
  coast: Array.from({ length: 301 }, (_, i) => {
    const z = -15000 + i * 100;
    return [Math.round(coastX(z)), z] as const;
  }),
  promenade: [[PROMENADE.x, PROMENADE.z0], [PROMENADE.x, PROMENADE.z1]] as const,
  pier: [[PIER.x1, PIER.z], [PIER.x0, PIER.z]] as const,
  road: SEA_ROAD,
  label: { x: -10560, z: 2400 },
  name: 'Kurort „Słone Piaski”',
  seaLabel: { x: -12200, z: 0 },
};

// ── Tafla ────────────────────────────────────────────────────────────────────

const COAST_GLSL = /* glsl */ `
float coastX(float z) {
  float amp = smoothstep(0.0, 1.0, (abs(z - ${RESORT_CENTER.z.toFixed(1)}) - ${TOWN.half.toFixed(1)}) / 500.0);
  return ${COAST_BASE.toFixed(1)} + amp * (90.0 * sin(z / 610.0) + 45.0 * sin(z / 233.0 + 1.7) + 14.0 * sin(z / 71.0 + 0.4));
}
`;

const VERTEX = /* glsl */ `
uniform float uTime;
varying vec3 vPos;
varying float vShore;
${COAST_GLSL}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  float d = w.x - coastX(w.z);
  vShore = d;
  float open = smoothstep(14.0, 60.0, -d);
  float swell = sin(w.x * 0.115 + uTime * 1.15) * 0.16 + sin(w.x * 0.06 - w.z * 0.083 + uTime * 0.8) * 0.12 + sin(w.z * 0.21 + w.x * 0.05 + uTime * 1.7) * 0.05;
  // przy brzegu tafla leży tuż nad piaskiem, a linię wody rysuje fragment (siatka jest na to za rzadka)
  float swash = (1.0 - open) * 0.1;
  w.y += swell * open + swash;
  vPos = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform float uNight;
varying vec3 vPos;
varying float vShore;
${NOISE_GLSL}
${ATMOSPHERE_GLSL}
${SKY_GLSL}

vec2 ripple(vec2 p, vec2 dir, float k, float speed, float amp) {
  return dir * amp * cos(dot(p, dir) * k + uTime * speed);
}

void main() {
  if (vShore > 4.0) discard;
  vec2 p = vPos.xz;
  float t = uTime;
  vec3 toCam = cameraPosition - vPos;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec3 L = normalize(uAtSunDir);
  float fogF = atmosAmount(vPos, dist);
  float s = max(-vShore, 0.0);
  float depth = s < 40.0 ? s * 0.045 : min(14.0, 1.8 + (s - 40.0) * 0.035);
  float detail = exp(-dist * 0.012);

  vec2 slope = ripple(p, vec2(1.0, 0.05), 0.115, 1.15, 0.035) + ripple(p, vec2(0.6, -0.8), 0.1, 0.8, 0.024)
    + ripple(p, vec2(0.24, 0.97), 0.21, 1.7, 0.02) + ripple(p, vec2(0.9, 0.43), 0.66, 2.1, 0.022) + ripple(p, vec2(-0.5, 0.87), 1.13, 2.6, 0.018);
  vec2 q = p * 0.7 + vec2(t * 0.35, -t * 0.2);
  float e = 0.35;
  float n0 = vnoise(q);
  slope += vec2(vnoise(q + vec2(e, 0.0)) - n0, vnoise(q + vec2(0.0, e)) - n0) * 0.22 * (0.25 + detail);

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float NoV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = 0.025 + 0.975 * pow(1.0 - NoV, 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.004;
  R = normalize(R);
  vec3 refl = skyGradient(R, uSkyZenith, uSkyHorizon);
  float cl = smoothstep(0.45, 0.75, cloudFbm(R.xz / (R.y + 0.22) * vec2(0.62, 0.98) + t * 0.005));
  refl = mix(refl, vec3(0.78, 0.66, 0.52) * uAtTint, cl * smoothstep(0.02, 0.18, R.y) * 0.4);

  vec3 absorb = exp(-depth * vec3(0.95, 0.42, 0.34));
  vec3 body = mix(uDeep, uShallow, absorb) * mix(vec3(1.0), uAtTint, 0.55) * (0.86 + 0.24 * vnoise(p * 0.03 + t * 0.02));
  float dim = mix(1.0, 0.22, uNight);
  body *= dim;
  vec3 col = mix(body, refl, clamp(fresnel * 0.8, 0.0, 0.6));

  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float spark = pow(nh, 260.0) * 2.2 + pow(nh, 40.0) * 0.16;
  col += uAtSunColor * vec3(1.0, 0.74, 0.44) * spark * uAtClear;

  // piana: falbanka na linii wody i dwa wały przyboju idące do brzegu
  float n1 = vnoise(p * 0.8 + vec2(t * 0.2, -t * 0.13));
  float n2 = vnoise(p * 2.7 - vec2(t * 0.25, t * 0.11));
  float wob = (vnoise(p * 0.07) - 0.5) * 5.0;
  float edge = smoothstep(3.2, 0.2, s + (n1 - 0.5) * 2.4) * (0.55 + 0.45 * n2);
  float band = fract((s + wob) / 13.0 + t * 0.14);
  float surf = smoothstep(0.16, 0.0, abs(band - 0.12)) * smoothstep(36.0, 8.0, s) * smoothstep(0.38, 0.68, n1 * 0.6 + n2 * 0.4);
  float caps = smoothstep(0.8, 0.92, vnoise(p * 0.11 + vec2(t * 0.25, 0.0)) * 0.65 + n2 * 0.35) * smoothstep(60.0, 140.0, s) * 0.4;
  float foam = clamp(edge + surf * 0.9 + caps, 0.0, 1.0);
  vec3 foamCol = uFoam * (0.5 + 0.4 * uAtClear) * mix(vec3(1.0), uAtTint, 0.6) * mix(1.0, 0.3, uNight);
  col = mix(col, foamCol, foam * 0.85);

  col = mix(col, atmosColor(-V), fogF);
  float alpha = mix(0.3, 1.0, 1.0 - exp(-depth * 1.7));
  // woda wbiega na piasek i cofa się
  float reach = vShore + 1.3 + 1.2 * sin(t * 0.9 + sin(p.y * 0.045) * 2.0) + (n1 - 0.5) * 1.6;
  alpha = max(max(alpha, fresnel), foam * 0.9) * smoothstep(3.4, 0.0, reach);
  gl_FragColor = vec4(col, max(alpha, fogF * smoothstep(1.0, -1.0, vShore)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface Sea {
  group: THREE.Group;
  update(t: number, playerX: number, playerZ: number, night: number): void;
}

export function buildSea(): Sea {
  const group = new THREE.Group();
  group.name = 'sea';
  const material = new THREE.ShaderMaterial({
    name: 'SolSeaMaterial',
    uniforms: {
      ...ATMOSPHERE,
      uTime: { value: 0 },
      uSkyZenith: { value: new THREE.Color(PALETTE.skyZenith) },
      uSkyHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
      uDeep: { value: new THREE.Color(0x0e4258) },
      uShallow: { value: new THREE.Color(0x4fa89c) },
      uFoam: { value: new THREE.Color(0xe9ede4) },
      uNight: { value: 0 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: true,
    fog: false,
  });

  // płat podążający za graczem: gęsty przy brzegu, coraz rzadszy w stronę horyzontu
  const WIDTH = 2400;
  const near = new THREE.PlaneGeometry(1, 1, 150, 220);
  near.rotateX(-Math.PI / 2);
  const pos = near.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const u = 0.5 - pos.getX(i); // 0 przy lądzie, 1 daleko w morzu
    const v = pos.getZ(i) * 2;
    pos.setXYZ(i, -(u * 0.3 + u * u * u * 0.7) * WIDTH, 0, v * (0.35 + 0.65 * v * v) * 1600);
  }
  near.computeBoundingSphere();
  const nearMesh = new THREE.Mesh(near, material);
  nearMesh.frustumCulled = false;
  nearMesh.renderOrder = 1;
  group.add(nearMesh);

  // pełne morze: kwadrat wokół gracza, najgęstszy pod nim. Płat brzegowy kończy się 2,4 km od lądu,
  // a łódką można odpłynąć dwa razy dalej; barwa i fala zależą od miejsca w świecie, więc zamiany nie widać
  const REACH = 5200;
  const open = new THREE.PlaneGeometry(2, 2, 190, 190);
  open.rotateX(-Math.PI / 2);
  const at = open.getAttribute('position');
  const spread = (u: number): number => u * (0.24 + 0.76 * u * u) * REACH;
  for (let i = 0; i < at.count; i++) at.setXYZ(i, spread(at.getX(i)), 0, spread(at.getZ(i)));
  open.computeBoundingSphere();
  const openMesh = new THREE.Mesh(open, material);
  openMesh.frustumCulled = false;
  openMesh.renderOrder = 1;
  openMesh.visible = false;
  group.add(openMesh);

  // daleka, nieruchoma toń po zachodnią krawędź panoramy — widok z gór i brak krawędzi świata
  const farGeo = new THREE.PlaneGeometry(6600, 36000).rotateX(-Math.PI / 2).translate(-14200, SEA_Y - 0.45, 0);
  const farMat = applyAtmosphere(new THREE.MeshLambertMaterial({ color: 0x1c4552 }));
  const far = new THREE.Mesh(farGeo, farMat);
  far.matrixAutoUpdate = false;
  group.add(far);

  return {
    group,
    update(t, playerX, playerZ, night) {
      material.uniforms.uNight.value = night;
      farMat.color.setHex(0x1c4552).multiplyScalar(1 - night * 0.7);
      material.uniforms.uTime.value = t;
      nearMesh.visible = playerX < -8200;
      // z bliska doliny fal schodziły pod daleką toń i prześwitywała ciemnymi łatami
      far.position.y = nearMesh.visible ? -3 : 0;
      far.updateMatrix();
      openMesh.visible = playerX < COAST_BASE - 700;
      if (openMesh.visible) {
        nearMesh.visible = false;
        openMesh.position.set(Math.round(playerX / 16) * 16, SEA_Y, Math.round(playerZ / 16) * 16);
        return;
      }
      if (!nearMesh.visible) return;
      const z = Math.round(playerZ / 16) * 16;
      // wschodnia krawędź tuż za najdalej wysuniętym w ląd punktem brzegu
      nearMesh.position.set(COAST_BASE + 170, SEA_Y, z);
    },
  };
}
