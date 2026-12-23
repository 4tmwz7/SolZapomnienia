/**
 * Reżyserowane wydarzenia WOW i plot twisty.
 *
 * Zasady kosztu:
 *  • geometria powstaje dopiero przy pierwszym wydarzeniu i poza nim jest ukryta (0 draw calli),
 *  • żadnych nowych świateł — dodanie światła przekompilowałoby wszystkie materiały,
 *  • efekty atmosfery nadpisują wartości, które silnik i tak przelicza co klatkę na zewnątrz
 *    (mgła, niebo, woda, ekspozycja), więc nie trzeba ich przywracać.
 *
 * `update()` trzeba wołać PO nałożeniu pogody i symulacji, a przed renderem.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { InteriorId, RegionId, WaterLevel, WeatherKind } from '../types/game';

export interface WorldEventPayload {
  id: string;
  kicker: string;
  title: string;
  text: string;
  sound: 'train' | 'bell' | 'thunder' | 'twist' | 'eclipse' | 'mirror';
  once?: boolean;
}

export interface WorldEventsHost {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  hemiLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  fog: THREE.FogExp2;
  background: THREE.Color;
  skyUniforms: THREE.ShaderMaterial['uniforms'];
  waterUniforms: THREE.ShaderMaterial['uniforms'];
  groundAt: (x: number, z: number) => number;
  emit: (ev: WorldEventPayload) => void;
  shake: (intensity: number, duration: number) => void;
}

export interface WorldEventsFrame {
  dt: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  region: RegionId;
  interior: InteriorId | null;
  /** Korzeń sceny bieżącego wnętrza (null na zewnątrz). */
  interiorRoot: THREE.Object3D | null;
  waterLevel: WaterLevel;
  waterHeight: number;
  weather: WeatherKind;
}

const BASE_FOV = 60;
const BRIDGE = { x: 1080, z: 160, triggerRadius: 140 };
const CATHEDRAL = { x: -40, z: 1020 };

const MIRROR_TIME = 6;
const TRAIN_TIME = 9;
const TWIST_TIME = 3;
const BELL_TIME = 6.5;
const BELL_RADIUS = 180;
const ECLIPSE_TIME = 22;
const BOLT_TIME = 0.55;

const TRAIN_RUN = 400;
const TRAIN_CARS = 4;
const STEAM_COUNT = 110;
const CRYSTAL_COUNT = 240;
const CRYSTAL_BOX = { w: 44, h: 22 };

const EVENTS = {
  mirror: {
    id: 'event_mirror_town',
    kicker: 'Lustrzane Miasto',
    title: 'Tablice pisane wspak',
    text: 'Tablice w tym mieście są napisane wspak. Stary Przypław, do którego przyjechałeś, był makietą.',
    sound: 'mirror',
    once: true,
  },
  train: {
    id: 'event_ghost_train',
    kicker: 'Zawalony Most „Krakus”',
    title: 'Pociąg nr 47',
    text: 'Skład, który w 1947 roku nie dojechał na drugi brzeg, właśnie go przejeżdża. Okna się świecą. Nikt w nich nie siedzi tyłem.',
    sound: 'train',
    once: true,
  },
  twist: {
    id: 'event_bunker_twist',
    kicker: 'Akta Obiektu 04',
    title: 'Twoje imię',
    text: 'Akta Obiektu 04: Tomasz Kowalski utonął w 1979 r. Osoba w domu matki to solne echo. A w 1947 r. to Twoje imię uratowała Zofia.',
    sound: 'twist',
    once: true,
  },
  bell: {
    id: 'event_cathedral_bell',
    kicker: 'Zatopiona Katedra Solna',
    title: 'Dzwon bez serca',
    text: 'Dzwon, który nie ma serca, uderzył raz. Całe jezioro na chwilę pokazało, co trzyma na dnie.',
    sound: 'bell',
    once: true,
  },
  eclipse: {
    id: 'event_salt_eclipse',
    kicker: 'Biała Pustynia Solna',
    title: 'Zaćmienie Soli',
    text: 'Nad pustynią wschodzi czarne słońce. Sól przestaje spadać i zaczyna wracać do góry.',
    sound: 'eclipse',
    once: true,
  },
  thunder: {
    id: 'event_rain_lightning',
    kicker: 'Popielny deszcz',
    title: 'Grzmot',
    text: 'Przez ułamek sekundy widać całą dolinę.',
    sound: 'thunder',
    once: false,
  },
} satisfies Record<string, WorldEventPayload>;

const _color = new THREE.Color();
const _dir = new THREE.Vector3();

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Obwiednia: narastanie `attack` s, wygaszanie ostatnich `release` s. */
function envelope(t: number, duration: number, attack: number, release: number): number {
  return clamp01(Math.min(t / attack, (duration - t) / release));
}

function lerpHex(target: THREE.Color, hex: number, k: number): void {
  target.lerp(_color.setHex(hex), k);
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function glowMaterial(color: number, extra: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true, // bez tego Three rysuje przezroczyste DoubleSide dwa razy
    fog: false,
    ...extra,
  });
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return out;
}

interface TrainPack {
  group: THREE.Group;
  bodyMat: THREE.MeshBasicMaterial;
  windowMat: THREE.MeshBasicMaterial;
  smearMat: THREE.MeshBasicMaterial;
  railMat: THREE.MeshBasicMaterial;
  steam: THREE.Points;
  steamMat: THREE.PointsMaterial;
  steamPos: THREE.BufferAttribute;
  steamCol: THREE.BufferAttribute;
  steamAge: Float32Array;
}

interface BellPack {
  group: THREE.Group;
  crestMat: THREE.MeshBasicMaterial;
  trailMat: THREE.MeshBasicMaterial;
  wallMat: THREE.MeshBasicMaterial;
}

interface EclipsePack {
  sky: THREE.Group;
  discMat: THREE.MeshBasicMaterial;
  coronaMat: THREE.MeshBasicMaterial;
  crystals: THREE.Points;
  crystalMat: THREE.PointsMaterial;
  crystalPos: THREE.BufferAttribute;
  crystalSpeed: Float32Array;
}

interface BoltPack {
  lines: THREE.LineSegments;
  mat: THREE.LineBasicMaterial;
  pos: THREE.BufferAttribute;
}

interface SavedLight {
  light: THREE.Light;
  color: THREE.Color;
  intensity: number;
}

export class WorldEvents {
  private readonly group = new THREE.Group();
  private persisted = new Set<string>();
  private readonly fired = new Set<string>();
  private clock = 0;

  // czasy trwających efektów (< 0 = nieaktywny)
  private mirrorT = -1;
  private trainT = -1;
  private twistT = -1;
  private bellT = -1;
  private eclipseT = -1;
  private boltT = -1;
  private boltWait = rand(6, 14);
  private thunderWait = -1;

  private train: TrainPack | null = null;
  private bell: BellPack | null = null;
  private eclipse: EclipsePack | null = null;
  private bolt: BoltPack | null = null;
  private twistLights: SavedLight[] = [];
  private twistRoot: THREE.Object3D | null = null;
  private eclipseAzimuth = 0;
  private eclipseElevation = 0.06;

  constructor(private readonly host: WorldEventsHost) {
    this.group.name = 'worldEvents';
    host.scene.add(this.group);
  }

  /** Jednorazowe wydarzenia zapisane w progresji gracza — nie odpalą się ponownie. */
  setTriggered(ids: Iterable<string>): void {
    const next = new Set(ids);
    // pusty zapis po niepustym = nowa gra
    if (next.size === 0 && this.persisted.size > 0) this.fired.clear();
    this.persisted = next;
  }

  update(f: WorldEventsFrame): void {
    this.clock += f.dt;
    if (f.interior !== null) {
      this.cancelExterior();
      this.updateInterior(f);
      return;
    }
    this.endTwist();
    this.checkTriggers(f);
    this.updateMirror(f.dt);
    this.updateTrain(f);
    this.updateBell(f);
    this.updateEclipse(f);
    this.updateLightning(f);
  }

  dispose(): void {
    this.endTwist();
    this.host.scene.remove(this.group);
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as (THREE.Material & { map?: THREE.Texture | null }) | undefined;
      mat?.map?.dispose();
      mat?.dispose();
    });
    this.group.clear();
  }

  // ─── wyzwalacze ────────────────────────────────────────────────────────────

  private claim(ev: WorldEventPayload): boolean {
    if (this.persisted.has(ev.id) || this.fired.has(ev.id)) return false;
    this.fired.add(ev.id);
    this.host.emit({ ...ev });
    return true;
  }

  private checkTriggers(f: WorldEventsFrame): void {
    if (f.region === 'miasteczko_widmo' && this.claim(EVENTS.mirror)) this.mirrorT = 0;
    if (Math.hypot(f.playerX - BRIDGE.x, f.playerZ - BRIDGE.z) <= BRIDGE.triggerRadius && this.claim(EVENTS.train)) this.startTrain(f);
    if (f.region === 'zatopiona_katedra' && this.claim(EVENTS.bell)) this.startBell(f);
    if (f.region === 'solna_pustynia' && f.waterLevel === 0 && this.claim(EVENTS.eclipse)) this.startEclipse();
  }

  private baseFov = BASE_FOV;

  /** Bazowe FOV gracza (zmieniane w ustawieniach) — wydarzenia liczą od niego swoje przesunięcia. */
  setBaseFov(fov: number): void {
    if (Number.isFinite(fov) && fov > 0) this.baseFov = fov;
  }

  private cancelExterior(): void {
    if (this.mirrorT >= 0) this.setFov(this.baseFov);
    this.mirrorT = this.trainT = this.bellT = this.eclipseT = this.boltT = -1;
    this.thunderWait = -1;
    if (this.train) this.train.group.visible = this.train.steam.visible = false;
    if (this.bell) this.bell.group.visible = false;
    if (this.eclipse) this.eclipse.sky.visible = this.eclipse.crystals.visible = false;
    if (this.bolt) this.bolt.lines.visible = false;
  }

  private setFov(fov: number): void {
    if (this.host.camera.fov === fov) return;
    this.host.camera.fov = fov;
    this.host.camera.updateProjectionMatrix();
  }

  // ─── 1. Lustrzane Miasto ───────────────────────────────────────────────────

  private updateMirror(dt: number): void {
    if (this.mirrorT < 0) return;
    const t = (this.mirrorT += dt);
    if (t >= MIRROR_TIME) {
      this.mirrorT = -1;
      this.setFov(this.baseFov);
      return;
    }
    const k = envelope(t, MIRROR_TIME, 0.7, 2.5);
    const swing = 0.5 + 0.5 * Math.sin(t * 2.4);
    const h = this.host;
    lerpHex(h.fog.color, swing > 0.5 ? 0xbfeaf2 : 0xc9b6e8, k * 0.8);
    h.fog.density *= 1 - 0.45 * k;
    lerpHex(h.background, 0x8f7fc4, k * 0.7);
    lerpHex(h.skyUniforms.uZenith.value as THREE.Color, 0x4b2f86, k * 0.85);
    lerpHex(h.skyUniforms.uHorizon.value as THREE.Color, 0xd8f6ff, k * 0.85);
    h.renderer.toneMappingExposure *= 1 + 0.32 * k;
    this.setFov(this.baseFov + 17 * Math.exp(-t * 1.3) * Math.sin(t * 4.2));
  }

  // ─── 2. Widmowy Pociąg nr 47 ───────────────────────────────────────────────

  private buildTrain(): TrainPack {
    const body: THREE.BufferGeometry[] = [];
    const windows: THREE.BufferGeometry[] = [];
    // zamiast płaskich kółek: miękkie smugi światła, rozmazane ku tyłowi składu (-Z)
    const smears: THREE.BufferGeometry[] = [];
    const wheel = (x: number, z: number, r: number): THREE.BufferGeometry =>
      new THREE.PlaneGeometry(r * 4.4, r * 2).rotateY(Math.PI / 2).translate(x, r * 0.85, z - r * 0.8);

    // parowóz (przód w +Z, czoło w z = 0)
    body.push(new THREE.CylinderGeometry(1.35, 1.35, 7, 14).rotateX(Math.PI / 2).translate(0, 2.7, -4));
    body.push(new THREE.CylinderGeometry(0.38, 0.52, 1.8, 10).translate(0, 4.8, -1.6));
    body.push(box(3, 3.8, 3.4, 0, 3.2, -9));
    body.push(box(2.8, 0.7, 11, 0, 1.25, -5.5));
    body.push(new THREE.ConeGeometry(1.5, 1.6, 4).rotateX(Math.PI / 2).translate(0, 1, 0.6));
    for (const x of [-1.45, 1.45]) {
      for (const z of [-2.2, -4.8, -7.6]) smears.push(wheel(x, z, 0.95));
      windows.push(box(0.08, 1, 1.6, x * 1.05, 4, -9));
    }
    windows.push(new THREE.SphereGeometry(0.45, 10, 8).translate(0, 3.2, -0.3));

    // wagony
    for (let c = 0; c < TRAIN_CARS; c++) {
      const z = -18 - c * 13.4;
      body.push(box(3.1, 2.9, 12, 0, 3, z));
      body.push(box(2.6, 0.45, 12.2, 0, 4.65, z));
      body.push(box(0.6, 0.4, 1.6, 0, 1.6, z + 6.7));
      for (const x of [-1.45, 1.45]) {
        for (const dz of [-4.4, -3.1, 3.1, 4.4]) smears.push(wheel(x, z + dz, 0.6));
        for (let w = 0; w < 6; w++) windows.push(box(0.08, 1.05, 1.15, x * 1.09, 3.45, z - 4.6 + w * 1.84));
      }
    }

    const bodyMat = new THREE.MeshBasicMaterial({ color: 0x9cc3d4, transparent: true, opacity: 0, depthWrite: false });
    const windowMat = glowMaterial(0xffa93e);
    const smearMat = glowMaterial(0x9fd8f0, {
      fog: true,
      map: canvasTexture(64, (ctx, s) => {
        const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(0.45, 'rgba(255,255,255,0.35)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }),
    });

    // zjawa torów pod składem — żeby było widać, że lewitowanie jest celowe; końce wygasają
    const rails: THREE.BufferGeometry[] = [];
    const Z0 = 16;
    const Z1 = -18 - (TRAIN_CARS - 1) * 13.4 - 14;
    for (const x of [-1.05, 1.05]) rails.push(new THREE.BoxGeometry(0.2, 0.16, Z0 - Z1, 1, 1, 24).translate(x, -0.12, (Z0 + Z1) / 2));
    for (let z = Z0 - 0.7; z > Z1; z -= 1.5) rails.push(box(3, 0.04, 0.34, 0, -0.17, z));
    for (const geo of rails) {
      const p = geo.attributes.position;
      const c = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i);
        c.fill(THREE.MathUtils.clamp(Math.min(Z0 - z, z - Z1) / 12, 0, 1), i * 3, i * 3 + 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    const railMat = glowMaterial(0x6fc4e8, { vertexColors: true, fog: true });

    const group = new THREE.Group();
    group.add(new THREE.Mesh(merge(body), bodyMat));
    group.add(new THREE.Mesh(merge(windows), windowMat));
    group.add(new THREE.Mesh(merge(smears), smearMat));
    group.add(new THREE.Mesh(merge(rails), railMat));
    group.rotation.y = Math.PI; // jedzie na północ (−Z)

    const geo = new THREE.BufferGeometry();
    const steamPos = new THREE.BufferAttribute(new Float32Array(STEAM_COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const steamCol = new THREE.BufferAttribute(new Float32Array(STEAM_COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', steamPos);
    geo.setAttribute('color', steamCol);
    const steamMat = new THREE.PointsMaterial({
      size: 7,
      map: canvasTexture(64, (ctx, s) => {
        const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    });
    const steam = new THREE.Points(geo, steamMat);
    steam.frustumCulled = false;
    this.group.add(group, steam);
    return { group, bodyMat, windowMat, smearMat, railMat, steam, steamMat, steamPos, steamCol, steamAge: new Float32Array(STEAM_COUNT) };
  }

  private startTrain(f: WorldEventsFrame): void {
    const tr = (this.train ??= this.buildTrain());
    const g = this.host.groundAt;
    const deck = Math.max(f.waterHeight + 2, g(BRIDGE.x, BRIDGE.z - 120), g(BRIDGE.x, BRIDGE.z + 120), f.playerY - 1);
    tr.group.position.set(BRIDGE.x, deck + 0.2, BRIDGE.z + TRAIN_RUN * 0.42);
    tr.steamAge.fill(99);
    (tr.steamCol.array as Float32Array).fill(0);
    tr.steamCol.needsUpdate = true;
    tr.group.visible = tr.steam.visible = true;
    this.trainT = 0;
    this.host.shake(0.16, 1.2);
  }

  private updateTrain(f: WorldEventsFrame): void {
    const tr = this.train;
    if (!tr || this.trainT < 0) return;
    const t = (this.trainT += f.dt);
    if (t >= TRAIN_TIME) {
      this.trainT = -1;
      tr.group.visible = tr.steam.visible = false;
      return;
    }
    const k = envelope(t, TRAIN_TIME, 1.1, 2.6);
    const frontZ = BRIDGE.z + TRAIN_RUN * (0.42 - t / TRAIN_TIME);
    tr.group.position.z = frontZ;
    tr.group.position.x = BRIDGE.x + Math.sin(t * 31) * 0.06;
    tr.bodyMat.opacity = 0.42 * k;
    tr.smearMat.opacity = k * (0.5 + 0.08 * Math.sin(t * 19));
    tr.railMat.opacity = k * 0.6;
    tr.windowMat.opacity = k * (0.85 + 0.15 * Math.sin(t * 23));

    // smuga pary z komina (w przestrzeni świata, zostaje za składem)
    const pos = tr.steamPos.array as Float32Array;
    const col = tr.steamCol.array as Float32Array;
    let spawn = Math.max(1, Math.round(f.dt * 55));
    for (let i = 0; i < STEAM_COUNT; i++) {
      const o = i * 3;
      const age = (tr.steamAge[i] += f.dt);
      if (age > 2 && spawn > 0) {
        spawn--;
        tr.steamAge[i] = 0;
        pos[o] = tr.group.position.x + rand(-0.6, 0.6);
        pos[o + 1] = tr.group.position.y + 5.8;
        pos[o + 2] = frontZ + 1.6 + rand(-1.5, 1.5);
      } else {
        pos[o] += Math.sin(i + t * 2) * f.dt;
        pos[o + 1] += f.dt * 2.6;
      }
      const a = tr.steamAge[i] < 2 ? 0.4 * (1 - tr.steamAge[i] / 2) * k : 0;
      col.set([0.82, 0.9, 0.95, a], i * 4);
    }
    tr.steamPos.needsUpdate = true;
    tr.steamCol.needsUpdate = true;

    // huk: wstrząs zależny od odległości gracza od składu
    const nearestZ = THREE.MathUtils.clamp(f.playerZ, frontZ, frontZ + 70);
    const d = Math.hypot(f.playerX - BRIDGE.x, f.playerZ - nearestZ);
    if (d < 110) this.host.shake(0.22 * (1 - d / 110) * k, 0.25);
  }

  // ─── 3. Plot twist w Obiekcie 04 ───────────────────────────────────────────

  private updateInterior(f: WorldEventsFrame): void {
    if (this.twistRoot && this.twistRoot !== f.interiorRoot) this.endTwist();
    if (f.interior === 'archiwum_obiektu_04' && f.interiorRoot && this.claim(EVENTS.twist)) {
      this.twistRoot = f.interiorRoot;
      this.twistT = 0;
      const lights: THREE.Light[] = [this.host.hemiLight];
      f.interiorRoot.traverse((o) => {
        if ((o as THREE.Light).isLight) lights.push(o as THREE.Light);
      });
      this.twistLights = lights.map((light) => ({ light, color: light.color.clone(), intensity: light.intensity }));
      this.host.shake(0.09, 1.4);
    }
    if (this.twistT < 0) return;
    const t = (this.twistT += f.dt);
    if (t >= TWIST_TIME) {
      this.endTwist();
      return;
    }
    const k = envelope(t, TWIST_TIME, 0.15, 0.6);
    const pulse = 0.5 - 0.5 * Math.cos(t * Math.PI * 3.2);
    for (const s of this.twistLights) {
      s.light.color.copy(s.color);
      lerpHex(s.light.color, 0xff4a0c, k);
      s.light.intensity = s.intensity * (1 + k * (pulse * 1.5 - 0.7));
    }
  }

  private endTwist(): void {
    for (const s of this.twistLights) {
      s.light.color.copy(s.color);
      // hemisfera silnika na zewnątrz ma już świeżą wartość z pogody
      if (this.twistRoot && !(s.light === this.host.hemiLight && this.host.sunLight.visible)) s.light.intensity = s.intensity;
    }
    this.twistLights = [];
    this.twistRoot = null;
    this.twistT = -1;
  }

  // ─── 4. Dzwon Katedry ──────────────────────────────────────────────────────

  private buildBell(): BellPack {
    const group = new THREE.Group();
    const crestMat = glowMaterial(0xffe08a);
    const trailMat = glowMaterial(0x7dffc4);
    const wallMat = glowMaterial(0xd8f58c);
    const flat = (inner: number, mat: THREE.Material): THREE.Mesh => new THREE.Mesh(new THREE.RingGeometry(inner, 1, 128).rotateX(-Math.PI / 2), mat);
    // fala gaśnie ku górze — bez twardej krawędzi, która czytała się jak ściana przez horyzont
    const wallGeo = new THREE.CylinderGeometry(1, 1, 1, 128, 6, true).translate(0, 0.5, 0);
    const wallPos = wallGeo.attributes.position;
    const wallCol = new Float32Array(wallPos.count * 3);
    for (let i = 0; i < wallPos.count; i++) wallCol.fill(Math.pow(1 - wallPos.getY(i), 2), i * 3, i * 3 + 3);
    wallGeo.setAttribute('color', new THREE.BufferAttribute(wallCol, 3));
    wallMat.vertexColors = true;
    const wall = new THREE.Mesh(wallGeo, wallMat);
    group.add(flat(0.965, crestMat), flat(0.78, trailMat), wall);
    for (const child of group.children) child.frustumCulled = false;
    this.group.add(group);
    return { group, crestMat, trailMat, wallMat };
  }

  private startBell(f: WorldEventsFrame): void {
    const b = (this.bell ??= this.buildBell());
    const y = Math.max(f.waterHeight, this.host.groundAt(CATHEDRAL.x, CATHEDRAL.z)) + 0.8;
    b.group.position.set(CATHEDRAL.x, y, CATHEDRAL.z);
    b.group.scale.setScalar(0.001);
    b.group.visible = true;
    this.bellT = 0;
    this.host.shake(0.34, 1.8);
  }

  private updateBell(f: WorldEventsFrame): void {
    const b = this.bell;
    if (!b || this.bellT < 0) return;
    const t = (this.bellT += f.dt);
    if (t >= BELL_TIME) {
      this.bellT = -1;
      b.group.visible = false;
      return;
    }
    const p = clamp01(t / (BELL_TIME - 0.8));
    const r = Math.max(0.5, BELL_RADIUS * (1 - (1 - p) * (1 - p)));
    const fade = envelope(t, BELL_TIME, 0.25, 2.4);
    b.group.scale.set(r, 1, r);
    b.group.children[2].scale.y = 9 * (1 - p * 0.6);
    b.crestMat.opacity = 0.9 * fade;
    b.trailMat.opacity = 0.2 * fade;
    b.wallMat.opacity = 0.42 * fade;

    // fosforowa głębia i poświata nad jeziorem
    const glow = envelope(t, BELL_TIME, 0.5, 3.5);
    const water = this.host.waterUniforms;
    lerpHex(water.uDeepColor.value as THREE.Color, 0x2f8a63, glow * 0.75);
    lerpHex(water.uShallowColor.value as THREE.Color, 0xc9e27a, glow * 0.6);
    lerpHex(this.host.fog.color, 0xd9c27a, glow * 0.22);
    this.host.renderer.toneMappingExposure *= 1 + 0.14 * glow;
  }

  // ─── 5. Zaćmienie Soli ─────────────────────────────────────────────────────

  private buildEclipse(): EclipsePack {
    const sky = new THREE.Group();
    const coronaMat = glowMaterial(0xffffff, {
      map: canvasTexture(256, (ctx, s) => {
        const c = s / 2;
        const g = ctx.createRadialGradient(c, c, 0, c, c, c);
        g.addColorStop(0, 'rgba(255,240,200,0)');
        g.addColorStop(0.3, 'rgba(255,240,200,0)');
        g.addColorStop(0.34, 'rgba(255,236,190,1)');
        g.addColorStop(0.46, 'rgba(255,170,60,0.55)');
        g.addColorStop(1, 'rgba(255,120,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }),
    });
    const discMat = new THREE.MeshBasicMaterial({ color: 0x050302, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false });
    // promień tarczy = 0.33 połówki tekstury korony
    const corona = new THREE.Mesh(new THREE.PlaneGeometry(156, 156), coronaMat);
    corona.renderOrder = 2;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(26, 48), discMat);
    disc.renderOrder = 3;
    disc.position.z = 1;
    sky.add(corona, disc);

    const geo = new THREE.BufferGeometry();
    const crystalPos = new THREE.BufferAttribute(new Float32Array(CRYSTAL_COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', crystalPos);
    const crystalMat = new THREE.PointsMaterial({
      color: 0xffe9b8,
      size: 0.42,
      map: canvasTexture(32, (ctx, s) => {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(s / 2, 0);
        ctx.lineTo(s * 0.72, s / 2);
        ctx.lineTo(s / 2, s);
        ctx.lineTo(s * 0.28, s / 2);
        ctx.fill();
      }),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const crystals = new THREE.Points(geo, crystalMat);
    crystals.frustumCulled = false;
    this.group.add(sky, crystals);
    return { sky, discMat, coronaMat, crystals, crystalMat, crystalPos, crystalSpeed: new Float32Array(CRYSTAL_COUNT) };
  }

  private startEclipse(): void {
    const e = (this.eclipse ??= this.buildEclipse());
    this.host.camera.getWorldDirection(_dir);
    this.eclipseAzimuth = Math.atan2(_dir.x, _dir.z);
    const pos = e.crystalPos.array as Float32Array;
    // pozycje względem gracza
    for (let i = 0; i < CRYSTAL_COUNT; i++) {
      pos[i * 3] = rand(-0.5, 0.5) * CRYSTAL_BOX.w;
      pos[i * 3 + 1] = rand(0, CRYSTAL_BOX.h);
      pos[i * 3 + 2] = rand(-0.5, 0.5) * CRYSTAL_BOX.w;
      e.crystalSpeed[i] = rand(0.7, 3.2);
    }
    e.sky.visible = e.crystals.visible = true;
    this.eclipseT = 0;
  }

  private updateEclipse(f: WorldEventsFrame): void {
    const e = this.eclipse;
    if (!e || this.eclipseT < 0) return;
    const t = (this.eclipseT += f.dt);
    if (t >= ECLIPSE_TIME) {
      this.eclipseT = -1;
      e.sky.visible = e.crystals.visible = false;
      return;
    }
    const k = envelope(t, ECLIPSE_TIME, 2.5, 4);

    // tarcza trzyma się tuż pod górną krawędzią kadru, żeby była widoczna przy każdym pochyleniu kamery
    const camera = this.host.camera;
    camera.getWorldDirection(_dir);
    const top = Math.asin(THREE.MathUtils.clamp(_dir.y, -1, 1)) + THREE.MathUtils.degToRad(camera.fov / 2);
    const wanted = THREE.MathUtils.clamp(top - 0.07, 0.055, 0.28);
    this.eclipseElevation += (wanted - this.eclipseElevation) * (1 - Math.exp(-f.dt * 3));
    const flat = Math.cos(this.eclipseElevation) * 600;
    e.sky.position.set(
      camera.position.x + Math.sin(this.eclipseAzimuth) * flat,
      camera.position.y + Math.sin(this.eclipseElevation) * 600,
      camera.position.z + Math.cos(this.eclipseAzimuth) * flat,
    );
    e.sky.lookAt(camera.position);
    e.discMat.opacity = k;
    e.coronaMat.opacity = k * (0.86 + 0.14 * Math.sin(t * 3.1));

    const pos = e.crystalPos.array as Float32Array;
    for (let i = 0; i < CRYSTAL_COUNT; i++) {
      const o = i * 3;
      pos[o] += Math.sin(t * 1.3 + i) * 0.3 * f.dt;
      pos[o + 1] += e.crystalSpeed[i] * f.dt;
      if (pos[o + 1] > CRYSTAL_BOX.h) pos[o + 1] -= CRYSTAL_BOX.h;
    }
    e.crystalPos.needsUpdate = true;
    e.crystals.position.set(f.playerX, f.playerY, f.playerZ);
    e.crystalMat.opacity = k;

    const h = this.host;
    lerpHex(h.fog.color, 0x7a4a24, k * 0.55);
    lerpHex(h.background, 0x1d1008, k * 0.6);
    lerpHex(h.skyUniforms.uZenith.value as THREE.Color, 0x140b16, k * 0.85);
    lerpHex(h.skyUniforms.uHorizon.value as THREE.Color, 0xb5621f, k * 0.7);
    lerpHex(h.sunLight.color, 0xff9a3c, k);
    h.sunLight.intensity *= 1 - 0.6 * k;
    h.hemiLight.intensity *= 1 - 0.35 * k;
  }

  // ─── 6. Pioruny w deszczu ──────────────────────────────────────────────────

  private buildBolt(): BoltPack {
    const geo = new THREE.BufferGeometry();
    // 18 segmentów pnia + 6 odnogi
    const pos = new THREE.BufferAttribute(new Float32Array(24 * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', pos);
    const mat = new THREE.LineBasicMaterial({ color: 0xeef4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    this.group.add(lines);
    return { lines, mat, pos };
  }

  private startBolt(): void {
    const b = (this.bolt ??= this.buildBolt());
    const camera = this.host.camera;
    camera.getWorldDirection(_dir);
    const az = Math.atan2(_dir.x, _dir.z) + rand(-0.55, 0.55);
    let x = camera.position.x + Math.sin(az) * 420;
    let z = camera.position.z + Math.cos(az) * 420;
    let y = camera.position.y + 150;
    const pos = b.pos.array as Float32Array;
    let o = 0;
    const segment = (ax: number, ay: number, az2: number, bx: number, by: number, bz: number): void => {
      pos.set([ax, ay, az2, bx, by, bz], o);
      o += 6;
    };
    let branch = { x, y, z };
    for (let i = 0; i < 18; i++) {
      const nx = x + rand(-9, 9);
      const ny = y - 9.5;
      const nz = z + rand(-9, 9);
      segment(x, y, z, nx, ny, nz);
      x = nx;
      y = ny;
      z = nz;
      if (i === 7) branch = { x, y, z };
    }
    const side = Math.random() < 0.5 ? -1 : 1;
    for (let i = 0; i < 6; i++) {
      const next = { x: branch.x + side * rand(3, 11) * Math.cos(az), y: branch.y - rand(4, 9), z: branch.z - side * rand(3, 11) * Math.sin(az) };
      segment(branch.x, branch.y, branch.z, next.x, next.y, next.z);
      branch = next;
    }
    b.pos.needsUpdate = true;
    this.boltT = 0;
  }

  private updateLightning(f: WorldEventsFrame): void {
    if (this.thunderWait >= 0) {
      this.thunderWait -= f.dt;
      if (this.thunderWait < 0) this.host.emit({ ...EVENTS.thunder });
    }
    if (f.weather === 'rain' && this.boltT < 0) {
      this.boltWait -= f.dt;
      if (this.boltWait <= 0) {
        this.boltWait = rand(14, 28);
        this.startBolt();
        this.thunderWait = rand(0.6, 2.2);
      }
    }
    const b = this.bolt;
    if (!b || this.boltT < 0) return;
    const t = (this.boltT += f.dt);
    if (t >= BOLT_TIME) {
      this.boltT = -1;
      b.lines.visible = false;
      return;
    }
    // dwa krótkie błyski: ostry, przerwa, dłużej gasnący
    const flash = t < 0.09 ? 1 : t < 0.2 ? 0.05 : 0.8 * (1 - (t - 0.2) / (BOLT_TIME - 0.2));
    b.lines.visible = flash > 0.1;
    b.mat.opacity = clamp01(flash);

    const h = this.host;
    const sky = h.skyUniforms;
    lerpHex(sky.uZenith.value as THREE.Color, 0x9fb4dc, flash * 0.75);
    lerpHex(sky.uHorizon.value as THREE.Color, 0xe6eeff, flash * 0.85);
    lerpHex(sky.uCloudLit.value as THREE.Color, 0xffffff, flash * 0.8);
    lerpHex(sky.uCloudShade.value as THREE.Color, 0x8797bd, flash * 0.7);
    // mgła tylko lekko jaśnieje, żeby sylwetki wzgórz odcięły się od nieba
    lerpHex(h.fog.color, 0xaebbd6, flash * 0.35);
    lerpHex(h.background, 0xc4d2f0, flash * 0.6);
    lerpHex(h.hemiLight.color, 0xdce6ff, flash);
    h.hemiLight.intensity += 2.2 * flash;
    h.renderer.toneMappingExposure *= 1 + 0.3 * flash;
  }
}
