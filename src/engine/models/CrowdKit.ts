/**
 * CrowdKit.ts — lekcy, instancjonowani przechodnie i plażowicze.
 *
 * Jedna geometria na płeć (ok. 900 trójkątów), dwa draw calle na tłum + cień pod stopami.
 * Chód, siedzenie, leżenie, pływanie i machanie liczy vertex shader: stawy (biodra, kolana,
 * barki, łokcie) obracają się według numeru części zapisanego w wierzchołku. Kolory skóry,
 * ubrania, włosów i nakrycia głowy są atrybutami instancji.
 */

import * as THREE from 'three';
import { cullInstances, instancesChanged } from '../InstanceCulling';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyAtmosphere } from '../Shaders';

export const CROWD_STAND = 0;
export const CROWD_WALK = 1;
export const CROWD_RUN = 2;
export const CROWD_SIT = 3;
export const CROWD_LIE = 4;
export const CROWD_SWIM = 5;
export const CROWD_PLAY = 6;
export const CROWD_WAVE = 7;
export const CROWD_SIT_GROUND = 8;
export const CROWD_PADDLE = 9;

export interface CrowdLook {
  female: boolean;
  skin: number;
  top: number;
  bottom: number;
  hair: number;
  hat: number;
  /** 0 = gołe ramiona, 1 = krótki rękaw, 2 = długi. */
  sleeves: number;
  /** 0 = gołe nogi (kąpielówki), 1 = szorty, 2 = długie spodnie, 3 = spódnica. */
  legs: number;
  hasHat: boolean;
  /** Bose stopy. */
  barefoot: boolean;
}

export interface Crowd {
  group: THREE.Group;
  /** Ustawia wygląd i animację postaci `i`. */
  dress(i: number, look: CrowdLook, mode: number, phase: number, speed?: number): void;
  setMode(i: number, mode: number, speed?: number): void;
  place(i: number, x: number, y: number, z: number, ry: number, scale?: number): void;
  hide(i: number): void;
  /** Wysyła zmienione macierze do GPU. */
  commit(): void;
  /** Czas animacji (wspólny dla wszystkich tłumów). */
  tick(t: number): void;
  setBounds(x: number, y: number, z: number, r: number): void;
  dispose(): void;
}

const SKINS = [0xd8a888, 0xc9936f, 0xe2b79a, 0xb98260, 0xcf9d7c];
const HAIRS = [0x2a1d15, 0x4a3220, 0x6e4c2a, 0x9a7a45, 0x17130f, 0x8a8782, 0x5a2d1a];
const COATS = [0x4a5a72, 0x7a3f36, 0x56644a, 0x8a7a62, 0x3c3c44, 0xa88a4a, 0x6b4a5e, 0x3f6470];
const SUMMER = [0xc0463a, 0x2f6b8c, 0xd9a83b, 0x4d8a5a, 0xe6e0cf, 0x8a4a7a, 0x2d4a6e, 0xd97a4a, 0x5aa0a0];
const DARK = [0x25262c, 0x3b3f4a, 0x4a3f34, 0x2f3b55, 0x5a5046];

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))];

/** Wygląd mieszkańca miasta (kurtki, długie spodnie, spódnice). */
export function cityLook(rnd: () => number): CrowdLook {
  const female = rnd() < 0.48;
  return {
    female,
    skin: pick(SKINS, rnd()),
    top: pick(COATS, rnd()),
    bottom: pick(DARK, rnd()),
    hair: pick(HAIRS, rnd()),
    hat: pick([0x2f2f35, 0x5a4632, 0x6e2f2a, 0x3d4a3a], rnd()),
    sleeves: 2,
    legs: female && rnd() < 0.7 ? 3 : 2,
    hasHat: rnd() < 0.24,
    barefoot: false,
  };
}

/** Kostium kąpielowy: jednoczęściowy albo kąpielówki. */
export function swimLook(rnd: () => number): CrowdLook {
  const female = rnd() < 0.5;
  const suit = pick(SUMMER, rnd());
  const skin = pick(SKINS, rnd());
  return {
    female,
    skin,
    top: female ? suit : skin,
    bottom: suit,
    hair: pick(HAIRS, rnd()),
    hat: pick([0xe8e0c8, 0xc0463a, 0x2f6b8c, 0xd9b75a], rnd()),
    sleeves: 0,
    legs: 0,
    hasHat: rnd() < 0.18,
    barefoot: true,
  };
}

/** Letni spacerowicz: koszulka, szorty albo sukienka. */
export function summerLook(rnd: () => number): CrowdLook {
  const female = rnd() < 0.5;
  const top = pick(SUMMER, rnd());
  return {
    female,
    skin: pick(SKINS, rnd()),
    top,
    bottom: female && rnd() < 0.6 ? top : pick([0xd8d0b8, 0x5a6a80, 0x6b5a44, 0x3b3f4a], rnd()),
    hair: pick(HAIRS, rnd()),
    hat: pick([0xe8e0c8, 0xd9b75a, 0x2f6b8c], rnd()),
    sleeves: rnd() < 0.8 ? 1 : 0,
    legs: female ? 3 : rnd() < 0.55 ? 1 : 2,
    hasHat: rnd() < 0.3,
    barefoot: false,
  };
}

// ── geometria ────────────────────────────────────────────────────────────────
// części: 0 tułów/głowa, 1 udo L, 2 goleń L, 3 udo P, 4 goleń P, 5 ramię L, 6 przedramię L, 7 ramię P, 8 przedramię P
// strefy: 0 skóra, 1 góra, 2 dół, 3 włosy, 4 but, 5 oczy/usta, 6 kapelusz, 7 rękaw, 8 mankiet, 9 nogawka, 10 goleń, 11 spódnica

function tag(g: THREE.BufferGeometry, part: number, zone: number): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  n.deleteAttribute('uv');
  const count = n.getAttribute('position').count;
  const info = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    info[i * 2] = part;
    info[i * 2 + 1] = zone;
  }
  n.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
  return n;
}

/** Bryła obrotowa z profilu [promień, y], spłaszczona w osi Z. */
function lathe(profile: ReadonlyArray<readonly [number, number]>, seg: number, flat: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.scale(1, 1, flat);
  g.computeVertexNormals();
  return g;
}

const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, w = 10, h = 8): THREE.BufferGeometry =>
  new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);

function figure(female: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, part: number, zone: number): void => {
    parts.push(tag(g, part, zone));
  };
  const sh = female ? 0.165 : 0.195;
  const hipW = female ? 0.165 : 0.145;
  // biodra
  add(lathe([[0.001, 0.8], [hipW * 0.8, 0.83], [hipW, 0.91], [hipW * 0.9, 0.99], [female ? 0.115 : 0.128, 1.06]], 12, 0.68), 0, 2);
  // tułów: talia → klatka → barki
  add(lathe([[female ? 0.115 : 0.128, 1.06], [female ? 0.13 : 0.14, 1.16], [female ? 0.158 : 0.172, 1.28], [sh, 1.38], [sh * 0.82, 1.445], [0.06, 1.49]], 12, 0.66), 0, 1);
  if (female) for (const s of [-1, 1]) add(ball(0.052, 1.05, 0.9, 0.75, s * 0.058, 1.285, 0.064, 8, 6), 0, 1);
  // szyja, głowa, twarz
  add(new THREE.CylinderGeometry(0.047, 0.055, 0.09, 8).translate(0, 1.51, 0), 0, 0);
  add(ball(0.108, 0.92, 1.14, 0.98, 0, 1.64, 0.005, 14, 11), 0, 0);
  add(ball(0.019, 0.8, 1.2, 1, 0, 1.632, 0.11, 6, 5), 0, 0);
  for (const s of [-1, 1]) {
    add(ball(0.0125, 1.2, 0.8, 0.6, s * 0.037, 1.662, 0.1, 6, 4), 0, 5);
    add(ball(0.022, 0.5, 1, 0.8, s * 0.1, 1.64, 0, 6, 5), 0, 0);
  }
  add(ball(0.012, 2.2, 0.6, 0.6, 0, 1.592, 0.098, 6, 4), 0, 5);
  // włosy: czasza odchylona do tyłu; kobiety dodatkowo kosmyki po bokach i na karku
  const cap = new THREE.SphereGeometry(0.117, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.94, 1.12, 1.02).rotateX(-0.42).translate(0, 1.652, -0.004);
  add(cap, 0, 3);
  if (female) {
    add(ball(0.1, 1.04, 1.12, 0.7, 0, 1.6, -0.052, 12, 8), 0, 3);
    for (const s of [-1, 1]) add(ball(0.045, 0.7, 1.7, 1, s * 0.094, 1.61, -0.012, 8, 6), 0, 3);
  }
  // kapelusz z rondem
  add(new THREE.CylinderGeometry(0.082, 0.108, 0.07, 14).translate(0, 1.775, -0.008), 0, 6);
  add(new THREE.CylinderGeometry(0.178, 0.186, 0.016, 16).translate(0, 1.742, -0.008), 0, 6);
  // nogi (pivot biodro y=0.9, kolano y=0.49)
  for (const [s, thigh, shin] of [[-1, 1, 2], [1, 3, 4]] as const) {
    const x = s * 0.082;
    add(lathe([[0.001, 0.45], [0.056, 0.47], [0.064, 0.62], [0.083, 0.82], [0.08, 0.9], [0.001, 0.95]], 9, 1).translate(x, 0, 0), thigh, 9);
    add(lathe([[0.001, 0.05], [0.036, 0.08], [0.046, 0.2], [0.061, 0.36], [0.056, 0.49], [0.001, 0.525]], 9, 1).translate(x, 0, 0), shin, 10);
    add(ball(0.06, 0.92, 0.68, 1.85, x, 0.045, 0.045, 10, 7), shin, 4);
  }
  // ręce (pivot bark y=1.39, łokieć y=1.11)
  for (const [s, up, fore] of [[-1, 5, 6], [1, 7, 8]] as const) {
    const x = s * (sh + 0.045);
    add(lathe([[0.001, 1.08], [0.037, 1.1], [0.043, 1.22], [0.054, 1.36], [0.045, 1.42], [0.001, 1.445]], 8, 1).translate(x, 0, 0), up, 7);
    add(lathe([[0.001, 0.855], [0.024, 0.87], [0.03, 0.93], [0.04, 1.04], [0.037, 1.11], [0.001, 1.135]], 8, 1).translate(x, 0, 0), fore, 8);
    add(ball(0.036, 0.62, 1.35, 0.95, x, 0.82, 0.004, 8, 6), fore, 0);
  }
  // spódnica (zwinięta, gdy strój jej nie przewiduje)
  add(lathe([[0.215, 0.55], [0.19, 0.72], [hipW + 0.012, 0.93], [female ? 0.12 : 0.132, 1.07]], 14, 0.74), 0, 11);
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

let cache: { male: THREE.BufferGeometry; female: THREE.BufferGeometry; blob: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; blobMat: THREE.Material } | null = null;
const uTime = { value: 0 };

const VERTEX_HEAD = /* glsl */ `
attribute vec2 aInfo;
attribute vec3 iSkin;
attribute vec3 iTop;
attribute vec3 iBot;
attribute vec3 iHair;
attribute vec3 iHat;
attribute vec4 iStyle;
attribute vec3 iAnim;
uniform float uCrowdTime;
varying vec3 vCrowd;

vec3 crowdRotX(vec3 p, float a, float py, float pz) {
  float c = cos(a), s = sin(a);
  p.y -= py; p.z -= pz;
  return vec3(p.x, c * p.y - s * p.z + py, s * p.y + c * p.z + pz);
}
vec3 crowdRotZ(vec3 p, float a, float px, float py) {
  float c = cos(a), s = sin(a);
  p.x -= px; p.y -= py;
  return vec3(c * p.x - s * p.y + px, s * p.x + c * p.y + py, p.z);
}

// dodatni kąt wokół X przenosi stopę/dłoń do tyłu (-Z), ujemny do przodu
void crowdPose(inout vec3 p, inout vec3 n) {
  float part = floor(aInfo.x + 0.5);
  float zone = floor(aInfo.y + 0.5);
  float mode = floor(iAnim.x + 0.5);
  float ph = iAnim.y;
  float t = uCrowdTime;
  float w = t * iAnim.z + ph;

  if (zone == 6.0 && iStyle.z < 0.5) p = vec3(0.0, 1.6, 0.0);
  if (zone == 11.0 && abs(iStyle.y - 3.0) > 0.5) p = vec3(0.0, 0.95, 0.0);

  float isLeg = step(0.5, part) * step(part, 4.5);
  float isArm = step(4.5, part);
  float side = (part == 1.0 || part == 2.0 || part == 5.0 || part == 6.0) ? -1.0 : 1.0;
  bool lower = part == 2.0 || part == 4.0 || part == 6.0 || part == 8.0;

  float hip = 0.0, knee = 0.0, arm = 0.0, elbow = 0.0, spread = 0.07;
  float bob = 0.0;
  float lean = 0.0;

  if (mode == 1.0 || mode == 2.0) {
    float run = mode == 2.0 ? 1.0 : 0.0;
    float s = sin(w) * side;
    hip = -s * mix(0.48, 0.85, run);
    knee = max(0.0, sin(w * 1.0 + (side > 0.0 ? 0.0 : 3.14159) + 1.6)) * mix(0.75, 1.35, run) + 0.05;
    arm = s * mix(0.4, 0.75, run);
    elbow = -mix(0.22, 1.35, run) - max(0.0, -s) * 0.25;
    bob = abs(cos(w)) * mix(0.028, 0.07, run) - 0.02;
    lean = run * 0.16;
  } else if (mode == 3.0 || mode == 9.0) {
    hip = -1.45;
    knee = mode == 9.0 ? 0.35 : 1.35;
    arm = -0.35; elbow = -0.75;
    if (mode == 9.0) { arm = -0.95 + sin(w + side * 1.57) * 0.45; elbow = -0.55 + cos(w + side * 1.57) * 0.3; }
    else { arm += sin(t * 0.7 + ph + side) * 0.06; }
  } else if (mode == 8.0) {
    hip = -1.75 + side * 0.12;
    knee = 2.15;
    arm = -0.85 + sin(t * 2.3 + ph + side * 1.9) * 0.3;
    elbow = -0.6 + cos(t * 2.3 + ph + side) * 0.25;
    lean = 0.34;
  } else if (mode == 4.0) {
    hip = side * 0.015;
    knee = side > 0.0 && fract(ph) > 0.5 ? 0.0 : 0.02;
    spread = 0.16;
    arm = 0.02;
  } else if (mode == 5.0) {
    hip = sin(w * 2.0 + side * 1.57) * 0.28;
    knee = 0.25;
    // kraul: cała ręka zatacza koło
    arm = -mod(w + (side > 0.0 ? 3.14159 : 0.0), 6.28318);
    elbow = -0.35;
    spread = 0.14;
  } else if (mode == 6.0) {
    float jump = max(0.0, sin(w));
    bob = jump * 0.34;
    hip = -0.28 * (1.0 - jump) + side * 0.05;
    knee = 0.55 * (1.0 - jump);
    arm = -2.45 - sin(w * 1.0 + side) * 0.35;
    elbow = -0.45;
    spread = 0.22;
  } else {
    // postój i machanie: oddech, przenoszenie ciężaru
    arm = sin(t * 1.1 + ph) * 0.035;
    elbow = -0.12;
    bob = sin(t * 1.6 + ph) * 0.004;
  }

  if (isArm > 0.5) {
    float px = side * 0.22;
    float wave = mode == 7.0 && side > 0.0 ? 1.0 : 0.0;
    if (lower) {
      float eb = wave > 0.5 ? -0.5 : elbow;
      p = crowdRotX(p, eb, 1.11, 0.0); n = crowdRotX(n, eb, 0.0, 0.0);
      if (wave > 0.5) { float z = sin(t * 6.0 + ph) * 0.45; p = crowdRotZ(p, z, px, 1.11); n = crowdRotZ(n, z, 0.0, 0.0); }
    }
    float a = wave > 0.5 ? -0.25 : arm;
    float sp = wave > 0.5 ? 2.35 : spread;
    p = crowdRotX(p, a, 1.39, 0.0); n = crowdRotX(n, a, 0.0, 0.0);
    p = crowdRotZ(p, side * sp, side * 0.2, 1.39); n = crowdRotZ(n, side * sp, 0.0, 0.0);
  }
  if (isLeg > 0.5) {
    if (lower) { p = crowdRotX(p, knee, 0.49, 0.0); n = crowdRotX(n, knee, 0.0, 0.0); }
    p = crowdRotX(p, hip, 0.9, 0.0); n = crowdRotX(n, hip, 0.0, 0.0);
    if (mode == 4.0) { p = crowdRotZ(p, side * 0.05, side * 0.08, 0.9); }
  }
  if (zone == 11.0 && (mode == 3.0 || mode == 8.0 || mode == 9.0)) {
    // spódnica układa się na udach
    p = crowdRotX(p, -1.25, 0.95, 0.0); n = crowdRotX(n, -1.25, 0.0, 0.0);
  }
  if (isLeg < 0.5 && lean != 0.0) { p = crowdRotX(p, lean, 0.92, 0.0); n = crowdRotX(n, lean, 0.0, 0.0); }
  p.y += bob;

  // całe ciało: siad obniża biodra, leżenie i pływanie kładzie postać
  if (mode == 3.0) p.y -= 0.42;
  if (mode == 8.0 || mode == 9.0) p.y -= 0.79;
  if (mode == 4.0) {
    p = crowdRotX(p, -1.5708, 0.0, 0.0); n = crowdRotX(n, -1.5708, 0.0, 0.0);
    p.y += 0.12; p.z += 0.9;
  }
  if (mode == 5.0) {
    // głowa uniesiona nad wodę, nogi tuż pod powierzchnią
    if (zone == 0.0 && p.y > 1.5 || zone == 3.0 || zone == 5.0 || zone == 6.0) { p = crowdRotX(p, -0.9, 1.52, 0.0); n = crowdRotX(n, -0.9, 0.0, 0.0); }
    float roll = sin(w) * 0.18;
    p = crowdRotX(p, 1.36, 1.2, 0.0); n = crowdRotX(n, 1.36, 0.0, 0.0);
    p.y -= 1.2; p = crowdRotZ(p, roll, 0.0, 0.0); n = crowdRotZ(n, roll, 0.0, 0.0);
    p.y += sin(t * 1.7 + ph) * 0.05 - 0.04;
  }

  vec3 c = iSkin;
  if (zone == 1.0) c = iTop;
  else if (zone == 2.0) c = iBot;
  else if (zone == 3.0) c = iHair;
  else if (zone == 4.0) c = iStyle.w > 0.5 ? iSkin : vec3(0.035, 0.028, 0.024);
  else if (zone == 5.0) c = iSkin * 0.3;
  else if (zone == 6.0) c = iHat;
  else if (zone == 7.0) c = iStyle.x > 0.5 ? iTop : iSkin;
  else if (zone == 8.0) c = iStyle.x > 1.5 ? iTop : iSkin;
  else if (zone == 9.0) c = iStyle.y > 0.5 && iStyle.y < 2.5 ? iBot : iSkin;
  else if (zone == 10.0) c = abs(iStyle.y - 2.0) < 0.5 ? iBot : iSkin;
  else if (zone == 11.0) c = iBot;
  vCrowd = c;
}
`;

function assets(): NonNullable<typeof cache> {
  if (cache) return cache;
  const material = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }), { rim: 0.12 });
  const base = material.onBeforeCompile.bind(material);
  const baseKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uCrowdTime = uTime;
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 crowdP = position;\n vec3 objectNormal = vec3(normal);\n crowdPose(crowdP, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = crowdP;');
    shader.fragmentShader = 'varying vec3 vCrowd;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vCrowd;');
  };
  material.customProgramCacheKey = () => `${baseKey()}|crowd`;

  const blob = new THREE.CircleGeometry(0.34, 12).rotateX(-Math.PI / 2).translate(0, 0.03, 0);
  const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  cache = { male: figure(false), female: figure(true), blob, material, blobMat };
  return cache;
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const C = new THREE.Color();

/** Tłum o stałej pojemności. Wygląd ustawia się raz (`dress`), położenie dowolnie często. */
export function createCrowd(capacity: number): Crowd {
  const a = assets();
  const group = new THREE.Group();
  group.name = 'crowd';
  const make = (src: THREE.BufferGeometry) => {
    const geo = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'aInfo']) geo.setAttribute(name, src.getAttribute(name));
    const attr = (name: string, size: number): THREE.InstancedBufferAttribute => {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      geo.setAttribute(name, at);
      return at;
    };
    const mesh = new THREE.InstancedMesh(geo, a.material, capacity);
    mesh.count = 0;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    group.add(mesh);
    return {
      mesh, geo,
      skin: attr('iSkin', 3), top: attr('iTop', 3), bot: attr('iBot', 3), hair: attr('iHair', 3), hat: attr('iHat', 3),
      style: attr('iStyle', 4), anim: attr('iAnim', 3),
    };
  };
  const bodies = [make(a.male), make(a.female)];
  const blobs = new THREE.InstancedMesh(a.blob, a.blobMat, capacity);
  blobs.matrixAutoUpdate = false;
  blobs.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  for (let i = 0; i < capacity; i++) blobs.setMatrixAt(i, ZERO);
  group.add(blobs);

  // odcinanie egzemplarzy przestawia je w buforze, więc trzeba pamiętać, kto gdzie siedzi
  const used = [0, 0];
  const owner = [new Int32Array(capacity), new Int32Array(capacity)];
  bodies.forEach((b, s) => cullInstances(b.mesh, {
    onSwap(p, q) {
      const o = owner[s];
      const i = o[p];
      const j = o[q];
      o[p] = j;
      o[q] = i;
      slot[i] = q;
      slot[j] = p;
    },
  }));

  const slot = new Int32Array(capacity).fill(-1);
  const sex = new Uint8Array(capacity);
  const modes = new Uint8Array(capacity);
  let dirty = false;

  const rgb = (at: THREE.InstancedBufferAttribute, i: number, hex: number): void => {
    C.setHex(hex);
    at.setXYZ(i, C.r, C.g, C.b);
  };

  const setMode = (i: number, mode: number, speed?: number): void => {
    const k = slot[i];
    if (k < 0) return;
    const b = bodies[sex[i]];
    modes[i] = mode;
    b.anim.setX(k, mode);
    if (speed !== undefined) b.anim.setZ(k, speed);
    instancesChanged(b.mesh, used[sex[i]]);
  };

  return {
    group,
    dress(i, look, mode, phase, speed) {
      if (slot[i] < 0) {
        sex[i] = look.female ? 1 : 0;
        slot[i] = used[sex[i]]++;
        owner[sex[i]][slot[i]] = i;
        bodies[sex[i]].mesh.setMatrixAt(slot[i], ZERO);
      }
      const b = bodies[sex[i]];
      const k = slot[i];
      rgb(b.skin, k, look.skin);
      rgb(b.top, k, look.top);
      rgb(b.bot, k, look.bottom);
      rgb(b.hair, k, look.hair);
      rgb(b.hat, k, look.hat);
      b.style.setXYZW(k, look.sleeves, look.legs, look.hasHat ? 1 : 0, look.barefoot ? 1 : 0);
      b.anim.setXYZ(k, mode, phase, speed ?? (mode === CROWD_WALK ? 4.6 : mode === CROWD_RUN ? 9 : 3));
      modes[i] = mode;
      instancesChanged(b.mesh, used[sex[i]]);
    },
    setMode,
    place(i, x, y, z, ry, scale = 1) {
      const k = slot[i];
      if (k < 0) return;
      M.compose(P.set(x, y, z), Q.setFromAxisAngle(UP, ry), S.setScalar(scale));
      const mesh = bodies[sex[i]].mesh;
      mesh.setMatrixAt(k, M);
      instancesChanged(mesh, used[sex[i]]);
      const mode = modes[i];
      blobs.setMatrixAt(i, mode === CROWD_SWIM || mode === CROWD_LIE || mode === CROWD_PADDLE ? ZERO : M);
      dirty = true;
    },
    hide(i) {
      const k = slot[i];
      if (k < 0) return;
      const mesh = bodies[sex[i]].mesh;
      mesh.setMatrixAt(k, ZERO);
      instancesChanged(mesh, used[sex[i]]);
      blobs.setMatrixAt(i, ZERO);
      dirty = true;
    },
    commit() {
      if (!dirty) return;
      dirty = false;
      blobs.instanceMatrix.needsUpdate = true;
    },
    tick(t) {
      uTime.value = t;
    },
    setBounds(x, y, z, r) {
      for (const b of bodies) b.mesh.boundingSphere!.set(P.set(x, y, z), r);
      blobs.boundingSphere!.set(P.set(x, y, z), r);
    },
    dispose() {
      // geometria bazowa i materiał są wspólne — zwalniamy tylko bufory instancji
      for (const b of bodies) {
        b.mesh.dispose();
        b.geo.dispose();
      }
      blobs.dispose();
      group.removeFromParent();
    },
  };
}
