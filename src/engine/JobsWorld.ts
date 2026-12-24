/**
 * Rekwizyty zarobków: wraki klasyków w stodołach, paczki na progach chatek, jabłoń
 * przy obwodnicy i stanowiska w warsztacie oraz redakcji. Wszystko budowane dopiero,
 * gdy gracz jest blisko.
 */
import * as THREE from 'three';
import { BARN_FIND_CARS, FOREST_CABINS, type BarnFindCarId } from '../data/capitalStory';
import { PHOTO_SUBJECTS, cabinPos, carSpot, type JobsState } from '../data/jobs';
import type { InteriorId } from '../types/game';
import type { LiveBox } from './Collision';
import { getTerrainHeight } from './Terrain';
import { parkOnSlope } from './uplands';
import { wreckPaint } from './models/ClassicCars';
import { buildDetailedVehicle, createDefaultVehicleMaterials, createVehicleCache } from './models/Vehicles';

const NEAR = 320;

export class JobsWorld {
  private readonly group = new THREE.Group();
  private readonly cache = createVehicleCache();
  private readonly mats = createDefaultVehicleMaterials();
  private readonly wrecks = new Map<BarnFindCarId, THREE.Group>();
  private readonly parcels = new Map<string, THREE.Group>();
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly std = new Map<number, THREE.MeshStandardMaterial>();
  private readonly glowMat = new THREE.MeshBasicMaterial({ color: 0xffd489, toneMapped: false });
  private readonly glintGeo = new THREE.OctahedronGeometry(0.09, 0);
  private orchard: THREE.Group | null = null;
  private bay: THREE.Group | null = null;
  private bayCar: THREE.Group | null = null;
  private bayKey = '';
  private state: JobsState | null = null;
  private boxKey = '';

  constructor(
    parent: THREE.Group,
    private readonly setBoxes: (boxes: LiveBox[]) => void,
  ) {
    this.group.name = 'jobs-world';
    parent.add(this.group);
  }

  setState(state: JobsState): void {
    this.state = state;
    this.refreshBay();
  }

  /** Raz na klatkę; bez alokacji, gdy nic nie trzeba dobudować. */
  update(px: number, pz: number): void {
    const s = this.state;
    if (!s) return;
    let boxKey = '';
    for (const car of BARN_FIND_CARS) {
      const spot = carSpot(car.id);
      if (!spot) continue;
      const near = !s.cars[car.id] && Math.abs(spot.x - px) < NEAR && Math.abs(spot.z - pz) < NEAR;
      let wreck = this.wrecks.get(car.id);
      if (near && !wreck) {
        wreck = this.buildWreck(car.id, spot.x, spot.z);
        this.wrecks.set(car.id, wreck);
      }
      if (wreck) wreck.visible = near;
      if (near) boxKey = car.id;
    }
    if (boxKey !== this.boxKey) {
      this.boxKey = boxKey;
      const spot = boxKey ? carSpot(boxKey as BarnFindCarId) : undefined;
      this.setBoxes(spot ? [{ minX: spot.x - 0.95, maxX: spot.x + 0.95, minZ: spot.z - 2.25, maxZ: spot.z + 2.25 }] : []);
    }
    for (const cabin of FOREST_CABINS) {
      const p = cabinPos(cabin);
      const near = !s.cabins.includes(cabin.id) && Math.abs(p.x - px) < NEAR && Math.abs(p.z - pz) < NEAR;
      let parcel = this.parcels.get(cabin.id);
      if (near && !parcel) {
        parcel = this.buildParcel(p.x, p.z);
        this.parcels.set(cabin.id, parcel);
      }
      if (parcel) parcel.visible = near;
    }
    const tree = PHOTO_SUBJECTS.photo_cap_jablon;
    const treeNear = Math.abs(tree.x - px) < NEAR * 2 && Math.abs(tree.z - pz) < NEAR * 2;
    if (treeNear && !this.orchard) this.orchard = this.buildOrchard(tree.x, tree.z);
    if (this.orchard) this.orchard.visible = treeNear;
  }

  decorateInterior(id: InteriorId, root: THREE.Group): void {
    const key = id as string;
    if (key === 'capital_warsztat' && !this.bay) {
      this.bay = new THREE.Group();
      this.bay.name = 'jobs-bay';
      // stanowisko: kanał z żółtymi krawędziami, stół z imadłem i teczką zleceń
      this.put(this.bay, -6.4, 0.015, 5.7, 5.4, 0.03, 3.0, 0x2a2c2d);
      for (const dz of [-1.4, 1.4]) this.put(this.bay, -6.4, 0.03, 5.7 + dz, 5.5, 0.04, 0.14, 0xd8a62a);
      this.bench(this.bay, -2.6, 4.9, 0x6a3a2a);
      this.put(this.bay, -2.05, 1.0, 4.9, 0.18, 0.16, 0.3, 0x4a5054);
      this.put(this.bay, -2.05, 1.12, 4.9, 0.08, 0.08, 0.4, 0x8a8f92);
      this.put(this.bay, -3.0, 0.94, 4.9, 0.34, 0.03, 0.26, 0x2e4a3f, 0.2);
      root.add(this.bay);
      this.refreshBay();
    }
    if (key === 'capital_redakcja' && !root.getObjectByName('jobs-desk')) {
      const desk = new THREE.Group();
      desk.name = 'jobs-desk';
      this.bench(desk, -4.2, 2.2, 0x6e4a2c);
      this.buildTypewriter(desk, -4.4, 0.91, 2.2);
      // plik odbitek
      for (let i = 0; i < 4; i++) this.put(desk, -3.8 + i * 0.02, 0.92 + i * 0.012, 2.28 - i * 0.015, 0.3, 0.01, 0.22, i % 2 ? 0x9c9682 : 0x77715f, i * 0.06);
      root.add(desk);
    }
  }

  /* ------------------------------------------------------------- budowa */

  private material(color: number): THREE.MeshStandardMaterial {
    let m = this.std.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
      this.std.set(color, m);
    }
    return m;
  }

  /** Maszyna do pisania: skośny korpus, wałek z gałkami, okrągłe klawisze i kartka. */
  private buildTypewriter(g: THREE.Group, x: number, y: number, z: number): void {
    const cyl = (cx: number, cy: number, cz: number, r: number, len: number, color: number, across = false): void => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), this.material(color));
      mesh.position.set(x + cx, y + cy, z + cz);
      if (across) mesh.rotation.z = Math.PI / 2;
      mesh.castShadow = true;
      g.add(mesh);
    };
    this.put(g, x, y + 0.035, z, 0.42, 0.05, 0.34, 0x22352d);
    this.put(g, x, y + 0.085, z - 0.07, 0.4, 0.07, 0.18, 0x2e4a3f);
    cyl(0, 0.12, 0.02, 0.028, 0.38, 0x2e4a3f, true);
    cyl(0, 0.155, -0.12, 0.038, 0.4, 0x141516, true);
    for (const side of [-1, 1]) cyl(side * 0.23, 0.155, -0.12, 0.028, 0.035, 0x8a8c8e, true);
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 9; i++) cyl(-0.152 + i * 0.038 + row * 0.008, 0.09 - row * 0.016, 0.055 + row * 0.042, 0.014, 0.012, 0xb9b2a0);
    }
    cyl(0, 0.04, 0.185, 0.009, 0.16, 0x8a8c8e, true);
    this.put(g, x, y + 0.27, z - 0.14, 0.24, 0.18, 0.006, 0x9c9682);
    for (let i = 0; i < 4; i++) this.put(g, x - 0.01, y + 0.32 - i * 0.026, z - 0.136, 0.18 - (i % 2) * 0.04, 0.006, 0.002, 0x2a2a2a);
  }

  private put(g: THREE.Group, x: number, y: number, z: number, w: number, h: number, d: number, color: number, ry = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(this.box, this.material(color));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.rotation.y = ry;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  }

  private bench(g: THREE.Group, x: number, z: number, top: number): void {
    this.put(g, x, 0.88, z, 1.7, 0.08, 0.8, top);
    this.put(g, x, 0.55, z, 1.6, 0.05, 0.7, 0x3a3e40);
    for (const sx of [-0.78, 0.78]) for (const sz of [-0.33, 0.33]) this.put(g, x + sx, 0.42, z + sz, 0.08, 0.84, 0.08, 0x2c3032);
  }

  /** Wrak: zakurzony lakier, bez przedniego koła, na cegłach i pod pajęczyną brezentu. */
  private buildWreck(id: BarnFindCarId, x: number, z: number): THREE.Group {
    const car = buildDetailedVehicle(id, this.mats, { color: wreckPaint(id), wear: 1 }, this.cache);
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    parkOnSlope(g, getTerrainHeight, x, z, 0, 1.4, 0.7);
    g.position.y += 0.04;
    const body = car.root;
    const lost = car.frontPivots[car.frontPivots.length - 1];
    if (lost) lost.visible = false;
    body.rotation.set(0.012, 0, -0.025);
    body.position.y = -0.02;
    g.add(body);
    const lx = lost ? lost.position.x * 0.9 : 0.6;
    const lz = lost ? lost.position.z : 1.2;
    for (let i = 0; i < 4; i++) this.put(g, lx, 0.04 + i * 0.075, lz, i % 2 ? 0.34 : 0.22, 0.072, i % 2 ? 0.22 : 0.34, 0x8f4a36, (i % 2) * 0.12);
    // zdjęte koło oparte o burtę i brezent zsunięty z bagażnika
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.09, 8, 20), this.material(0x1c1d1f));
    tire.position.set(1.22, 0.32, lz - 0.35);
    tire.rotation.set(0, Math.PI / 2, 0.2);
    g.add(tire);
    this.put(g, -0.55, 0.07, -2.7, 1.5, 0.12, 0.6, 0x5b6147, 0.25);
    this.put(g, -0.9, 0.16, -2.55, 0.7, 0.1, 0.4, 0x666c50, -0.3);
    this.group.add(g);
    return g;
  }

  /** Zawiniątko w szary papier, przewiązane sznurkiem, na deskach ganku. */
  private buildParcel(x: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x + 1.7, getTerrainHeight(x, z) + 0.25, z - 0.75);
    this.put(g, 0, 0.14, 0, 0.55, 0.28, 0.4, 0x9a825c, 0.3);
    this.put(g, 0, 0.142, 0, 0.57, 0.29, 0.04, 0x4a3a28, 0.3);
    this.put(g, 0, 0.142, 0, 0.04, 0.29, 0.42, 0x4a3a28, 0.3);
    const glint = new THREE.Mesh(this.glintGeo, this.glowMat);
    glint.position.set(0, 0.62, 0);
    glint.scale.y = 1.6;
    g.add(glint);
    this.group.add(g);
    return g;
  }

  private buildOrchard(x: number, z: number): THREE.Group {
    const g = new THREE.Group();
    const y = getTerrainHeight(x, z);
    g.position.set(x, y, z);
    const bark = this.material(0x4a3a2c);
    const limbs: Array<[THREE.Vector3, THREE.Vector3]> = [];
    const limb = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r0: number, r1: number): void => {
      const a = new THREE.Vector3(ax, ay, az);
      const d = new THREE.Vector3(bx, by, bz).sub(a);
      limbs.push([a.clone(), a.clone().add(d)]);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 8), bark);
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      m.castShadow = true;
      g.add(m);
    };
    limb(0, -0.2, 0, 0.15, 1.8, 0, 0.32, 0.2);
    limb(0.15, 1.7, 0, -1.3, 3.1, 0.3, 0.17, 0.06);
    limb(0.15, 1.7, 0, 1.4, 3.3, -0.2, 0.17, 0.06);
    limb(0.12, 1.6, 0, 0.2, 3.7, 0.5, 0.15, 0.05);
    limb(-0.6, 2.4, 0.15, -1.1, 3.8, -0.6, 0.08, 0.03);
    limb(0.8, 2.6, -0.1, 1.2, 3.9, 0.7, 0.08, 0.03);
    // ostatnie liście siedzą na końcach gałęzi, reszta leży pod drzewem
    const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), this.material(0xa8742c), 90);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3(1, 0.4, 0.75);
    const branches = limbs.slice(1);
    for (let i = 0; i < 90; i++) {
      const fallen = i >= 55;
      if (fallen) {
        const a = i * 2.39996;
        const r = 0.5 + ((i * 37) % 100) / 55;
        at.set(Math.cos(a) * r, 0.04, Math.sin(a) * r);
        e.set(0, a, 0);
      } else {
        const [from, to] = branches[i % branches.length];
        at.lerpVectors(from, to, 0.5 + ((i * 37) % 100) / 200);
        at.x += ((i % 3) - 1) * 0.08;
        at.y += (((i * 7) % 3) - 1) * 0.07;
        at.z += (((i * 5) % 3) - 1) * 0.08;
        e.set(i * 1.3, i * 2.1, i * 0.7);
      }
      leaf.setMatrixAt(i, m4.compose(at, q.setFromEuler(e), size));
    }
    g.add(leaf);
    const apple = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), this.material(0xb3261e));
    apple.position.set(-0.68, 2.14, 0.2);
    g.add(apple);
    limb(-0.68, 2.29, 0.2, -0.68, 2.52, 0.17, 0.015, 0.015);
    // studnia zabita deskami
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.92, 0.75, 16, 1, false), this.material(0x8f897c));
    ring.position.set(3.0, 0.3, 0.8);
    ring.castShadow = true;
    g.add(ring);
    for (let i = -2; i <= 2; i++) this.put(g, 3.0 + i * 0.34, 0.72, 0.8, 0.3, 0.08, 1.75 - Math.abs(i) * 0.24, i % 2 ? 0x6b5138 : 0x7a5f42);
    this.put(g, 3.0, 0.78, 0.8, 1.9, 0.07, 0.18, 0x4a3a2c, 0.55);
    this.group.add(g);
    return g;
  }

  /** Auto na stanowisku Bogdana: to, nad którym właśnie trwa robota. */
  private refreshBay(): void {
    const s = this.state;
    if (!this.bay || !s) return;
    const pick =
      BARN_FIND_CARS.find((c) => s.cars[c.id]?.status === 'restoring') ?? BARN_FIND_CARS.find((c) => s.cars[c.id]?.status === 'ready');
    const car = pick ? s.cars[pick.id] : undefined;
    const done = car?.status === 'ready';
    const key = pick ? `${pick.id}:${done}` : '';
    if (key === this.bayKey) return;
    this.bayKey = key;
    if (this.bayCar) this.bay.remove(this.bayCar);
    this.bayCar = null;
    if (!pick) return;
    const built = buildDetailedVehicle(pick.id, this.mats, done ? { wear: 0 } : { color: wreckPaint(pick.id), wear: 1 }, this.cache);
    this.bayCar = built.root;
    this.bayCar.position.set(-6.4, 0.04, 5.7);
    this.bayCar.rotation.y = Math.PI / 2;
    this.bay.add(this.bayCar);
  }
}
