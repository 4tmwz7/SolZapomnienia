/**
 * Żywy świat: ludzie przy swoich sprawach, zwierzęta, ruch uliczny i drobiazgi przy drogach,
 * strumieniowane wokół gracza. Pule mają stałą wielkość (InstancedMesh), sceny są deterministyczne
 * (WorldLifeSites), a symulacja liczy się z zegara. Pełna aktywność do ok. 250 m, dalej same postacie
 * w bezruchu, poza zasięgiem komórek nic.
 */
import * as THREE from 'three';
import { twoFaced } from './twoFaced';
import { cullInstances, instancesChanged } from './InstanceCulling';
import { inCity } from '../data/cityStreets';
import { LIFE_BARKS, LIFE_NIGHT_BARKS } from '../data/worldLife';
import type { WeatherKind } from '../types/game';
import type { AmbientActors } from './AmbientLife';
import { GROUND, pushFromBox, pushFromCircle, type CollisionWorld, type Point } from './Collision';
import { cityLook, createCrowd, CROWD_SIT, CROWD_STAND, CROWD_WALK, type Crowd } from './models/CrowdKit';
import { mulberry32 } from './models/MeshKit';
import { citySolid, PED_MAX, PED_WALK, PedSim, SidewalkGraph, type Threat } from './PedSim';
import { extraRoads } from './NavRoute';
import { RoadGraph, roadSources } from './RoadGraph';
import { TrafficSim, type Car } from './TrafficSim';
import type { VehicleModelKind } from './models/Vehicles';
import { CityYards } from './WorldLifeYards';
import { getTerrainHeight } from './Terrain';
import { slopeAt } from './uplands';
import { bakeVehicles, createCritterMaterial, createPropMaterial, createSignTexture, PROPS, SPECIES, type BakedVehicle, type PropKind, type Species } from './WorldLifeModels';
import { activeAt, buildCell, CELL, groundAt, SIGN_TEXTS, wet, type Cell, type Critter, type Person, type Stop } from './WorldLifeSites';

export type LifeSound = 'moo' | 'cluck' | 'bark' | 'meow' | 'wings' | 'honk' | 'crow';
export type LifeDensity = 'low' | 'medium' | 'high';

const LIMITS = {
  high: { radius: 560, people: 280, peopleDist: 330, critterDist: 420, city: 24, ring: 9, road: 4, walkers: 70 },
  medium: { radius: 450, people: 180, peopleDist: 250, critterDist: 300, city: 15, ring: 6, road: 3, walkers: 44 },
  low: { radius: 340, people: 110, peopleDist: 180, critterDist: 220, city: 9, ring: 4, road: 2, walkers: 24 },
} as const;
const PEOPLE_MAX = 280;
const AGENTS = 44;

const CRITTER_CAP: Record<Species, number> = {
  cow: 60, dog: 48, cat: 40, deer: 30, hare: 30, boar: 16, fox: 10, chamois: 18,
  pigeon: 130, hen: 110, goose: 48, duck: 90, stork: 24, crow: 120, raven: 36, bat: 40, butterfly: 90,
};
/** Zasięg rysowania gatunku (drobnica z daleka jest niewidoczna). */
const CRITTER_RANGE: Record<Species, number> = {
  cow: 560, dog: 200, cat: 130, deer: 420, hare: 180, boar: 260, fox: 220, chamois: 350,
  pigeon: 150, hen: 170, goose: 260, duck: 260, stork: 400, crow: 260, raven: 420, bat: 90, butterfly: 60,
};
const PROP_CAP: Partial<Record<PropKind, number>> = {
  bench: 160, hay: 180, fence: 220, reeds: 160, pole: 120, mushroom: 110, basket: 90, stall: 200, awning: 200,
  barrier: 40, shelter: 40, shrine: 24, fire: 24, rod: 70, stool: 40, crates: 90, kennel: 100, beater: 70, washline: 70, shovel: 70, bike: 60, umbrella: 160, flame: 30, harvester: 8,
};

/** Warianty aut: [model, lakier]. */
const FLEET: ReadonlyArray<readonly [VehicleModelKind, number | undefined]> = [
  ['maluch', 0x7d97a8], ['maluch', 0xc8a838], ['maluch', 0xa83a30], ['fiat125p', 0xc9c0a6], ['fiat125p', 0x3f5a48],
  ['polonez', 0x5a2420], ['polonez', 0x2f4a6a], ['zuk', 0x5b6147], ['nysa', 0xd4d6d0], ['star266', undefined], ['jelcz', undefined], ['autosan', 0xd6d9d4], ['ursus', undefined],
];
const BUS = 11;
const TRACTOR = 12;
const CAR_PICK = [0, 1, 2, 3, 4, 5, 6, 0, 3, 7, 8, 1, 5, 12];
const HEAVY_PICK = [9, 10, 11, 0, 3, 5, 7];

const hash = (a: number, b: number): number => {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (v: number): number => v * v * (3 - 2 * v);

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler(0, 0, 0, 'YXZ');
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const COL = new THREE.Color();

const LEVEL = { pitch: 0, roll: 0 };
const slope = { pitch: 0, roll: 0 };

function pose(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, s = 1, lean = LEVEL): void {
  Q.setFromEuler(E.set(lean.pitch, yaw, lean.roll));
  M.compose(P.set(x, y, z), Q, S.set(s, s, s));
  mesh.setMatrixAt(i, M);
}

/** Pule przepisywane co klatkę; reszta stoi w miejscu. */
const MOVING_PROPS = new Set<PropKind>(['umbrella', 'flame', 'harvester', 'bike']);

interface Pool {
  mesh: THREE.InstancedMesh;
  cap: number;
  n: number;
  anim?: THREE.InstancedBufferAttribute;
}

export class WorldLife {
  readonly group = new THREE.Group();
  onSound: ((kind: LifeSound, volume: number) => void) | null = null;

  private readonly time = { value: 0 };
  private readonly cells = new Map<number, Cell>();
  private queue: Array<[number, number]> = [];
  private center = '';
  private density: LifeDensity = 'high';
  private dirty = true;
  private disposed = false;

  private readonly crowd: Crowd = createCrowd(PEOPLE_MAX);
  private readonly owners: Array<Person | null> = new Array(PEOPLE_MAX).fill(null);
  private readonly freeSlots: [number[], number[]] = [[], []];
  private readonly critters = new Map<Species, Pool>();
  private readonly props = new Map<PropKind, Pool>();
  private readonly signs: Pool[] = [];
  private readonly fleet: BakedVehicle[];
  private readonly cars: Array<{ body: Pool; lamps: Pool; low: Pool }> = [];
  private readonly yards: CityYards;
  private traffics: TrafficSim | null = null;
  private peds: PedSim | null = null;
  private readonly walkerPeople: Array<Person | null> = new Array(PED_MAX).fill(null);
  private readonly lights: THREE.InstancedMesh;
  private readonly want = [0, 0, 0];
  private readonly threat: Threat = { foot: false, x: 0, z: 0, car: false, cx: 0, cz: 0, vx: 0, vz: 0, hx: 1, hz: 2 };
  private px = 0;
  private pz = 0;
  private readonly beams: Pool;
  private readonly smoke: THREE.Points;
  private readonly flies: THREE.Points;
  private readonly lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly bubble: THREE.Sprite;
  private readonly bubbleCanvas = document.createElement('canvas');
  private readonly bubbleTex: THREE.CanvasTexture;
  private bubbleOwner: Person | null = null;
  private bubbleUntil = 0;
  private bag: number[] = [];
  private lastBark = -1;

  private t = 0;
  private hour = 12;
  private rain = false;
  private lastX = Infinity;
  private lastZ = Infinity;
  private lastHour = -100;
  private soundAt = 4;
  private fwdX = 0;
  private fwdZ = 1;
  private frame = 0;
  private teleport = true;
  private readonly tmp = { x: 0, z: 0 };

  constructor(private readonly world: CollisionWorld) {
    this.group.name = 'world-life';
    this.group.add(this.crowd.group);
    for (let i = PEOPLE_MAX - 1; i >= 0; i--) this.freeSlots[i & 1].push(i);

    const critterMat = createCritterMaterial(this.time);
    for (const sp of Object.keys(SPECIES) as Species[]) {
      const geo = SPECIES[sp]();
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(CRITTER_CAP[sp] * 4), 4);
      anim.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('iAnim', anim);
      const pool = this.pool(geo, critterMat, CRITTER_CAP[sp]);
      pool.anim = anim;
      pool.mesh.setColorAt(0, COL.setHex(0xffffff));
      this.critters.set(sp, pool);
    }
    const propMat = createPropMaterial();
    const flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, toneMapped: false });
    for (const kind of Object.keys(PROPS) as PropKind[]) {
      const pool = this.pool(PROPS[kind](), kind === 'flame' ? flameMat : propMat, PROP_CAP[kind] ?? 30);
      pool.mesh.setColorAt(0, COL.setHex(0xffffff));
      if (kind === 'hay' || kind === 'stall' || kind === 'shelter' || kind === 'kiosk' || kind === 'column' || kind === 'harvester') pool.mesh.castShadow = true;
      if (!MOVING_PROPS.has(kind)) cullInstances(pool.mesh);
      this.props.set(kind, pool);
    }
    const plane = twoFaced(new THREE.PlaneGeometry(1, 0.5));
    for (const [lines, bg, fg] of SIGN_TEXTS) {
      const tex = createSignTexture(lines, bg, fg);
      const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      this.signs.push(this.pool(plane, mat, 140));
    }
    this.fleet = bakeVehicles(FLEET);
    this.yards = new CityYards(this.fleet);
    this.group.add(this.yards.group);
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 });
    for (const v of this.fleet) {
      this.cars.push({ body: this.pool(v.body, paint, 12), lamps: this.pool(v.lamps, this.lampMat, 12), low: this.pool(v.low, paint, 12) });
    }
    // kierunkowskazy i światła stop: małe kostki na rogach aut w pobliżu
    this.lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.08, 0.04), new THREE.MeshBasicMaterial({ toneMapped: false }), AGENTS * 4);
    this.lights.setColorAt(0, COL.setHex(0xffffff));
    this.lights.count = 0;
    this.lights.frustumCulled = false;
    this.group.add(this.lights);

    // snopy reflektorów na jezdni
    const glow = document.createElement('canvas');
    glow.width = glow.height = 64;
    const g = glow.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,236,190,1)');
    grad.addColorStop(1, 'rgba(255,236,190,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const glowTex = new THREE.CanvasTexture(glow);
    // dwa rozchodzące się snopy: przy zderzaku ciemno, najjaśniej parę metrów dalej, miękki brzeg. Sama kropka
    // z gradientem wyglądała nocą jak białe jajo leżące na jezdni
    const BW = 64, BH = 128, shine = new Uint8Array(BW * BH * 4);
    for (let j = 0; j < BH; j++) for (let i = 0; i < BW; i++) {
      const far = 1 - (j + 0.5) / BH, x = ((i + 0.5) / BW) * 2 - 1;
      const w = 0.13 + 0.42 * far;
      const lobe = (c: number): number => Math.exp(-(((x - c) / w) ** 2) * 2.2);
      const along = Math.min(1, far / 0.16) * (1 - far) ** 1.7;
      const edge = Math.min(1, (1 - Math.abs(x)) / 0.25);
      const a = Math.min(1, (lobe(-0.26) + lobe(0.26)) * 0.85) * along * edge;
      const at = (j * BW + i) * 4;
      shine[at] = 255; shine[at + 1] = 214; shine[at + 2] = 150; shine[at + 3] = Math.round(a * 255);
    }
    const beamTex = new THREE.DataTexture(shine, BW, BH);
    beamTex.minFilter = beamTex.magFilter = THREE.LinearFilter;
    beamTex.colorSpace = THREE.SRGBColorSpace;
    beamTex.needsUpdate = true;
    this.beamMat = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.beams = this.pool(new THREE.PlaneGeometry(5, 13).rotateX(-Math.PI / 2).translate(0, 0, 6.5), this.beamMat, AGENTS + 8);

    const points = (n: number, size: number, color: number, opacity: number, additive: boolean): THREE.Points => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const p = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTex, color, size, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
      p.frustumCulled = false;
      this.group.add(p);
      return p;
    };
    this.smoke = points(360, 1.8, 0x9a9a9e, 0.42, false);
    this.flies = points(260, 0.22, 0xc8ff70, 0.95, true);

    this.bubbleCanvas.width = 512;
    this.bubbleCanvas.height = 160;
    this.bubbleTex = new THREE.CanvasTexture(this.bubbleCanvas);
    this.bubbleTex.colorSpace = THREE.SRGBColorSpace;
    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.bubbleTex, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
    this.bubble.scale.set(3.2, 1, 1);
    this.bubble.renderOrder = 20;
    this.bubble.visible = false;
    this.group.add(this.bubble);
  }

  private pool(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number): Pool {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(mesh);
    return { mesh, cap, n: 0 };
  }

  private flush(p: Pool): void {
    p.mesh.count = p.n;
    p.mesh.visible = p.n > 0;
    if (!p.n) return;
    p.mesh.instanceMatrix.needsUpdate = true;
    if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
    if (p.anim) p.anim.needsUpdate = true;
    instancesChanged(p.mesh, p.n);
  }

  setDensity(density: LifeDensity): void {
    if (density === this.density) return;
    this.density = density;
    this.yards.setRange(density === 'high' ? 1500 : density === 'medium' ? 1100 : 700);
    this.center = '';
    this.teleport = true;
  }

  /** Czy zmianę przy (x,z) zobaczyłby gracz. */
  private unseen(x: number, z: number, px: number, pz: number): boolean {
    const dx = x - px, dz = z - pz;
    const d = Math.hypot(dx, dz);
    return d > 110 || (d > 25 && dx * this.fwdX + dz * this.fwdZ < -0.2 * d);
  }

  // ── komórki ────────────────────────────────────────────────────────────────

  private stream(px: number, pz: number): void {
    const R = LIMITS[this.density].radius;
    const ci = Math.floor(px / 50), cj = Math.floor(pz / 50);
    const key = `${ci}:${cj}`;
    if (key !== this.center) {
      this.center = key;
      const dist = (i: number, j: number): number => Math.hypot(Math.max(i * CELL - px, 0, px - (i + 1) * CELL), Math.max(j * CELL - pz, 0, pz - (j + 1) * CELL));
      for (const [k, c] of this.cells) {
        if (dist(c.i, c.j) <= R + 40) continue;
        for (const p of c.persons) this.release(p);
        this.cells.delete(k);
        this.dirty = true;
      }
      this.queue.length = 0;
      for (let i = Math.floor((px - R) / CELL); i <= Math.floor((px + R) / CELL); i++) {
        for (let j = Math.floor((pz - R) / CELL); j <= Math.floor((pz + R) / CELL); j++) {
          if (dist(i, j) <= R && !this.cells.has(i * 10000 + j)) this.queue.push([i, j]);
        }
      }
      this.queue.sort((a, b) => dist(a[0], a[1]) - dist(b[0], b[1]));
    }
    // po teleporcie od razu wszystko, potem po jednej komórce na klatkę
    let budget = this.teleport ? this.queue.length : 1;
    while (budget-- > 0 && this.queue.length) {
      const [i, j] = this.queue.shift()!;
      this.cells.set(i * 10000 + j, buildCell(i, j, this.world));
      this.dirty = true;
    }
  }

  private rebuildStatic(): void {
    for (const [kind, p] of this.props) if (!MOVING_PROPS.has(kind)) p.n = 0;
    for (const p of this.signs) p.n = 0;
    // najbliższe komórki pierwsze: gdy zabraknie miejsca w puli, odpada to, co najdalej
    const from = (c: Cell): number => Math.hypot((c.i + 0.5) * CELL - this.px, (c.j + 0.5) * CELL - this.pz);
    for (const c of [...this.cells.values()].sort((a, b) => from(a) - from(b))) {
      for (const q of c.props) {
        const p = this.props.get(q.kind)!;
        if (p.n >= p.cap) continue;
        pose(p.mesh, p.n, q.x, q.y, q.z, q.yaw, q.s);
        p.mesh.setColorAt(p.n++, COL.setHex(q.color));
      }
      for (const q of c.signs) {
        const p = this.signs[q.id];
        if (p.n >= p.cap) continue;
        pose(p.mesh, p.n++, q.x, q.y, q.z, q.yaw, q.w);
      }
    }
    for (const [kind, p] of this.props) if (!MOVING_PROPS.has(kind)) this.flush(p);
    for (const p of this.signs) this.flush(p);
    this.dirty = false;
    this.collectGoals();
  }

  // ── ludzie ─────────────────────────────────────────────────────────────────

  private claim(p: Person): boolean {
    const free = this.freeSlots[p.look.female ? 1 : 0];
    if (PEOPLE_MAX - this.freeSlots[0].length - this.freeSlots[1].length >= LIMITS[this.density].people) return false;
    const slot = free.pop();
    if (slot === undefined) return false;
    p.slot = slot;
    this.owners[slot] = p;
    this.crowd.dress(slot, p.look, p.mode, p.phase, p.mode === CROWD_WALK ? (p.bike ? 5 : p.speed * 4.2) : 3);
    return true;
  }

  private release(p: Person): void {
    if (p.slot < 0) return;
    this.crowd.hide(p.slot);
    this.owners[p.slot] = null;
    this.freeSlots[p.look.female ? 1 : 0].push(p.slot);
    p.slot = -1;
    if (this.bubbleOwner === p) this.bubbleUntil = 0;
  }

  private people(dt: number, px: number, pz: number, actors: AmbientActors, force: boolean): void {
    const L = LIMITS[this.density];
    const umbrella = this.props.get('umbrella')!;
    const bike = this.props.get('bike')!;
    umbrella.n = bike.n = 0;
    let near: Person | null = null;
    let nearD = 2.7;
    for (const c of this.cells.values()) {
      for (const p of c.persons) {
        const dist = Math.hypot(p.cx - px, p.cz - pz);
        if (dist > L.peopleDist) {
          if (p.slot >= 0 && dist > L.peopleDist + 25) this.release(p);
          p.on = false;
          continue;
        }
        const want = activeAt(p.when, this.hour) && !(this.rain && p.wet === 'hide') && this.t >= p.away;
        // zmiany pory i pogody tylko poza wzrokiem gracza
        if (force || (p.away > this.t) || p.slot < 0 || this.unseen(p.cx, p.cz, px, pz)) p.on = want;
        if (p.away > this.t) p.on = false;
        if (!p.on) {
          this.release(p);
          continue;
        }
        const fresh = p.slot < 0;
        if (fresh && !this.claim(p)) continue;
        let x = p.x, z = p.z, y = p.y, yaw = p.face;
        const moving = p.speed > 0;
        if (moving) {
          this.stroll(p, px, pz, dt, actors);
          x = p.cx;
          z = p.cz;
          yaw = p.face;
          if (dist < 250) y = groundAt(x, z);
          p.y = y;
        } else if (dist < 6 && p.mode === CROWD_STAND && !actors.car) {
          const look = Math.atan2(px - x, pz - z);
          if (Math.hypot(px - x, pz - z) < 2.7) p.face = yaw = look;
        } else if (p.face !== p.yaw && dist > 8) p.face = yaw = p.yaw;
        if (moving || fresh || dist < 6) {
          const by = p.bike ? y + 0.37 : y;
          this.crowd.place(p.slot, x, by, z, yaw, p.scale);
          if (fresh) this.crowd.setMode(p.slot, p.bike ? CROWD_SIT : p.mode);
        }
        if (p.bike && bike.n < bike.cap) {
          pose(bike.mesh, bike.n, x, y, z, yaw);
          bike.mesh.setColorAt(bike.n++, COL.setHex(0xffffff));
        }
        if (p.tool && dist < 120) this.toolAt(p, x, y, z, yaw);
        if (this.rain && p.wet === 'umbrella' && !p.bike && dist < 200 && umbrella.n < umbrella.cap && (p.phase * 10 | 0) % 4 !== 0) {
          pose(umbrella.mesh, umbrella.n, x, y, z, yaw, p.scale);
          umbrella.mesh.setColorAt(umbrella.n++, COL.setHex([0x2a2a30, 0x7a2a28, 0x2a4a6a, 0x3f5a48, 0x6a4a6a][(p.phase * 100 | 0) % 5]));
        }
        const d = Math.hypot(x - px, z - pz);
        if (d < nearD && this.t > p.barkAt) {
          near = p;
          nearD = d;
        }
      }
    }
    near = this.strollers(umbrella, px, pz, nearD) ?? near;
    this.flush(umbrella);
    this.flush(bike);
    if (near && actors.foot && !this.bubble.visible) this.bark(near);
    this.crowd.tick(this.t);
    this.crowd.commit();
  }

  /** Spacer tam i z powrotem: płynne zawracanie, obejście gracza, tempo nóg zgodne z drogą. */
  private stroll(p: Person, px: number, pz: number, dt: number, actors: AmbientActors): void {
    const len = Math.hypot(p.x1 - p.x, p.z1 - p.z) || 1;
    const ux = (p.x1 - p.x) / len, uz = (p.z1 - p.z) / len;
    if (p.u < 0) p.u = ((this.t * p.speed + (p.phase / 6.283) * len * 2) % (len * 2));
    const back = p.u > len;
    const dir = back ? -1 : 1;
    const ahead = ((px - p.cx) * ux + (pz - p.cz) * uz) * dir;
    const lat = -(px - p.cx) * uz + (pz - p.cz) * ux;
    let want = 0;
    let halt = false;
    if (actors.foot && ahead > -0.5 && ahead < 2.6 && Math.abs(lat) < 1) {
      want = p.off + (lat > 0 ? -1.2 : 1.2) - lat;
      want = Math.max(-1.6, Math.min(1.6, lat > 0 ? Math.min(0, want) : Math.max(0, want)));
      halt = ahead > 0 && ahead < 0.8 && Math.abs(lat) < 0.55;
    }
    p.off += Math.max(-1.3 * dt, Math.min(1.3 * dt, want - p.off));
    if (!halt) p.u = (p.u + p.speed * dt) % (len * 2);
    const f = p.u <= len ? p.u / len : 2 - p.u / len;
    const x = p.x + (p.x1 - p.x) * f - uz * p.off, z = p.z + (p.z1 - p.z) * f + ux * p.off;
    const dx = x - p.cx, dz = z - p.cz;
    if (!halt && Math.hypot(dx, dz) < 2) {
      const yaw = Math.atan2(dx, dz);
      p.face += Math.atan2(Math.sin(yaw - p.face), Math.cos(yaw - p.face)) * Math.min(1, dt * 7);
    } else if (!halt) p.face = Math.atan2(ux * dir, uz * dir);
    p.cx = x;
    p.cz = z;
    if (halt !== p.halted && p.slot >= 0 && !p.bike) {
      p.halted = halt;
      this.crowd.setMode(p.slot, halt ? CROWD_STAND : CROWD_WALK, halt ? 3 : p.speed * 4.2);
    }
  }

  /** Przechodnie z grafu chodników (PedSim) w tym samym tłumie co reszta. */
  private strollers(umbrella: Pool, px: number, pz: number, nearD: number): Person | null {
    const sim = this.peds;
    if (!sim) return null;
    let near: Person | null = null;
    for (let i = 0; i < sim.peds.length; i++) {
      const q = sim.peds[i];
      let p = this.walkerPeople[i];
      if (!q.on) {
        if (p && p.slot >= 0) this.release(p);
        continue;
      }
      if (!p) {
        const rnd = mulberry32(0x9e37 + i * 977);
        const look = cityLook(rnd);
        p = this.walkerPeople[i] = {
          x: 0, y: 0, z: 0, yaw: 0, mode: CROWD_STAND, look, scale: 0.95 + rnd() * 0.1, when: 'all', wet: 'umbrella',
          x1: 0, z1: 0, speed: 0, bike: false, tool: null, phase: rnd() * 6.28, slot: -1, on: true, face: 0, barkAt: 0, away: 0, cx: 0, cz: 0, u: 0, off: 0, halted: false,
        };
      }
      p.cx = q.x;
      p.cz = q.z;
      p.y = groundAt(q.x, q.z);
      // nogi idą tylko wtedy, gdy postać się przemieszcza, w tempie jej marszu
      const mode = q.moved > q.speed * 0.25 ? CROWD_WALK : CROWD_STAND;
      const rate = q.jump > 0 ? 10 : q.speed * 4.2 * (q.moved > q.speed * 1.1 ? 1.15 : 1);
      if (p.slot < 0) {
        p.mode = mode;
        p.speed = q.speed;
        if (!this.claim(p)) continue;
        this.crowd.setMode(p.slot, mode, mode === CROWD_WALK ? rate : 3);
      } else if (p.mode !== mode) {
        p.mode = mode;
        this.crowd.setMode(p.slot, mode, mode === CROWD_WALK ? rate : 3);
      }
      const dist = Math.hypot(q.x - px, q.z - pz);
      this.crowd.place(p.slot, q.x, p.y, q.z, q.yaw, p.scale);
      if (this.rain && dist < 150 && umbrella.n < umbrella.cap && i % 4) {
        pose(umbrella.mesh, umbrella.n, q.x, p.y, q.z, q.yaw, p.scale);
        umbrella.mesh.setColorAt(umbrella.n++, COL.setHex([0x2a2a30, 0x7a2a28, 0x2a4a6a, 0x3f5a48, 0x6a4a6a][i % 5]));
      }
      if (dist < nearD && this.t > p.barkAt && q.state === PED_WALK) {
        near = p;
        nearD = dist;
      }
    }
    return near;
  }

  /** Przystanki, ławki i kioski w okolicy jako cele spacerów. */
  private collectGoals(): void {
    const pois = this.peds?.pois;
    if (!pois) return;
    pois.length = 0;
    for (const c of this.cells.values()) {
      for (const s of c.stops) if (inCity(s.x, s.z)) pois.push(s);
      for (const q of c.props) if ((q.kind === 'bench' || q.kind === 'kiosk' || q.kind === 'stall' || q.kind === 'column') && inCity(q.x, q.z)) pois.push(q);
    }
  }

  private toolAt(p: Person, x: number, y: number, z: number, yaw: number): void {
    const pool = this.tools.get(p.tool!)!;
    if (pool.n >= pool.cap) return;
    pose(pool.mesh, pool.n, x, y + (p.tool === 'guitar' ? -0.12 : 0), z, yaw);
    pool.mesh.setColorAt(pool.n++, COL.setHex(0xffffff));
  }

  /** Narzędzia w rękach (łopata, gitara) mają własne pule, liczone od nowa co klatkę. */
  private _tools: Map<PropKind, Pool> | null = null;
  private get tools(): Map<PropKind, Pool> {
    if (!this._tools) {
      const mat = this.props.get('bench')!.mesh.material as THREE.Material;
      this._tools = new Map((['shovel', 'guitar'] as const).map((k) => {
        const p = this.pool(PROPS[k](), mat, 60);
        p.mesh.setColorAt(0, COL.setHex(0xffffff));
        return [k, p] as const;
      }));
    }
    return this._tools;
  }

  private bark(p: Person): void {
    p.barkAt = this.t + 45;
    const night = this.hour >= 22 || this.hour < 5;
    if (!this.bag.length) {
      this.bag = LIFE_BARKS.map((_, i) => i);
      for (let i = this.bag.length - 1; i > 0; i--) {
        const k = Math.floor(Math.random() * (i + 1));
        [this.bag[i], this.bag[k]] = [this.bag[k], this.bag[i]];
      }
      if (this.bag[this.bag.length - 1] === this.lastBark) this.bag.unshift(this.bag.pop()!);
    }
    let text: string;
    if (night && Math.random() < 0.3) text = LIFE_NIGHT_BARKS[Math.floor(Math.random() * LIFE_NIGHT_BARKS.length)];
    else text = LIFE_BARKS[(this.lastBark = this.bag.pop()!)];
    const g = this.bubbleCanvas.getContext('2d')!;
    g.clearRect(0, 0, 512, 160);
    g.font = '26px "IBM Plex Sans", Arial, sans-serif';
    const lines: string[] = [''];
    for (const word of text.split(' ')) {
      const last = lines.length - 1;
      const next = lines[last] ? `${lines[last]} ${word}` : word;
      if (g.measureText(next).width > 460 && lines[last]) lines.push(word);
      else lines[last] = next;
    }
    const w = Math.min(500, Math.max(...lines.map((l) => g.measureText(l).width)) + 40);
    const h = lines.length * 32 + 22;
    const top = 140 - h;
    g.fillStyle = 'rgba(232,224,200,0.96)';
    g.strokeStyle = '#3a2a1c';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(256 - w / 2, top, w, h, 12);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(244, 140);
    g.lineTo(256, 156);
    g.lineTo(268, 140);
    g.fill();
    g.fillStyle = '#231a12';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, 256, top + 27 + i * 32));
    this.bubbleTex.needsUpdate = true;
    this.bubbleOwner = p;
    this.bubbleUntil = this.t + 4.5;
  }

  private updateBubble(px: number, pz: number): void {
    const p = this.bubbleOwner;
    this.bubble.visible = !!p && p.slot >= 0 && this.t < this.bubbleUntil && Math.hypot(p.cx - px, p.cz - pz) < 14;
    if (this.bubble.visible) this.bubble.position.set(p!.cx, p!.y + (p!.mode === CROWD_STAND || p!.mode === CROWD_WALK ? 2.45 : 1.95) * p!.scale, p!.cz);
  }

  // ── zwierzęta ──────────────────────────────────────────────────────────────

  private animals(dt: number, px: number, pz: number, actors: AmbientActors, force: boolean): void {
    const maxDist = LIMITS[this.density].critterDist;
    for (const pool of this.critters.values()) pool.n = 0;
    const t = this.t;
    for (const cell of this.cells.values()) {
      for (const c of cell.critters) {
        const pool = this.critters.get(c.sp)!;
        if (pool.n >= pool.cap) continue;
        const dx = c.x - px, dz = c.z - pz;
        const range = Math.min(maxDist, CRITTER_RANGE[c.sp]);
        if (dx * dx + dz * dz > range * range) {
          if (c.state && dx * dx + dz * dz > 200 * 200) c.state = c.t = c.ox = c.oz = 0;
          continue;
        }
        if (!activeAt(c.when, this.hour)) continue;
        if (this.rain && c.beh === 'flutter') continue;
        this.critter(c, pool, dt, t, px, pz, actors, force);
      }
    }
    // nietoperze po zmroku wokół gracza
    if (this.hour >= 20 || this.hour < 5) {
      const pool = this.critters.get('bat')!;
      for (let i = 0; i < 7 && pool.n < pool.cap; i++) {
        const gx = Math.floor(px / 60) * 60 + ((i * 37) % 60), gz = Math.floor(pz / 60) * 60 + ((i * 23) % 60);
        const a = t * (0.9 + i * 0.13) + i;
        const x = gx + Math.sin(a) * 7 + Math.sin(a * 2.7) * 2, z = gz + Math.cos(a * 0.8) * 7;
        const y = getTerrainHeight(gx, gz) + 3.6 + Math.sin(a * 3.1) * 1.2;
        this.write(pool, x, y, z, Math.atan2(Math.cos(a), -Math.sin(a * 0.8)), 1.3, 0xffffff, 0, 22, 0, 1);
      }
    }
    // poza miastem zawsze coś lata w pobliżu: motyle w trawie i ptaki nad głową
    if (this.hour >= 6.5 && this.hour < 19.5 && !this.rain && !inCity(px, pz)) {
      const flies = this.critters.get('butterfly')!, crows = this.critters.get('crow')!;
      for (let i = 0; i < 8 && flies.n < flies.cap; i++) {
        const gx = Math.floor((px + i * 11) / 34) * 34 + ((i * 13) % 17), gz = Math.floor((pz + i * 7) / 34) * 34 + ((i * 29) % 19);
        const a = t * 0.8 + i * 2.1;
        const x = gx + Math.sin(a) * 2.5, z = gz + Math.cos(a * 1.3) * 2.5;
        this.write(flies, x, getTerrainHeight(x, z) + 0.7 + Math.sin(a * 3.3) * 0.3, z, a, 1.5, [0xf0c838, 0xffffff, 0xe87828][i % 3], 0, 17, 0, 1);
      }
      for (let i = 0; i < 4 && crows.n < crows.cap; i++) {
        const a = t * 0.11 + i * 1.7;
        const gx = Math.floor(px / 300) * 300 + 150, gz = Math.floor(pz / 300) * 300 + 150;
        const x = gx + Math.sin(a) * (90 + i * 25), z = gz + Math.cos(a) * (90 + i * 25);
        this.write(crows, x, getTerrainHeight(px, pz) + 11 + i * 2 + Math.sin(a * 5), z, a + Math.PI / 2, 1.4, 0xffffff, 0, 8, 0, 1);
      }
    }
    for (const pool of this.critters.values()) this.flush(pool);
  }

  private write(pool: Pool, x: number, y: number, z: number, yaw: number, s: number, color: number, amp: number, cad: number, head: number, fly: number, lean = LEVEL): void {
    const i = pool.n++;
    pose(pool.mesh, i, x, y, z, yaw, s, lean);
    pool.mesh.setColorAt(i, COL.setHex(color));
    pool.anim!.setXYZW(i, amp, cad, head, fly);
  }

  private critter(c: Critter, pool: Pool, dt: number, t: number, px: number, pz: number, actors: AmbientActors, force: boolean): void {
    if (c.beh === 'soar') {
      const a = t * (7 / c.r) * (c.k % 2 ? 1 : -1) + c.k;
      const rad = c.r * (0.6 + (c.k % 7) / 10);
      const y = (c.y > 500 ? c.y : c.y + (c.sp === 'raven' ? 0 : 16)) + Math.sin(t * 0.4 + c.k) * 2 + (c.k % 5);
      this.write(pool, c.x + Math.sin(a) * rad, y, c.z + Math.cos(a) * rad, a + (c.k % 2 ? 1 : -1) * Math.PI / 2, c.scale * 1.2, c.color, 0, Math.sin(t * 0.7 + c.k) > 0.3 ? 9 : 0.7, 0, 1);
      return;
    }
    if (c.beh === 'flutter') {
      const a = t * 0.7 + c.k;
      const x = c.x + Math.sin(a) * 2.2 + Math.sin(a * 2.3) * 0.7, z = c.z + Math.cos(a * 1.3) * 2.2;
      this.write(pool, x, c.y + 0.8 + Math.sin(a * 3.7) * 0.35, z, Math.atan2(Math.cos(a), -Math.sin(a * 1.3)), c.scale * 1.3, [0xf0c838, 0xffffff, 0xe87828, 0x8ab0f0][c.k % 4], 0, 17, 0, 1);
      return;
    }
    if (c.beh === 'swim') {
      const dir = c.k % 2 ? 1 : -1;
      const a = t * 0.12 * dir + c.k;
      const x = c.x + Math.sin(a) * c.r, z = c.z + Math.cos(a) * c.r;
      this.write(pool, x, c.y - 0.1 + Math.sin(t * 1.6 + c.k) * 0.012, z, a + dir * Math.PI / 2, c.scale, c.color, 0, 2, Math.sin(t * 0.5 + c.k) > 0.93 ? 1 : 0, 0);
      return;
    }

    // wędrówka z postojami: stały rozkład punktów z zegara
    const period = 5 + (c.k % 6);
    const clock = (t + c.k * 7.3) / period;
    const n = Math.floor(clock), u = clock - n;
    const x0 = c.x + (hash(c.k, n) - 0.5) * 2 * c.r, z0 = c.z + (hash(n, c.k) - 0.5) * 2 * c.r;
    const x1 = c.x + (hash(c.k, n + 1) - 0.5) * 2 * c.r, z1 = c.z + (hash(n + 1, c.k) - 0.5) * 2 * c.r;
    const step = c.beh === 'idle' ? 0.16 : 0.4;
    const f = u < step ? smooth(u / step) : 1;
    let x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f;
    let yaw = Math.atan2(x1 - x0, z1 - z0);
    let amp = u < step ? 0.45 : 0;
    let cad = c.sp === 'hen' || c.sp === 'pigeon' || c.sp === 'cat' || c.sp === 'dog' ? 11 : 5;
    const grazes = c.sp !== 'cat';
    let head = grazes && u > step + 0.08 && u < 0.92 ? Math.min(1, (u - step - 0.08) * 8, (0.92 - u) * 8) : 0;
    const ground = getTerrainHeight(c.x, c.z);
    // na pomoście, dachu albo tarasie zwierzę zostaje na swojej wysokości
    const onGround = Math.abs(c.y - ground) < 0.3;
    let y = onGround ? c.y + getTerrainHeight(x, z) - ground : c.y;
    let scale = c.scale;
    const threat = Math.hypot(x + c.ox - px, z + c.oz - pz);

    if (c.beh === 'flee') {
      const fear = c.sp === 'hare' ? 14 : c.sp === 'chamois' ? 16 : 24;
      if (c.state === 0 && threat < (actors.car ? fear * 1.4 : fear)) {
        c.state = 1;
        c.t = 0;
        const d = threat || 1;
        c.px = (x - px) / d;
        c.pz = (z - pz) / d;
        if (c.sp === 'boar') this.onSound?.('bark', 0.3);
      }
      if (c.state === 1) {
        c.t += dt;
        const run = c.sp === 'hare' || c.sp === 'deer' ? 9 : 6.5;
        c.ox += c.px * run * dt;
        c.oz += c.pz * run * dt;
        if (c.t > 7) c.state = 2;
        amp = 0.95;
        cad = c.sp === 'hare' ? 16 : 12;
        head = 0;
        yaw = Math.atan2(c.px, c.pz);
        scale *= Math.min(1, (7 - c.t) / 1.2);
        if (c.sp === 'hare') y += Math.abs(Math.sin(t * 9 + c.k)) * 0.22;
        x += c.ox;
        z += c.oz;
        y = getTerrainHeight(x, z);
      } else if (c.state === 2) {
        // wraca, gdy gracz odejdzie
        if (Math.hypot(c.x - px, c.z - pz) > 120) c.state = c.ox = c.oz = 0;
        return;
      }
    } else if (c.beh === 'flock') {
      const scare = actors.car ? 14 : c.sp === 'crow' ? 13 : 5.5;
      if (c.state === 0 && Math.hypot(x - px, z - pz) < scare && !force) {
        c.state = 1;
        const d = Math.hypot(x - px, z - pz) || 1;
        c.px = (x - px) / d;
        c.pz = (z - pz) / d;
        if (c.k % 3 === 0) this.onSound?.('wings', 0.5);
      }
      if (c.state > 0) {
        // w górę i po kole; lądowanie, gdy zrobi się spokojnie
        if (c.state === 1) {
          c.t = Math.min(4, c.t + dt);
          if (c.t >= 4 && Math.hypot(c.x - px, c.z - pz) > scare + 7) c.state = 2;
        } else {
          c.t -= dt * 0.8;
          if (c.t <= 0) c.state = c.t = 0;
        }
        const k = smooth(Math.max(0, c.t) / 4);
        const a = t * 0.9 + c.k;
        const rad = 6 + (c.k % 5);
        const fx = c.x + Math.sin(a) * rad + c.px * 5, fz = c.z + Math.cos(a) * rad + c.pz * 5;
        x += (fx - x) * k;
        z += (fz - z) * k;
        y += Math.min(1, c.t * 1.2) * (2.5 + (c.k % 4)) + k * 1.5;
        this.write(pool, x, y, z, a + Math.PI / 2, c.scale, c.color, 0, 17, 0, c.t > 0.05 ? 1 : 0);
        return;
      }
    } else if (threat < 2.2) {
      // zwierzę odsuwa się i patrzy na człowieka
      yaw = Math.atan2(px - x, pz - z);
      head = 0;
      amp = 0;
    }
    let lean = LEVEL;
    if (onGround && c.r > 1 && threat < 90) {
      // czworonóg staje na stoku wszystkimi nogami
      const big = c.sp === 'cow' ? 0.62 : 0.32;
      slopeAt(getTerrainHeight, x, z, yaw, big, big * 0.45, slope);
      lean = slope;
    }
    this.write(pool, x, y, z, yaw, scale, c.color, amp, cad, head, 0, lean);
  }

  // ── ruch uliczny ───────────────────────────────────────────────────────────

  /** Graf i symulacje powstają przy pierwszym kroku (miasto jest już wtedy zaplanowane). */
  private sims(): TrafficSim {
    if (this.traffics) return this.traffics;
    const solid = (x: number, z: number): boolean => citySolid(x, z, 0.1);
    const roads = new RoadGraph(roadSources(extraRoads()), solid);
    this.traffics = new TrafficSim(new RoadGraph(roadSources(extraRoads()), solid, true), {
      hx: this.fleet.map((v) => v.hx), hz: this.fleet.map((v) => v.hz), cars: CAR_PICK, heavy: HEAVY_PICK, bus: BUS, truck: [9, 10], tractor: TRACTOR,
    }, {
      height: getTerrainHeight,
      unseen: (x, z) => this.unseen(x, z, this.px, this.pz),
      honk: (x, z) => this.onSound?.('honk', Math.max(0.1, 0.55 - Math.hypot(x - this.px, z - this.pz) / 120)),
      stopAhead: (car) => this.stopAhead(car),
      serve: (car) => this.serve(car),
      random: Math.random,
    });
    this.peds = new PedSim(new SidewalkGraph(roads, (x, z) => citySolid(x, z, 0.35)), {
      free: (x, z) => !this.world.overlaps(x, z, 0.28, GROUND),
      unseen: (x, z) => this.unseen(x, z, this.px, this.pz),
      crossingClear: (x, z) => this.crossingClear(x, z),
      random: Math.random,
    });
    this.collectGoals();
    return this.traffics;
  }

  private stopAhead(car: Car): number {
    const hx = Math.sin(car.yaw), hz = Math.cos(car.yaw);
    let best = -1;
    for (const c of this.cells.values()) {
      for (const stop of c.stops) {
        if (stop === car.served) continue;
        const dx = stop.x - car.x, dz = stop.z - car.z;
        const along = dx * hx + dz * hz;
        const side = dx * -hz + dz * hx;
        if (along >= 0 && along < 26 && side > 0 && side < 15 && (best < 0 || along < best)) best = along;
      }
    }
    return best;
  }

  private serve(car: Car): void {
    const hx = Math.sin(car.yaw), hz = Math.cos(car.yaw);
    let near: Stop | null = null;
    let nd = 18;
    for (const c of this.cells.values()) {
      for (const stop of c.stops) {
        const d = Math.hypot(stop.x - car.x, stop.z - car.z);
        if (d < nd && (stop.x - car.x) * hx + (stop.z - car.z) * hz > -4) {
          near = stop;
          nd = d;
        }
      }
    }
    car.served = near;
    near?.people.forEach((p, i) => {
      if (i % 2 === 0) p.away = this.t + 90 + i * 20;
    });
  }

  /** Czy nic nie nadjeżdża na przejście w (x,z). */
  private crossingClear(x: number, z: number): boolean {
    const near = (cx: number, cz: number, fx: number, fz: number, v: number): boolean => {
      const dx = x - cx, dz = z - cz;
      const along = dx * fx + dz * fz;
      return v > 0.8 && along > 0 && along < 6 + v * 2.6 && Math.abs(dx * fz - dz * fx) < 7;
    };
    for (const c of this.traffics!.cars) if (c.on && near(c.x, c.z, Math.sin(c.yaw), Math.cos(c.yaw), c.v)) return false;
    const T = this.threat;
    const v = Math.hypot(T.vx, T.vz);
    return !(T.car && v > 1 && near(T.cx, T.cz, T.vx / v, T.vz / v, v));
  }

  private traffic(dt: number, px: number, pz: number, actors: AmbientActors, force: boolean): void {
    const sim = this.sims();
    const L = LIMITS[this.density];
    const h = this.hour;
    const busy = h < 5 || h >= 23 ? 0.2 : h < 6.5 || h >= 20 ? 0.55 : h < 9.5 ? 1.15 : 1;
    this.want[0] = Math.round(L.city * busy);
    this.want[1] = Math.max(1, Math.round(L.ring * busy));
    this.want[2] = Math.max(1, Math.round(L.road * busy));

    const O = sim.obstacles;
    O.n = 0;
    const T = this.threat;
    T.foot = actors.foot;
    T.x = actors.x;
    T.z = actors.z;
    T.car = actors.car;
    T.cx = actors.cx;
    T.cz = actors.cz;
    T.vx = actors.vx;
    T.vz = actors.vz;
    T.hx = actors.hx;
    T.hz = actors.hz;
    const speed = Math.hypot(actors.vx, actors.vz);
    if (actors.foot) O.add(actors.x, actors.z, actors.r, 0, 1);
    if (actors.car) {
      // auto gracza jako trzy koła wzdłuż osi
      const fx = -actors.uz, fz = actors.ux, half = Math.max(0, actors.hz - actors.hx);
      for (let k = -1; k <= 1; k++) O.add(actors.cx + fx * half * k, actors.cz + fz * half * k, actors.hx, speed, 2);
    }
    const peds = this.peds!;
    for (const q of peds.peds) if (q.on && (q.x - px) ** 2 + (q.z - pz) ** 2 < 200 * 200) O.add(q.x, q.z, 0.3, q.moved, 0);
    for (const c of this.cells.values()) {
      for (const p of c.persons) if (p.slot >= 0 && p.speed > 0 && (p.cx - px) ** 2 + (p.cz - pz) ** 2 < 200 * 200) O.add(p.cx, p.cz, 0.35, p.speed, 0);
    }
    sim.update(dt, px, pz, this.want, force);
    const walkers = inCity(px, pz) ? Math.round(L.walkers * (this.rain ? 0.55 : 1) * (busy > 1 ? 1 : busy)) : L.walkers >> 1;
    peds.update(dt, px, pz, walkers, force, T);

    for (const c of this.cars) c.body.n = c.lamps.n = c.low.n = 0;
    this.beams.n = 0;
    let lights = 0;
    const blink = (this.t * 2.8) % 1 < 0.55;
    const night = this.hour >= 19 || this.hour < 6;
    for (const a of sim.cars) {
      if (!a.on) continue;
      const dist = Math.hypot(a.x - px, a.z - pz);
      this.car(a.model, a.x, a.y, a.z, a.yaw, dist);
      const sin = Math.sin(a.yaw), cos = Math.cos(a.yaw);
      if (night && dist < 260 && this.beams.n < this.beams.cap) {
        pose(this.beams.mesh, this.beams.n++, a.x + sin * (a.hz - 0.2), a.y + 0.03, a.z + cos * (a.hz - 0.2), a.yaw);
      }
      if (dist > 130) continue;
      // tył: światła stop; po stronie skrętu pomarańczowe z przodu i z tyłu
      const high = a.hz > 2.8 ? 1.05 : 0.74;
      for (let end = -1; end <= 1; end += 2) {
        for (let side = -1; side <= 1; side += 2) {
          const turn = a.blink === side && blink;
          if (!turn && !(end < 0 && a.braking)) continue;
          // side +1 = prawa strona auta
          const along = end * (a.hz - 0.03), across = side * (a.hx - 0.24);
          const lx = a.x + sin * along - cos * across, lz = a.z + cos * along + sin * across;
          pose(this.lights, lights, lx, a.y + high, lz, a.yaw);
          this.lights.setColorAt(lights++, COL.setHex(turn ? 0xffa31a : 0xff1f14));
        }
      }
    }
    this.lights.count = lights;
    this.lights.visible = lights > 0;
    this.lights.instanceMatrix.needsUpdate = true;
    this.lights.instanceColor!.needsUpdate = true;
    this.machines(px, pz);
    for (const c of this.cars) {
      this.flush(c.body);
      this.flush(c.lamps);
      this.flush(c.low);
    }
    this.flush(this.beams);
    this.lampMat.color.setScalar(night ? 1.5 : 0.55);
    this.beamMat.opacity = night ? 0.34 : 0;
  }

  private car(v: number, x: number, y: number, z: number, yaw: number, dist: number): void {
    const c = this.cars[v];
    // auto leży kołami na stoku; z daleka różnicy nie widać
    if (dist < 220) slopeAt(getTerrainHeight, x, z, yaw, this.fleet[v].hz * 0.7, 0.8, slope);
    const lean = dist < 220 ? slope : LEVEL;
    if (dist < 130 && c.body.n < c.body.cap) {
      pose(c.body.mesh, c.body.n++, x, y, z, yaw, 1, lean);
      pose(c.lamps.mesh, c.lamps.n++, x, y, z, yaw, 1, lean);
    } else if (c.low.n < c.low.cap) pose(c.low.mesh, c.low.n++, x, y, z, yaw, 1, lean);
  }

  private machineT = 0;
  private machines(px: number, pz: number): void {
    const harvester = this.props.get('harvester')!;
    harvester.n = 0;
    const step = this.hour >= 6 && this.hour < 20 && !this.rain ? Math.max(0, Math.min(0.1, this.t - this.machineT)) : 0;
    this.machineT = this.t;
    for (const c of this.cells.values()) {
      for (const m of c.machines) {
        const len = Math.hypot(m.x1 - m.x0, m.z1 - m.z0) || 1;
        // przed graczem (także w aucie) maszyna staje i czeka, zamiast na niego napierać
        const ox = px - m.x, oz = pz - m.z, ahead = ox * Math.sin(m.yaw) + oz * Math.cos(m.yaw), aside = Math.abs(ox * Math.cos(m.yaw) - oz * Math.sin(m.yaw));
        if (!(ahead > 0 && ahead < 9 && aside < 2.6)) m.k = (m.k + (step * m.speed) / (len * 2)) % 1;
        const cycle = m.k;
        const f = cycle < 0.5 ? cycle * 2 : 2 - cycle * 2;
        m.x = m.x0 + (m.x1 - m.x0) * f;
        m.z = m.z0 + (m.z1 - m.z0) * f;
        m.yaw = Math.atan2(m.x1 - m.x0, m.z1 - m.z0) + (cycle < 0.5 ? 0 : Math.PI);
        const dist = Math.hypot(m.x - px, m.z - pz);
        const y = getTerrainHeight(m.x, m.z) + 0.05;
        if (m.kind === 'tractor') this.car(TRACTOR, m.x, y, m.z, m.yaw, dist);
        else if (harvester.n < harvester.cap) {
          pose(harvester.mesh, harvester.n, m.x, y, m.z, m.yaw);
          harvester.mesh.setColorAt(harvester.n++, COL.setHex(0xffffff));
        }
      }
    }
    this.flush(harvester);
  }

  // ── dym, ogień, świetliki, odgłosy ─────────────────────────────────────────

  private particles(px: number, pz: number): void {
    const t = this.t;
    const flame = this.props.get('flame')!;
    flame.n = 0;
    const smoke = this.smoke.geometry.getAttribute('position') as THREE.BufferAttribute;
    const flies = this.flies.geometry.getAttribute('position') as THREE.BufferAttribute;
    let ns = 0, nf = 0;
    const night = (this.hour >= 20.5 || this.hour < 4.5) && !this.rain;
    for (const c of this.cells.values()) {
      for (const f of c.flames) {
        if (this.rain || !activeAt(f.when, this.hour) || flame.n >= flame.cap || Math.hypot(f.x - px, f.z - pz) > 450) continue;
        const flick = f.s * (0.9 + Math.sin(t * 11 + f.x) * 0.12 + Math.sin(t * 17 + f.z) * 0.08);
        pose(flame.mesh, flame.n, f.x, f.y, f.z, t * 1.3, flick);
        flame.mesh.setColorAt(flame.n++, COL.setHex(0xffffff));
      }
      for (const e of c.smoke) {
        if (Math.hypot(e.x - px, e.z - pz) > 260) continue;
        for (let k = 0; k < 9 && ns < smoke.count; k++) {
          const u = (t * 0.09 + k / 9 + e.k) % 1;
          smoke.setXYZ(ns++, e.x + u * u * 3.2 + Math.sin(u * 9 + e.k * 6) * 0.25, e.y + u * 6, e.z + u * 1.2 + Math.cos(u * 7 + k) * 0.25);
        }
      }
      if (!night) continue;
      for (const e of c.flies) {
        if (Math.hypot(e.x - px, e.z - pz) > 70) continue;
        for (let k = 0; k < 14 && nf < flies.count; k++) {
          const a = t * (0.2 + (k % 5) * 0.05) + k * 2.4 + e.k * 9;
          if (Math.sin(t * 2.2 + k * 1.7) < -0.4) continue;
          flies.setXYZ(nf++, e.x + Math.sin(a) * (2 + (k % 6)), e.y + 0.5 + ((k * 0.37) % 1.4) + Math.sin(a * 3) * 0.2, e.z + Math.cos(a * 1.3) * (2 + (k % 4)));
        }
      }
    }
    this.flush(flame);
    this.smoke.geometry.setDrawRange(0, ns);
    const smokeMat = this.smoke.material as THREE.PointsMaterial;
    const dark = this.hour >= 20 || this.hour < 5.5;
    smokeMat.opacity = dark ? 0.14 : 0.36;
    smokeMat.color.setHex(dark ? 0x55565e : 0x9a9a9e);
    this.flies.geometry.setDrawRange(0, nf);
    smoke.needsUpdate = true;
    flies.needsUpdate = true;
  }

  private ambience(px: number, pz: number): void {
    if (this.t < this.soundAt || !this.onSound) return;
    this.soundAt = this.t + 2.5 + Math.random() * 6;
    const heard: Array<[LifeSound, number]> = [];
    for (const c of this.cells.values()) {
      for (const q of c.critters) {
        const d = Math.hypot(q.x - px, q.z - pz);
        if (d > 45 || !activeAt(q.when, this.hour)) continue;
        const kind: LifeSound | null = q.sp === 'cow' ? 'moo' : q.sp === 'hen' || q.sp === 'goose' || q.sp === 'duck' ? 'cluck' : q.sp === 'dog' ? 'bark' : q.sp === 'cat' ? 'meow' : q.sp === 'crow' || q.sp === 'raven' ? 'crow' : null;
        if (kind) heard.push([kind, 1 - d / 50]);
      }
    }
    if (heard.length) this.onSound(...heard[Math.floor(Math.random() * heard.length)]);
  }

  // ── całość ─────────────────────────────────────────────────────────────────

  update(dt: number, elapsed: number, px: number, pz: number, camera: THREE.Camera, hour: number, weather: WeatherKind, actors: AmbientActors): void {
    if (this.disposed) return;
    this.t = elapsed;
    this.time.value = elapsed % 3600;
    this.hour = hour;
    this.rain = weather === 'rain' || weather === 'salt_storm';
    const e = camera.matrixWorld.elements;
    const fl = Math.hypot(e[8], e[10]) || 1;
    this.fwdX = -e[8] / fl;
    this.fwdZ = -e[10] / fl;
    // teleport i przestawienie zegara to cięcie — wolno wtedy zmienić wszystko naraz
    const jump = Math.abs(hour - this.lastHour);
    this.teleport ||= Math.hypot(px - this.lastX, pz - this.lastZ) > 120;
    const force = this.teleport || (jump > 0.5 && jump < 23.5);
    this.lastX = px;
    this.lastZ = pz;
    this.lastHour = hour;
    this.px = px;
    this.pz = pz;
    if (this.teleport) {
      this.traffics?.reset();
      this.peds?.reset();
      for (const p of this.walkerPeople) if (p) this.release(p);
    }
    this.stream(px, pz);
    this.yards.update(px, pz);
    this.frame++;
    if (this.dirty) this.rebuildStatic();
    for (const p of this.tools.values()) p.n = 0;
    this.traffic(dt, px, pz, actors, force);
    this.people(dt, px, pz, actors, force);
    for (const p of this.tools.values()) this.flush(p);
    this.animals(dt, px, pz, actors, force);
    this.particles(px, pz);
    this.updateBubble(px, pz);
    this.ambience(px, pz);
    this.teleport = false;
  }

  /** Kolizje z moimi autami, maszynami, ludźmi, parkującymi autami i pniami: wypycha `d` i ustawia `d.hit`. */
  push<T extends Point & { hit: boolean }>(d: T, r: number): T {
    this.yards.push(d, r, this.fleet, this.tmp);
    for (const a of this.traffics?.cars ?? []) {
      if (!a.on || Math.abs(a.x - d.x) > 9 || Math.abs(a.z - d.z) > 9) continue;
      this.box(d, r, a.x, a.z, a.yaw, a.hx, a.hz);
    }
    for (const q of this.peds?.peds ?? []) {
      if (!q.on || Math.abs(q.x - d.x) > 2 || Math.abs(q.z - d.z) > 2 || !pushFromCircle(d.x, d.z, r, q.x, q.z, 0.26, this.tmp)) continue;
      d.x = this.tmp.x;
      d.z = this.tmp.z;
      d.hit = true;
    }
    for (const c of this.cells.values()) {
      for (const m of c.machines) {
        if (Math.abs(m.x - d.x) > 9 || Math.abs(m.z - d.z) > 9) continue;
        this.box(d, r, m.x, m.z, m.yaw, m.kind === 'tractor' ? 1 : 1.5, m.kind === 'tractor' ? 2 : 3);
      }
      for (const p of c.persons) {
        if (p.slot < 0 || p.bike || Math.abs(p.cx - d.x) > 2 || Math.abs(p.cz - d.z) > 2) continue;
        if (pushFromCircle(d.x, d.z, r, p.cx, p.cz, 0.26, this.tmp)) {
          d.x = this.tmp.x;
          d.z = this.tmp.z;
          d.hit = true;
        }
      }
    }
    return d;
  }

  private box(d: Point & { hit: boolean }, r: number, cx: number, cz: number, yaw: number, hx: number, hz: number): void {
    if (pushFromBox(d.x, d.z, r, cx, cz, Math.cos(yaw), -Math.sin(yaw), hx, hz, this.tmp)) {
      d.x = this.tmp.x;
      d.z = this.tmp.z;
      d.hit = true;
    }
  }

  /** Diagnostyka: liczność i rzeczy postawione w ścianach (tylko w pobliżu, gdzie kolizje są pełne). */
  audit(px: number, pz: number): { cells: number; people: number; agents: number; animals: number; inWalls: string[]; inWater: string[] } {
    const inWalls: string[] = [];
    const check = (label: string, x: number, z: number, r: number): void => {
      if (Math.hypot(x - px, z - pz) < 85 && this.world.overlaps(x, z, r, 1)) inWalls.push(`${label}@${x.toFixed(0)},${z.toFixed(0)}`);
    };
    for (const c of this.cells.values()) {
      for (const p of c.persons) if (p.slot >= 0) check('os', p.cx, p.cz, 0.15);
      for (const q of c.props) if (q.kind !== 'reeds' && q.kind !== 'awning') check(q.kind, q.x, q.z, 0.3);
    }
    // na pomostach, mostach i łodziach stoją wyżej niż grunt
    const inWater: string[] = [];
    const soaked = (label: string, x: number, y: number, z: number): void => {
      if (Math.hypot(x - px, z - pz) < 330 && y - getTerrainHeight(x, z) < 0.5 && wet(x, z)) inWater.push(`${label}@${x.toFixed(0)},${z.toFixed(0)}`);
    };
    for (const c of this.cells.values()) {
      for (const p of c.persons) soaked('os' + p.mode, p.cx, p.y, p.cz);
      for (const q of c.props) if (q.kind !== 'reeds' && q.kind !== 'rod' && q.kind !== 'stool') soaked(q.kind, q.x, q.y, q.z);
      for (const q of c.critters) if (q.beh !== 'swim' && q.beh !== 'soar' && q.beh !== 'flutter') soaked(q.sp, q.x, q.y, q.z);
    }
    let animals = 0;
    for (const p of this.critters.values()) animals += p.n;
    return { cells: this.cells.size, people: PEOPLE_MAX - this.freeSlots[0].length - this.freeSlots[1].length, agents: this.traffics?.cars.filter((a) => a.on).length ?? 0, animals, inWalls: inWalls.slice(0, 40), inWater };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.crowd.dispose();
    const mats = new Set<THREE.Material>();
    this.group.traverse((o) => {
      const mesh = o as THREE.InstancedMesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const m = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (m) mats.add(m);
      if (mesh.isInstancedMesh) mesh.dispose();
    });
    for (const m of mats) {
      (m as THREE.MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
    this.cells.clear();
    this.group.clear();
    this.group.removeFromParent();
  }
}
