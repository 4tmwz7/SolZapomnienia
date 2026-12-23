/**
 * Modele „żywego świata”: zwierzęta z animacją w shaderze, rekwizyty PRL i spieczone pojazdy.
 * Wszystko ma kolor w wierzchołkach, więc każdy rodzaj to jeden InstancedMesh.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyAtmosphere } from './Shaders';
import { buildDetailedVehicle, createDefaultVehicleMaterials, createVehicleCache, disposeVehicleCache, type VehicleModelKind } from './models/Vehicles';

type V3 = [number, number, number];

const C = new THREE.Color();

/** Jednolity kolor + opcjonalny „staw” dla shadera (część, punkt obrotu). */
function tint(g: THREE.BufferGeometry, hex: number, part = 0, px = 0, py = 0, pz = 0): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  n.deleteAttribute('uv');
  const count = n.getAttribute('position').count;
  const col = new Float32Array(count * 3);
  const rig = new Float32Array(count * 4);
  C.setHex(hex);
  for (let i = 0; i < count; i++) {
    col.set([C.r, C.g, C.b], i * 3);
    rig.set([part, px, py, pz], i * 4);
  }
  n.setAttribute('color', new THREE.BufferAttribute(col, 3));
  n.setAttribute('aRig', new THREE.BufferAttribute(rig, 4));
  return n;
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

const ball = (rx: number, ry: number, rz: number, x: number, y: number, z: number, hex: number, part = 0, pivot: V3 = [0, 0, 0]): THREE.BufferGeometry =>
  tint(new THREE.SphereGeometry(1, 9, 7).scale(rx, ry, rz).translate(x, y, z), hex, part, ...pivot);

const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0, rz = 0): THREE.BufferGeometry =>
  tint(new THREE.BoxGeometry(w, h, d).rotateZ(rz).rotateY(ry).translate(x, y, z), hex);

const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, hex: number, seg = 8, rx = 0, rz = 0): THREE.BufferGeometry =>
  tint(new THREE.CylinderGeometry(rt, rb, h, seg).rotateX(rx).rotateZ(rz).translate(x, y, z), hex);

const UP = new THREE.Vector3(0, 1, 0);
const Q = new THREE.Quaternion();
const A = new THREE.Vector3();
const B = new THREE.Vector3();

/** Walec od punktu `a` do `b`. */
function rod(a: V3, b: V3, ra: number, rb: number, hex: number, part = 0, pivot: V3 = [0, 0, 0], seg = 6): THREE.BufferGeometry {
  A.set(...a);
  B.set(...b).sub(A);
  const len = B.length();
  Q.setFromUnitVectors(UP, B.normalize());
  const g = new THREE.CylinderGeometry(rb, ra, len, seg).translate(0, len / 2, 0).applyQuaternion(Q).translate(...a);
  return tint(g, hex, part, ...pivot);
}

// ── zwierzęta ────────────────────────────────────────────────────────────────

interface Beast {
  body: number;
  head: number;
  leg: number;
  hoof: number;
  /** pół szerokości, pół wysokości, pół długości tułowia */
  r: V3;
  /** wysokość środka tułowia */
  y: number;
  legR: number;
  headR: number;
  neck: [number, number];
  snout: number;
  ear: number;
  tail: [number, number];
  tailHex?: number;
  horns?: number;
  belly?: number;
  patches?: number;
}

function quadruped(o: Beast): THREE.BufferGeometry {
  const [rx, ry, rz] = o.r;
  const parts: THREE.BufferGeometry[] = [];
  const body = ball(rx, ry, rz, 0, o.y, 0, o.body);
  if (o.patches !== undefined) {
    const p = body.getAttribute('position');
    const c = body.getAttribute('color');
    C.setHex(o.patches);
    for (let i = 0; i < p.count; i++) {
      const n = Math.sin(p.getX(i) * 7.1 + p.getZ(i) * 4.3) + Math.sin(p.getZ(i) * 6.7 - p.getY(i) * 8.2);
      if (n > 0.55) c.setXYZ(i, C.r, C.g, C.b);
    }
  }
  parts.push(body, ball(rx * 0.9, ry * 0.92, rz * 0.42, 0, o.y + ry * 0.06, rz * 0.62, o.body), ball(rx * 0.92, ry * 0.95, rz * 0.45, 0, o.y + ry * 0.04, -rz * 0.6, o.body));
  if (o.belly !== undefined) parts.push(ball(rx * 0.7, ry * 0.5, rz * 0.7, 0, o.y - ry * 0.58, 0, o.belly));
  const legY = o.y - ry * 0.35;
  for (const [sx, sz, part] of [[1, 1, 1], [-1, 1, 2], [1, -1, 2], [-1, -1, 1]] as const) {
    const x = sx * rx * 0.62;
    const z = sz * rz * 0.66;
    const pivot: V3 = [x, legY, z];
    parts.push(rod([x, legY, z], [x, legY * 0.45, z + 0.02 * sz], o.legR * 1.5, o.legR, o.body, part, pivot));
    parts.push(rod([x, legY * 0.45, z + 0.02 * sz], [x, 0.03, z], o.legR, o.legR * 0.8, o.leg, part, pivot));
    parts.push(ball(o.legR * 1.1, o.legR * 0.8, o.legR * 1.3, x, o.legR * 0.7, z + o.legR * 0.3, o.hoof, part, pivot));
  }
  const neckBase: V3 = [0, o.y + ry * 0.35, rz * 0.8];
  const [nz, ny] = o.neck;
  const head: V3 = [0, neckBase[1] + ny, neckBase[2] + nz];
  const h = o.headR;
  parts.push(rod(neckBase, head, h * 1.25, h * 0.8, o.body, 3, neckBase));
  parts.push(ball(h, h * 0.95, h * 1.15, head[0], head[1], head[2] + h * 0.25, o.head, 3, neckBase));
  parts.push(ball(h * 0.6, h * 0.52, h * o.snout, 0, head[1] - h * 0.25, head[2] + h * (0.8 + o.snout * 0.6), o.head, 3, neckBase));
  parts.push(ball(h * 0.2, h * 0.16, h * 0.14, 0, head[1] - h * 0.2, head[2] + h * (0.8 + o.snout * 1.6), 0x241c18, 3, neckBase));
  for (const s of [-1, 1]) {
    parts.push(ball(h * 0.16, h * 0.16, h * 0.16, s * h * 0.72, head[1] + h * 0.22, head[2] + h * 0.9, 0x171310, 3, neckBase));
    parts.push(rod([s * h * 0.55, head[1] + h * 0.6, head[2]], [s * h * (0.95 + o.ear * 0.1), head[1] + h * (0.75 + o.ear), head[2] - h * 0.2], h * 0.3, h * 0.06, o.head, 3, neckBase, 5));
    if (o.horns !== undefined) {
      parts.push(rod([s * h * 0.45, head[1] + h * 0.8, head[2] + h * 0.2], [s * h * 0.8, head[1] + h * (0.8 + o.horns), head[2] + h * 0.15], h * 0.16, h * 0.08, 0xd8ccb0, 3, neckBase, 5));
      parts.push(rod([s * h * 0.8, head[1] + h * (0.8 + o.horns), head[2] + h * 0.15], [s * h * 0.95, head[1] + h * (1.0 + o.horns * 1.5), head[2] - h * 0.5], h * 0.08, 0.005, 0x4a4038, 3, neckBase, 5));
    }
  }
  const t0: V3 = [0, o.y + ry * 0.3, -rz * 0.94];
  const t1: V3 = [0, t0[1] + o.tail[1], t0[2] - o.tail[0]];
  parts.push(rod(t0, t1, rx * 0.13, rx * 0.07, o.body, 6, t0, 5));
  parts.push(ball(rx * 0.14, rx * 0.18, rx * 0.2, t1[0], t1[1], t1[2], o.tailHex ?? o.body, 6, t0));
  return join(parts);
}

interface Fowl {
  body: number;
  wing: number;
  head: number;
  beak: number;
  feet: number;
  /** promień tułowia */
  r: number;
  legH: number;
  neck: [number, number];
  beakLen: number;
  span: number;
  comb?: number;
  tailHex?: number;
  tailUp?: number;
}

function bird(o: Fowl): THREE.BufferGeometry {
  const r = o.r;
  const y = o.legH + r * 0.85;
  const parts: THREE.BufferGeometry[] = [ball(r * 0.82, r * 0.82, r * 1.3, 0, y, 0, o.body)];
  for (const s of [-1, 1]) {
    const hip: V3 = [s * r * 0.35, o.legH + r * 0.35, 0];
    parts.push(rod(hip, [s * r * 0.35, 0.01, 0], r * 0.1, r * 0.08, o.feet, s > 0 ? 1 : 2, hip, 4));
    parts.push(rod([s * r * 0.35, 0.012, -r * 0.1], [s * r * 0.35, 0.012, r * 0.5], r * 0.09, r * 0.05, o.feet, s > 0 ? 1 : 2, hip, 4));
    // skrzydło: płat rozłożony poziomo; na ziemi shader składa je wzdłuż boku
    const sh: V3 = [s * r * 0.78, y + r * 0.2, r * 0.35];
    const part = s > 0 ? 4 : 5;
    const inner = new THREE.SphereGeometry(1, 8, 5).scale(o.span * 0.55, r * 0.14, r * 0.62).translate(sh[0] + s * o.span * 0.45, sh[1], sh[2] - r * 0.4);
    const outer = new THREE.SphereGeometry(1, 7, 4).scale(o.span * 0.38, r * 0.08, r * 0.34).translate(sh[0] + s * o.span * 1.1, sh[1], sh[2] - r * 0.62);
    parts.push(tint(inner, o.wing, part, ...sh), tint(outer, o.tailHex ?? o.wing, part, ...sh));
  }
  const base: V3 = [0, y + r * 0.35, r * 0.8];
  const head: V3 = [0, base[1] + o.neck[1], base[2] + o.neck[0]];
  const h = r * 0.48;
  parts.push(rod(base, head, h * 0.95, h * 0.55, o.head, 3, base));
  parts.push(ball(h, h, h * 1.1, head[0], head[1], head[2], o.head, 3, base));
  parts.push(rod([0, head[1] - h * 0.1, head[2] + h * 0.8], [0, head[1] - h * 0.3, head[2] + h * 0.8 + o.beakLen], h * 0.42, 0.004, o.beak, 3, base, 5));
  for (const s of [-1, 1]) parts.push(ball(h * 0.2, h * 0.2, h * 0.2, s * h * 0.82, head[1] + h * 0.2, head[2] + h * 0.45, 0x14100e, 3, base));
  if (o.comb !== undefined) parts.push(ball(h * 0.2, h * 0.55, h * 0.75, 0, head[1] + h * 0.95, head[2] + h * 0.1, o.comb, 3, base));
  const t0: V3 = [0, y + r * 0.25, -r * 1.05];
  parts.push(rod(t0, [0, t0[1] + r * (o.tailUp ?? 0.25), t0[2] - r * 0.95], r * 0.42, r * 0.06, o.tailHex ?? o.wing, 6, t0, 5));
  return join(parts);
}

function butterfly(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [ball(0.008, 0.008, 0.045, 0, 0, 0, 0x2a2420)];
  for (const s of [-1, 1]) {
    const part = s > 0 ? 4 : 5;
    parts.push(ball(0.055, 0.003, 0.045, s * 0.055, 0, 0.018, 0xffffff, part, [0, 0, 0]));
    parts.push(ball(0.038, 0.003, 0.032, s * 0.04, 0, -0.035, 0xf0e8d0, part, [0, 0, 0]));
  }
  return join(parts);
}

function bat(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [ball(0.05, 0.045, 0.09, 0, 0, 0, 0x241c1c), ball(0.035, 0.035, 0.035, 0, 0.02, 0.1, 0x2c2222)];
  for (const s of [-1, 1]) {
    const part = s > 0 ? 4 : 5;
    parts.push(ball(0.13, 0.004, 0.07, s * 0.14, 0, 0, 0x1c1616, part, [0, 0, 0]));
    parts.push(ball(0.09, 0.003, 0.045, s * 0.3, 0, -0.03, 0x1c1616, part, [0, 0, 0]));
    parts.push(rod([s * 0.02, 0.04, 0.11], [s * 0.04, 0.09, 0.1], 0.012, 0.002, 0x2c2222));
  }
  return join(parts);
}

export type Species =
  | 'cow' | 'dog' | 'cat' | 'deer' | 'hare' | 'boar' | 'fox' | 'chamois'
  | 'pigeon' | 'hen' | 'goose' | 'duck' | 'stork' | 'crow' | 'raven' | 'bat' | 'butterfly';

export const SPECIES: Record<Species, () => THREE.BufferGeometry> = {
  cow: () => quadruped({ body: 0xe8e2d4, patches: 0x2a2422, head: 0x3a322e, leg: 0xd8d0c0, hoof: 0x2a2420, r: [0.4, 0.43, 0.85], y: 1.02, legR: 0.075, headR: 0.19, neck: [0.34, 0.12], snout: 0.75, ear: 0.2, tail: [0.12, -0.55], tailHex: 0x2a2422, horns: 0.3, belly: 0xd9a39a }),
  dog: () => quadruped({ body: 0xa07440, head: 0x8a6034, leg: 0xb8905c, hoof: 0x5a4028, r: [0.14, 0.16, 0.32], y: 0.43, legR: 0.032, headR: 0.11, neck: [0.1, 0.14], snout: 0.75, ear: 0.55, tail: [0.2, 0.22], tailHex: 0xd8c8a8, belly: 0xd8c8a8 }),
  cat: () => quadruped({ body: 0x6a625a, patches: 0x3a342e, head: 0x726a60, leg: 0xd8d4cc, hoof: 0xd8d4cc, r: [0.09, 0.1, 0.22], y: 0.25, legR: 0.022, headR: 0.078, neck: [0.06, 0.08], snout: 0.3, ear: 0.7, tail: [0.18, 0.24], belly: 0xd8d4cc }),
  deer: () => quadruped({ body: 0x8a5c38, head: 0x8a5c38, leg: 0x6a4830, hoof: 0x2a2018, r: [0.2, 0.26, 0.55], y: 0.95, legR: 0.038, headR: 0.11, neck: [0.2, 0.42], snout: 0.85, ear: 0.9, tail: [0.08, -0.05], tailHex: 0xf0e8d8, belly: 0xc8b090 }),
  hare: () => quadruped({ body: 0x8a7458, head: 0x8a7458, leg: 0x9a8668, hoof: 0x9a8668, r: [0.09, 0.11, 0.19], y: 0.2, legR: 0.026, headR: 0.072, neck: [0.04, 0.09], snout: 0.35, ear: 2.0, tail: [0.04, 0.02], tailHex: 0xf4f0e8, belly: 0xd8ccb4 }),
  boar: () => quadruped({ body: 0x453830, head: 0x3a2e28, leg: 0x2e241e, hoof: 0x1a1410, r: [0.27, 0.34, 0.62], y: 0.66, legR: 0.052, headR: 0.18, neck: [0.2, -0.04], snout: 1.05, ear: 0.45, tail: [0.08, -0.18] }),
  fox: () => quadruped({ body: 0xc4641f, head: 0xc4641f, leg: 0x2c1e18, hoof: 0x1c1410, r: [0.11, 0.13, 0.3], y: 0.35, legR: 0.026, headR: 0.09, neck: [0.1, 0.1], snout: 0.9, ear: 0.95, tail: [0.42, -0.04], tailHex: 0xf4efe4, belly: 0xece0cc }),
  chamois: () => quadruped({ body: 0x6a5038, head: 0xd8c8a8, leg: 0x3a2c20, hoof: 0x1c1610, r: [0.17, 0.23, 0.42], y: 0.68, legR: 0.038, headR: 0.1, neck: [0.14, 0.26], snout: 0.6, ear: 0.6, tail: [0.07, 0], horns: 1.1 }),
  pigeon: () => bird({ body: 0x7c8290, wing: 0x666c7a, head: 0x55606e, beak: 0x3a3a3c, feet: 0xb8584c, r: 0.085, legH: 0.05, neck: [0.025, 0.06], beakLen: 0.035, span: 0.14, tailHex: 0x40444c }),
  hen: () => bird({ body: 0xb0703a, wing: 0x8a5028, head: 0xb87c44, beak: 0xe0a838, feet: 0xd8a040, r: 0.13, legH: 0.11, neck: [0.04, 0.12], beakLen: 0.045, span: 0.16, comb: 0xc0302a, tailUp: 0.9, tailHex: 0x5a3018 }),
  goose: () => bird({ body: 0xeeeae0, wing: 0xd8d2c4, head: 0xeeeae0, beak: 0xe08828, feet: 0xe08828, r: 0.18, legH: 0.17, neck: [0.1, 0.3], beakLen: 0.09, span: 0.34 }),
  duck: () => bird({ body: 0x7a6448, wing: 0x5a4a36, head: 0x2e5a3c, beak: 0xd8a830, feet: 0xd88030, r: 0.13, legH: 0.05, neck: [0.04, 0.09], beakLen: 0.07, span: 0.22 }),
  stork: () => bird({ body: 0xf2eee4, wing: 0xe8e4da, head: 0xf2eee4, beak: 0xc8402a, feet: 0xc8402a, r: 0.19, legH: 0.55, neck: [0.14, 0.38], beakLen: 0.24, span: 0.6, tailHex: 0x1c1a1c }),
  crow: () => bird({ body: 0x222228, wing: 0x18181e, head: 0x222228, beak: 0x18181a, feet: 0x2a2a2e, r: 0.1, legH: 0.07, neck: [0.03, 0.07], beakLen: 0.06, span: 0.24 }),
  raven: () => bird({ body: 0x14141a, wing: 0x0e0e12, head: 0x14141a, beak: 0x1c1c1e, feet: 0x202024, r: 0.15, legH: 0.09, neck: [0.04, 0.09], beakLen: 0.1, span: 0.42 }),
  bat,
  butterfly,
};

const RIG_HEAD = `
attribute vec4 aRig;
attribute vec4 iAnim;
uniform float uLifeTime;
vec3 lifeRotX(vec3 p, float a, vec3 o) { vec3 q = p - o; float s = sin(a), c = cos(a); return o + vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c); }
vec3 lifeRotY(vec3 p, float a, vec3 o) { vec3 q = p - o; float s = sin(a), c = cos(a); return o + vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c); }
vec3 lifeRotZ(vec3 p, float a, vec3 o) { vec3 q = p - o; float s = sin(a), c = cos(a); return o + vec3(q.x * c - q.y * s, q.x * s + q.y * c, q.z); }
void lifePose(inout vec3 p, inout vec3 n) {
  int part = int(aRig.x + 0.5);
  if (part == 0) return;
  vec3 o = aRig.yzw;
  float ph = float(gl_InstanceID) * 2.39;
  float w = uLifeTime * iAnim.y + ph;
  if (part <= 2) {
    float a = sin(w) * iAnim.x * (part == 1 ? 1.0 : -1.0);
    p = lifeRotX(p, a, o); n = lifeRotX(n, a, vec3(0.0));
  } else if (part == 3) {
    float a = iAnim.z * (1.05 + 0.12 * sin(uLifeTime * 7.0 + ph)) + 0.05 * sin(uLifeTime * 0.9 + ph);
    p = lifeRotX(p, a, o); n = lifeRotX(n, a, vec3(0.0));
  } else if (part <= 5) {
    float side = part == 4 ? 1.0 : -1.0;
    if (iAnim.w > 0.5) {
      float a = side * (sin(w) * 0.85 + 0.1);
      p = lifeRotZ(p, a, o); n = lifeRotZ(n, a, vec3(0.0));
    } else {
      p = o + (p - o) * vec3(0.62, 0.85, 0.85);
      p = lifeRotY(p, side * 1.5, o); n = lifeRotY(n, side * 1.5, vec3(0.0));
      p.y -= 0.02;
    }
  } else {
    float a = sin(uLifeTime * 2.3 + ph) * 0.3;
    p = lifeRotY(p, a, o); n = lifeRotY(n, a, vec3(0.0));
  }
}
`;

export function createCritterMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const m = applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), { rim: 0.14 });
  const base = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uLifeTime = time;
    shader.vertexShader = RIG_HEAD + shader.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 lifeP = position;\n vec3 objectNormal = vec3(normal);\n lifePose(lifeP, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = lifeP;');
  };
  m.customProgramCacheKey = () => `${key()}|life-critter`;
  return m;
}

// ── rekwizyty ────────────────────────────────────────────────────────────────

const WOOD = 0x7a5636;
const DARKWOOD = 0x4e3826;
const IRON = 0x34363a;
const STONE = 0x9a958a;
const STRAW = 0xc8a44c;
const WHITE = 0xe8e4d8;
const RED = 0xa03028;

export type PropKind =
  | 'bench' | 'kiosk' | 'stall' | 'awning' | 'chess' | 'beater' | 'washline' | 'shelter' | 'barrier' | 'sand' | 'hole'
  | 'column' | 'board' | 'hay' | 'fence' | 'well' | 'shrine' | 'pole' | 'plough' | 'kennel' | 'fire' | 'logs' | 'stand'
  | 'basket' | 'rod' | 'stool' | 'scarecrow' | 'churns' | 'crates' | 'mushroom' | 'guitar' | 'reeds' | 'bike'
  | 'umbrella' | 'shovel' | 'harvester' | 'flame' | 'door';

export const PROPS: Record<PropKind, () => THREE.BufferGeometry> = {
  bench: () => {
    const p: THREE.BufferGeometry[] = [];
    for (const z of [-0.14, 0.02, 0.18]) p.push(box(1.7, 0.05, 0.13, 0, 0.46, z, WOOD));
    for (const y of [0.66, 0.82]) p.push(box(1.7, 0.11, 0.04, 0, y, -0.27, WOOD));
    for (const x of [-0.72, 0.72]) {
      p.push(box(0.07, 0.46, 0.07, x, 0.23, 0.16, IRON), box(0.07, 0.9, 0.07, x, 0.45, -0.25, IRON), box(0.07, 0.05, 0.46, x, 0.42, -0.03, IRON));
    }
    return join(p);
  },
  kiosk: () => {
    const p = [box(2.2, 0.95, 1.5, 0, 0.48, 0, 0x3f6a48), box(2.2, 1.0, 0.08, 0, 1.45, -0.71, 0x3f6a48), box(2.5, 0.16, 1.9, 0, 2.32, 0.08, 0x2c4a34), box(2.1, 0.3, 1.4, 0, 2.55, 0, 0x3f6a48), box(2.24, 0.06, 0.34, 0, 0.98, 0.86, WOOD)];
    for (const x of [-1.06, -0.36, 0.36, 1.06]) p.push(box(0.08, 1.3, 0.08, x, 1.6, 0.71, 0x2c4a34));
    for (const x of [-1.06, 1.06]) p.push(box(0.08, 1.3, 1.4, x, 1.6, 0, 0x3f6a48));
    p.push(box(2.0, 1.2, 0.03, 0, 1.58, -0.6, 0x2a3028));
    const goods = [0xc0463a, 0xd9a83b, 0x2f6b8c, 0xe8e0c8, 0x8a4a7a];
    for (let i = 0; i < 14; i++) p.push(box(0.2, 0.28, 0.02, -0.9 + (i % 7) * 0.3, i < 7 ? 1.26 : 1.7, i < 7 ? 0.68 : -0.57, goods[i % goods.length]));
    return join(p);
  },
  stall: () => {
    const p = [box(1.9, 0.08, 0.9, 0, 0.85, 0, WOOD), box(1.86, 0.4, 0.04, 0, 0.6, 0.45, DARKWOOD)];
    for (const x of [-0.88, 0.88]) for (const z of [-0.4, 0.4]) p.push(cyl(0.035, 0.035, 2.1, x, 1.05, z, DARKWOOD, 6));
    const goods = [0xc0392b, 0xe08a28, 0x6a8a32, 0xd8c060, 0x7a3a68];
    for (let i = 0; i < 5; i++) {
      const x = -0.72 + i * 0.36;
      p.push(box(0.32, 0.12, 0.5, x, 0.95, 0.06, WOOD));
      for (let k = 0; k < 6; k++) p.push(ball(0.065, 0.06, 0.065, x - 0.08 + (k % 3) * 0.08, 1.05, -0.08 + Math.floor(k / 3) * 0.22, goods[i]));
    }
    p.push(box(0.5, 0.3, 0.4, 1.25, 0.15, 0.1, WOOD), box(0.45, 0.28, 0.38, 1.22, 0.44, 0.08, DARKWOOD));
    return join(p);
  },
  awning: () => {
    const p: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) {
      const g = new THREE.BoxGeometry(0.262, 0.035, 1.2).rotateX(0.2).translate(-0.92 + i * 0.263, 2.12, 0.04);
      p.push(tint(g, i % 2 ? 0xffffff : 0xb8b8b8));
      p.push(box(0.262, 0.14, 0.02, -0.92 + i * 0.263, 1.94, 0.63, i % 2 ? 0xffffff : 0xb8b8b8));
    }
    return join(p);
  },
  chess: () => {
    const p = [cyl(0.05, 0.09, 0.68, 0, 0.34, 0, STONE), box(0.8, 0.06, 0.8, 0, 0.71, 0, STONE)];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) p.push(box(0.14, 0.006, 0.14, -0.21 + i * 0.14, 0.744, -0.21 + j * 0.14, (i + j) % 2 ? 0x3a302a : WHITE));
    for (let i = 0; i < 9; i++) p.push(cyl(0.012, 0.026, 0.085, -0.21 + (i % 4) * 0.14, 0.79, -0.21 + ((i * 3) % 4) * 0.14, i % 2 ? 0x2a201a : 0xf4efe0, 6));
    for (const z of [-0.72, 0.72]) p.push(cyl(0.19, 0.19, 0.06, 0, 0.45, z, WOOD, 10), cyl(0.04, 0.07, 0.42, 0, 0.21, z, IRON));
    return join(p);
  },
  beater: () => {
    const p: THREE.BufferGeometry[] = [];
    for (const x of [-1.2, 1.2]) p.push(cyl(0.045, 0.045, 1.9, x, 0.95, 0, IRON), cyl(0.09, 0.11, 0.1, x, 0.05, 0, STONE));
    p.push(cyl(0.04, 0.04, 2.4, 0, 1.86, 0, IRON, 8, 0, Math.PI / 2), cyl(0.035, 0.035, 2.4, 0, 1.2, 0, IRON, 8, 0, Math.PI / 2));
    // dywan przewieszony przez górną rurę
    for (const z of [-0.06, 0.06]) p.push(box(1.1, 0.75, 0.025, -0.35, 1.5, z, RED), box(0.95, 0.08, 0.03, -0.35, 1.45, z * 1.15, 0xd8b868), box(0.95, 0.06, 0.03, -0.35, 1.28, z * 1.15, 0x2f3d52));
    p.push(box(1.1, 0.06, 0.15, -0.35, 1.9, 0, RED));
    return join(p);
  },
  washline: () => {
    const p: THREE.BufferGeometry[] = [];
    for (const x of [-2.2, 2.2]) p.push(cyl(0.05, 0.06, 1.9, x, 0.95, 0, IRON), box(0.06, 0.05, 0.7, x, 1.85, 0, IRON));
    const cloth = [WHITE, 0x7a9ac0, 0xc87868, 0xe0d8a0, WHITE, 0x6a7a58];
    for (const z of [-0.3, 0.3]) {
      p.push(box(4.4, 0.012, 0.012, 0, 1.84, z, 0xd8d0c0));
      for (let i = 0; i < 6; i++) {
        const w = 0.34 + ((i * 7 + (z > 0 ? 3 : 0)) % 4) * 0.12;
        const h = 0.4 + ((i * 5) % 3) * 0.2;
        p.push(box(w, h, 0.02, -1.75 + i * 0.7, 1.83 - h / 2, z, cloth[(i + (z > 0 ? 2 : 0)) % 6], (i % 3 - 1) * 0.12));
      }
    }
    return join(p);
  },
  shelter: () => {
    const p = [box(3.4, 0.1, 1.5, 0, 2.42, 0, 0x8a3a2e), box(3.3, 0.06, 1.4, 0, 2.5, 0, 0x6a2c24), box(3.2, 1.5, 0.06, 0, 1.25, -0.62, 0x9ab0a0), box(3.2, 0.12, 0.08, 0, 2.0, -0.62, IRON), box(2.4, 0.07, 0.34, 0, 0.47, -0.4, WOOD)];
    for (const x of [-1.6, 1.6]) p.push(cyl(0.045, 0.045, 2.4, x, 1.2, 0.6, IRON), cyl(0.045, 0.045, 2.4, x, 1.2, -0.62, IRON), box(0.05, 1.5, 0.8, x, 1.25, -0.24, 0x9ab0a0));
    for (const x of [-1, 1]) p.push(box(0.07, 0.45, 0.28, x, 0.23, -0.4, IRON));
    p.push(cyl(0.035, 0.035, 2.8, 2.3, 1.4, 0.5, IRON), cyl(0.28, 0.28, 0.05, 2.3, 2.75, 0.5, 0x2a5a9a, 14, Math.PI / 2));
    return join(p);
  },
  barrier: () => {
    const p: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) p.push(box(0.24, 0.2, 0.05, -0.84 + i * 0.24, 0.85, 0, i % 2 ? WHITE : RED));
    for (const x of [-0.85, 0.85]) p.push(box(0.06, 0.95, 0.06, x, 0.48, 0, IRON), box(0.08, 0.05, 0.5, x, 0.025, 0, IRON), ball(0.07, 0.07, 0.07, x, 1.02, 0, 0xe8a020));
    return join(p);
  },
  sand: () => {
    const p = [tint(new THREE.ConeGeometry(0.75, 0.5, 11).translate(0, 0.25, 0), 0xc4a870), tint(new THREE.ConeGeometry(0.45, 0.3, 9).translate(0.5, 0.15, 0.25), 0xb89c66)];
    for (let i = 0; i < 9; i++) p.push(box(0.2, 0.09, 0.13, -0.9 - (i % 3) * 0.04, 0.05 + Math.floor(i / 3) * 0.1, -0.3 + (i % 3) * 0.25, 0x7a7870, i * 0.2));
    return join(p);
  },
  hole: () => join([cyl(0.55, 0.55, 0.02, 0, 0.012, 0, 0x14100c, 14), tint(new THREE.TorusGeometry(0.6, 0.09, 6, 14).rotateX(Math.PI / 2).translate(0, 0.04, 0), 0x6a5a44), cyl(0.5, 0.5, 0.06, 1.1, 0.05, 0.3, IRON, 14)]),
  column: () => {
    const p = [cyl(0.55, 0.6, 2.4, 0, 1.2, 0, 0xb8b0a0, 14), cyl(0.7, 0.7, 0.14, 0, 2.47, 0, 0x2c4a34, 14), tint(new THREE.ConeGeometry(0.62, 0.42, 14).translate(0, 2.75, 0), 0x2c4a34), cyl(0.66, 0.66, 0.12, 0, 0.06, 0, STONE, 14)];
    const paper = [0xc0392b, 0xe8e0c8, 0x2a5a9a, 0xe8c040, 0xe8e0c8, 0x8a2a22];
    for (let i = 0; i < 12; i++) {
      const a = i * 0.93;
      const y = i % 2 ? 1.62 : 0.85;
      const r = 0.575 - (y - 1.2) * 0.022;
      p.push(box(0.46, 0.6, 0.012, Math.sin(a) * r, y, Math.cos(a) * r, paper[i % 6], a));
      for (let k = 0; k < 3; k++) p.push(box(0.32 - k * 0.05, 0.045, 0.012, Math.sin(a) * (r + 0.008), y + 0.16 - k * 0.14, Math.cos(a) * (r + 0.008), i % 6 === 1 || i % 6 === 4 ? 0x2a2420 : WHITE, a));
    }
    return join(p);
  },
  board: () => {
    const p = [box(2.0, 1.2, 0.06, 0, 1.45, 0, 0x8a7a5a)];
    for (const x of [-0.95, 0.95]) p.push(box(0.08, 2.1, 0.08, x, 1.05, -0.02, DARKWOOD));
    p.push(box(2.1, 0.08, 0.12, 0, 2.1, 0, DARKWOOD));
    return join(p);
  },
  door: () => join([box(1.1, 2.2, 0.08, 0, 1.1, -0.08, DARKWOOD), box(1.34, 0.1, 0.2, 0, 2.25, -0.04, STONE), box(0.5, 0.7, 0.02, 0, 1.55, -0.03, 0x3a4a52), box(0.06, 0.06, 0.06, 0.38, 1.05, -0.01, 0xc8a850), box(1.3, 0.08, 0.3, 0, 0.04, 0.08, STONE)]),
  hay: () => {
    const g = new THREE.LatheGeometry([[0, 0], [1.25, 0], [1.42, 0.45], [1.3, 1.25], [0.95, 1.95], [0.45, 2.55], [0.02, 2.95]].map(([x, y]) => new THREE.Vector2(x, y)), 13);
    const n = g.index ? g.toNonIndexed() : g;
    const pos = n.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const a = Math.atan2(pos.getX(i), pos.getZ(i));
      const k = 1 + Math.sin(a * 9 + y * 5) * 0.035 + Math.sin(a * 5 - y * 11) * 0.03;
      pos.setXYZ(i, pos.getX(i) * k, y, pos.getZ(i) * k);
    }
    n.computeVertexNormals();
    return join([tint(n, STRAW), cyl(0.05, 0.06, 0.7, 0, 3.1, 0, DARKWOOD, 6), tint(new THREE.TorusGeometry(1.33, 0.05, 5, 16).rotateX(Math.PI / 2).translate(0, 0.85, 0), 0xa8863c)]);
  },
  fence: () => {
    const p: THREE.BufferGeometry[] = [];
    for (let x = -1.35; x <= 1.36; x += 0.3) p.push(box(0.11, 0.95 + Math.sin(x * 9) * 0.05, 0.035, x, 0.52, 0.04, 0x8a7050, 0, Math.sin(x * 13) * 0.03));
    for (const y of [0.3, 0.78]) p.push(box(3.0, 0.08, 0.04, 0, y, 0, DARKWOOD));
    p.push(box(0.11, 1.15, 0.11, -1.5, 0.57, 0, DARKWOOD));
    return join(p);
  },
  well: () => {
    const p = [cyl(0.75, 0.8, 0.85, 0, 0.42, 0, STONE, 12), cyl(0.6, 0.6, 0.02, 0, 0.86, 0, 0x14181c, 12), tint(new THREE.TorusGeometry(0.69, 0.09, 6, 14).rotateX(Math.PI / 2).translate(0, 0.86, 0), 0x827d72)];
    for (const x of [-0.72, 0.72]) p.push(box(0.11, 1.5, 0.11, x, 1.45, 0, DARKWOOD));
    p.push(cyl(0.09, 0.09, 1.5, 0, 1.75, 0, WOOD, 8, 0, Math.PI / 2), cyl(0.015, 0.015, 0.55, 0.1, 1.45, 0, 0xc8b890), cyl(0.15, 0.12, 0.26, 0.1, 1.1, 0, WOOD));
    for (const z of [-0.36, 0.36]) p.push(tint(new THREE.BoxGeometry(1.9, 0.07, 0.95).rotateX(z > 0 ? 0.62 : -0.62).translate(0, 2.34, z), 0x6a3a2a));
    return join(p);
  },
  shrine: () => {
    const p = [box(0.95, 0.25, 0.95, 0, 0.12, 0, STONE), box(0.6, 1.5, 0.6, 0, 1.0, 0, WHITE), box(0.82, 0.12, 0.82, 0, 1.8, 0, STONE), box(0.62, 0.65, 0.46, 0, 2.18, -0.06, WHITE), box(0.38, 0.45, 0.02, 0, 2.16, 0.18, 0x26303c), ball(0.08, 0.16, 0.06, 0, 2.15, 0.2, 0x5a78b8), ball(0.055, 0.055, 0.055, 0, 2.33, 0.2, 0xe0c0a0)];
    for (const s of [-1, 1]) p.push(tint(new THREE.BoxGeometry(0.52, 0.07, 0.74).rotateZ(-s * 0.62).translate(s * 0.2, 2.68, -0.04), 0x8a3a2e));
    p.push(box(0.05, 0.5, 0.05, 0, 3.05, -0.04, IRON), box(0.26, 0.05, 0.05, 0, 3.17, -0.04, IRON));
    const flower = [0xd83a3a, 0xf0c838, 0xe8e8f0, 0xb050a0];
    for (let i = 0; i < 16; i++) p.push(ball(0.05, 0.05, 0.05, Math.sin(i * 2.4) * (0.42 + (i % 3) * 0.06), 0.29 + (i % 2) * 0.04, Math.cos(i * 2.4) * (0.42 + (i % 3) * 0.06), flower[i % 4]));
    // wstążki i płotek
    for (let i = 0; i < 5; i++) p.push(box(0.05, 0.55, 0.012, -0.24 + i * 0.12, 1.45, 0.315, flower[i % 4], 0, (i - 2) * 0.05));
    for (let i = -4; i <= 4; i++) p.push(box(0.07, 0.55, 0.03, i * 0.22, 0.28, 0.85, 0x3f6a48));
    p.push(box(1.9, 0.05, 0.035, 0, 0.42, 0.83, 0x3f6a48));
    return join(p);
  },
  pole: () => {
    const p = [cyl(0.09, 0.15, 7, 0, 3.5, 0, 0x5a4a38, 7), box(1.3, 0.08, 0.08, 0, 6.6, 0, DARKWOOD), box(0.95, 0.08, 0.08, 0, 6.15, 0, DARKWOOD)];
    for (const x of [-0.58, -0.3, 0.3, 0.58]) p.push(ball(0.05, 0.08, 0.05, x, 6.72, 0, 0xd8e0d8));
    return join(p);
  },
  plough: () => {
    const rust = 0x8a4a2a;
    const p = [box(0.12, 0.12, 2.6, 0, 0.62, 0, rust), box(1.4, 0.1, 0.1, 0, 0.55, -0.5, rust), box(0.9, 0.08, 0.08, 0, 0.55, 0.45, 0x6a3a22), rod([0, 0.62, 1.3], [0, 0.18, 2.1], 0.05, 0.05, rust)];
    for (const x of [-0.72, 0.72]) {
      p.push(tint(new THREE.TorusGeometry(0.42, 0.05, 6, 14).rotateY(Math.PI / 2).translate(x, 0.45, -0.5), 0x5a3420));
      for (let i = 0; i < 4; i++) p.push(tint(new THREE.BoxGeometry(0.04, 0.82, 0.04).rotateX((i * Math.PI) / 4).translate(x, 0.45, -0.5), 0x6a3a22));
    }
    for (const x of [-0.45, 0, 0.45]) p.push(rod([x, 0.55, -0.45], [x, 0.04, -0.85], 0.05, 0.02, 0x70422a));
    p.push(cyl(0.2, 0.17, 0.07, 0, 0.95, 0.9, rust, 10), box(0.06, 0.34, 0.06, 0, 0.77, 0.9, rust));
    return join(p);
  },
  kennel: () => {
    const p = [box(0.85, 0.6, 1.0, 0, 0.34, 0, WOOD), box(0.34, 0.4, 0.02, 0, 0.25, 0.505, 0x1a120c)];
    for (const s of [-1, 1]) p.push(tint(new THREE.BoxGeometry(0.62, 0.06, 1.14).rotateZ(-s * 0.6).translate(s * 0.23, 0.79, 0), 0x6a3a2a));
    p.push(cyl(0.16, 0.12, 0.08, 0.62, 0.04, 0.5, 0x8a8f8c, 10));
    return join(p);
  },
  fire: () => {
    const p: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) p.push(ball(0.14, 0.1, 0.13, Math.sin(i * 0.628) * 0.55, 0.08, Math.cos(i * 0.628) * 0.55, i % 2 ? STONE : 0x6a665e));
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257;
      p.push(rod([Math.sin(a) * 0.42, 0.05, Math.cos(a) * 0.42], [-Math.sin(a) * 0.06, 0.42, -Math.cos(a) * 0.06], 0.07, 0.05, 0x3a281a));
    }
    p.push(cyl(0.4, 0.4, 0.02, 0, 0.02, 0, 0x1a1412, 12));
    return join(p);
  },
  flame: () => {
    const p = [tint(new THREE.ConeGeometry(0.24, 0.7, 7).translate(0, 0.45, 0), 0xff7a18)];
    for (let i = 0; i < 4; i++) p.push(tint(new THREE.ConeGeometry(0.1, 0.45, 5).translate(Math.sin(i * 1.6) * 0.17, 0.3, Math.cos(i * 1.6) * 0.17), i % 2 ? 0xffb030 : 0xff5a10));
    p.push(tint(new THREE.ConeGeometry(0.12, 0.42, 6).translate(0, 0.3, 0.05), 0xffe080));
    return join(p);
  },
  logs: () => {
    const p: THREE.BufferGeometry[] = [];
    let i = 0;
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 5 - row; k++, i++) {
        const x = (k - (4 - row) / 2) * 0.36;
        const y = 0.18 + row * 0.31;
        p.push(cyl(0.175, 0.175, 2.4 - (i % 3) * 0.08, x, y, 0, 0x5a4030, 8, Math.PI / 2));
        p.push(cyl(0.13, 0.13, 2.43 - (i % 3) * 0.08, x, y, 0, 0xc8a870, 8, Math.PI / 2));
      }
    }
    for (const x of [-0.95, 0.95]) p.push(box(0.09, 0.8, 0.09, x, 0.4, 0.8, DARKWOOD));
    return join(p);
  },
  stand: () => {
    const p: THREE.BufferGeometry[] = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) p.push(rod([x * 1.0, 0, z * 1.0], [x * 0.65, 3.1, z * 0.65], 0.09, 0.07, DARKWOOD));
    p.push(box(1.6, 0.1, 1.6, 0, 3.1, 0, WOOD), box(1.6, 0.8, 0.07, 0, 3.55, -0.76, WOOD), box(1.6, 0.55, 0.07, 0, 3.42, 0.76, WOOD), box(0.07, 0.8, 1.6, -0.76, 3.55, 0, WOOD), box(0.07, 0.8, 1.6, 0.76, 3.55, 0, WOOD), box(2.0, 0.1, 2.0, 0, 4.7, 0, 0x4a5a34));
    for (const x of [-0.76, 0.76]) for (const z of [-0.76, 0.76]) p.push(box(0.08, 0.8, 0.08, x, 4.3, z, DARKWOOD));
    for (const x of [-0.3, 0.3]) p.push(rod([x, 0, 1.9], [x, 3.1, 0.85], 0.035, 0.035, WOOD));
    for (let i = 1; i < 9; i++) p.push(box(0.6, 0.05, 0.07, 0, i * 0.34, 1.9 - i * 0.115, WOOD));
    return join(p);
  },
  basket: () => join([cyl(0.2, 0.15, 0.2, 0, 0.1, 0, 0xa87c44, 10), tint(new THREE.TorusGeometry(0.18, 0.018, 5, 10, Math.PI).translate(0, 0.2, 0), 0x8a6434), ball(0.07, 0.045, 0.07, 0.05, 0.22, 0.02, 0x7a4a24), ball(0.06, 0.04, 0.06, -0.08, 0.22, -0.04, 0x8a5a2a), ball(0.055, 0.04, 0.055, 0, 0.22, 0.09, 0x6a3c20)]),
  rod: () => join([rod([0.2, 0.75, 0.2], [0.2, 2.1, 2.9], 0.018, 0.005, DARKWOOD), rod([0.2, 2.1, 2.9], [0.2, -0.1, 3.7], 0.003, 0.003, 0xd8d8d0), ball(0.04, 0.06, 0.04, 0.2, 0.02, 3.65, 0xd83a2a), cyl(0.17, 0.14, 0.3, -0.6, 0.15, 0.2, 0x8a8f8c, 10)]),
  stool: () => join([cyl(0.2, 0.2, 0.05, 0, 0.43, 0, WOOD, 10), ...[0, 2.09, 4.19].map((a) => rod([Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2], [Math.sin(a) * 0.1, 0.42, Math.cos(a) * 0.1], 0.025, 0.025, IRON))]),
  scarecrow: () => join([cyl(0.04, 0.05, 1.9, 0, 0.95, 0, DARKWOOD), cyl(0.03, 0.03, 1.4, 0, 1.45, 0, DARKWOOD, 6, 0, Math.PI / 2), ball(0.24, 0.4, 0.16, 0, 1.2, 0, 0x5a6a48), ball(0.16, 0.17, 0.16, 0, 1.8, 0, 0xc8b080), cyl(0.24, 0.26, 0.04, 0, 1.93, 0, 0x2a2420, 12), cyl(0.13, 0.15, 0.2, 0, 2.03, 0, 0x2a2420, 10), box(0.45, 0.22, 0.16, -0.45, 1.44, 0, 0x5a6a48), box(0.45, 0.22, 0.16, 0.45, 1.44, 0, 0x5a6a48), box(0.06, 0.3, 0.02, -0.72, 1.3, 0, STRAW), box(0.06, 0.3, 0.02, 0.72, 1.3, 0, STRAW)]),
  churns: () => {
    const p = [box(1.6, 0.08, 0.8, 0, 0.75, 0, WOOD)];
    for (const x of [-0.7, 0.7]) p.push(box(0.1, 0.75, 0.6, x, 0.37, 0, DARKWOOD));
    for (const x of [-0.45, 0.05, 0.52]) p.push(cyl(0.18, 0.2, 0.5, x, 1.04, 0, 0xc4c8c4, 10), cyl(0.09, 0.18, 0.12, x, 1.35, 0, 0xc4c8c4, 10), cyl(0.11, 0.11, 0.07, x, 1.44, 0, 0x9a9e9a, 10));
    return join(p);
  },
  crates: () => {
    const p: THREE.BufferGeometry[] = [];
    for (const [x, y, z, ry] of [[0, 0, 0, 0.1], [0.7, 0, 0.05, -0.15], [0.3, 0.45, 0, 0.3]] as const) {
      p.push(box(0.62, 0.42, 0.46, x, y + 0.21, z, 0x9a7a4c, ry), box(0.64, 0.06, 0.48, x, y + 0.34, z, DARKWOOD, ry), box(0.64, 0.06, 0.48, x, y + 0.08, z, DARKWOOD, ry));
    }
    p.push(cyl(0.3, 0.3, 0.85, -0.75, 0.43, 0.1, 0x3a5a7a, 12));
    return join(p);
  },
  mushroom: () => {
    const p: THREE.BufferGeometry[] = [];
    for (const [x, z, s] of [[0, 0, 1], [0.22, 0.12, 0.7], [-0.15, 0.2, 0.55]] as const) p.push(cyl(0.035 * s, 0.05 * s, 0.11 * s, x, 0.055 * s, z, 0xe8dcc0), ball(0.1 * s, 0.055 * s, 0.1 * s, x, 0.12 * s, z, s > 0.9 ? 0x8a4a22 : 0xb03a22));
    return join(p);
  },
  guitar: () => join([ball(0.19, 0.19, 0.055, 0, 0.72, 0.3, 0xc08a40), ball(0.14, 0.14, 0.055, 0.2, 0.83, 0.3, 0xc08a40), ball(0.05, 0.05, 0.01, 0.07, 0.76, 0.357, 0x1a120c), rod([0.24, 0.86, 0.3], [0.64, 1.08, 0.3], 0.028, 0.022, DARKWOOD)]),
  reeds: () => {
    const p: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const r = 0.1 + (i % 5) * 0.13;
      const h = 0.7 + ((i * 7) % 5) * 0.16;
      p.push(rod([Math.sin(a) * r, 0, Math.cos(a) * r], [Math.sin(a) * r * 1.5, h, Math.cos(a) * r * 1.5], 0.016, 0.004, i % 3 ? 0x6a7a34 : 0x8a8a44, 0, [0, 0, 0], 4));
      if (i % 4 === 0) p.push(cyl(0.028, 0.028, 0.18, Math.sin(a) * r * 1.45, h - 0.04, Math.cos(a) * r * 1.45, 0x5a3418, 6));
    }
    return join(p);
  },
  bike: () => {
    const p: THREE.BufferGeometry[] = [];
    for (const z of [-0.55, 0.55]) {
      p.push(tint(new THREE.TorusGeometry(0.33, 0.028, 6, 16).rotateY(Math.PI / 2).translate(0, 0.35, z), 0x1a1a1c));
      for (let i = 0; i < 4; i++) p.push(tint(new THREE.BoxGeometry(0.006, 0.62, 0.006).rotateX((i * Math.PI) / 4).translate(0, 0.35, z), 0xb0b4b0));
    }
    const hex = 0x2f4a6a;
    p.push(rod([0, 0.35, -0.55], [0, 0.33, -0.05], 0.022, 0.022, hex), rod([0, 0.33, -0.05], [0, 0.82, -0.2], 0.025, 0.025, hex), rod([0, 0.35, -0.55], [0, 0.78, -0.19], 0.018, 0.018, hex), rod([0, 0.33, -0.05], [0, 0.76, 0.4], 0.025, 0.025, hex), rod([0, 0.76, -0.19], [0, 0.78, 0.4], 0.022, 0.022, hex), rod([0, 0.35, 0.55], [0, 0.98, 0.38], 0.022, 0.022, hex), rod([-0.24, 1.0, 0.34], [0.24, 1.0, 0.34], 0.016, 0.016, IRON), box(0.12, 0.05, 0.24, 0, 0.86, -0.22, 0x3a2418), box(0.3, 0.02, 0.34, 0, 0.72, -0.62, IRON), box(0.28, 0.2, 0.26, 0, 0.83, -0.66, 0xa87c44));
    return join(p);
  },
  umbrella: () => {
    const p = [tint(new THREE.ConeGeometry(0.56, 0.24, 10, 1, true).translate(0, 2.06, 0), 0xffffff), cyl(0.012, 0.012, 0.95, 0, 1.66, 0, IRON, 5), cyl(0.01, 0.01, 0.1, 0, 2.22, 0, IRON, 5)];
    return join(p);
  },
  shovel: () => join([rod([0.34, 1.05, 0.28], [0.34, 0.25, 0.65], 0.022, 0.022, WOOD), box(0.2, 0.26, 0.03, 0.34, 0.13, 0.7, IRON)]),
  harvester: () => {
    const red = 0xb0362a;
    const dark = 0x2a2a2c;
    const p = [box(2.2, 1.5, 3.8, 0, 2.0, -0.6, red), box(1.9, 0.5, 1.5, 0, 2.95, -1.5, 0x8a2a22), box(1.5, 1.1, 1.3, 0, 3.25, 0.75, 0x26343e), box(1.65, 0.1, 1.45, 0, 3.86, 0.75, 0xe8e4d8), box(2.25, 0.22, 3.82, 0, 1.55, -0.6, 0xe8d8a0), box(1.0, 0.9, 1.6, 0, 1.0, 1.5, 0x8a2a22), box(4.6, 0.5, 1.0, 0, 0.55, 2.65, red), box(4.6, 0.08, 0.5, 0, 0.34, 3.3, dark)];
    for (const x of [-1.2, 1.2]) p.push(cyl(0.82, 0.82, 0.5, x, 0.82, 0.7, dark, 14, 0, Math.PI / 2), cyl(0.4, 0.4, 0.54, x, 0.82, 0.7, 0xc8a030, 10, 0, Math.PI / 2), cyl(0.45, 0.45, 0.36, x * 0.9, 0.45, -2.0, dark, 12, 0, Math.PI / 2));
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047;
      p.push(cyl(0.035, 0.035, 4.4, 0, 1.1 + Math.sin(a) * 0.42, 3.05 + Math.cos(a) * 0.42, 0xd8b040, 5, 0, Math.PI / 2));
    }
    for (const x of [-2.25, 2.25]) p.push(box(0.1, 0.9, 1.3, x, 0.8, 2.75, red));
    p.push(rod([1.1, 2.9, -0.8], [2.6, 3.4, -1.0], 0.14, 0.12, red), cyl(0.08, 0.08, 0.7, -0.7, 3.35, -1.8, dark));
    return join(p);
  },
};

export function createPropMaterial(): THREE.MeshStandardMaterial {
  return applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.03, side: THREE.DoubleSide }), { rim: 0.08 });
}

/** Tablice z napisami: płaszczyzna 1 × 0,5 z teksturą z kanwy. */
export function createSignTexture(lines: string[], bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = fg;
  g.lineWidth = 4;
  g.strokeRect(6, 6, 244, 116);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = lines.length === 1 ? 60 : 36;
  lines.forEach((t, i) => {
    g.font = `bold ${i === 0 ? size : size * 0.8}px "Arial Narrow", Arial, sans-serif`;
    g.fillText(t, 128, 64 + (i - (lines.length - 1) / 2) * size * 1.15, 224);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ── pojazdy ──────────────────────────────────────────────────────────────────

export interface BakedVehicle {
  body: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
  low: THREE.BufferGeometry;
  hx: number;
  hz: number;
  oz: number;
}

/** Spłaszcza szczegółowy model z Vehicles.ts do: karoseria + światła (po jednym InstancedMesh). */
export function bakeVehicles(list: ReadonlyArray<readonly [VehicleModelKind, number | undefined]>): BakedVehicle[] {
  const head = new THREE.MeshBasicMaterial({ color: 0xfff0c4 });
  const tail = new THREE.MeshBasicMaterial({ color: 0xd42a1e });
  const mats = createDefaultVehicleMaterials({ head, tail, lantern: head, blue: new THREE.MeshBasicMaterial({ color: 0x5a86ff }) });
  const cache = createVehicleCache();
  const out = list.map(([kind, color]) => {
    const v = buildDetailedVehicle(kind, mats, { color, hasDriver: true, wear: 0.5 }, cache);
    v.root.updateMatrixWorld(true);
    const body: THREE.BufferGeometry[] = [];
    const lamps: THREE.BufferGeometry[] = [];
    v.lodHigh.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat.map || mat.transparent && (mat.opacity ?? 1) < 0.2) return;
      const src = mesh.geometry;
      const g = new THREE.BufferGeometry();
      const n = src.index ? src.toNonIndexed() : src;
      g.setAttribute('position', n.getAttribute('position').clone());
      if (!n.getAttribute('normal')) n.computeVertexNormals();
      g.setAttribute('normal', n.getAttribute('normal').clone());
      const count = g.getAttribute('position').count;
      const col = new Float32Array(count * 3);
      const vc = mat.vertexColors ? n.getAttribute('color') : undefined;
      for (let i = 0; i < count; i++) {
        C.copy(mat.color);
        if (vc) {
          C.r *= vc.getX(i);
          C.g *= vc.getY(i);
          C.b *= vc.getZ(i);
        }
        col.set([C.r, C.g, C.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.applyMatrix4(mesh.matrixWorld);
      if (n !== src) n.dispose();
      const isLamp = (mesh.material as THREE.Material).type === 'MeshBasicMaterial';
      (isLamp ? lamps : body).push(g);
    });
    const merged = join(body);
    merged.computeBoundingBox();
    const bb = merged.boundingBox!;
    const low = v.lodLow.geometry.clone();
    if (!lamps.length) lamps.push(tint(new THREE.BoxGeometry(0.01, 0.01, 0.01), 0x000000));
    for (const l of lamps) l.deleteAttribute('aRig');
    return {
      body: merged,
      lamps: join(lamps),
      low,
      hx: (bb.max.x - bb.min.x) / 2,
      hz: (bb.max.z - bb.min.z) / 2,
      oz: (bb.max.z + bb.min.z) / 2,
    };
  });
  disposeVehicleCache(cache);
  for (const m of Object.values(mats)) m.dispose();
  return out;
}
