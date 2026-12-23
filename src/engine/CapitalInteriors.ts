/**
 * Wnętrza stolicy (Historia III): Ratusz, kawiarnia „Mozaika”, redakcja „Kuriera”,
 * podsłuchownia i warsztat Bogdana.
 *
 * Kolizje są ręczne (`b.colliders`), a cała grupa ma `userData.live`, żeby silnik nie
 * zgadywał brył ze scalonych siatek. Pozycje NPC i tropów pochodzą z data/capitalStory.ts
 * i przy każdym układzie zostają przed meblami.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { InteriorDef } from '../types/game';
import {
  Builder,
  addChair,
  addDeskLamp,
  addHangingBulb,
  addTypewriter,
  box,
  buildExit,
  buildShell,
  canvasTexture,
  concreteTexture,
  cyl,
  dress,
  dressPainted,
  finishRoom,
  glowMaterial,
  makePalette,
  makeRng,
  meshAt,
  paintSign,
  planeMesh,
  plasterTexture,
  pointLight,
  signTexture,
  sphere,
  stoneFloorTexture,
  tileTexture,
  woodPlanksTexture,
  type InteriorSceneHandle,
  type Palette,
} from './InteriorBuilder';
import { buildDetailedPerson, createDefaultPersonMaterials, type DetailedPersonRig, type PersonMaterials, type PersonSpec } from './models/People';
import { buildDetailedVehicle, createDefaultVehicleMaterials } from './models/Vehicles';

export function buildCapitalInterior(def: InteriorDef): InteriorSceneHandle | null {
  switch (def.id as string) {
    case 'capital_ratusz':
      return seal(buildTownHallCapital(def));
    case 'capital_kawiarnia':
      return seal(buildCafe(def));
    case 'capital_redakcja':
      return seal(buildNewsroom(def));
    case 'capital_podsluchownia':
      return seal(buildListeningPost(def));
    case 'capital_warsztat':
      return seal(buildWorkshop(def));
    default:
      return null;
  }
}

/* ═══════════════════════════════ narzędzia ═══════════════════════════════ */

interface Room {
  b: Builder;
  pal: Palette;
  people: PersonMaterials;
  mats: Map<string, THREE.MeshStandardMaterial>;
}

function room(seed: number): Room {
  return { b: new Builder(seed), pal: makePalette(), people: createDefaultPersonMaterials(), mats: new Map() };
}

function seal(b: Builder): InteriorSceneHandle {
  const handle = finishRoom(b);
  // tylko własne bryły: rekwizyty zarobków (JobsWorld) dochodzą później i mają wejść w siatkę kolizji
  for (const child of handle.group.children) child.userData.live = true;
  // pokoje mają własne lampy; pełna latarnia z metra wypalała twarze i gładkie blaty
  handle.lantern = 0.45;
  return handle;
}

function mat(r: Room, color: number, roughness = 0.82, metalness = 0): THREE.MeshStandardMaterial {
  const key = `${color}:${roughness}:${metalness}`;
  let m = r.mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    r.mats.set(key, m);
  }
  return m;
}

/** Namalowana powierzchnia oświetlana jak reszta pokoju (bez świecenia w półmroku). */
function painted(tex: THREE.Texture, o: { roughness?: number; transparent?: boolean; glow?: number } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: o.roughness ?? 0.92, transparent: o.transparent ?? false });
  if (o.transparent) {
    m.depthWrite = false;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
  }
  if (o.glow) {
    m.emissive.set(0xffffff);
    m.emissiveMap = tex;
    m.emissiveIntensity = o.glow;
  }
  return m;
}

/** Bryła z zaokrąglonymi krawędziami; (x, y, z) to środek podstawy. */
function rbox(
  b: Builder,
  m: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  o: { r?: number; ry?: number; rx?: number; rz?: number; parent?: THREE.Object3D } = {},
): THREE.Mesh {
  const radius = Math.min(o.r ?? 0.03, Math.min(w, h, d) * 0.45);
  return meshAt(b, new RoundedBoxGeometry(w, h, d, 2, radius), m, x, y + h / 2, z, o);
}

/** Toczona bryła z profilu [promień, wysokość]. */
function lathe(b: Builder, m: THREE.Material, profile: Array<[number, number]>, x: number, y: number, z: number, seg = 18, parent?: THREE.Object3D): THREE.Mesh {
  const geo = new THREE.LatheGeometry(
    profile.map(([px, py]) => new THREE.Vector2(px, py)),
    seg,
  );
  return meshAt(b, geo, m, x, y, z, { parent });
}

function tube(b: Builder, m: THREE.Material, pts: Array<[number, number, number]>, r: number, parent?: THREE.Object3D): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return meshAt(b, new THREE.TubeGeometry(curve, Math.max(8, pts.length * 6), r, 8, false), m, 0, 0, 0, { parent });
}

function live(b: Builder, x = 0, y = 0, z = 0, ry = 0): THREE.Group {
  const g = new THREE.Group();
  g.userData.live = true;
  g.position.set(x, y, z);
  g.rotation.y = ry;
  b.add(g);
  return g;
}

function group(b: Builder, x: number, y: number, z: number, ry = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  b.add(g);
  return g;
}

/** Napis / obraz na ścianie z ramą; przód patrzy w +z obróconego o `ry`. */
function framed(r: Room, tex: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number, frame?: THREE.Material): void {
  const g = group(r.b, x, y, z, ry);
  const fm = frame ?? r.pal.woodDark;
  planeMesh(r.b, painted(tex), w, h, 0, 0, 0.032, { parent: g });
  for (const s of [-1, 1]) {
    box(r.b, fm, w + 0.1, 0.05, 0.05, 0, s * (h / 2 + 0.025) - 0.025, 0.025, { parent: g });
    box(r.b, fm, 0.05, h, 0.05, s * (w / 2 + 0.025), -h / 2, 0.025, { parent: g });
  }
  box(r.b, fm, w, h, 0.02, 0, -h / 2, 0.01, { parent: g });
}

function poster(title: string, sub: string, bg: string, fg: string, motif: 'face' | 'sun' | 'fist' | 'salt' | 'peak' | 'plan', seed = 1): THREE.CanvasTexture {
  return canvasTexture(384, 540, (ctx, w, h) => {
    const rnd = makeRng(seed);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.strokeStyle = fg;
    if (motif === 'face') {
      ctx.beginPath();
      ctx.ellipse(w / 2, 205, 72, 92, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w / 2, 400, 150, 105, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.fillRect(w / 2 - 46, 185, 30, 9);
      ctx.fillRect(w / 2 + 16, 185, 30, 9);
      ctx.fillRect(w / 2 - 30, 250, 60, 8);
    } else if (motif === 'sun') {
      ctx.beginPath();
      ctx.arc(w / 2, 250, 90, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 12;
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(w / 2 + Math.cos(a) * 112, 250 + Math.sin(a) * 112);
        ctx.lineTo(w / 2 + Math.cos(a) * 165, 250 + Math.sin(a) * 165);
        ctx.stroke();
      }
      for (let i = 0; i < 4; i++) ctx.fillRect(40, 272 + i * 34, w - 80, 14);
    } else if (motif === 'fist') {
      for (let i = 0; i < 4; i++) ctx.fillRect(112 + i * 42, 130, 34, 100);
      ctx.fillRect(112, 215, 162, 90);
      ctx.fillRect(140, 300, 105, 110);
    } else if (motif === 'salt') {
      for (let i = 0; i < 18; i++) {
        const x = 70 + rnd() * (w - 140);
        const y = 150 + rnd() * 220;
        const s = 10 + rnd() * 30;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4 + rnd() * 0.3);
        ctx.globalAlpha = 0.45 + rnd() * 0.5;
        ctx.fillRect(-s / 2, -s / 2, s, s);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    } else if (motif === 'peak') {
      ctx.beginPath();
      ctx.moveTo(20, 380);
      ctx.lineTo(140, 170);
      ctx.lineTo(210, 280);
      ctx.lineTo(260, 210);
      ctx.lineTo(w - 20, 380);
      ctx.fill();
    } else {
      ctx.lineWidth = 3;
      for (let i = 0; i < 9; i++) ctx.strokeRect(40 + rnd() * 220, 140 + rnd() * 200, 30 + rnd() * 80, 24 + rnd() * 60);
    }
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    let size = 70;
    ctx.font = `900 ${size}px "Arial Narrow", Arial, sans-serif`;
    while (ctx.measureText(title).width > w - 36 && size > 20) ctx.font = `900 ${(size -= 3)}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText(title, w / 2, 88);
    size = 38;
    ctx.font = `700 ${size}px Georgia, serif`;
    while (ctx.measureText(sub).width > w - 36 && size > 14) ctx.font = `700 ${(size -= 2)}px Georgia, serif`;
    ctx.fillText(sub, w / 2, h - 52);
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = `rgba(40,25,10,${rnd() * 0.09})`;
      ctx.fillRect(rnd() * w, rnd() * h, rnd() * 12, rnd() * 3);
    }
  });
}

/** Tarcza zegara bez wskazówek. */
function clockFace(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = '#e9e2cf';
    ctx.beginPath();
    ctx.arc(64, 64, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2a2620';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.lineWidth = i % 3 ? 3 : 6;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48);
      ctx.lineTo(64 + Math.cos(a) * 57, 64 + Math.sin(a) * 57);
      ctx.stroke();
    }
  });
}

function addClock(r: Room, face: THREE.Material, x: number, y: number, z: number, ry: number, radius: number, hour: number, minute: number, ticking = true): void {
  const { b, pal } = r;
  const g = group(b, x, y, z, ry);
  cyl(b, pal.ironDark, radius * 1.12, radius * 1.12, 0.07, 0, -0.035, 0.035, { seg: 24, rx: Math.PI / 2, parent: g });
  meshAt(b, new THREE.CircleGeometry(radius, 24), face, 0, 0, 0.073, { parent: g });
  const hands = live(b, x, y, z, ry);
  const hourPivot = new THREE.Group();
  hourPivot.position.z = 0.08;
  hourPivot.rotation.z = -((hour % 12) / 12 + minute / 720) * Math.PI * 2;
  const minutePivot = new THREE.Group();
  minutePivot.position.z = 0.086;
  minutePivot.rotation.z = -(minute / 60) * Math.PI * 2;
  hands.add(hourPivot, minutePivot);
  box(b, pal.black, radius * 0.09, radius * 0.55, 0.004, 0, -radius * 0.06, 0, { parent: hourPivot });
  box(b, pal.black, radius * 0.06, radius * 0.82, 0.004, 0, -radius * 0.08, 0, { parent: minutePivot });
  if (ticking) {
    const start = minutePivot.rotation.z;
    b.updaters.push((t) => {
      minutePivot.rotation.z = start - Math.floor(t + radius * 40 + minute) * (Math.PI / 1800);
    });
  }
}

let steamTexture: THREE.CanvasTexture | null = null;

/** Para znad kubka: trzy miękkie obłoczki unoszące się na zmianę. */
function addSteam(b: Builder, x: number, y: number, z: number, size = 0.09): void {
  steamTexture ??= canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,250,240,0.75)');
    g.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
  const g = live(b, x, y, z);
  const puffs: THREE.Sprite[] = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTexture, transparent: true, depthWrite: false, opacity: 0.3 }));
    g.add(s);
    puffs.push(s);
  }
  const phase = x * 3.1 + z * 1.7;
  b.updaters.push((t) => {
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.35 + phase + i / 3) % 1;
      const u = k < 0 ? k + 1 : k;
      const p = puffs[i];
      p.position.set(Math.sin(u * 6 + i * 2 + phase) * 0.025, u * size * 4, Math.cos(u * 5 + i) * 0.015);
      p.scale.setScalar(size * (0.55 + u));
      p.material.opacity = 0.34 * Math.sin(u * Math.PI);
    }
  });
}

/** Kurz w smudze światła. */
function addDust(b: Builder, x: number, y: number, z: number, sx: number, sy: number, sz: number, count = 70): void {
  const rnd = makeRng(Math.floor(x * 31 + z * 17 + 997));
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * sx;
    pos[i * 3 + 1] = (rnd() - 0.5) * sy;
    pos[i * 3 + 2] = (rnd() - 0.5) * sz;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const g = live(b, x, y, z);
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe4b0, size: 0.014, transparent: true, opacity: 0.55, depthWrite: false }));
  g.add(pts);
  b.updaters.push((t) => {
    g.rotation.y = Math.sin(t * 0.07) * 0.12;
    g.position.y = y + Math.sin(t * 0.23) * 0.08;
    g.position.x = x + Math.sin(t * 0.11) * 0.1;
  });
}

type Pose = 'read' | 'drink' | 'type' | 'talk' | 'work' | 'stand';

/** Człowiek w tle. `y` to przesunięcie korzenia; siedzący mają biodra na 0,52 m. */
function person(r: Room, key: string, spec: PersonSpec, x: number, z: number, ry: number, pose: Pose, seated: boolean): DetailedPersonRig {
  const rig = buildDetailedPerson(key, spec, r.people);
  rig.root.position.set(x, seated ? -0.33 : 0, z);
  rig.root.rotation.y = ry;
  rig.root.userData.live = true;
  r.b.add(rig.root);
  if (seated) {
    rig.legL.rotation.x = rig.legR.rotation.x = -1.5;
    rig.kneeL.rotation.x = rig.kneeR.rotation.x = 1.52;
    rig.legL.rotation.z = 0.07;
    rig.legR.rotation.z = -0.07;
  }
  const phase = x * 2.3 + z * 1.1;
  const rest = (): void => {
    rig.armL.rotation.x = rig.armR.rotation.x = seated ? -0.42 : 0;
    rig.elbowL.rotation.x = rig.elbowR.rotation.x = seated ? -0.95 : -0.1;
  };
  rest();
  r.b.updaters.push((t) => {
    const u = t + phase;
    rig.torso.rotation.x = Math.sin(u * 1.4) * 0.008 + (pose === 'type' || pose === 'work' ? 0.1 : 0.02);
    rig.head.rotation.y = Math.sin(u * 0.43) * 0.22;
    rig.head.rotation.x = pose === 'read' || pose === 'type' || pose === 'work' ? 0.2 : 0;
    if (pose === 'drink') {
      const k = Math.max(0, Math.sin(u * 0.5)) ** 6;
      rig.armR.rotation.x = -0.45 - k * 0.55;
      rig.elbowR.rotation.x = -0.9 - k * 1.15;
    } else if (pose === 'type') {
      rig.elbowL.rotation.x = -1.05 + Math.sin(u * 13) * 0.07;
      rig.elbowR.rotation.x = -1.05 + Math.sin(u * 11 + 2) * 0.07;
    } else if (pose === 'talk') {
      rig.armR.rotation.x = (seated ? -0.55 : -0.25) + Math.sin(u * 1.9) * 0.14;
      rig.elbowR.rotation.x = -1.0 + Math.sin(u * 2.6) * 0.28;
      rig.head.rotation.x = Math.sin(u * 2.1) * 0.05;
    } else if (pose === 'work') {
      rig.armR.rotation.x = -0.75 + Math.sin(u * 2.4) * 0.18;
      rig.armL.rotation.x = -0.7;
      rig.elbowR.rotation.x = -0.7 + Math.sin(u * 2.4 + 1) * 0.3;
      rig.elbowL.rotation.x = -0.7;
    }
  });
  return rig;
}

/** Wykwit soli na ścianie: biała, ziarnista plama. */
function saltBloom(b: Builder, x: number, y: number, z: number, ry: number, w: number, h: number, seed: number): void {
  const tex = canvasTexture(256, 256, (ctx) => {
    const rnd = makeRng(seed);
    for (let i = 0; i < 900; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.pow(rnd(), 0.75) * 118;
      const s = (1 - d / 125) * (2 + rnd() * 9);
      ctx.fillStyle = `rgba(${225 + rnd() * 25},${222 + rnd() * 25},${210 + rnd() * 25},${0.25 + rnd() * 0.55 * (1 - d / 140)})`;
      ctx.beginPath();
      ctx.arc(128 + Math.cos(a) * d * 0.95, 150 + Math.sin(a) * d * 0.72, s * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  planeMesh(b, painted(tex, { transparent: true }), w, h, x, y, z, { ry });
}

function saltShaker(r: Room, x: number, y: number, z: number): void {
  const { b, pal } = r;
  lathe(b, mat(r, 0xcfdcd9, 0.35), [[0, 0], [0.032, 0], [0.034, 0.05], [0.025, 0.085], [0, 0.085]], x, y, z, 10);
  cyl(b, pal.steelLight, 0.022, 0.026, 0.022, x, y + 0.085, z, { seg: 10 });
  sphere(b, pal.salt, 0.03, x + 0.07, y + 0.004, z + 0.02, 1.4, 0.2, 1, { seg: 8 });
}

/** Bochen chleba z solniczką na lnianej serwecie. */
function breadAndSalt(r: Room, x: number, y: number, z: number): void {
  const { b, pal } = r;
  rbox(b, pal.enamelWhite, 0.46, 0.012, 0.34, x, y, z, { r: 0.006, ry: 0.2 });
  const crust = mat(r, 0x8b5526, 0.8);
  sphere(b, crust, 0.13, x, y + 0.062, z, 1.25, 0.55, 0.95);
  for (let i = -1; i <= 1; i++) box(b, mat(r, 0xc99a5c, 0.9), 0.018, 0.008, 0.13, x + i * 0.07, y + 0.128 - Math.abs(i) * 0.012, z, { ry: 0.45, rz: -i * 0.35 });
  cyl(b, pal.ceramic, 0.04, 0.028, 0.03, x + 0.14, y + 0.012, z + 0.12, { seg: 12 });
  sphere(b, pal.salt, 0.032, x + 0.14, y + 0.042, z + 0.12, 1, 0.5, 1, { seg: 8 });
}

function mug(r: Room, x: number, y: number, z: number, color: number, steam = true): void {
  const { b } = r;
  const m = mat(r, color, 0.45);
  lathe(b, m, [[0, 0], [0.04, 0], [0.044, 0.1], [0.037, 0.1], [0.035, 0.015], [0, 0.015]], x, y, z, 12);
  meshAt(b, new THREE.TorusGeometry(0.026, 0.007, 6, 12), m, x + 0.05, y + 0.055, z);
  cyl(b, mat(r, 0x3a2012, 0.4), 0.036, 0.036, 0.005, x, y + 0.078, z, { seg: 12 });
  if (steam) addSteam(b, x, y + 0.12, z, 0.07);
}

/** Szklanka herbaty w metalowym koszyczku. */
function teaGlass(r: Room, x: number, y: number, z: number): void {
  const { b, pal } = r;
  cyl(b, pal.ceramic, 0.07, 0.055, 0.012, x, y, z, { seg: 16 });
  cyl(b, mat(r, 0xa4501a, 0.25), 0.033, 0.03, 0.09, x, y + 0.014, z, { seg: 14 });
  cyl(b, pal.glass, 0.037, 0.034, 0.125, x, y + 0.012, z, { seg: 14, open: true });
  cyl(b, pal.steel, 0.04, 0.04, 0.035, x, y + 0.012, z, { seg: 14, open: true });
  meshAt(b, new THREE.TorusGeometry(0.028, 0.006, 6, 12), pal.steel, x + 0.062, y + 0.06, z);
  cyl(b, pal.steelLight, 0.004, 0.004, 0.14, x - 0.012, y + 0.04, z, { seg: 6, rz: -0.25 });
  addSteam(b, x, y + 0.15, z, 0.065);
}

function radioSet(r: Room, x: number, y: number, z: number, ry: number): void {
  const { b, pal } = r;
  const g = group(b, x, y, z, ry);
  rbox(b, pal.woodMid, 0.52, 0.3, 0.2, 0, 0.02, 0, { r: 0.05, parent: g });
  box(b, pal.fabric, 0.22, 0.2, 0.012, -0.12, 0.07, 0.103, { parent: g });
  for (let i = 0; i < 6; i++) box(b, pal.woodDark, 0.012, 0.2, 0.014, -0.21 + i * 0.036, 0.07, 0.106, { parent: g });
  box(b, glowMaterial(0xd9a94e), 0.18, 0.055, 0.012, 0.13, 0.18, 0.103, { parent: g });
  box(b, pal.velvetRed, 0.006, 0.05, 0.004, 0.1, 0.182, 0.111, { parent: g });
  for (const s of [0.08, 0.19]) cyl(b, pal.enamelWhite, 0.028, 0.028, 0.035, s, 0.08, 0.1, { seg: 12, rx: Math.PI / 2, parent: g });
  cyl(b, pal.steelLight, 0.005, 0.005, 0.4, 0.2, 0.3, -0.05, { seg: 6, rz: -0.5, parent: g });
}

/** Kołnierz światła nad stołem: lampa bez własnego źródła (oszczędza światła). */
function pendant(r: Room, x: number, z: number, ceil: number, y: number, color: number): void {
  const { b, pal } = r;
  cyl(b, pal.ironDark, 0.008, 0.008, ceil - y - 0.16, x, y + 0.16, z, { seg: 6 });
  lathe(b, mat(r, color, 0.55, 0.15), [[0.24, 0], [0.2, 0.09], [0.08, 0.15], [0.035, 0.17], [0, 0.17]], x, y, z, 20);
  lathe(b, glowMaterialOnce(0xffdfa6) as unknown as THREE.Material, [[0, 0], [0.09, 0.012], [0.19, 0.02]], x, y + 0.012, z, 16);
}

const glowCache = new Map<number, THREE.MeshBasicMaterial>();
function glowMaterialOnce(color: number): THREE.MeshBasicMaterial {
  let m = glowCache.get(color);
  if (!m) {
    m = glowMaterial(color);
    m.side = THREE.DoubleSide;
    glowCache.set(color, m);
  }
  return m;
}

/** Ludzie i kartki: instancje zmiętych kulek papieru. */
function paperBalls(r: Room, spots: Array<[number, number]>): void {
  const geo = new THREE.IcosahedronGeometry(0.06, 0);
  const inst = new THREE.InstancedMesh(geo, r.pal.paper, spots.length);
  const o = new THREE.Object3D();
  spots.forEach(([x, z], i) => {
    o.position.set(x, 0.04, z);
    o.rotation.set(i * 1.3, i * 2.1, i);
    o.scale.set(1, 0.8 + (i % 3) * 0.15, 1.1);
    o.updateMatrix();
    inst.setMatrixAt(i, o.matrix);
  });
  r.b.add(inst);
}

/* ═══════════════════════════════ RATUSZ ═══════════════════════════════ */

/** Wieczorne miasto za tarasem: dwie warstwy dachów z zapalonymi oknami. */
function cityBackdrop(layer: 0 | 1): THREE.CanvasTexture {
  return canvasTexture(1024, 768, (ctx, w, h) => {
    const rnd = makeRng(layer ? 911 : 517);
    if (layer === 0) {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#1c2648');
      sky.addColorStop(0.45, '#57486a');
      sky.addColorStop(0.66, '#c4704e');
      sky.addColorStop(0.75, '#e2a060');
      sky.addColorStop(1, '#3a2c34');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(240,236,220,${0.2 + rnd() * 0.5})`;
        ctx.fillRect(rnd() * w, rnd() * h * 0.35, 2, 2);
      }
    }
    const base = layer ? 640 : 560;
    let x = -20;
    while (x < w) {
      const bw = 50 + rnd() * 110;
      const bh = (layer ? 60 : 90) + rnd() * (layer ? 110 : 190);
      ctx.fillStyle = layer ? '#1d1a22' : '#342c3e';
      ctx.fillRect(x, base - bh, bw, h);
      if (rnd() > 0.55) {
        ctx.beginPath();
        ctx.moveTo(x - 4, base - bh);
        ctx.lineTo(x + bw / 2, base - bh - 34);
        ctx.lineTo(x + bw + 4, base - bh);
        ctx.fill();
      } else ctx.fillRect(x + bw * 0.6, base - bh - 18, 9, 18);
      for (let wy = base - bh + 12; wy < h - 20; wy += 22) {
        for (let wx = x + 8; wx < x + bw - 10; wx += 17) {
          if (rnd() > 0.72) {
            ctx.fillStyle = rnd() > 0.2 ? '#e8b25a' : '#9db8c4';
            ctx.fillRect(wx, wy, 7, 10);
          }
        }
      }
      x += bw + (layer ? 6 : 2);
    }
    if (layer === 0) {
      // wieża łączności z czerwonymi lampami
      ctx.strokeStyle = '#241f2c';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(760, 560);
      ctx.lineTo(778, 150);
      ctx.lineTo(796, 560);
      ctx.stroke();
      ctx.fillStyle = '#ff5a3c';
      for (const y of [150, 290, 430]) ctx.fillRect(774, y, 9, 9);
    }
  });
}

function crestTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 300, (ctx) => {
    ctx.clearRect(0, 0, 256, 300);
    ctx.fillStyle = '#7d231c';
    ctx.strokeStyle = '#d0ab55';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(18, 14);
    ctx.lineTo(238, 14);
    ctx.lineTo(238, 170);
    ctx.quadraticCurveTo(220, 262, 128, 290);
    ctx.quadraticCurveTo(36, 262, 18, 170);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e9e4d2';
    for (const [x, y, s] of [[128, 92, 52], [88, 128, 34], [170, 132, 30]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.restore();
    }
    ctx.strokeStyle = '#9ec3cf';
    ctx.lineWidth = 12;
    for (const y of [196, 228]) {
      ctx.beginPath();
      ctx.moveTo(48, y);
      ctx.bezierCurveTo(90, y - 26, 130, y + 26, 208, y - 4);
      ctx.stroke();
    }
  });
}

function buildTownHallCapital(def: InteriorDef): Builder {
  const r = room(8701);
  const { b, pal } = r;
  const floorTex = stoneFloorTexture(b.rnd, ['#8f8674', '#a29884', '#7d7566', '#968b76'], 8, 8, 2, 1.6);
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 }), 'stone', 2);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(b.rnd, '#b3a283', 4, 1, 384, 384, false), roughness: 0.95 }), 'plaster');
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat: pal.plaster,
    wainscotMat: pal.woodDark,
    wainscotH: 1.25,
    beam: { mat: pal.woodDark, along: 'x', spacing: 3.6, w: 0.26, h: 0.2 },
  });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark, intensity: 14 });

  const stoneLight = mat(r, 0xaaa08a, 0.85);
  const stoneTrim = mat(r, 0x756c5c, 0.85);
  const runner = mat(r, 0x6e1d19, 0.96);
  const gold = mat(r, 0xa8843a, 0.55, 0.5);

  // chodnik od drzwi do progu gabinetu i dywan w gabinecie
  box(b, runner, 2.0, 0.012, 9.6, 0, 0, 2.6);
  for (const s of [-1, 1]) box(b, gold, 0.06, 0.014, 9.6, s * 0.86, 0, 2.6);
  box(b, mat(r, 0x34423a, 0.97), 6.2, 0.012, 3.8, 0, 0, -4.9);
  for (const s of [-1, 1]) {
    box(b, gold, 6.0, 0.014, 0.06, 0, 0, -4.9 + s * 1.7);
    box(b, gold, 0.06, 0.014, 3.4, s * 2.9, 0, -4.9);
  }

  /* ── schody wzdłuż zachodniej ściany ── */
  const stairW = 1.9;
  const stairX = -hw + stairW / 2;
  const steps = 13;
  const rise = 0.19;
  const run = 0.34;
  const z0 = 6.0;
  for (let i = 0; i < steps; i++) {
    const z = z0 - i * run - run / 2;
    box(b, stoneTrim, stairW, rise * (i + 1) - 0.05, run, stairX, 0, z);
    rbox(b, stoneLight, stairW + 0.05, 0.05, run + 0.05, stairX, rise * (i + 1) - 0.05, z + 0.02, { r: 0.015 });
    box(b, runner, 0.95, 0.008, run + 0.052, stairX - 0.1, rise * (i + 1) + 0.001, z + 0.021);
    lathe(b, pal.ironDark, [[0, 0], [0.035, 0], [0.016, 0.1], [0.028, 0.45], [0.014, 0.82], [0.02, 0.9], [0, 0.9]], -hw + stairW - 0.08, rise * (i + 1), z, 8);
  }
  const top = rise * steps;
  const landZ0 = z0 - steps * run;
  box(b, stoneTrim, stairW, top - 0.05, 1.5, stairX, 0, landZ0 - 0.75);
  rbox(b, stoneLight, stairW + 0.05, 0.05, 1.55, stairX, top - 0.05, landZ0 - 0.75, { r: 0.015 });
  const railX = -hw + stairW - 0.08;
  tube(b, pal.woodDark, [[railX, rise + 0.92, z0 - run / 2], [railX, top + 0.92, landZ0 + run / 2], [railX, top + 0.92, landZ0 - 1.45]], 0.04);
  for (let i = 0; i < 3; i++) lathe(b, pal.ironDark, [[0, 0], [0.03, 0], [0.018, 0.9], [0, 0.9]], railX, top, landZ0 - 0.4 - i * 0.5, 8);
  lathe(b, stoneLight, [[0, 0], [0.16, 0], [0.12, 0.08], [0.1, 1.0], [0.15, 1.08], [0.1, 1.2], [0, 1.24]], -hw + stairW - 0.06, 0, z0 + 0.14, 14);
  // drzwi na piętro
  rbox(b, pal.woodMid, 0.08, 1.9, 1.0, -hw + 0.04, top, landZ0 - 0.75, { r: 0.02 });
  sphere(b, gold, 0.035, -hw + 0.11, top + 0.95, landZ0 - 0.42);
  paintSign(b, signTexture(['II PIĘTRO', 'SALA ŚLUBÓW'], { w: 320, h: 120, bg: '#2c261d', color: '#e8cd8c', border: '#a8843a' }), 0.9, 0.34, -hw + 0.02, top + 2.2, landZ0 - 0.75, Math.PI / 2);
  b.collider(-hw, -hw + stairW + 0.1, landZ0 - 1.55, z0 + 0.3);

  /* ── próg gabinetu: pilastry, belka, niskie ścianki ── */
  const pilaster = (x: number, z: number): void => {
    rbox(b, stoneTrim, 0.5, 0.16, 0.5, x, 0, z);
    lathe(b, stoneLight, [[0.19, 0], [0.17, 0.2], [0.155, H - 0.9], [0.2, H - 0.62], [0.24, H - 0.56]], x, 0.14, z, 16);
    rbox(b, stoneTrim, 0.52, 0.18, 0.52, x, H - 0.4, z);
    b.colliderAt(x, z, 0.46, 0.46);
  };
  pilaster(-4.4, -3.0);
  pilaster(-2.1, -3.0);
  pilaster(2.1, -3.0);
  pilaster(4.4, -3.0);
  box(b, pal.woodDark, 9.3, 0.3, 0.3, 0, H - 0.5, -3.0);
  paintSign(b, signTexture(['GABINET BURMISTRZA'], { w: 768, h: 100, bg: '#22201a', color: '#e8cd8c', border: '#a8843a' }), 2.9, 0.38, 0, H - 0.72, -2.84, 0);
  for (const s of [-1, 1]) {
    // balustrada z boazerii przy wejściu i po bokach
    rbox(b, pal.wood, 1.85, 0.95, 0.12, s * 3.25, 0, -3.0);
    rbox(b, pal.woodDark, 1.9, 0.07, 0.18, s * 3.25, 0.95, -3.0);
    b.colliderAt(s * 3.25, -3.0, 2.3, 0.2);
    rbox(b, pal.wood, 0.12, 0.95, 4.4, s * 4.4, 0, -5.55);
    rbox(b, pal.woodDark, 0.18, 0.07, 4.45, s * 4.4, 0.95, -5.55);
    b.colliderAt(s * 4.4, -5.55, 0.2, 4.45);
  }

  /* ── gabinet ── */
  const deskZ = -6.1;
  rbox(b, pal.woodDark, 2.5, 0.08, 1.05, 0, 0.76, deskZ, { r: 0.025 });
  for (const s of [-0.85, 0.85]) rbox(b, pal.wood, 0.6, 0.76, 0.9, s, 0, deskZ, { r: 0.025 });
  box(b, pal.woodDark, 1.1, 0.5, 0.04, 0, 0.22, deskZ + 0.4);
  box(b, mat(r, 0x2f4a37, 0.95), 0.9, 0.008, 0.6, 0, 0.84, deskZ + 0.05);
  box(b, pal.paper, 0.3, 0.012, 0.4, -0.12, 0.848, deskZ + 0.08, { ry: 0.12 });
  addDeskLamp(b, pal, -0.95, 0.84, deskZ - 0.1, 0.6, 6);
  // telefon
  rbox(b, pal.black, 0.24, 0.09, 0.2, 0.8, 0.84, deskZ - 0.05, { r: 0.035 });
  tube(b, pal.black, [[0.68, 0.95, deskZ - 0.05], [0.8, 0.99, deskZ - 0.05], [0.92, 0.95, deskZ - 0.05]], 0.025);
  // mandarynki — burmistrz obiera, kiedy się boi
  lathe(b, pal.ceramic, [[0, 0], [0.09, 0], [0.15, 0.06], [0.14, 0.065], [0, 0.02]], 0.38, 0.84, deskZ + 0.24, 16);
  for (let i = 0; i < 4; i++) sphere(b, mat(r, 0xd4761e, 0.65), 0.045, 0.38 + Math.cos(i * 1.7) * 0.06, 0.9 + (i === 3 ? 0.05 : 0), deskZ + 0.24 + Math.sin(i * 1.7) * 0.05, 1, 0.85, 1);
  mug(r, -0.45, 0.84, deskZ + 0.28, 0x3f6a5a);
  addChair(b, pal, 0, deskZ - 0.85, Math.PI, pal.velvetDark);
  b.colliderAt(0, deskZ, 2.55, 1.1);
  b.colliderAt(0, deskZ - 0.85, 0.6, 0.55);
  framed(r, crestTexture(), 0.9, 1.05, 0, 3.05, -hd, 0, gold);
  const townPlan = canvasTexture(512, 360, (ctx, w, h) => {
    ctx.fillStyle = '#d8ccab';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6a8a96';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(0, 250);
    ctx.bezierCurveTo(160, 180, 300, 330, w, 210);
    ctx.stroke();
    ctx.strokeStyle = '#8a6a48';
    ctx.lineWidth = 2;
    const rnd = makeRng(12);
    for (let i = 0; i < 90; i++) ctx.strokeRect(20 + rnd() * 460, 40 + rnd() * 290, 8 + rnd() * 30, 6 + rnd() * 22);
    ctx.fillStyle = '#7d231c';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('SOLNOGRÓD · PLAN 1:5000', 90, 30);
  });
  framed(r, townPlan, 1.7, 1.2, -2.6, 2.4, -hd, 0);
  framed(r, poster('OSIEDLE SŁONECZNE', 'każdej kuchni godzina słońca', '#cdbb8e', '#8a5a1c', 'plan', 8), 0.85, 1.2, 2.6, 2.4, -hd, 0);
  // flaga obok biurka
  cyl(b, gold, 0.02, 0.02, 2.4, 1.85, 0, -7.45, { seg: 8 });
  cyl(b, pal.ironDark, 0.2, 0.24, 0.08, 1.85, 0, -7.45, { seg: 14 });
  box(b, pal.enamelWhite, 0.55, 0.36, 0.03, 1.56, 1.95, -7.45);
  box(b, pal.velvetRed, 0.55, 0.36, 0.031, 1.56, 1.59, -7.45);
  // stolik z popielniczką (pluskwa) i chlebem z solą
  cyl(b, pal.woodDark, 0.42, 0.42, 0.05, -2.5, 0.68, -5.35, { seg: 22 });
  lathe(b, pal.woodDark, [[0.26, 0], [0.07, 0.06], [0.05, 0.6], [0.12, 0.68]], -2.5, 0, -5.35, 12);
  lathe(b, mat(r, 0x6e8a86, 0.4), [[0, 0], [0.09, 0], [0.11, 0.035], [0.09, 0.035], [0.075, 0.012], [0, 0.012]], -2.37, 0.73, -5.2, 16);
  breadAndSalt(r, -2.62, 0.73, -5.45);
  b.colliderAt(-2.5, -5.35, 0.8, 0.8);
  // regały z segregatorami po bokach
  for (const s of [-1, 1]) {
    const x = s * 3.75;
    rbox(b, pal.woodDark, 1.1, 2.3, 0.4, x, 0, -7.72, { r: 0.015 });
    for (let row = 0; row < 4; row++) {
      box(b, pal.woodMid, 1.02, 0.03, 0.06, x, 0.3 + row * 0.5, -7.5);
      for (let i = 0; i < 9; i++) {
        const hh = 0.3 + ((i * 7 + row) % 4) * 0.025;
        box(b, mat(r, [0x6b3a2a, 0x2f4a54, 0x8a7a4a, 0x3c4a2e][(i + row) % 4], 0.85), 0.085, hh, 0.05, x - 0.44 + i * 0.11, 0.33 + row * 0.5, -7.505);
      }
    }
    b.colliderAt(x, -7.72, 1.15, 0.45);
  }

  /* ── łazienka z trzema odkręconymi kranami (północny zachód) ── */
  const tiles = painted(tileTexture(b.rnd, 8, 8, ['#c9d3cb', '#bfcbc3', '#d3dbd2'], '#7c857e', 2.6, 1.4), { roughness: 0.7 });
  planeMesh(b, tiles, 3.6, 2.2, -8.1, 1.1, -hd + 0.085);
  planeMesh(b, tiles, 3.0, 2.2, -hw + 0.085, 1.1, -6.4, { ry: Math.PI / 2 });
  planeMesh(b, painted(tileTexture(b.rnd, 8, 8, ['#8b948e', '#d6d9d0'], '#5e625c', 2, 1.6), { roughness: 0.75 }), 3.6, 2.8, -8.15, 0.009, -6.55, { rx: -Math.PI / 2 });
  const tubX = -8.25;
  const tubZ = -7.3;
  rbox(b, pal.enamelWhite, 2.1, 0.48, 0.95, tubX, 0.12, tubZ, { r: 0.22 });
  rbox(b, mat(r, 0x6f9aa0, 0.3), 1.8, 0.02, 0.68, tubX, 0.595, tubZ, { r: 0.008 });
  for (const sx of [-0.85, 0.85]) for (const sz of [-0.3, 0.3]) sphere(b, gold, 0.075, tubX + sx, 0.075, tubZ + sz);
  const water = new THREE.MeshBasicMaterial({ color: 0xbfe0e6, transparent: true, opacity: 0.45, depthWrite: false });
  const streams: THREE.Mesh[] = [];
  const streamRoot = live(b);
  for (let i = 0; i < 3; i++) {
    const x = tubX - 0.65 + i * 0.65;
    tube(b, pal.chrome, [[x, 1.0, -hd + 0.06], [x, 1.02, -7.62], [x, 0.93, -7.5]], 0.028);
    cyl(b, pal.chrome, 0.05, 0.05, 0.03, x, 1.06, -7.78, { seg: 8 });
    streams.push(meshAt(b, b.cylGeo(0.014, 0.022, 0.32, 8, true), water, x, 0.76, -7.5, { parent: streamRoot }));
  }
  b.updaters.push((t) => {
    for (let i = 0; i < streams.length; i++) streams[i].scale.set(1 + Math.sin(t * 17 + i * 2) * 0.16, 1, 1 + Math.cos(t * 21 + i) * 0.16);
  });
  addSteam(b, tubX - 0.3, 0.68, tubZ, 0.2);
  addSteam(b, tubX + 0.5, 0.68, tubZ, 0.16);
  rbox(b, gold, 1.2, 0.9, 0.04, -8.25, 1.35, -hd + 0.11, { r: 0.015 });
  box(b, mat(r, 0xa7b9ba, 0.6), 1.08, 0.78, 0.02, -8.25, 1.41, -hd + 0.135);
  lathe(b, pal.woodMid, [[0, 0.4], [0.2, 0.4], [0.2, 0.46], [0, 0.46]], -6.9, 0, -6.1, 14);
  for (let i = 0; i < 3; i++) cyl(b, pal.woodDark, 0.025, 0.02, 0.42, -6.9 + Math.cos(i * 2.1) * 0.13, 0, -6.1 + Math.sin(i * 2.1) * 0.13, { seg: 6 });
  b.colliderAt(tubX, tubZ, 2.15, 1.05);
  b.colliderAt(-6.9, -6.1, 0.42, 0.42);
  saltBloom(b, -hw + 0.01, 2.6, -6.3, Math.PI / 2, 2.4, 1.6, 51);

  /* ── taras z widokiem na wieczorne miasto (północny wschód) ── */
  const view = new THREE.MeshBasicMaterial({ map: cityBackdrop(0) });
  view.toneMapped = false;
  view.color.setScalar(0.82);
  planeMesh(b, view, 5.45, H - 0.2, 7.27, (H - 0.2) / 2, -hd + 0.09);
  const near = new THREE.MeshBasicMaterial({ map: cityBackdrop(1), transparent: true, depthWrite: false });
  near.toneMapped = false;
  planeMesh(b, near, 5.45, 3.6, 7.27, 1.62, -hd + 0.13);
  planeMesh(b, painted(stoneFloorTexture(b.rnd, ['#7b6a5c', '#8a7868', '#6c5d52'], 6, 6, 2, 1), { roughness: 0.9 }), 5.4, 2.6, 7.25, 0.01, -6.65, { rx: -Math.PI / 2 });
  const railZ = -7.15;
  rbox(b, stoneTrim, 5.35, 0.14, 0.26, 7.27, 0, railZ);
  rbox(b, stoneLight, 5.35, 0.12, 0.3, 7.27, 0.86, railZ);
  for (let i = 0; i < 15; i++) {
    lathe(b, stoneLight, [[0.09, 0], [0.05, 0.1], [0.095, 0.26], [0.04, 0.5], [0.035, 0.66], [0.075, 0.72]], 4.82 + i * 0.35, 0.14, railZ, 10);
  }
  b.collider(4.5, hw, -hd, railZ + 0.2);
  // framugi przeszklonych drzwi (bez szyb: latarnia gracza nie ma się od czego odbić)
  for (const x of [4.62, 9.9]) {
    rbox(b, pal.woodDark, 0.16, 3.2, 0.14, x, 0, -5.35, { r: 0.02 });
    b.colliderAt(x, -5.35, 0.2, 0.18);
  }
  rbox(b, pal.woodDark, 5.45, 0.22, 0.18, 7.27, 3.2, -5.35, { r: 0.02 });
  box(b, pal.plaster, 5.4, H - 3.42, 0.1, 7.27, 3.42, -5.35);
  paintSign(b, signTexture(['TARAS'], { w: 256, h: 80, bg: '#22201a', color: '#e8cd8c', border: '#a8843a' }), 0.8, 0.25, 7.25, 3.6, -5.29, 0);
  for (const x of [5.15, 9.35]) {
    lathe(b, mat(r, 0x8a4a30, 0.85), [[0, 0], [0.17, 0], [0.24, 0.42], [0.2, 0.42], [0, 0.38]], x, 0, -6.7, 14);
    for (let i = 0; i < 9; i++) sphere(b, mat(r, i % 2 ? 0x3c5a30 : 0x4a6a38, 0.9), 0.16, x + Math.cos(i * 2.4) * 0.14, 0.62 + i * 0.07, -6.7 + Math.sin(i * 2.4) * 0.14, 1, 0.8, 1, { seg: 8 });
    b.colliderAt(x, -6.7, 0.5, 0.5);
  }

  /* ── dwa sztaby przy wschodniej ścianie ── */
  const hq = (z: number, cloth: number, name: string, slogan: string, bg: string, fg: string, motif: 'sun' | 'fist', seed: number): void => {
    const x = 8.0;
    rbox(b, pal.woodMid, 1.05, 0.07, 2.2, x, 0.74, z, { r: 0.02 });
    const skirt = mat(r, cloth, 0.95);
    box(b, skirt, 0.04, 0.6, 2.24, x - 0.53, 0.16, z);
    box(b, skirt, 1.02, 0.6, 0.04, x, 0.16, z - 1.1);
    box(b, skirt, 1.02, 0.6, 0.04, x, 0.16, z + 1.1);
    for (const s of [-0.95, 0.95]) box(b, pal.woodDark, 0.09, 0.74, 0.09, x + 0.42, 0, z + s);
    paintSign(b, signTexture([name], { w: 512, h: 128, bg, color: fg, border: fg, font: '"Arial Narrow", Arial, sans-serif' }), 1.6, 0.4, x - 0.56, 0.48, z, -Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 3 + (i % 3) * 2; k++) box(b, k % 2 ? pal.paperOld : pal.paper, 0.2, 0.012, 0.28, x - 0.2 + (i % 2) * 0.35, 0.81 + k * 0.013, z - 0.75 + i * 0.45, { ry: (k % 3) * 0.08 - 0.08 });
    }
    rbox(b, pal.black, 0.2, 0.09, 0.22, x + 0.22, 0.81, z + 0.8, { r: 0.035 });
    mug(r, x - 0.28, 0.81, z + 0.95, cloth);
    // transparent i plakaty na ścianie
    const banner = signTexture([{ text: name, size: 96 }, { text: slogan, size: 44 }], { w: 1024, h: 220, bg, color: fg, border: fg, font: '"Arial Narrow", Arial, sans-serif' });
    framed(r, banner, 3.2, 0.69, hw, 3.05, z, -Math.PI / 2);
    for (let i = -1; i <= 1; i++) {
      framed(r, poster(i === 0 ? name : slogan.toUpperCase(), i === 0 ? slogan : name, bg, fg, i === 0 ? 'face' : motif, seed + i), 0.62, 0.88, hw, 1.95, z + i * 0.95, -Math.PI / 2);
    }
    b.colliderAt(x, z, 1.15, 2.3);
  };
  hq(-1.75, 0x3f6e48, 'KOWAL', 'Solnogród bez strachu', '#2f5a3a', '#efe6c8', 'sun', 31);
  hq(3.0, 0x7a2620, 'RADECKI', 'Porządek i praca', '#6e1f1a', '#efe2c0', 'fist', 47);
  person(r, 'rat-sztab-kowal', { coat: 0x5a6b52, accent: 0x6fa060, legs: 0x2c2a26, hat: 'none', hatColor: 0, prop: 'none', female: true, hair: 0x5a3a22, age: 'young', build: 'slim' }, 9.15, -1.5, -Math.PI / 2, 'work', false);
  person(r, 'rat-sztab-radecki', { coat: 0x4a4440, accent: 0x8a2f2a, legs: 0x26221e, hat: 'none', hatColor: 0, prop: 'none', mustache: true, hair: 0x1e1812, age: 'middle', build: 'broad' }, 9.15, 2.8, -Math.PI / 2, 'talk', false);
  // stosy ulotek na podłodze przy sztabach
  for (const [x, z, c] of [[9.4, -3.3, 0x3f6e48], [9.4, 4.6, 0x7a2620]] as const) {
    for (let i = 0; i < 4; i++) rbox(b, i % 2 ? pal.paperOld : pal.paper, 0.42, 0.11, 0.32, x, i * 0.112, z, { r: 0.01, ry: i * 0.17 - 0.2 });
    box(b, mat(r, c), 0.44, 0.02, 0.09, x, 0.448, z, { ry: 0.31 });
    b.colliderAt(x, z, 0.55, 0.5);
  }

  /* ── hol: portier, ławki, zegar, żyrandol ── */
  rbox(b, pal.wood, 1.7, 1.05, 0.6, -4.4, 0, 4.6, { r: 0.03 });
  rbox(b, pal.woodDark, 1.85, 0.06, 0.72, -4.4, 1.05, 4.6, { r: 0.02 });
  paintSign(b, signTexture(['PORTIERNIA'], { w: 384, h: 80, bg: '#22201a', color: '#e8cd8c', border: '#a8843a' }), 1.0, 0.22, -4.4, 0.66, 4.91, 0);
  radioSet(r, -4.95, 1.11, 4.55, 0.15);
  teaGlass(r, -3.9, 1.11, 4.7);
  saltShaker(r, -4.2, 1.11, 4.72);
  addChair(b, pal, -4.4, 3.75, Math.PI, pal.velvetDark);
  person(r, 'rat-portier', { coat: 0x3c4450, accent: 0x8a7a50, legs: 0x22242a, hat: 'cap', hatColor: 0x2c3440, prop: 'none', mustache: true, glasses: true, hair: 0x9a948a, age: 'older' }, -4.4, 3.78, 0, 'read', true);
  b.colliderAt(-4.4, 4.6, 1.9, 0.75);
  b.colliderAt(-4.4, 3.75, 0.65, 0.6);
  const bench = (x: number): void => {
    rbox(b, pal.woodMid, 2.2, 0.08, 0.5, x, 0.42, hd - 0.4);
    rbox(b, pal.woodMid, 2.2, 0.4, 0.07, x, 0.62, hd - 0.14);
    for (const s of [-0.95, 0.95]) rbox(b, pal.woodDark, 0.09, 0.42, 0.46, x + s, 0, hd - 0.4);
    b.colliderAt(x, hd - 0.36, 2.25, 0.62);
  };
  bench(-4.8);
  bench(4.2);
  person(r, 'rat-petent-1', { coat: 0x7a5a40, accent: 0x9a7a4a, legs: 0x33291f, hat: 'kerchief', hatColor: 0x8a3a2a, prop: 'none', female: true, age: 'older' }, 3.6, hd - 0.42, Math.PI, 'talk', true);
  person(r, 'rat-petent-2', { coat: 0x46505a, accent: 0x8a8a7a, legs: 0x24262a, hat: 'fedora', hatColor: 0x34302a, prop: 'none', age: 'middle' }, 4.7, hd - 0.42, Math.PI, 'read', true);
  const face = painted(clockFace(), { glow: 0.25 });
  addClock(r, face, -5.6, 3.3, -hd + 0.02, 0, 0.34, 11, 47);
  framed(r, signTexture(['OBWIESZCZENIE', 'WYBORY BURMISTRZA', 'niedziela · 7.00–21.00', 'dowód osobisty obowiązkowy'], { w: 512, h: 660, bg: '#e2d8ba', color: '#3a1812' }), 0.9, 1.16, -5.0, 2.25, hd, Math.PI);
  framed(r, poster('GŁOSUJ', 'twój głos jest tajny*', '#c9b98c', '#26323e', 'salt', 90), 0.8, 1.12, 4.2, 2.25, hd, Math.PI);
  // żyrandol: mosiężna obręcz ze świecami
  const chand = live(b, 0, H - 1.05, 1.6);
  meshAt(b, new THREE.TorusGeometry(0.75, 0.035, 8, 40), gold, 0, 0, 0, { rx: Math.PI / 2, parent: chand });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    cyl(b, pal.enamelWhite, 0.022, 0.022, 0.14, Math.cos(a) * 0.75, 0.02, Math.sin(a) * 0.75, { seg: 8, parent: chand });
    sphere(b, glowMaterialOnce(0xffd58a), 0.03, Math.cos(a) * 0.75, 0.19, Math.sin(a) * 0.75, 1, 1.5, 1, { parent: chand, seg: 8 });
  }
  cyl(b, pal.ironDark, 0.012, 0.012, 1.0, 0, 0.02, 0, { seg: 6, parent: chand });
  for (let i = 0; i < 3; i++) cyl(b, pal.ironDark, 0.008, 0.008, 1.5, Math.cos(i * 2.09) * 0.375, -0.375, Math.sin(i * 2.09) * 0.375, { seg: 5, parent: chand, rz: Math.cos(i * 2.09) * 0.53, rx: -Math.sin(i * 2.09) * 0.53 });
  b.updaters.push((t) => {
    chand.rotation.y = Math.sin(t * 0.21) * 0.08;
  });

  pointLight(b, 0xffc982, 26, 15, 0, H - 1.3, 1.6);
  pointLight(b, 0xffbc74, 16, 10, 0, 3.2, -5.0);
  pointLight(b, 0xffc982, 12, 9, 6.6, 3.0, 0.4);
  pointLight(b, 0xffc482, 18, 11, -6.8, 3.2, -1.8);
  pointLight(b, 0x8f8ad0, 6, 7, 7.2, 2.2, -6.4);
  addDust(b, 0, 2.4, 1.6, 5, 2.4, 5, 90);
  return b;
}

/* ═══════════════════════════════ KAWIARNIA „MOZAIKA” ═══════════════════════════════ */

/** Peerelowska mozaika: słońce nad rzeką, żurawie portowe, ryby; kostki i skorupy talerzy. */
function mosaicTexture(): THREE.CanvasTexture {
  const W = 2048;
  const H = 576;
  const src = document.createElement('canvas');
  src.width = W;
  src.height = H;
  const s = src.getContext('2d')!;
  s.fillStyle = '#d5c9a6';
  s.fillRect(0, 0, W, H);
  // promienie słońca
  const cx = 1024;
  const cy = 300;
  for (let i = 0; i < 22; i++) {
    s.fillStyle = i % 2 ? '#d9a13a' : '#c96f2c';
    s.beginPath();
    s.moveTo(cx, cy);
    s.arc(cx, cy, 620, Math.PI + (i / 22) * Math.PI, Math.PI + ((i + 0.6) / 22) * Math.PI);
    s.fill();
  }
  s.fillStyle = '#e8bd45';
  s.beginPath();
  s.arc(cx, cy, 170, 0, Math.PI * 2);
  s.fill();
  s.fillStyle = '#b8442a';
  s.beginPath();
  s.arc(cx, cy, 105, 0, Math.PI * 2);
  s.fill();
  // domy po lewej i żurawie po prawej
  const houses = ['#9c3f2e', '#35606e', '#6f7a44', '#c27a33', '#5a4a6a'];
  for (let i = 0; i < 7; i++) {
    const x = 40 + i * 92;
    const h = 120 + ((i * 53) % 110);
    s.fillStyle = houses[i % 5];
    s.fillRect(x, 390 - h, 78, h);
    s.beginPath();
    s.moveTo(x - 8, 390 - h);
    s.lineTo(x + 39, 340 - h);
    s.lineTo(x + 86, 390 - h);
    s.fill();
    s.fillStyle = '#e6d79a';
    for (let y = 410 - h; y < 370; y += 42) {
      s.fillRect(x + 14, y, 18, 22);
      s.fillRect(x + 48, y, 18, 22);
    }
  }
  s.strokeStyle = '#2d4752';
  s.lineWidth = 24;
  for (const x of [1440, 1660, 1870]) {
    s.beginPath();
    s.moveTo(x - 40, 400);
    s.lineTo(x, 130);
    s.lineTo(x + 40, 400);
    s.moveTo(x - 70, 140);
    s.lineTo(x + 130, 150);
    s.moveTo(x + 112, 150);
    s.lineTo(x + 112, 260);
    s.stroke();
  }
  // rzeka i ryby
  const water = ['#3d7486', '#2f5f74', '#57909a'];
  for (let k = 0; k < 3; k++) {
    s.fillStyle = water[k];
    s.beginPath();
    s.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) s.lineTo(x, 390 + k * 56 + Math.sin(x * 0.012 + k * 2) * 20);
    s.lineTo(W, H);
    s.fill();
  }
  for (let i = 0; i < 7; i++) {
    const x = 180 + i * 280;
    const y = 470 + (i % 2) * 50;
    s.fillStyle = i % 2 ? '#e3d9bf' : '#d88a3a';
    s.beginPath();
    s.ellipse(x, y, 58, 24, 0, 0, Math.PI * 2);
    s.fill();
    s.beginPath();
    s.moveTo(x + 44, y);
    s.lineTo(x + 92, y - 28);
    s.lineTo(x + 92, y + 28);
    s.fill();
  }
  const data = s.getImageData(0, 0, W, H).data;
  return canvasTexture(W, H, (ctx) => {
    const rnd = makeRng(1974);
    ctx.fillStyle = '#5d574a';
    ctx.fillRect(0, 0, W, H);
    const t = 13;
    for (let y = 0; y < H; y += t) {
      const off = (y / t) % 2 ? t / 2 : 0;
      for (let x = -off; x < W; x += t) {
        const px = Math.min(W - 1, Math.max(0, Math.round(x + t / 2)));
        const py = Math.min(H - 1, Math.round(y + t / 2));
        const i = (py * W + px) * 4;
        const j = 0.88 + rnd() * 0.24;
        ctx.fillStyle = `rgb(${data[i] * j},${data[i + 1] * j},${data[i + 2] * j})`;
        ctx.beginPath();
        ctx.moveTo(x + 1 + rnd() * 1.5, y + 1 + rnd() * 1.5);
        ctx.lineTo(x + t - 1 - rnd() * 1.5, y + 1 + rnd() * 1.5);
        ctx.lineTo(x + t - 1 - rnd() * 1.5, y + t - 1 - rnd() * 1.5);
        ctx.lineTo(x + 1 + rnd() * 1.5, y + t - 1 - rnd() * 1.5);
        ctx.fill();
      }
    }
    // skorupy talerzy z niebieską i różaną obwódką
    for (let k = 0; k < 60; k++) {
      const x = rnd() * W;
      const y = k % 3 === 0 ? rnd() * H : rnd() < 0.5 ? rnd() * 60 : H - rnd() * 60;
      const rad = 10 + rnd() * 16;
      const a0 = rnd() * Math.PI * 2;
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < 5; i++) {
        const a = a0 + (i / 5) * Math.PI * 2;
        const d = rad * (0.6 + rnd() * 0.6);
        pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d]);
      }
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.fillStyle = '#e8e2d2';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#5d574a';
      ctx.stroke();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = k % 3 ? '#2f4f86' : '#a8485a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x + rad * 0.3, y + rad * 0.3, rad * 0.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  });
}

/** Ulica za oknem: kamienice o zmierzchu (tło) albo przechodnie i tramwaj (warstwa ruchoma). */
function streetTexture(moving: boolean): THREE.CanvasTexture {
  return canvasTexture(1024, 384, (ctx, w, h) => {
    const rnd = makeRng(moving ? 64 : 41);
    if (!moving) {
      const sky = ctx.createLinearGradient(0, 0, 0, 260);
      sky.addColorStop(0, '#54688c');
      sky.addColorStop(1, '#d99a6c');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      let x = 0;
      while (x < w) {
        const bw = 90 + rnd() * 110;
        const bh = 190 + rnd() * 100;
        ctx.fillStyle = ['#7a5a50', '#8a7258', '#63606a', '#855344'][Math.floor(rnd() * 4)];
        ctx.fillRect(x, 320 - bh, bw, bh);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(x, 320 - bh, bw, 9);
        for (let wy = 340 - bh; wy < 270; wy += 44) {
          for (let wx = x + 14; wx < x + bw - 22; wx += 32) {
            ctx.fillStyle = rnd() > 0.55 ? '#eebb66' : '#3d4456';
            ctx.fillRect(wx, wy, 17, 27);
          }
        }
        x += bw + 3;
      }
      ctx.fillStyle = '#4a4648';
      ctx.fillRect(0, 320, w, 64);
      ctx.fillStyle = '#8a8688';
      for (let i = 0; i < w; i += 3) ctx.fillRect(i, 334 + (i % 2), 2, 2);
      ctx.fillStyle = '#2c2a2e';
      for (const x2 of [150, 620]) {
        ctx.fillRect(x2, 140, 7, 190);
        ctx.fillStyle = '#ffd98a';
        ctx.beginPath();
        ctx.arc(x2 + 3, 136, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2c2a2e';
      }
      return;
    }
    // tramwaj
    ctx.fillStyle = '#9e2f28';
    ctx.beginPath();
    ctx.roundRect(80, 172, 390, 138, 22);
    ctx.fill();
    ctx.fillStyle = '#e6ddc4';
    ctx.fillRect(80, 190, 390, 56);
    ctx.fillStyle = '#f0c470';
    for (let i = 0; i < 6; i++) ctx.fillRect(100 + i * 61, 196, 46, 46);
    ctx.fillStyle = '#1f1c1e';
    for (const x of [140, 200, 340, 400]) {
      ctx.beginPath();
      ctx.arc(x, 312, 19, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillRect(270, 130, 5, 44);
    ctx.fillRect(240, 128, 66, 5);
    // przechodnie
    for (const x of [590, 660, 820, 950]) {
      ctx.fillStyle = '#231f25';
      ctx.beginPath();
      ctx.arc(x, 232, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(x - 17, 246, 34, 68, 12);
      ctx.fill();
      ctx.fillRect(x - 12, 310, 9, 42);
      ctx.fillRect(x + 4, 310, 9, 42);
    }
  });
}

function buildCafe(def: InteriorDef): Builder {
  const r = room(7412);
  const { b, pal } = r;
  const floorTex = tileTexture(b.rnd, 8, 8, ['#7d4a36', '#b7a583', '#8a5540', '#c2b290'], '#3a2c22', 5, 4.4);
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.75 }), 'stone', 1.6);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(b.rnd, '#a98a5c', 3, 1, 384, 384, false), roughness: 0.95 }), 'plaster');
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat: pal.plaster,
    wainscotMat: pal.wood,
    wainscotH: 1.0,
    beam: { mat: pal.woodDark, along: 'z', spacing: 4, w: 0.2, h: 0.14 },
  });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark, intensity: 12 });

  /* ── mozaika na całej północnej ścianie ── */
  const mosaic = painted(mosaicTexture(), { roughness: 0.72, glow: 0.07 });
  planeMesh(b, mosaic, hw * 2 - 0.1, 2.68, 0, 2.38, -hd + 0.065);
  rbox(b, pal.woodDark, hw * 2, 0.1, 0.12, 0, 0.99, -hd + 0.07, { r: 0.02 });
  rbox(b, pal.brassDark, hw * 2, 0.06, 0.1, 0, H - 0.1, -hd + 0.06, { r: 0.015 });

  /* ── duże okna na ulicę (zachód) ── */
  const bg = new THREE.MeshBasicMaterial({ map: streetTexture(false) });
  bg.toneMapped = false;
  bg.color.setScalar(0.85);
  const movingTex = streetTexture(true);
  const movingMat = new THREE.MeshBasicMaterial({ map: movingTex, transparent: true, depthWrite: false });
  movingMat.toneMapped = false;
  movingMat.color.setScalar(0.8);
  const winZ = [-4.2, -0.6, 3.0];
  winZ.forEach((z, i) => {
    const geo = new THREE.PlaneGeometry(3.0, 2.2);
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (2 - i + uv.getX(k)) / 3);
    meshAt(b, geo, bg, -hw + 0.07, 2.2, z, { ry: Math.PI / 2 });
    meshAt(b, geo, movingMat, -hw + 0.085, 2.2, z, { ry: Math.PI / 2 });
    for (const s of [-1, 0, 1]) rbox(b, pal.woodDark, 0.09, 2.3, 0.08, -hw + 0.12, 1.05, z + s * 1.5, { r: 0.015 });
    for (const y of [1.02, 2.75, 3.3]) rbox(b, pal.woodDark, 0.09, 0.08, 3.1, -hw + 0.12, y, z, { r: 0.015 });
    rbox(b, pal.woodMid, 0.26, 0.06, 3.2, -hw + 0.18, 0.96, z, { r: 0.015 });
    // firanka do połowy na mosiężnym drążku
    cyl(b, pal.brass, 0.012, 0.012, 3.0, -hw + 0.22, 0.34, z, { seg: 8, rx: Math.PI / 2 });
    for (let k = 0; k < 9; k++) cyl(b, pal.enamelWhite, 0.035, 0.045, 0.42, -hw + 0.22, 1.42, z - 1.38 + k * 0.1, { seg: 8, open: true });
    // pelargonia na parapecie
    lathe(b, mat(r, 0x8a4a30), [[0, 0], [0.07, 0], [0.1, 0.14], [0, 0.14]], -hw + 0.24, 1.02, z + 0.9, 10);
    for (let k = 0; k < 6; k++) sphere(b, mat(r, k % 3 ? 0x40602e : 0xa82a2a, 0.9), 0.06, -hw + 0.24 + Math.cos(k * 2.3) * 0.06, 1.2 + (k % 3) * 0.04, z + 0.9 + Math.sin(k * 2.3) * 0.07, 1, 0.8, 1, { seg: 8 });
  });
  b.updaters.push((t) => {
    movingTex.offset.x = -((t * 0.035) % 1);
  });
  paintSign(b, signTexture(['MOZAIKA'], { w: 512, h: 110, bg: '#3a1c18', color: '#ffc86a', border: '#c9963c' }), 2.0, 0.42, -hw + 0.06, 3.54, -0.6, Math.PI / 2);

  /* ── bar ── */
  const barX = 6.0;
  const barZ0 = -5.2;
  const barZ1 = -0.4;
  const barLen = barZ1 - barZ0;
  const barMid = (barZ0 + barZ1) / 2;
  const terrazzo = painted(
    canvasTexture(256, 256, (ctx) => {
      const rnd = makeRng(33);
      ctx.fillStyle = '#b9b0a0';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1100; i++) {
        ctx.fillStyle = ['#5f574c', '#8a3f2e', '#e8e2d2', '#46605a', '#2e2a24'][Math.floor(rnd() * 5)];
        ctx.beginPath();
        ctx.arc(rnd() * 256, rnd() * 256, 0.8 + rnd() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }),
    { roughness: 0.7 },
  );
  rbox(b, pal.woodDark, 0.62, 1.0, barLen, barX + 0.02, 0, barMid, { r: 0.04 });
  for (let i = 0; i < 16; i++) rbox(b, pal.wood, 0.05, 0.84, 0.18, barX - 0.3, 0.1, barZ0 + 0.18 + i * 0.3, { r: 0.022 });
  rbox(b, terrazzo, 0.82, 0.08, barLen + 0.14, barX, 1.0, barMid, { r: 0.035 });
  tube(b, pal.brass, [[barX - 0.45, 0.2, barZ0], [barX - 0.45, 0.2, barZ1]], 0.025);
  b.collider(barX - 0.5, hw, barZ0 - 0.1, barZ1 + 0.1);
  // ekspres
  const ex = group(b, barX + 0.05, 1.08, barZ0 + 1.0, -Math.PI / 2);
  rbox(b, pal.chrome, 0.85, 0.42, 0.42, 0, 0.06, 0, { r: 0.09, parent: ex });
  rbox(b, pal.velvetRed, 0.66, 0.2, 0.03, 0, 0.2, 0.215, { r: 0.012, parent: ex });
  rbox(b, pal.steel, 0.9, 0.06, 0.5, 0, 0, 0.03, { r: 0.02, parent: ex });
  lathe(b, pal.copper, [[0.2, 0], [0.19, 0.08], [0.1, 0.14], [0.03, 0.16], [0.04, 0.2], [0, 0.22]], 0, 0.48, -0.02, 18, ex);
  for (const s of [-0.2, 0.2]) {
    cyl(b, pal.steel, 0.045, 0.045, 0.08, s, 0.14, 0.25, { seg: 12, parent: ex });
    cyl(b, pal.black, 0.015, 0.015, 0.16, s, 0.17, 0.34, { seg: 8, rx: Math.PI / 2, parent: ex });
    mug(r, barX - 0.22, 1.11, barZ0 + 1.0 + s, 0xe8e2d2, false);
  }
  addSteam(b, barX - 0.2, 1.27, barZ0 + 1.0, 0.11);
  // gablota z ciastami
  const caseZ = -2.3;
  rbox(b, pal.woodMid, 0.6, 0.05, 1.5, barX, 1.08, caseZ, { r: 0.015 });
  const vitrine = new THREE.MeshBasicMaterial({ color: 0xcfe4e6, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide });
  box(b, vitrine, 0.56, 0.42, 1.46, barX, 1.13, caseZ);
  for (const sz of [-0.73, 0.73]) for (const sx of [-0.28, 0.28]) box(b, pal.brass, 0.02, 0.43, 0.02, barX + sx, 1.13, caseZ + sz);
  for (const sx of [-0.28, 0.28]) box(b, pal.brass, 0.022, 0.022, 1.48, barX + sx, 1.55, caseZ);
  box(b, pal.steelLight, 0.5, 0.012, 1.4, barX, 1.33, caseZ);
  const sponge = mat(r, 0xc8913f, 0.85);
  const cocoa = mat(r, 0x4a2a18, 0.7);
  const cream = mat(r, 0xeee0bc, 0.6);
  lathe(b, sponge, [[0, 0], [0.17, 0], [0.17, 0.1], [0, 0.1]], barX, 1.342, caseZ - 0.45, 20);
  lathe(b, cocoa, [[0, 0], [0.175, 0], [0.16, 0.035], [0, 0.045]], barX, 1.442, caseZ - 0.45, 20);
  for (let i = 0; i < 8; i++) sphere(b, mat(r, 0xa8222a, 0.5), 0.02, barX + Math.cos(i * 0.79) * 0.11, 1.49, caseZ - 0.45 + Math.sin(i * 0.79) * 0.11, 1, 1, 1, { seg: 8 });
  for (let i = 0; i < 4; i++) {
    rbox(b, sponge, 0.14, 0.035, 0.11, barX, 1.342, caseZ - 0.02 + i * 0.16, { r: 0.012 });
    rbox(b, cream, 0.14, 0.03, 0.11, barX, 1.377, caseZ - 0.02 + i * 0.16, { r: 0.012 });
    rbox(b, cocoa, 0.14, 0.022, 0.11, barX, 1.407, caseZ - 0.02 + i * 0.16, { r: 0.01 });
  }
  for (let i = 0; i < 7; i++) sphere(b, sponge, 0.065, barX + (i % 2 ? 0.12 : -0.1), 1.17, caseZ - 0.55 + i * 0.18, 1, 0.7, 1, { seg: 10 });
  paintSign(b, signTexture(['CIASTO DNIA: SERNIK', 'porcja 45 zł · kawa 30 zł'], { w: 512, h: 160, bg: '#1f2a24', color: '#e8e4d0', border: '#8a6a3a', font: '"Courier New", monospace' }), 0.8, 0.25, barX - 0.42, 0.7, caseZ, -Math.PI / 2);
  breadAndSalt(r, barX - 0.02, 1.08, -0.85);
  radioSet(r, barX + 0.1, 1.08, -4.85, -Math.PI / 2);
  // półki z butelkami i słojami
  for (const y of [1.45, 1.95, 2.45]) {
    rbox(b, pal.woodDark, 0.28, 0.045, 4.4, hw - 0.16, y, barMid, { r: 0.012 });
    for (let i = 0; i < 20; i++) {
      const z = barZ0 + 0.35 + i * 0.215;
      if ((i + Math.round(y * 2)) % 5 === 0) {
        lathe(b, mat(r, 0xbfd2cc, 0.35), [[0, 0], [0.075, 0], [0.08, 0.18], [0.05, 0.21], [0, 0.21]], hw - 0.17, y + 0.045, z, 12);
        cyl(b, pal.brassDark, 0.055, 0.055, 0.025, hw - 0.17, y + 0.255, z, { seg: 12 });
      } else {
        lathe(b, mat(r, [0x2f4a2a, 0x5a2a18, 0x8a6a22, 0x26382e][(i * 3 + Math.round(y)) % 4], 0.3), [[0, 0], [0.042, 0], [0.042, 0.17], [0.016, 0.24], [0.014, 0.31], [0, 0.31]], hw - 0.17, y + 0.045, z, 10);
      }
    }
  }
  framed(r, signTexture(['REGULAMIN LOKALU', '1. Kawy nie dolewamy.', '2. O polityce szeptem.', '3. Sól prosić u pani Lodzi.'], { w: 512, h: 400, bg: '#e2d8ba', color: '#3a2418' }), 0.9, 0.7, hw, 2.2, 0.6, -Math.PI / 2);
  person(r, 'kaw-lodzia', { coat: 0x8a5a6a, accent: 0xd8c8a8, legs: 0x3a2c2c, hat: 'none', hatColor: 0, prop: 'none', female: true, apron: 0xe8e0cc, hair: 0xa8a098, age: 'older', build: 'average' }, barX + 0.85, -2.9, -Math.PI / 2, 'work', false);

  /* ── szafa grająca ── */
  const jb = group(b, -5.4, 0, hd - 0.45, Math.PI);
  rbox(b, pal.woodMid, 1.05, 1.2, 0.6, 0, 0, 0, { r: 0.08, parent: jb });
  cyl(b, pal.woodMid, 0.525, 0.525, 0.58, 0, 0.91, 0, { seg: 28, rx: Math.PI / 2, parent: jb });
  meshAt(b, new THREE.TorusGeometry(0.43, 0.035, 8, 28, Math.PI), glowMaterialOnce(0xe0793a), 0, 1.2, 0.3, { parent: jb });
  meshAt(b, new THREE.TorusGeometry(0.33, 0.025, 8, 28, Math.PI), glowMaterialOnce(0x4aa6a0), 0, 1.2, 0.31, { parent: jb });
  box(b, pal.black, 0.62, 0.34, 0.03, 0, 0.86, 0.3, { parent: jb });
  box(b, pal.fabric, 0.8, 0.5, 0.03, 0, 0.16, 0.3, { parent: jb });
  for (let i = 0; i < 9; i++) box(b, pal.chrome, 0.022, 0.5, 0.035, -0.36 + i * 0.09, 0.16, 0.315, { parent: jb });
  for (let i = 0; i < 8; i++) box(b, i % 2 ? pal.enamelWhite : pal.velvetRed, 0.055, 0.04, 0.05, -0.28 + i * 0.08, 0.74, 0.31, { parent: jb });
  const record = live(b, -5.4, 1.04, hd - 0.45 - 0.325, Math.PI);
  const disc = new THREE.Group();
  record.add(disc);
  meshAt(b, new THREE.CircleGeometry(0.15, 24), pal.black, 0, 0, 0, { parent: disc });
  meshAt(b, new THREE.CircleGeometry(0.05, 16), pal.velvetRed, 0, 0, 0.002, { parent: disc });
  box(b, pal.paper, 0.012, 0.06, 0.001, 0, 0.055, 0.004, { parent: disc });
  b.updaters.push((t) => {
    disc.rotation.z = -t * 3.5;
  });
  b.colliderAt(-5.4, hd - 0.45, 1.15, 0.7);

  /* ── stoliki z lastryko i goście ── */
  const seats: Array<{ x: number; z: number; ry: number }> = [];
  const table = (x: number, z: number, angles: number[], radius = 0.44): void => {
    lathe(b, terrazzo, [[0, 0], [radius - 0.015, 0], [radius, 0.02], [radius - 0.015, 0.045], [0, 0.045]], x, 0.72, z, 28);
    meshAt(b, new THREE.TorusGeometry(radius, 0.012, 6, 32), pal.chrome, x, 0.742, z, { rx: Math.PI / 2 });
    lathe(b, pal.ironDark, [[0.27, 0], [0.25, 0.03], [0.05, 0.08], [0.035, 0.66], [0.1, 0.72]], x, 0, z, 16);
    b.colliderAt(x, z, radius * 1.8, radius * 1.8);
    for (const a of angles) {
      const cx = x + Math.sin(a) * 0.72;
      const cz = z + Math.cos(a) * 0.72;
      addChair(b, pal, cx, cz, a, pal.fabric);
      b.colliderAt(cx, cz, 0.46, 0.46);
      seats.push({ x: cx - Math.sin(a) * 0.03, z: cz - Math.cos(a) * 0.03, ry: a + Math.PI });
    }
    cyl(b, pal.glass, 0.035, 0.028, 0.1, x - 0.08, 0.765, z - 0.12, { seg: 12, open: true });
    cyl(b, mat(r, 0xd8342c, 0.6), 0.012, 0.012, 0.05, x - 0.08, 0.84, z - 0.12, { seg: 6 });
    saltShaker(r, x + 0.02, 0.765, z + 0.02);
  };
  table(-5.6, 2.2, [0, Math.PI]); // miejsca 0,1
  table(-5.6, -2.4, [0.3, Math.PI - 0.3]); // 2,3
  table(-2.3, -3.9, [-Math.PI / 2, Math.PI / 2]); // 4,5
  table(2.6, -3.6, [Math.PI / 2, -Math.PI / 2]); // 6,7
  table(-2.5, 0.6, [2.4, -0.7]); // 8,9
  table(5.15, 3.15, [Math.PI / 2], 0.48); // stolik Mai: 10
  table(2.9, -0.7, [0.9, -2.2]); // 11,12
  const guests: Array<[number, PersonSpec, Pose]> = [
    [0, { coat: 0x46505a, accent: 0x7a8a9a, legs: 0x2a2a2e, hat: 'none', hatColor: 0, prop: 'none', glasses: true, age: 'older', hair: 0x9a948a }, 'drink'],
    [1, { coat: 0x8a4a3a, accent: 0xc9a060, legs: 0x3a2a24, hat: 'beret', hatColor: 0x2e3a4a, prop: 'none', female: true, age: 'middle' }, 'talk'],
    [2, { coat: 0x5a5a40, accent: 0x8a7a5a, legs: 0x2c2a20, hat: 'fedora', hatColor: 0x3a3428, prop: 'none', mustache: true }, 'read'],
    [4, { coat: 0x3a5a5a, accent: 0xd0b070, legs: 0x26302e, hat: 'none', hatColor: 0, prop: 'none', female: true, age: 'young', hair: 0x6a3a1c }, 'talk'],
    [5, { coat: 0x6a4a34, accent: 0x9a6a3a, legs: 0x2a221c, hat: 'cap', hatColor: 0x3a3026, prop: 'none', stubble: true, age: 'young' }, 'drink'],
    [6, { coat: 0x4a3a4a, accent: 0x8a6a7a, legs: 0x241e24, hat: 'none', hatColor: 0, prop: 'none', female: true, glasses: true, age: 'older', hair: 0xb8b0a4 }, 'drink'],
    [9, { coat: 0x3c4434, accent: 0x7a8a5a, legs: 0x24261e, hat: 'none', hatColor: 0, prop: 'none', beard: true, build: 'broad' }, 'read'],
  ];
  guests.forEach(([i, spec, pose]) => {
    const s = seats[i];
    person(r, `kaw-gosc-${i}`, spec, s.x, s.z, s.ry, pose, true);
    const fx = s.x + Math.sin(s.ry) * 0.42;
    const fz = s.z + Math.cos(s.ry) * 0.42;
    mug(r, fx, 0.765, fz, 0xe8e2d2, i % 2 === 0);
    if (pose === 'read') box(b, pal.paperOld, 0.34, 0.008, 0.24, fx + 0.04, 0.767, fz - 0.14, { ry: s.ry + 0.3 });
  });
  // stolik Mai: notatki, popielniczka i cztery filiżanki wypite do połowy
  box(b, pal.paper, 0.2, 0.01, 0.28, 4.98, 0.768, 3.28, { ry: 0.4 });
  box(b, pal.paperOld, 0.18, 0.012, 0.13, 5.34, 0.768, 3.0, { ry: -0.5 });
  mug(r, 5.42, 0.765, 3.3, 0xe8e2d2, true);
  mug(r, 4.86, 0.765, 2.9, 0xe8e2d2, false);
  mug(r, 5.1, 0.765, 3.48, 0xc9d8d4, false);

  /* ── wieszak, wentylator, zegar, światła ── */
  lathe(b, pal.woodDark, [[0.24, 0], [0.04, 0.06], [0.03, 1.75], [0.07, 1.8], [0, 1.86]], 7.2, 0, hd - 0.6, 12);
  rbox(b, mat(r, 0x4a4034), 0.46, 0.85, 0.16, 7.02, 0.8, hd - 0.68, { r: 0.07, ry: 0.5 });
  b.colliderAt(7.2, hd - 0.6, 0.55, 0.55);
  const fan = live(b, 0, H - 0.32, -1.4);
  cyl(b, pal.brassDark, 0.09, 0.11, 0.12, 0, -0.06, 0, { seg: 14, parent: fan });
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Group();
    blade.rotation.y = (i / 4) * Math.PI * 2;
    fan.add(blade);
    rbox(b, pal.wood, 0.14, 0.018, 0.62, 0, -0.02, 0.4, { r: 0.008, parent: blade });
  }
  cyl(b, pal.ironDark, 0.018, 0.018, 0.3, 0, H - 0.27, -1.4, { seg: 6 });
  b.updaters.push((t) => {
    fan.rotation.y = t * 1.7;
  });
  addClock(r, painted(clockFace(), { glow: 0.25 }), hw - 0.01, 2.6, 2.2, -Math.PI / 2, 0.26, 4, 20);
  framed(r, poster('KAWA PO TURECKU', 'parzona od 1958', '#c9b383', '#5a2a18', 'sun', 3), 0.7, 0.98, hw, 2.1, 4.6, -Math.PI / 2);
  framed(r, poster('DANCING', 'w soboty od 19.00', '#2c3a4a', '#e8d9b0', 'sun', 4), 0.7, 0.98, 4.4, 2.2, hd, Math.PI);
  saltBloom(b, hw - 0.03, 3.1, 5.6, -Math.PI / 2, 2.2, 1.3, 77);
  for (const [x, z] of [[-5.6, 2.2], [-5.6, -2.4], [-2.3, -3.9], [2.6, -3.6], [-2.5, 0.6], [5.15, 3.15], [2.9, -0.7]] as const) pendant(r, x, z, H, 2.45, 0x7a3a26);
  pointLight(b, 0xffc47a, 15, 10, -3.8, 2.3, 0.2);
  pointLight(b, 0xffc47a, 15, 10, 2.8, 2.3, -2.4);
  pointLight(b, 0xffb46a, 6, 8, 5.7, 2.9, 4.0);
  pointLight(b, 0x9aaede, 8, 8, -6.6, 2.2, -0.6);
  pointLight(b, 0xffe0b0, 9, 7, 0, 2.9, -5.2);
  addDust(b, -6.0, 1.9, -0.6, 2.6, 2.0, 8, 90);
  return b;
}

/* ═══════════════════════════════ REDAKCJA ═══════════════════════════════ */

function frontPageTexture(): THREE.CanvasTexture {
  return canvasTexture(768, 1024, (ctx, w, h) => {
    const rnd = makeRng(1987);
    ctx.fillStyle = '#ddd4ba';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1e1a14';
    ctx.textAlign = 'center';
    ctx.font = '900 76px Georgia, serif';
    ctx.fillText('KURIER', w / 2, 80);
    ctx.font = '700 40px Georgia, serif';
    ctx.fillText('SOLNOGRODZKI', w / 2, 128);
    ctx.fillRect(30, 146, w - 60, 6);
    ctx.font = '900 54px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('MIASTO WYBIERA', w / 2, 220);
    const column = (x: number, y: number, cw: number, rows: number): void => {
      for (let i = 0; i < rows; i++) ctx.fillRect(x, y + i * 17, cw * (0.75 + rnd() * 0.25), 7);
    };
    ctx.fillStyle = '#8a8272';
    ctx.fillRect(40, 250, 440, 280);
    ctx.fillStyle = '#5a5448';
    for (let i = 0; i < 8; i++) ctx.fillRect(60 + i * 52, 380 - rnd() * 90, 42, 150 + rnd() * 40);
    ctx.fillStyle = '#4a4438';
    column(500, 256, 228, 16);
    column(40, 556, 214, 25);
    column(276, 556, 214, 25);
    column(512, 556, 214, 11);
    // skreślenie cenzora
    ctx.strokeStyle = '#a8241c';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(508, 760);
    ctx.lineTo(730, 960);
    ctx.moveTo(730, 760);
    ctx.lineTo(508, 960);
    ctx.stroke();
    ctx.strokeRect(504, 752, 232, 216);
    ctx.fillStyle = '#a8241c';
    ctx.font = '900 34px "Courier New", monospace';
    ctx.save();
    ctx.translate(618, 865);
    ctx.rotate(-0.28);
    ctx.fillText('ZDJĄĆ', 0, 0);
    ctx.restore();
  });
}

function buildNewsroom(def: InteriorDef): Builder {
  const r = room(5120);
  const { b, pal } = r;
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(b.rnd, 'mid', 10, false, 4, 3), roughness: 0.8 }), 'wood', 1.8);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(b.rnd, '#9a9a84', 3, 1, 384, 384, true), roughness: 0.95 }), 'plaster');
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat: pal.plaster,
    wainscotMat: mat(r, 0x46584c, 0.85),
    wainscotH: 1.35,
    beam: { mat: pal.concreteDark, along: 'x', spacing: 4.5, w: 0.3, h: 0.18 },
  });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark, intensity: 12 });

  /** Biurko z maszyną, krzesłem i (opcjonalnie) redaktorem. */
  const desk = (x: number, z: number, ry: number, who: PersonSpec | null, key: string): void => {
    const g = group(b, x, 0, z, ry);
    rbox(b, pal.woodMid, 1.55, 0.06, 0.8, 0, 0.74, 0, { r: 0.02, parent: g });
    rbox(b, pal.wood, 0.42, 0.7, 0.7, 0.5, 0.04, 0, { r: 0.02, parent: g });
    for (let i = 0; i < 3; i++) rbox(b, pal.brass, 0.14, 0.025, 0.02, 0.5, 0.18 + i * 0.22, 0.36, { r: 0.006, parent: g });
    for (const sz of [-0.33, 0.33]) box(b, pal.woodDark, 0.07, 0.74, 0.07, -0.68, 0, sz, { parent: g });
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    const [tx, tz] = at(-0.15, -0.02);
    addTypewriter(b, pal, tx, 0.8, tz, ry);
    for (let i = 0; i < 9; i++) box(b, i % 3 ? pal.paper : pal.paperOld, 0.21, 0.007, 0.29, 0.42 + (i % 2) * 0.015, 0.8 + i * 0.0075, -0.08, { ry: (i % 4) * 0.07, parent: g });
    const [mx, mz] = at(-0.58, -0.2);
    mug(r, mx, 0.8, mz, 0x8a3a2a);
    const [cx, cz] = at(-0.15, 0.68);
    addChair(b, pal, cx, cz, ry, pal.fabricBlue);
    if (who) person(r, key, who, cx - s * 0.05, cz - c * 0.05, ry + Math.PI, 'type', true);
    const w = Math.abs(c) > 0.7;
    b.colliderAt(x, z, w ? 1.6 : 0.85, w ? 0.85 : 1.6);
    b.colliderAt(cx, cz, 0.5, 0.5);
  };
  desk(0.6, -0.4, 0, { coat: 0x5a4a3a, accent: 0x9a7a4a, legs: 0x2a241e, hat: 'none', hatColor: 0, prop: 'none', glasses: true, mustache: true, age: 'older', hair: 0x8a847a }, 'red-sekretarz');
  desk(3.9, 0.6, 0, { coat: 0x6a3a4a, accent: 0xc89a60, legs: 0x2e2026, hat: 'none', hatColor: 0, prop: 'none', female: true, age: 'young', hair: 0x2a1a10, build: 'slim' }, 'red-reporterka');
  desk(3.9, 3.4, 0, null, '');
  desk(-0.6, -3.2, 0, null, '');
  // biurko fotoedytora (rekwizyty i ich kolizję dokłada JobsWorld)
  framed(r, poster('ODBITKI', 'nie dotykać mokrych', '#c8bfa4', '#2a2a2a', 'peak', 21), 0.6, 0.84, -hw, 2.0, 2.6, Math.PI / 2);

  /* ── makieta gazety na tablicy ── */
  rbox(b, pal.woodDark, 3.4, 1.9, 0.07, 0.4, 1.35, -hd + 0.06, { r: 0.02 });
  box(b, mat(r, 0x9a7848, 0.98), 3.24, 1.74, 0.02, 0.4, 1.43, -hd + 0.1);
  planeMesh(b, painted(frontPageTexture(), { glow: 0.08 }), 1.14, 1.52, -0.35, 2.3, -hd + 0.117);
  for (let i = 0; i < 9; i++) {
    const x = 0.62 + (i % 3) * 0.44;
    const y = 2.72 - Math.floor(i / 3) * 0.48;
    box(b, i % 4 ? pal.paper : pal.paperOld, 0.36, 0.4, 0.006, x, y - 0.2, -hd + 0.115, { rz: ((i * 7) % 5) * 0.03 - 0.06 });
    for (let k = 0; k < 5; k++) box(b, pal.sepia, 0.24, 0.016, 0.002, x, y + 0.1 - k * 0.055, -hd + 0.12);
    sphere(b, pal.velvetRed, 0.022, x, y + 0.17, -hd + 0.125, 1, 1, 1, { seg: 8 });
  }
  paintSign(b, signTexture(['NUMER NA CZWARTEK · ZAMYKAMY O 22.00'], { w: 1024, h: 96, bg: '#1f2a24', color: '#e8e4d0', font: '"Courier New", monospace' }), 3.0, 0.28, 0.4, 3.45, -hd + 0.06, 0);

  /* ── dalekopis ── */
  const tx = hw - 0.55;
  const tz = -3.6;
  const tp = group(b, tx, 0, tz, -Math.PI / 2);
  rbox(b, pal.tinBlueDark, 0.8, 0.7, 0.55, 0, 0, 0, { r: 0.05, parent: tp });
  rbox(b, mat(r, 0x5a6a58, 0.6, 0.2), 0.85, 0.28, 0.62, 0, 0.7, 0, { r: 0.1, parent: tp });
  box(b, pal.black, 0.6, 0.012, 0.22, 0, 0.981, 0.1, { parent: tp });
  for (let row = 0; row < 3; row++) for (let k = 0; k < 10; k++) cyl(b, pal.enamelWhite, 0.017, 0.017, 0.02, -0.23 + k * 0.05, 0.98, 0.04 + row * 0.055, { seg: 8, parent: tp });
  cyl(b, pal.paper, 0.09, 0.09, 0.42, 0, 0.93, -0.19, { seg: 16, rz: Math.PI / 2, parent: tp });
  const tape = canvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e8e2ce';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2a241c';
    ctx.font = '700 24px "Courier New", monospace';
    for (let i = 0; i < 16; i++) ctx.fillText(i % 5 === 3 ? 'PAP 87 ++ TEST' : 'TEST TEST TEST', 24, 26 + i * 32);
  });
  const sheet = painted(tape, { glow: 0.12 });
  sheet.side = THREE.DoubleSide;
  planeMesh(b, sheet, 0.32, 0.52, 0, 1.28, -0.22, { rx: -0.14, parent: tp });
  planeMesh(b, sheet, 0.3, 0.9, 0.05, 0.012, 0.75, { rx: -Math.PI / 2, rz: 0.12, parent: tp });
  b.updaters.push((t) => {
    const busy = Math.sin(t * 0.55) > 0.1;
    if (busy) tape.offset.y = Math.floor(t * 7) * 0.0625;
  });
  b.colliderAt(tx, tz, 0.7, 0.9);
  paintSign(b, signTexture(['DALEKOPIS PAP'], { w: 384, h: 80, bg: '#2c261d', color: '#e8cd8c' }), 0.9, 0.19, hw - 0.03, 2.0, tz, -Math.PI / 2);

  /* ── ciemnia za kotarą (północny zachód) ── */
  const wallC = mat(r, 0x3a2a28, 0.96);
  box(b, wallC, 0.14, 3.0, 4.5, -5.3, 0, -hd + 2.25);
  b.collider(-5.4, -5.2, -hd, -2.5);
  // ścianka ciemni z desek: listwy, cokół i odbitki przypięte od strony redakcji
  for (const z of [-hd + 0.06, -5.5, -4.0, -2.56]) rbox(b, pal.woodDark, 0.2, 3.0, 0.1, -5.3, 0, z, { r: 0.02 });
  for (const y of [0.0, 1.3, 2.94]) rbox(b, pal.woodDark, 0.2, 0.09, 4.5, -5.3, y, -hd + 2.25, { r: 0.02 });
  framed(r, poster('GRUDZIEŃ', 'klisza nr 14 · nie publikować', '#2c2a28', '#d8d0bc', 'peak', 33), 0.55, 0.77, -5.23, 2.15, -6.2, Math.PI / 2, pal.woodMid);
  framed(r, poster('GROBLA', 'fot. Zieliński', '#c9c0a8', '#35322c', 'plan', 34), 0.55, 0.77, -5.23, 2.15, -4.75, Math.PI / 2, pal.woodMid);
  framed(r, poster('WIEC', 'Plac Wyborczy', '#3a3834', '#cfc8b4', 'face', 35), 0.55, 0.77, -5.23, 2.15, -3.3, Math.PI / 2, pal.woodMid);
  const curtain = mat(r, 0x3b1512, 0.98);
  cyl(b, pal.brass, 0.022, 0.022, 3.7, -7.15, 1.08, -2.5, { seg: 8, rz: Math.PI / 2 });
  for (let i = 0; i < 8; i++) {
    cyl(b, curtain, 0.09, 0.12, 2.8, -hw + 0.14 + i * 0.13, 0.05, -2.5 + (i % 2) * 0.06, { seg: 10 });
    cyl(b, curtain, 0.09, 0.12, 2.8, -5.42 - i * 0.075, 0.05, -2.5 + (i % 2) * 0.06, { seg: 10 });
  }
  b.collider(-hw, -7.85, -2.65, -2.35);
  b.collider(-6.05, -5.2, -2.65, -2.35);
  paintSign(b, signTexture(['CIEMNIA · NIE ŚWIECIĆ'], { w: 512, h: 90, bg: '#4a0f0c', color: '#ffd9c0', border: '#c96a50' }), 1.5, 0.27, -7.0, 3.12, -2.44, 0);
  box(b, wallC, 3.75, H - 2.9, 0.12, -7.15, 2.9, -2.55);
  // stół z kuwetami, powiększalnik, sznurek z odbitkami
  rbox(b, pal.woodDark, 2.6, 0.06, 0.7, -7.55, 0.82, -hd + 0.4);
  for (const x of [-8.75, -6.35]) box(b, pal.woodDark, 0.08, 0.82, 0.6, x, 0, -hd + 0.4);
  [0xb8402c, 0xd8d2c0, 0x2e4a5a].forEach((c, i) => {
    rbox(b, mat(r, c, 0.5), 0.5, 0.07, 0.4, -8.4 + i * 0.6, 0.88, -hd + 0.4, { r: 0.02 });
    box(b, mat(r, 0x5a3028, 0.15), 0.44, 0.008, 0.34, -8.4 + i * 0.6, 0.945, -hd + 0.4);
  });
  cyl(b, pal.steel, 0.02, 0.02, 0.75, -6.45, 0.88, -hd + 0.22, { seg: 8 });
  rbox(b, pal.black, 0.2, 0.24, 0.2, -6.45, 1.45, -hd + 0.32, { r: 0.05 });
  cyl(b, pal.steel, 0.05, 0.035, 0.1, -6.45, 1.35, -hd + 0.32, { seg: 10 });
  b.collider(-8.95, -6.2, -hd, -hd + 0.78);
  tube(b, pal.ironDark, [[-hw + 0.05, 2.35, -5.0], [-7.2, 2.24, -5.0], [-5.38, 2.35, -5.0]], 0.006);
  for (let i = 0; i < 7; i++) {
    const x = -8.5 + i * 0.45;
    box(b, pal.sepia, 0.26, 0.32, 0.005, x, 1.92, -5.0, { rz: ((i % 3) - 1) * 0.04 });
    box(b, mat(r, i % 2 ? 0x55504a : 0x6f6a62), 0.2, 0.22, 0.007, x, 1.99, -5.0, { rz: ((i % 3) - 1) * 0.04 });
    box(b, pal.woodPale, 0.03, 0.06, 0.02, x, 2.22, -5.0);
  }
  sphere(b, glowMaterialOnce(0xd82a1c), 0.07, -7.2, 2.7, -5.6, 1, 0.8, 1);
  pointLight(b, 0xff2a18, 6, 5, -7.2, 3.0, -6.1);

  /* ── kaszty zecerskie i pieczątka cenzora ── */
  const kx = 2.9;
  const kz = -hd + 0.55;
  rbox(b, pal.woodDark, 1.9, 1.05, 0.75, kx + 1.2, 0, kz, { r: 0.025 });
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) {
      rbox(b, pal.woodMid, 0.86, 0.2, 0.03, kx + 0.74 + col * 0.92, 0.1 + row * 0.23, kz + 0.385, { r: 0.008 });
      rbox(b, pal.brass, 0.14, 0.03, 0.025, kx + 0.74 + col * 0.92, 0.19 + row * 0.23, kz + 0.41, { r: 0.008 });
    }
  }
  const tray = group(b, kx + 1.2, 1.12, kz + 0.02);
  tray.rotation.x = 0.28;
  rbox(b, pal.woodMid, 1.7, 0.06, 0.62, 0, 0, 0, { r: 0.01, parent: tray });
  for (let i = 0; i < 15; i++) {
    for (let k = 0; k < 6; k++) box(b, (i * 5 + k * 3) % 7 ? pal.iron : pal.steel, 0.075, 0.02 + ((i + k) % 3) * 0.008, 0.065, -0.74 + i * 0.105, 0.062, -0.23 + k * 0.092, { parent: tray });
  }
  b.colliderAt(kx + 1.2, kz, 1.95, 0.85);
  // stolik cenzora: pieczątka, poduszka z tuszem, kartka
  const sx = 6.4;
  rbox(b, pal.woodDark, 1.0, 0.05, 0.7, sx, 0.76, -hd + 0.45);
  for (const s of [-0.43, 0.43]) box(b, pal.woodDark, 0.06, 0.76, 0.55, sx + s, 0, -hd + 0.45);
  planeMesh(b, painted(signTexture([{ text: 'NIE DO DRUKU', size: 74, color: '#a8241c' }, { text: 'GUKPPiW · Solnogród', size: 34 }], { w: 512, h: 340, bg: '#ded5bc', border: '#a8241c' }), { glow: 0.1 }), 0.45, 0.3, sx - 0.12, 0.813, -hd + 0.5, { rx: -Math.PI / 2, rz: 0.12 });
  lathe(b, pal.woodMid, [[0, 0], [0.055, 0], [0.055, 0.03], [0.022, 0.05], [0.028, 0.09], [0.045, 0.125], [0, 0.14]], sx + 0.25, 0.81, -hd + 0.35, 14);
  rbox(b, pal.tinBlueDark, 0.2, 0.035, 0.13, sx + 0.27, 0.81, -hd + 0.6, { r: 0.008 });
  box(b, mat(r, 0x8a1a14, 0.4), 0.16, 0.006, 0.09, sx + 0.27, 0.845, -hd + 0.6);
  b.colliderAt(sx, -hd + 0.45, 1.05, 0.75);

  /* ── regały z rocznikami (wschód i południe), radio, chleb ── */
  const shelf = (x: number, z: number, ry: number, len: number, seed: number): void => {
    const g = group(b, x, 0, z, ry);
    const rnd = makeRng(seed);
    box(b, pal.woodDark, len, 2.3, 0.04, 0, 0, -0.18, { parent: g });
    for (const s of [-len / 2, len / 2]) box(b, pal.woodDark, 0.06, 2.32, 0.4, s, 0, 0, { parent: g });
    for (let row = 0; row < 5; row++) {
      rbox(b, pal.woodMid, len, 0.035, 0.4, 0, 0.08 + row * 0.55, 0, { r: 0.008, parent: g });
      if (row === 4) break;
      for (let u = -len / 2 + 0.06; u < len / 2 - 0.12; ) {
        const w = 0.05 + rnd() * 0.07;
        const h = 0.3 + rnd() * 0.16;
        rbox(b, mat(r, [0x6b3a2a, 0x2f4a54, 0x8a7a4a, 0x3c4a2e, 0xb8ac8c][Math.floor(rnd() * 5)]), w, h, 0.28, u + w / 2, 0.115 + row * 0.55, 0.02, { r: 0.008, parent: g });
        u += w + 0.006 + (rnd() > 0.92 ? 0.12 : 0);
      }
    }
  };
  shelf(hw - 0.24, 1.4, -Math.PI / 2, 3.4, 61);
  b.collider(hw - 0.5, hw, -0.35, 3.15);
  shelf(-4.9, hd - 0.24, Math.PI, 2.8, 62);
  b.collider(-6.35, -3.45, hd - 0.5, hd);
  shelf(5.4, hd - 0.24, Math.PI, 3.0, 63);
  b.collider(3.85, 6.95, hd - 0.5, hd);
  rbox(b, pal.woodMid, 1.1, 0.72, 0.6, -hw + 0.4, 0, 4.6, { r: 0.03 });
  radioSet(r, -hw + 0.4, 0.72, 4.75, Math.PI / 2);
  breadAndSalt(r, -hw + 0.4, 0.72, 4.28);
  b.colliderAt(-hw + 0.4, 4.6, 0.65, 1.15);

  person(r, 'red-zecer', { coat: 0x42464a, accent: 0x7a6a4a, legs: 0x24262a, hat: 'none', hatColor: 0, prop: 'none', apron: 0x3a3026, glasses: true, age: 'older', hair: 0xa8a298, build: 'slim' }, 5.05, -5.45, Math.PI - 0.5, 'work', false);
  b.colliderAt(5.05, -5.45, 0.55, 0.55);

  /* ── kłęby kartek, kosze, wentylator ── */
  const spots: Array<[number, number]> = [];
  for (let i = 0; i < 46; i++) {
    const c = [[1.5, 0.5], [4.8, 1.5], [0.2, -2.6], [4.6, 4.3], [-1.2, 0.9]][i % 5];
    spots.push([c[0] + (b.rnd() - 0.5) * 1.3, c[1] + (b.rnd() - 0.5) * 1.1]);
  }
  paperBalls(r, spots);
  for (const [x, z] of [[1.75, 0.35], [5.05, 1.35], [0.55, -2.55]] as const) {
    lathe(b, pal.iron, [[0, 0], [0.13, 0], [0.17, 0.36], [0.155, 0.36], [0.12, 0.02], [0, 0.02]], x, 0, z, 14);
    for (let i = 0; i < 4; i++) sphere(b, pal.paper, 0.06, x + Math.cos(i * 1.9) * 0.06, 0.34 + (i % 2) * 0.04, z + Math.sin(i * 1.9) * 0.06, 1, 0.8, 1, { seg: 6 });
    b.colliderAt(x, z, 0.36, 0.36);
  }
  addClock(r, painted(clockFace(), { glow: 0.25 }), -2.4, 3.1, -hd + 0.01, 0, 0.3, 9, 35);
  framed(r, poster('SŁOWO WAŻY', 'sprawdź, zanim złożysz', '#cbbd94', '#7d231c', 'fist', 14), 0.75, 1.05, -3.9, 2.35, -hd, 0);
  framed(r, poster('MIESZKANIEC', 'gazeta jest twoja', '#35505a', '#e8ddbc', 'face', 15), 0.75, 1.05, hw, 2.35, 5.4, -Math.PI / 2);
  saltBloom(b, hw - 0.03, 2.9, -6.0, -Math.PI / 2, 2.0, 1.5, 93);
  for (const [x, z] of [[0.6, -0.4], [3.9, 0.6], [3.9, 3.4], [-4.2, 2.2]] as const) pendant(r, x, z, H, 2.5, 0x2e4a3a);
  addDeskLamp(b, pal, 4.45, 0.8, 0.45, -0.6, 2.2);
  pointLight(b, 0xffd9a0, 18, 11, 1.8, 2.5, 0.2);
  pointLight(b, 0xffd9a0, 12, 9, -3.8, 2.4, 2.0);
  pointLight(b, 0xffe2b4, 14, 9, 2.6, 3.0, -4.6);
  pointLight(b, 0xffc98a, 9, 8, -2.6, 2.6, -4.6);
  addDust(b, 1.6, 2.0, 0.2, 5, 1.6, 4, 70);
  return b;
}

/* ═══════════════════════════════ PODSŁUCHOWNIA ═══════════════════════════════ */

function reelGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 0.16, 0, Math.PI * 2, false);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.125, a + 0.25, a + 1.75, false);
    hole.absarc(0, 0, 0.055, a + 1.75, a + 0.25, true);
    hole.closePath();
    shape.holes.push(hole);
  }
  return new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: false, curveSegments: 10 });
}

function cityLampMap(): THREE.CanvasTexture {
  return canvasTexture(1024, 600, (ctx, w, h) => {
    ctx.fillStyle = '#27362f';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(200,210,180,0.35)';
    ctx.lineWidth = 3;
    const rnd = makeRng(1204);
    for (let i = 0; i < 34; i++) {
      ctx.beginPath();
      ctx.moveTo(rnd() * w, rnd() * h);
      ctx.lineTo(rnd() * w, rnd() * h);
      ctx.stroke();
    }
    ctx.strokeStyle = '#4f7f96';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(0, 430);
    ctx.bezierCurveTo(300, 300, 600, 520, w, 330);
    ctx.stroke();
    ctx.fillStyle = '#d8d0b0';
    ctx.font = '700 30px "Courier New", monospace';
    ctx.fillText('SOLNOGRÓD — PUNKTY NASŁUCHU', 40, 46);
    ctx.font = '700 22px "Courier New", monospace';
    for (const [t, x, y] of [['RATUSZ', 420, 180], ['MOZAIKA', 210, 260], ['KURIER', 660, 250], ['WIEŻA', 480, 110], ['ZAKŁADY BOGDANA', 90, 540], ['PARK', 700, 480]] as const) ctx.fillText(t, x, y);
  });
}

function buildListeningPost(def: InteriorDef): Builder {
  const r = room(6066);
  const { b, pal } = r;
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: stoneFloorTexture(b.rnd, ['#5a584f', '#545249', '#605d53'], 4, 4, 2.5, 2.5, '#36342e'), roughness: 0.92 }), 'concrete');
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(b.rnd, '#6d6a5c', 3, 1), roughness: 0.95 }), 'concrete');
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat: pal.concreteDark,
    wainscotMat: mat(r, 0x3c4a40, 0.85),
    wainscotH: 1.4,
    beam: { mat: pal.concreteDark, along: 'x', spacing: 4, w: 0.36, h: 0.24 },
  });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.ironDark, intensity: 10 });

  /* ── regały z magnetofonami ── */
  const reels: THREE.Matrix4[] = [];
  const speeds: number[] = [];
  const bodies = [mat(r, 0x484d44, 0.82, 0.1), mat(r, 0x383e42, 0.82, 0.1), mat(r, 0x504839, 0.85, 0.08)];
  const tmp = new THREE.Object3D();
  const unit = (x: number, z: number, ry: number, seed: number): void => {
    const g = group(b, x, 0, z, ry);
    const rnd = makeRng(seed);
    for (const s of [-0.5, 0.5]) box(b, pal.ironDark, 0.05, 2.32, 0.52, s, 0, 0, { parent: g });
    for (const y of [0.04, 0.82, 1.56, 2.3]) rbox(b, pal.iron, 1.04, 0.035, 0.54, 0, y, 0, { r: 0.006, parent: g });
    // taśmy w pudłach na dole
    for (let i = 0; i < 9; i++) rbox(b, i % 3 ? pal.paperOld : pal.tinBlueDark, 0.09, 0.34 - (i % 2) * 0.02, 0.36, -0.42 + i * 0.104, 0.08, 0.04, { r: 0.008, parent: g });
    for (const y of [0.86, 1.6]) {
      rbox(b, bodies[Math.floor(rnd() * 3)], 0.92, 0.66, 0.4, 0, y, 0, { r: 0.04, parent: g });
      box(b, pal.black, 0.8, 0.14, 0.012, 0, y + 0.07, 0.202, { parent: g });
      for (let i = 0; i < 4; i++) cyl(b, pal.chrome, 0.022, 0.022, 0.03, -0.28 + i * 0.09, y + 0.115, 0.215, { seg: 10, rx: Math.PI / 2, parent: g });
      box(b, glowMaterialOnce(rnd() > 0.3 ? 0x7ad06a : 0xd8783a), 0.035, 0.022, 0.008, 0.28, y + 0.13, 0.212, { parent: g });
      box(b, pal.paper, 0.14, 0.06, 0.008, 0.14, y + 0.11, 0.212, { parent: g });
      tube(b, pal.black, [[-0.22, y + 0.34, 0.245], [-0.08, y + 0.24, 0.245], [0.08, y + 0.24, 0.245], [0.22, y + 0.34, 0.245]], 0.005, g);
      const speed = rnd() > 0.2 ? 1.2 + rnd() * 1.6 : 0;
      for (const s of [-0.22, 0.22]) {
        tmp.position.set(s, y + 0.44, 0.222);
        tmp.rotation.set(0, 0, rnd() * 6);
        tmp.updateMatrix();
        g.updateMatrixWorld(true);
        reels.push(tmp.matrix.clone().premultiply(g.matrixWorld));
        speeds.push(speed);
        cyl(b, pal.brass, 0.028, 0.028, 0.05, s, y + 0.415, 0.232, { seg: 10, rx: Math.PI / 2, parent: g });
        cyl(b, mat(r, 0x2a1c14, 0.45), 0.09 + rnd() * 0.04, 0.11, 0.012, s, y + 0.434, 0.212, { seg: 24, rx: Math.PI / 2, parent: g });
      }
    }
    const side = Math.abs(Math.cos(ry)) < 0.5;
    b.colliderAt(x, z, side ? 0.6 : 1.1, side ? 1.1 : 0.6);
  };
  for (let i = 0; i < 9; i++) unit(-hw + 0.32, -5.6 + i * 1.1, Math.PI / 2, 100 + i);
  for (let i = 0; i < 9; i++) unit(hw - 0.32, -5.6 + i * 1.1, -Math.PI / 2, 200 + i);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) unit(s * 5.15, -4.6 + i * 1.1, -s * (Math.PI / 2), 300 + i + s * 10);
    for (let i = 0; i < 4; i++) {
      // tył regału środkowego
      box(b, pal.iron, 0.02, 2.2, 1.04, s * 5.44, 0.06, -4.6 + i * 1.1);
    }
  }
  const reelInst = new THREE.InstancedMesh(reelGeometry(), mat(r, 0x7c807a, 0.68, 0.35), reels.length);
  reelInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  reelInst.frustumCulled = false;
  const spin = new THREE.Matrix4();
  const out = new THREE.Matrix4();
  reels.forEach((m, i) => reelInst.setMatrixAt(i, m));
  live(b).add(reelInst);
  b.updaters.push((t) => {
    for (let i = 0; i < reels.length; i++) {
      if (speeds[i] === 0) continue;
      out.multiplyMatrices(reels[i], spin.makeRotationZ(-t * speeds[i]));
      reelInst.setMatrixAt(i, out);
    }
    reelInst.instanceMatrix.needsUpdate = true;
  });

  /* ── stół operatora ── */
  const dz = -5.0;
  rbox(b, mat(r, 0x58604e, 0.65, 0.2), 3.4, 0.06, 0.95, 0, 0.76, dz, { r: 0.02 });
  for (const s of [-1.45, 1.45]) rbox(b, pal.iron, 0.42, 0.76, 0.85, s, 0, dz, { r: 0.02 });
  b.colliderAt(0, dz, 3.45, 1.0);
  // konsola z wskaźnikami
  const con = group(b, 0, 0.82, dz - 0.26);
  con.rotation.x = -0.22;
  rbox(b, bodies[1], 2.0, 0.46, 0.2, 0, 0, 0, { r: 0.03, parent: con });
  const needles: THREE.Group[] = [];
  const needleRoot = live(b, 0, 0.82, dz - 0.26);
  needleRoot.rotation.x = -0.22;
  for (let i = 0; i < 4; i++) {
    const x = -0.7 + i * 0.47;
    box(b, glowMaterialOnce(0xd8c58a), 0.28, 0.15, 0.006, x, 0.24, 0.102, { parent: con });
    const n = new THREE.Group();
    n.position.set(x, 0.26, 0.11);
    needleRoot.add(n);
    box(b, pal.black, 0.006, 0.11, 0.003, 0, 0, 0, { parent: n });
    needles.push(n);
    for (let k = 0; k < 3; k++) cyl(b, pal.black, 0.025, 0.025, 0.04, x - 0.09 + k * 0.09, 0.095, 0.115, { seg: 10, rx: Math.PI / 2, parent: con });
  }
  b.updaters.push((t) => {
    for (let i = 0; i < needles.length; i++) needles[i].rotation.z = Math.sin(t * (2.1 + i * 0.7)) * 0.4 + Math.sin(t * 9 + i) * 0.14;
  });
  // słuchawki na stole i na haku
  const phones = (x: number, y: number, z: number, ry: number): void => {
    const g = group(b, x, y, z, ry);
    meshAt(b, new THREE.TorusGeometry(0.1, 0.014, 8, 20, Math.PI), pal.black, 0, 0.05, 0, { parent: g });
    for (const s of [-0.1, 0.1]) {
      cyl(b, pal.black, 0.055, 0.055, 0.045, s, 0.012, 0, { seg: 14, rz: Math.PI / 2, parent: g });
      cyl(b, pal.fabric, 0.045, 0.045, 0.02, s * 0.72, 0.024, 0, { seg: 14, rz: Math.PI / 2, parent: g });
    }
  };
  phones(-0.6, 0.83, dz + 0.22, 0.4);
  phones(1.0, 0.83, dz + 0.2, -0.3);
  tube(b, pal.black, [[-0.6, 0.85, dz + 0.22], [-0.3, 0.83, dz + 0.05], [-0.2, 0.9, dz - 0.15]], 0.007);
  teaGlass(r, 0.45, 0.82, dz + 0.24);
  saltShaker(r, 0.68, 0.82, dz + 0.28);
  box(b, pal.paper, 0.28, 0.012, 0.38, -1.1, 0.82, dz + 0.14, { ry: 0.2 });
  box(b, pal.velvetDark, 0.24, 0.03, 0.32, -1.45, 0.82, dz + 0.1, { ry: -0.15 });
  addDeskLamp(b, pal, -1.5, 0.82, dz - 0.15, 0.7, 6);
  addChair(b, pal, -0.9, dz + 0.9, 0.1, pal.fabricBlue);
  b.colliderAt(-0.9, dz + 0.9, 0.5, 0.5);
  person(r, 'pod-operator', { coat: 0x4a5240, accent: 0x7a8468, legs: 0x26281e, hat: 'none', hatColor: 0, prop: 'none', glasses: true, age: 'young', build: 'slim' }, -0.9, dz + 0.86, Math.PI + 0.1, 'type', true);

  /* ── mapa miasta z lampkami i dwanaście zegarów ── */
  framed(r, cityLampMap(), 3.6, 2.1, 0, 2.15, -hd, 0, pal.ironDark);
  const lamps: THREE.Mesh[] = [];
  const lampRoot = live(b);
  const lampOn = glowMaterialOnce(0xff9a3a);
  const lampOff = mat(r, 0x3a2412, 0.6);
  const lampXY: Array<[number, number]> = [[-0.2, 2.6], [-0.95, 2.3], [0.65, 2.35], [0.0, 2.9], [-1.4, 1.35], [0.75, 1.55], [1.3, 2.0], [-0.45, 1.8], [0.25, 2.15]];
  for (const [x, y] of lampXY) {
    cyl(b, pal.brass, 0.038, 0.038, 0.03, x, y - 0.015, -hd + 0.05, { seg: 10, rx: Math.PI / 2 });
    lamps.push(meshAt(b, b.sphereGeo(0.028, 8), lampOn, x, y, -hd + 0.072, { parent: lampRoot }));
  }
  b.updaters.push((t) => {
    const k = Math.floor(t * 1.6);
    for (let i = 0; i < lamps.length; i++) lamps[i].material = ((k * 7 + i * 5) % 11) < 5 ? lampOn : lampOff;
  });
  const face = painted(clockFace(), { glow: 0.2 });
  for (let i = 0; i < 12; i++) {
    const left = i < 6;
    const x = left ? -6.6 + (i % 3) * 0.75 : 2.75 + (i % 3) * 0.75;
    const y = (i % 6) < 3 ? 2.9 : 2.1;
    addClock(r, face, x, y, -hd + 0.01, 0, 0.24, (i * 5 + 2) % 12, (i * 13 + 7) % 60, i % 4 !== 0);
  }

  /* ── zaklejone okno, szafa, kable, rurociąg ── */
  const paper = canvasTexture(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#c3b58e';
    ctx.fillRect(0, 0, w, h);
    const rnd = makeRng(8);
    ctx.fillStyle = 'rgba(40,30,20,0.5)';
    for (let col = 0; col < 4; col++) {
      ctx.font = '900 22px Georgia, serif';
      ctx.fillText(['TRYBUNA', 'KURIER', 'PLAN 5-LETNI', 'SPORT'][col], 14 + col * 126, 30 + (col % 2) * 22);
      for (let y = 70; y < h - 10; y += 11) ctx.fillRect(14 + col * 126, y, 70 + rnd() * 40, 4);
    }
    ctx.strokeStyle = 'rgba(160,120,60,0.85)';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(10, 10);
    ctx.lineTo(w - 10, h - 10);
    ctx.moveTo(w - 10, 10);
    ctx.lineTo(10, h - 10);
    ctx.stroke();
  });
  // okienko piwniczne nad regałami, po zachodniej stronie
  framed(r, paper, 2.0, 1.05, -hw, 2.95, 0, Math.PI / 2, pal.ironDark);
  framed(r, paper, 2.0, 1.05, hw, 2.95, -2.2, -Math.PI / 2, pal.ironDark);
  for (const s of [-1, 1]) {
    tube(b, pal.black, [[s * 7.7, 2.5, -6], [s * 7.5, H - 0.34, -3], [s * 6.2, H - 0.3, -4.5], [s * 4.0, H - 0.34, -6.4], [s * 2.0, H - 0.6, -7.8]], 0.03);
    tube(b, pal.black, [[s * 5.1, 2.34, -3], [s * 6.0, H - 0.3, -2], [s * 7.6, 2.4, -1]], 0.02);
  }
  cyl(b, pal.rust, 0.11, 0.11, hw * 2, 0, 0, 0, { seg: 12 }).position.set(0, H - 0.42, hd - 0.3);
  b.group.children[b.group.children.length - 1].rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const x = s * 4.6;
    rbox(b, pal.tinBlueDark, 0.9, 1.9, 0.55, x, 0, hd - 0.35, { r: 0.02 });
    for (let i = 0; i < 4; i++) rbox(b, pal.steel, 0.2, 0.025, 0.02, x, 0.35 + i * 0.44, hd - 0.64, { r: 0.006 });
    b.colliderAt(x, hd - 0.35, 0.95, 0.6);
  }
  // stolik pod czajnik przy wejściu
  rbox(b, pal.woodDark, 0.8, 0.72, 0.5, -2.6, 0, hd - 0.35, { r: 0.02 });
  lathe(b, pal.enamelWhite, [[0, 0], [0.11, 0], [0.13, 0.08], [0.08, 0.18], [0.02, 0.21], [0, 0.23]], -2.75, 0.72, hd - 0.35, 16);
  breadAndSalt(r, -2.38, 0.72, hd - 0.36);
  addSteam(b, -2.75, 0.97, hd - 0.35, 0.09);
  b.colliderAt(-2.6, hd - 0.35, 0.85, 0.55);
  framed(r, signTexture(['CISZA W ETERZE', 'NIE ZNACZY CISZA NA SALI'], { w: 640, h: 200, bg: '#c9bd98', color: '#5a140f', border: '#5a140f', font: '"Courier New", monospace' }), 1.6, 0.5, 2.9, 2.4, hd, Math.PI);
  radioSet(r, 1.55, 0.82, dz - 0.2, -0.3);
  saltBloom(b, hw - 0.01, 3.1, 5.2, -Math.PI / 2, 2.4, 1.2, 19);
  saltBloom(b, -hw + 0.01, 3.0, -6.6, Math.PI / 2, 2.0, 1.4, 27);
  for (const [x, z] of [[0, -4.6], [-2.6, 0], [2.6, 0], [0, 3.6]] as const) pendant(r, x, z, H, 2.75, 0x3a463c);
  pointLight(b, 0xffd49a, 16, 10, 0, 2.6, -4.2);
  pointLight(b, 0xd8e6c8, 12, 10, -3.0, 2.8, 0);
  pointLight(b, 0xd8e6c8, 12, 10, 3.0, 2.8, 0);
  pointLight(b, 0xffc27a, 9, 8, -6.0, 2.8, 2.5);
  pointLight(b, 0xffc27a, 9, 8, 6.0, 2.8, 2.5);
  addDust(b, 0, 2.1, -3.0, 4, 1.8, 4, 80);
  return b;
}

/* ═══════════════════════════════ WARSZTAT BOGDANA ═══════════════════════════════ */

function calendarTexture(): THREE.CanvasTexture {
  return canvasTexture(384, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e8e2d0';
    ctx.fillRect(0, 0, w, h);
    const sky = ctx.createLinearGradient(0, 20, 0, 260);
    sky.addColorStop(0, '#5d86ad');
    sky.addColorStop(1, '#c4d6df');
    ctx.fillStyle = sky;
    ctx.fillRect(20, 20, w - 40, 250);
    ctx.fillStyle = '#56636e';
    ctx.beginPath();
    ctx.moveTo(20, 230);
    ctx.lineTo(120, 90);
    ctx.lineTo(190, 180);
    ctx.lineTo(260, 70);
    ctx.lineTo(w - 20, 220);
    ctx.lineTo(w - 20, 270);
    ctx.lineTo(20, 270);
    ctx.fill();
    ctx.fillStyle = '#eef2f2';
    ctx.beginPath();
    ctx.moveTo(228, 115);
    ctx.lineTo(260, 70);
    ctx.lineTo(296, 112);
    ctx.fill();
    ctx.fillStyle = '#3f5a34';
    ctx.fillRect(20, 240, w - 40, 30);
    ctx.fillStyle = '#7d231c';
    ctx.textAlign = 'center';
    ctx.font = '900 34px Georgia, serif';
    ctx.fillText('TATRY · 1987', w / 2, 318);
    ctx.fillStyle = '#26221c';
    ctx.font = '700 22px "Courier New", monospace';
    for (let d = 0; d < 31; d++) ctx.fillText(String(d + 1), 56 + (d % 7) * 45, 362 + Math.floor(d / 7) * 32);
    ctx.strokeStyle = '#a8241c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(56 + 45, 362 + 24, 17, 0, Math.PI * 2);
    ctx.stroke();
  });
}

function buildWorkshop(def: InteriorDef): Builder {
  const r = room(4200);
  const { b, pal } = r;
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: stoneFloorTexture(b.rnd, ['#77736a', '#6e6a61', '#7d786d'], 4, 4, 4, 3, '#4a463e'), roughness: 0.9 }), 'concrete');
  const brick = canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rnd = makeRng(212);
      ctx.fillStyle = '#8d8372';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        for (let x = -((y / 32) % 2) * 32; x < w; x += 64) {
          ctx.fillStyle = ['#8a4632', '#7c3e2e', '#955038', '#6f382a'][Math.floor(rnd() * 4)];
          ctx.fillRect(x + 3, y + 3, 58, 26);
        }
      }
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = `rgba(20,15,10,${rnd() * 0.14})`;
        ctx.fillRect(rnd() * w, rnd() * h, rnd() * 18, rnd() * 10);
      }
    },
    9,
    2.4,
  );
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: brick, roughness: 0.95 }), 'brick', 1.5);
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat: pal.concreteDark,
    wainscotMat: mat(r, 0x5f7880, 0.85),
    wainscotH: 1.1,
    beam: { mat: pal.rustDark, along: 'x', spacing: 4.5, w: 0.22, h: 0.3 },
  });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.ironDark, intensity: 12 });

  const yellow = mat(r, 0xc9981f, 0.7);
  const oil = mat(r, 0x1c1a17, 0.45);
  const red = mat(r, 0x9a2d20, 0.55, 0.2);
  const rubber = mat(r, 0x161718, 0.94);

  /* ── kanał (prawdziwe zagłębienie) i podnośnik z autem ── */
  const floor = b.group.getObjectByName('floor')!;
  floor.removeFromParent();
  const pit = { x0: 5.95, x1: 7.05, z0: -0.1, z1: 4.5, depth: 1.25 };
  const slab = (x0: number, x1: number, z0: number, z1: number): void => {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    const uv = geo.attributes.uv;
    const pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (pos.getX(i) + (x0 + x1) / 2 + hw) / (hw * 2), (pos.getY(i) - (z0 + z1) / 2 + hd) / (hd * 2));
    }
    meshAt(b, geo, floorMat, (x0 + x1) / 2, 0, (z0 + z1) / 2, { rx: -Math.PI / 2 });
  };
  slab(-hw, pit.x0, -hd, hd);
  slab(pit.x1, hw, -hd, hd);
  slab(pit.x0, pit.x1, -hd, pit.z0);
  slab(pit.x0, pit.x1, pit.z1, hd);
  const pw = pit.x1 - pit.x0;
  const pl = pit.z1 - pit.z0;
  const pmx = (pit.x0 + pit.x1) / 2;
  const pmz = (pit.z0 + pit.z1) / 2;
  const pitWall = mat(r, 0x45433d, 0.96);
  box(b, pitWall, 0.08, pit.depth, pl, pit.x0 - 0.04, -pit.depth, pmz);
  box(b, pitWall, 0.08, pit.depth, pl, pit.x1 + 0.04, -pit.depth, pmz);
  box(b, pitWall, pw, pit.depth, 0.08, pmx, -pit.depth, pit.z0 - 0.04);
  box(b, pitWall, pw, pit.depth, 0.08, pmx, -pit.depth, pit.z1 + 0.04);
  box(b, oil, pw, 0.05, pl, pmx, -pit.depth - 0.05, pmz);
  for (let i = 0; i < 5; i++) box(b, pal.concrete, pw - 0.04, 0.25 * (5 - i) - 0.02, 0.26, pmx, -pit.depth, pit.z1 - 0.13 - i * 0.26);
  for (const x of [pit.x0 - 0.07, pit.x1 + 0.07]) box(b, yellow, 0.14, 0.03, pl + 0.28, x, 0, pmz);
  for (const z of [pit.z0 - 0.07, pit.z1 + 0.07]) box(b, yellow, pw, 0.03, 0.14, pmx, 0, z);
  box(b, glowMaterialOnce(0xffd58a), 0.03, 0.1, 0.5, pit.x0 + 0.02, -0.55, pmz - 0.6);
  cyl(b, pal.steel, 0.24, 0.2, 0.08, pmx, -pit.depth, pmz - 1.2, { seg: 14 });
  // dwie kolumny i ramiona
  const liftZ = 2.1;
  const liftH = 1.55;
  for (const x of [4.95, 8.05]) {
    rbox(b, red, 0.3, 3.1, 0.36, x, 0, liftZ, { r: 0.04 });
    rbox(b, pal.iron, 0.55, 0.05, 0.7, x, 0, liftZ, { r: 0.012 });
    cyl(b, pal.chrome, 0.035, 0.035, 2.5, x + (x < 6.5 ? 0.18 : -0.18), 0.3, liftZ, { seg: 10 });
    const inner = x < 6.5 ? 5.55 : 7.45;
    for (const s of [-1.05, 1.05]) {
      tube(b, red, [[x, liftH - 0.14, liftZ], [inner, liftH - 0.1, liftZ + s]], 0.06);
      cyl(b, rubber, 0.09, 0.09, 0.07, inner, liftH - 0.06, liftZ + s, { seg: 12 });
    }
  }
  rbox(b, red, 3.4, 0.16, 0.16, 6.5, 3.1, liftZ, { r: 0.03 });
  const car = buildDetailedVehicle('fiat125p', createDefaultVehicleMaterials(), { color: 0x8c8f7a, wear: 0.55 });
  car.root.position.set(6.5, liftH + 0.02, liftZ);
  car.root.rotation.set(0, 0, 0);
  car.root.userData.live = true;
  b.add(car.root);
  // biały nalot soli na progach auta
  for (const s of [-0.78, 0.78]) for (let i = 0; i < 7; i++) sphere(b, pal.salt, 0.055, 6.5 + s, liftH + 0.34 + (i % 3) * 0.02, liftZ - 0.9 + i * 0.3, 0.35, 0.5, 1.4, { seg: 6 });
  b.collider(4.7, 8.3, pit.z0 - 0.25, pit.z1 + 0.15);
  person(r, 'war-czeladnik', { coat: 0x3a5068, accent: 0x6a8098, legs: 0x26344a, hat: 'cap', hatColor: 0x2a3a52, prop: 'none', age: 'young', build: 'slim', stubble: true }, 8.75, 3.6, -Math.PI / 2 - 0.25, 'work', false);
  b.colliderAt(8.75, 3.6, 0.55, 0.55);

  /* ── regały z częściami (wschód) i opony ── */
  const rack = (z: number, seed: number): void => {
    const rnd = makeRng(seed);
    const x = hw - 0.36;
    for (const s of [-0.95, 0.95]) for (const sx of [-0.28, 0.28]) box(b, pal.tinBlueDark, 0.05, 2.5, 0.05, x + sx, 0, z + s);
    for (const y of [0.15, 0.85, 1.55, 2.25]) {
      rbox(b, pal.steel, 0.64, 0.035, 1.96, x, y, z, { r: 0.008 });
      for (let u = -0.75; u < 0.8; u += 0.42) {
        const k = Math.floor(rnd() * 5);
        const yy = y + 0.035;
        if (k === 0) rbox(b, mat(r, 0x8a6e48), 0.45, 0.26 + rnd() * 0.12, 0.34, x, yy, z + u, { r: 0.012, ry: rnd() * 0.2 - 0.1 });
        else if (k === 1) {
          cyl(b, pal.chrome, 0.15, 0.15, 0.07, x, yy, z + u, { seg: 18 });
          cyl(b, pal.iron, 0.06, 0.06, 0.1, x, yy + 0.07, z + u, { seg: 12 });
        } else if (k === 2) {
          for (let i = 0; i < 3; i++) lathe(b, i % 2 ? red : yellow, [[0, 0], [0.065, 0], [0.065, 0.2], [0.025, 0.23], [0.025, 0.27], [0, 0.27]], x + 0.05 - (i % 2) * 0.16, yy, z + u - 0.1 + i * 0.1, 12);
        } else if (k === 3) {
          rbox(b, pal.iron, 0.36, 0.2, 0.32, x, yy, z + u, { r: 0.05 });
          for (let i = 0; i < 4; i++) cyl(b, pal.steelLight, 0.03, 0.03, 0.1, x, yy + 0.2, z + u - 0.11 + i * 0.075, { seg: 8 });
        } else meshAt(b, new THREE.TorusGeometry(0.15, 0.04, 8, 18), rubber, x, yy + 0.04, z + u, { rx: Math.PI / 2 });
      }
    }
    b.colliderAt(x, z, 0.7, 2.05);
  };
  rack(-1.4, 5);
  rack(0.8, 6);
  rack(6.4, 7);
  for (const [x, z, n] of [[11.3, 3.3, 4], [11.3, 4.2, 3], [10.5, 8.3, 5]] as const) {
    for (let i = 0; i < n; i++) {
      meshAt(b, new THREE.TorusGeometry(0.27, 0.11, 10, 22), rubber, x, 0.11 + i * 0.215, z, { rx: Math.PI / 2 });
      if (i === n - 1) cyl(b, pal.steelLight, 0.15, 0.15, 0.08, x, 0.08 + i * 0.215, z, { seg: 16 });
    }
    b.colliderAt(x, z, 0.78, 0.78);
  }

  /* ── kompresor ── */
  const kx = 3.6;
  const kz = -hd + 0.55;
  cyl(b, mat(r, 0x2f5a4a, 0.55, 0.3), 0.34, 0.34, 1.3, 0, 0, 0, { seg: 22, rz: Math.PI / 2 }).position.set(kx, 0.52, kz);
  for (const s of [-0.65, 0.65]) sphere(b, mat(r, 0x2f5a4a, 0.55, 0.3), 0.34, kx + s, 0.52, kz, 0.45, 1, 1, { seg: 18 });
  for (const s of [-0.5, 0.5]) box(b, pal.iron, 0.1, 0.2, 0.55, kx + s, 0, kz);
  const motor = live(b, kx - 0.05, 0.86, kz);
  rbox(b, pal.ironDark, 0.5, 0.28, 0.32, 0, 0, 0, { r: 0.07, parent: motor });
  for (let i = 0; i < 6; i++) rbox(b, pal.steel, 0.02, 0.32, 0.36, -0.2 + i * 0.08, -0.01, 0, { r: 0.006, parent: motor });
  cyl(b, pal.enamelWhite, 0.09, 0.09, 0.04, kx + 0.5, 0.98, kz + 0.08, { seg: 18, rx: Math.PI / 2 });
  tube(b, rubber, [[kx + 0.6, 0.8, kz + 0.2], [kx + 1.0, 0.15, kz + 0.6], [kx + 0.6, 0.04, kz + 1.0], [kx + 1.3, 0.04, kz + 1.1]], 0.022);
  b.updaters.push((t) => {
    const on = t % 14 < 5;
    motor.position.y = 0.86 + (on ? Math.sin(t * 60) * 0.004 : 0);
  });
  b.colliderAt(kx, kz, 1.75, 0.75);

  /* ── stół warsztatowy i tablica narzędzi (północ) ── */
  rbox(b, pal.woodMid, 3.2, 0.09, 0.75, 0, 0.84, -hd + 0.42, { r: 0.02 });
  for (const x of [-1.45, 0, 1.45]) rbox(b, pal.tinBlueDark, 0.14, 0.84, 0.65, x, 0, -hd + 0.42, { r: 0.015 });
  b.colliderAt(0, -hd + 0.42, 3.25, 0.8);
  rbox(b, pal.woodDark, 3.2, 1.3, 0.05, 0, 1.3, -hd + 0.04, { r: 0.01 });
  for (let i = 0; i < 9; i++) {
    const x = -1.35 + i * 0.34;
    const len = 0.34 + (i % 4) * 0.09;
    box(b, pal.chrome, 0.045, len, 0.025, x, 2.4 - len, -hd + 0.09);
    meshAt(b, new THREE.TorusGeometry(0.05 + (i % 3) * 0.012, 0.016, 6, 14, Math.PI * 1.6), pal.chrome, x, 2.4 - len - 0.03, -hd + 0.09, { rz: -Math.PI * 0.3 });
    sphere(b, pal.iron, 0.018, x, 2.45, -hd + 0.09, 1, 1, 1, { seg: 6 });
  }
  rbox(b, red, 0.55, 0.24, 0.3, -1.1, 0.93, -hd + 0.4, { r: 0.03 });
  cyl(b, pal.iron, 0.1, 0.12, 0.2, 0.9, 0.93, -hd + 0.5, { seg: 14 });
  addDeskLamp(b, pal, 0.3, 0.93, -hd + 0.35, 0, 6);
  framed(r, calendarTexture(), 0.66, 0.88, 2.35, 2.0, -hd, 0);
  framed(r, poster('SYRENA SPORT', 'prototyp · Żerań 1960', '#c9b98c', '#8a2a1c', 'plan', 60), 0.8, 1.12, -2.6, 2.1, -hd, 0);

  /* ── długie czarne coś pod plandeką (północny wschód) ── */
  const tarp = mat(r, 0x14161a, 0.82);
  const cx = 7.3;
  const cz = -7.5;
  rbox(b, tarp, 4.3, 0.62, 1.75, cx, 0.12, cz, { r: 0.28 });
  rbox(b, tarp, 1.9, 0.55, 1.5, cx + 0.35, 0.55, cz, { r: 0.27 });
  for (const s of [-1.5, 1.45]) for (const sz of [-0.75, 0.75]) meshAt(b, new THREE.TorusGeometry(0.22, 0.1, 8, 18), rubber, cx + s, 0.31, cz + sz);
  for (let i = 0; i < 9; i++) sphere(b, tarp, 0.22, cx - 1.9 + i * 0.47, 0.2, cz + 0.86, 1.2, 1.0 + (i % 3) * 0.25, 0.3, { seg: 8 });
  b.colliderAt(cx, cz, 4.5, 2.0);

  /* ── stoliki przy tropach: szkic i puszka lakieru ── */
  rbox(b, pal.woodPale, 0.95, 0.05, 0.65, 9.55, 0.76, -4.25);
  for (const s of [-0.4, 0.4]) box(b, pal.woodDark, 0.06, 0.76, 0.5, 9.55 + s, 0, -4.25);
  planeMesh(
    b,
    painted(
      canvasTexture(384, 256, (ctx) => {
        ctx.fillStyle = '#d9c9a0';
        ctx.fillRect(0, 0, 384, 256);
        ctx.strokeStyle = '#4a3a28';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(30, 180);
        ctx.quadraticCurveTo(50, 130, 140, 122);
        ctx.quadraticCurveTo(200, 60, 270, 100);
        ctx.quadraticCurveTo(350, 130, 360, 180);
        ctx.lineTo(30, 180);
        ctx.stroke();
        for (const x of [100, 290]) {
          ctx.beginPath();
          ctx.arc(x, 182, 28, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(150,120,50,0.3)';
        ctx.beginPath();
        ctx.arc(300, 60, 36, 0, Math.PI * 2);
        ctx.fill();
      }),
    ),
    0.55,
    0.37,
    9.5,
    0.815,
    -4.22,
    { rx: -Math.PI / 2, rz: 0.2 },
  );
  b.colliderAt(9.55, -4.25, 1.0, 0.7);
  const stool = (x: number, z: number): void => {
    cyl(b, pal.woodMid, 0.24, 0.24, 0.05, x, 0.55, z, { seg: 18 });
    for (let i = 0; i < 3; i++) cyl(b, pal.iron, 0.022, 0.022, 0.56, x + Math.cos(i * 2.1) * 0.15, 0, z + Math.sin(i * 2.1) * 0.15, { seg: 6 });
  };
  stool(-9.15, -3.55);
  const orange = mat(r, 0xd4661e, 0.4, 0.2);
  cyl(b, orange, 0.11, 0.11, 0.24, -9.15, 0.6, -3.55, { seg: 18 });
  meshAt(b, new THREE.TorusGeometry(0.11, 0.008, 6, 18), pal.chrome, -9.15, 0.84, -3.55, { rx: Math.PI / 2 });
  sphere(b, orange, 0.09, -9.02, 0.01, -3.35, 1.4, 0.06, 1);
  b.colliderAt(-9.15, -3.55, 0.5, 0.5);

  /* ── kantorek za kocem (północny zachód) ── */
  const blanket = mat(r, 0x7a3a2c, 0.98);
  const stripe = mat(r, 0xc8a860, 0.98);
  cyl(b, pal.iron, 0.02, 0.02, 2.8, -10.6, 0, 0, { seg: 8, rz: Math.PI / 2 }).position.set(-10.6, 2.45, -6.2);
  for (let i = 0; i < 9; i++) {
    const x = -hw + 0.12 + i * 0.16;
    cyl(b, blanket, 0.095, 0.11, 2.2, x, 0.2, -6.2 + (i % 2) * 0.07, { seg: 10 });
    cyl(b, stripe, 0.108, 0.112, 0.12, x, 0.55, -6.2 + (i % 2) * 0.07, { seg: 10, open: true });
  }
  b.collider(-hw, -10.55, -6.35, -6.05);
  rbox(b, pal.fabricBlue, 1.9, 0.42, 0.85, -10.85, 0, -8.45, { r: 0.12 });
  meshAt(b, new THREE.TorusGeometry(0.17, 0.065, 10, 22), pal.velvetRed, -11.4, 0.52, -8.45, { rx: -Math.PI / 2 + 0.3 });
  b.colliderAt(-10.85, -8.45, 2.0, 0.9);
  rbox(b, pal.woodMid, 0.8, 0.55, 0.6, -9.3, 0, -8.55, { r: 0.03 });
  mug(r, -9.45, 0.55, -8.5, 0x3a5a7a);
  mug(r, -9.15, 0.55, -8.6, 0xa8443a);
  b.colliderAt(-9.3, -8.55, 0.85, 0.65);
  framed(r, signTexture(['LUSIA', '1938 – 1983'], { w: 384, h: 460, bg: '#cdbd94', color: '#3a2a18' }), 0.4, 0.48, -hw, 1.65, -7.8, Math.PI / 2, pal.brass);

  /* ── kącik z kawą (południowy wschód) ── */
  rbox(b, pal.woodPale, 1.5, 0.06, 0.8, 8.6, 0.74, 7.2);
  for (const sx of [-0.68, 0.68]) for (const sz of [-0.33, 0.33]) box(b, pal.woodDark, 0.07, 0.74, 0.07, 8.6 + sx, 0, 7.2 + sz);
  addChair(b, pal, 8.6, 8.0, 0, pal.woodMid);
  addChair(b, pal, 7.5, 7.2, -Math.PI / 2, pal.woodMid);
  lathe(b, pal.enamelWhite, [[0, 0], [0.12, 0], [0.14, 0.1], [0.09, 0.2], [0.03, 0.23], [0, 0.26]], 8.15, 0.8, 7.05, 16);
  tube(b, pal.enamelWhite, [[8.26, 0.88, 7.05], [8.38, 0.96, 7.05], [8.42, 1.04, 7.05]], 0.018);
  addSteam(b, 8.44, 1.06, 7.05, 0.08);
  lathe(b, mat(r, 0x6a6e66, 0.5, 0.5), [[0, 0], [0.07, 0], [0.07, 0.17], [0, 0.17]], 8.6, 0.8, 6.95, 16);
  mug(r, 8.75, 0.8, 7.35, 0x3a5a7a);
  mug(r, 9.05, 0.8, 7.15, 0xa8443a);
  breadAndSalt(r, 8.25, 0.8, 7.4);
  radioSet(r, 9.05, 0.8, 6.9, 0.2);
  b.colliderAt(8.6, 7.2, 1.55, 0.85);
  b.colliderAt(8.6, 8.0, 0.5, 0.5);
  b.colliderAt(7.5, 7.2, 0.5, 0.5);
  person(r, 'war-klient', { coat: 0x6a6048, accent: 0x9a8a60, legs: 0x2e2a20, hat: 'fedora', hatColor: 0x3a3226, prop: 'none', mustache: true, age: 'older', hair: 0x8a847a }, 7.53, 7.2, Math.PI / 2, 'drink', true);
  framed(r, poster('BHP', 'nie stój pod autem', '#d8c060', '#2a2418', 'fist', 71), 0.6, 0.84, -hw, 2.0, 4.0, Math.PI / 2);

  /* ── zachodnia strona: silnik na stojaku, żuraw, kołpaki i błotniki na ścianie ── */
  const ex = -6.9;
  const ez = 0.9;
  for (const s of [-0.34, 0.34]) rbox(b, yellow, 0.09, 0.07, 0.95, ex + s, 0, ez, { r: 0.02 });
  rbox(b, yellow, 0.6, 0.07, 0.09, ex, 0.02, ez - 0.4, { r: 0.02 });
  rbox(b, yellow, 0.1, 0.72, 0.1, ex, 0.04, ez - 0.4, { r: 0.02 });
  tube(b, yellow, [[ex, 0.7, ez - 0.4], [ex, 0.8, ez - 0.15], [ex, 0.8, ez]], 0.05);
  rbox(b, pal.iron, 0.62, 0.36, 0.5, ex, 0.62, ez + 0.1, { r: 0.08 });
  rbox(b, red, 0.54, 0.13, 0.26, ex, 0.98, ez + 0.1, { r: 0.05 });
  for (let i = 0; i < 4; i++) {
    cyl(b, pal.steelLight, 0.035, 0.035, 0.1, ex - 0.2 + i * 0.133, 1.11, ez + 0.1, { seg: 10 });
    tube(b, pal.rust, [[ex - 0.2 + i * 0.133, 0.82, ez + 0.36], [ex - 0.2 + i * 0.133, 0.7, ez + 0.46], [ex, 0.55, ez + 0.5]], 0.03);
  }
  cyl(b, pal.chrome, 0.17, 0.17, 0.08, 0, 0, 0, { seg: 20, rz: Math.PI / 2 }).position.set(ex + 0.36, 0.82, ez + 0.1);
  b.colliderAt(ex, ez, 0.9, 1.15);
  // żuraw do wyjmowania silników
  const hx = -9.6;
  for (const s of [-0.45, 0.45]) rbox(b, red, 1.5, 0.09, 0.1, hx + 0.3, 0.06, -0.9 + s, { r: 0.02 });
  rbox(b, red, 0.14, 1.9, 0.14, hx - 0.35, 0.1, -0.9, { r: 0.03 });
  tube(b, red, [[hx - 0.35, 1.95, -0.9], [hx + 0.2, 2.15, -0.9], [hx + 0.95, 2.05, -0.9]], 0.06);
  cyl(b, pal.iron, 0.008, 0.008, 0.62, hx + 0.93, 1.42, -0.9, { seg: 6 });
  meshAt(b, new THREE.TorusGeometry(0.07, 0.018, 6, 14, Math.PI * 1.5), pal.steel, hx + 0.93, 1.36, -0.9);
  b.colliderAt(hx + 0.2, -0.9, 1.7, 1.1);
  for (let i = 0; i < 12; i++) {
    const z = -3.4 + (i % 6) * 0.62;
    const y = 2.55 - Math.floor(i / 6) * 0.62;
    lathe(b, i % 5 === 2 ? pal.steelLight : pal.chrome, [[0.24, 0], [0.21, 0.025], [0.14, 0.03], [0.09, 0.07], [0, 0.085]], 0, 0, 0, 22).position.set(-hw + 0.03, y, z);
    b.group.children[b.group.children.length - 1].rotation.z = -Math.PI / 2;
  }
  rbox(b, mat(r, 0x6a8a6a, 0.6, 0.2), 0.1, 0.55, 1.5, -hw + 0.1, 1.95, 2.1, { r: 0.05, rx: 0.05 });
  rbox(b, mat(r, 0xa8b0a0, 0.6, 0.2), 0.1, 0.45, 1.3, -hw + 0.09, 1.25, 2.3, { r: 0.05, rx: -0.04 });

  /* ── beczki, wózek narzędziowy, plamy, lampa przenośna ── */
  for (const [x, z, c] of [[-11.35, 0.4, 0x35507a], [-11.35, 1.2, 0x7a4a26], [-11.3, -1.4, 0x3f5a3a]] as const) {
    lathe(b, mat(r, c, 0.55, 0.35), [[0, 0], [0.31, 0], [0.33, 0.02], [0.31, 0.3], [0.33, 0.32], [0.31, 0.6], [0.33, 0.62], [0.31, 0.88], [0.29, 0.9], [0, 0.9]], x, 0, z, 22);
    b.colliderAt(x, z, 0.7, 0.7);
  }
  rbox(b, red, 0.75, 0.62, 0.45, -1.3, 0.18, 3.2, { r: 0.03 });
  for (let i = 0; i < 3; i++) rbox(b, pal.chrome, 0.6, 0.022, 0.02, -1.3, 0.34 + i * 0.17, 3.44, { r: 0.006 });
  for (const sx of [-0.3, 0.3]) for (const sz of [-0.16, 0.16]) cyl(b, rubber, 0.07, 0.07, 0.05, -1.3 + sx, 0, 3.2 + sz, { seg: 10, rz: Math.PI / 2 }).position.y = 0.09;
  for (let i = 0; i < 4; i++) cyl(b, pal.chrome, 0.016, 0.016, 0.3, 0, 0, 0, { seg: 8, rz: Math.PI / 2, ry: i * 0.3 }).position.set(-1.45 + i * 0.12, 0.82, 3.2);
  b.colliderAt(-1.3, 3.2, 0.8, 0.5);
  const stain = canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(8,6,4,0.8)');
    g.addColorStop(0.7, 'rgba(8,6,4,0.45)');
    g.addColorStop(1, 'rgba(8,6,4,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  const stainMat = painted(stain, { transparent: true, roughness: 0.5 });
  for (const [x, z, s] of [[-2.4, -3.2, 1.4], [6.3, -1.0, 1.1], [0.6, 2.4, 0.7], [-6.2, 1.4, 1.0], [3.4, -6.4, 0.8]] as const) planeMesh(b, stainMat, s, s * 0.8, x, 0.006, z, { rx: -Math.PI / 2 });
  // ręczna lampa na kablu przy kanale
  tube(b, rubber, [[5.2, 3.0, 2.2], [5.4, 1.2, 3.6], [5.5, 0.04, 4.4], [4.2, 0.03, 5.2]], 0.014);
  saltBloom(b, -hw + 0.02, 2.7, -0.4, Math.PI / 2, 2.6, 1.6, 13);
  saltBloom(b, hw - 0.02, 3.2, 3.6, -Math.PI / 2, 2.0, 1.2, 14);
  // worek soli drogowej
  rbox(b, mat(r, 0xa89a78, 0.98), 0.5, 0.62, 0.38, 10.9, 0, -3.0, { r: 0.16, rz: 0.06 });
  sphere(b, pal.salt, 0.3, 10.45, 0.02, -2.85, 1, 0.18, 0.9, { seg: 12 });
  b.colliderAt(10.9, -3.0, 0.6, 0.5);

  /* ── auto na stanowisku renowacji (JobsWorld) dostaje kolizję, gdy stoi ── */
  const bayBox = { minX: 999, maxX: 999.1, minZ: 999, maxZ: 999.1 };
  b.colliders.push(bayBox);
  b.updaters.push(() => {
    const bay = b.group.parent?.getObjectByName('jobs-bay');
    let car = false;
    if (bay) for (let i = 0; i < bay.children.length; i++) if (!(bay.children[i] as THREE.Mesh).isMesh) car = true;
    bayBox.minX = car ? -8.7 : 999;
    bayBox.maxX = car ? -4.1 : 999.1;
    bayBox.minZ = car ? 4.75 : 999;
    bayBox.maxZ = car ? 6.65 : 999.1;
  });

  for (const [x, z] of [[-6.4, 5.7], [6.5, 2.1], [0, -6.6], [8.6, 7.2], [-3, 3.4]] as const) pendant(r, x, z, H, 3.35, 0x2e4a54);
  addHangingBulb(b, pal, -9.6, -7.4, H, 2.6, { intensity: 8, distance: 7, sway: 0.01, seed: 3.3, shadeR: 0.2 }).pivot.userData.live = true;
  pointLight(b, 0xffd9a4, 42, 16, -3.4, 3.4, -2.6);
  pointLight(b, 0xffd9a4, 26, 13, 6.2, 3.3, 2.6);
  pointLight(b, 0xffd9a4, 30, 14, 4.2, 3.6, -5.4);
  pointLight(b, 0xffc27a, 28, 13, -8.0, 3.2, 2.6);
  pointLight(b, 0xffe4b8, 24, 13, 1.0, 3.6, 4.0);
  pointLight(b, 0xffd58a, 3, 3, 6.5, -0.4, 2.0);
  addDust(b, -3.4, 2.4, -3.0, 4.5, 2.2, 4, 90);
  return b;
}
