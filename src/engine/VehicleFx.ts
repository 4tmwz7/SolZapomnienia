/**
 * Wygląd jazdy: przechył i nurkowanie nadwozia, koła, światła stop i cofania,
 * ślady opon, kurz i dym. Stałe pule, bez alokacji w klatce.
 */
import * as THREE from 'three';
import type { CarSpec, CarState, SurfaceId } from './VehiclePhysics';

const MARKS = 600;
const PUFFS = 220;
const PIVOT_Y = 0.45;
const TAIL = 0xd42a1e;

export interface VehicleParts {
  /** nadwozie bez kół (przechyla się na resorach) */
  body: THREE.Object3D | null;
  rearWheels: THREE.Object3D[];
  reverseLamps: THREE.Object3D | null;
  /** tylne koła względem środka auta: połowa rozstawu kół i przesunięcie w tył */
  track: number;
  rearZ: number;
}

/** Rozdziela model na nadwozie i koła oraz dokłada lampy cofania (raz na model). */
export function prepareVehicleParts(
  lodHigh: THREE.Group,
  wheels: THREE.Object3D[],
  frontPivots: THREE.Object3D[],
  tail: THREE.Material,
  moto: boolean,
): VehicleParts {
  const pivots = new Set<THREE.Object3D>(frontPivots);
  const rearWheels = wheels.filter((w) => !frontPivots.some((p) => p === w.parent));
  for (const w of wheels) pivots.add(w.parent === lodHigh ? w : (w.parent as THREE.Object3D));
  lodHigh.updateMatrixWorld(true);
  const toLod = new THREE.Matrix4().copy(lodHigh.matrixWorld).invert();
  const at = new THREE.Vector3();
  let track = 0;
  let rearZ = 0;
  for (const w of rearWheels) {
    w.getWorldPosition(at).applyMatrix4(toLod);
    track = Math.max(track, Math.abs(at.x));
    rearZ = Math.min(rearZ, at.z);
  }
  if (moto) return { body: null, rearWheels, reverseLamps: null, track: 0, rearZ };

  const body = new THREE.Group();
  body.position.y = PIVOT_Y;
  const inner = new THREE.Group();
  inner.position.y = -PIVOT_Y;
  body.add(inner);
  const box = new THREE.Box3();
  const one = new THREE.Box3();
  for (const child of [...lodHigh.children]) {
    if (pivots.has(child)) continue;
    child.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.material !== tail) return;
      mesh.geometry.computeBoundingBox();
      box.union(one.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld).applyMatrix4(toLod));
    });
    inner.add(child);
  }
  lodHigh.add(body);

  let reverseLamps: THREE.Object3D | null = null;
  if (!box.isEmpty()) {
    const lamps = new THREE.Group();
    const geo = new THREE.BoxGeometry(0.1, 0.055, 0.03);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff6e0).multiplyScalar(2.2), toneMapped: false });
    for (const s of [-1, 1]) {
      const lamp = new THREE.Mesh(geo, mat);
      lamp.position.set(s * Math.max(0.2, box.max.x - 0.07), box.min.y - 0.045, box.min.z + 0.004);
      lamps.add(lamp);
    }
    lamps.visible = false;
    inner.add(lamps);
    reverseLamps = lamps;
  }
  return { body, rearWheels, reverseLamps, track: track - 0.02, rearZ };
}

/** kolor kurzu i ile go leci (0 = wcale) */
const DUST: Record<SurfaceId, readonly [number, number]> = {
  asphalt: [0x6a6a6a, 0],
  cobble: [0x8a857c, 0],
  gravel: [0xb3a386, 1],
  grass: [0x8b8660, 0.35],
  sand: [0xd6c293, 1.2],
  snow: [0xeef2f6, 1],
  rock: [0x9d978c, 0.5],
  mud: [0x5a4a36, 0.7],
};

export class VehicleFx {
  readonly group = new THREE.Group();
  private readonly marks: THREE.InstancedMesh;
  private readonly points: THREE.Points;
  private readonly uniforms = { uScale: { value: 800 }, uLight: { value: 1 } };
  private readonly pos = new Float32Array(PUFFS * 3);
  private readonly col = new Float32Array(PUFFS * 3);
  private readonly alpha = new Float32Array(PUFFS);
  private readonly size = new Float32Array(PUFFS);
  private readonly vel = new Float32Array(PUFFS * 3);
  private readonly age = new Float32Array(PUFFS).fill(9);
  private readonly life = new Float32Array(PUFFS).fill(1);
  private readonly peak = new Float32Array(PUFFS);
  private readonly grow = new Float32Array(PUFFS);
  private nextPuff = 0;
  private nextMark = 0;
  private live = 0;
  private puffDebt = 0;
  private readonly last = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly hasLast = [false, false];
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private roll = 0;
  private rollVel = 0;
  private pitch = 0;
  private pitchVel = 0;

  constructor(private readonly heightAt: (x: number, z: number) => number) {
    this.group.name = 'vehicle-fx';
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    this.marks = new THREE.InstancedMesh(
      plane,
      new THREE.MeshBasicMaterial({
        color: 0x0c0b0a,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
      MARKS,
    );
    this.marks.frustumCulled = false;
    this.marks.renderOrder = 2;
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MARKS; i++) this.marks.setMatrixAt(i, this.dummy.matrix);

    const geo = new THREE.BufferGeometry();
    for (const [name, arr, n] of [['position', this.pos, 3], ['aColor', this.col, 3], ['aAlpha', this.alpha, 1], ['aSize', this.size, 1]] as const) {
      geo.setAttribute(name, new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage));
    }
    this.points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          attribute vec3 aColor; attribute float aAlpha; attribute float aSize;
          uniform float uScale;
          varying vec3 vC; varying float vA;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vC = aColor;
            vA = aAlpha * smoothstep(0.8, 3.0, -mv.z);
            gl_PointSize = min(512.0, aSize * uScale / max(0.1, -mv.z));
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uLight;
          varying vec3 vC; varying float vA;
          void main() {
            vec2 p = gl_PointCoord * 2.0 - 1.0;
            float d = dot(p, p);
            float a = vA * (1.0 - smoothstep(0.0, 1.0, d));
            if (a < 0.004) discard;
            gl_FragColor = vec4(vC * uLight * (1.0 - 0.18 * p.y), a);
          }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    this.points.visible = false;
    this.group.add(this.marks, this.points);
  }

  /** Po wysiadce i teleportach: nie łącz śladów z poprzednim miejscem. */
  lift(): void {
    this.hasLast[0] = this.hasLast[1] = false;
    this.roll = this.rollVel = this.pitch = this.pitchVel = 0;
  }

  /** Koła już poszły za terenem o tyle radianów, a nadwozie jeszcze nie — dogania je na resorach. */
  follow(dPitch: number, dRoll: number): void {
    this.pitch = THREE.MathUtils.clamp(this.pitch - dPitch * 0.4, -0.06, 0.06);
    this.roll = THREE.MathUtils.clamp(this.roll - dRoll * 0.4, -0.06, 0.06);
  }

  /** Uderzenie: nurkowanie (dodatnie) albo zadarcie nosa. */
  kick(pitch: number): void {
    this.pitchVel += pitch * 14;
  }

  settle(parts: VehicleParts): void {
    this.lift();
    parts.body?.rotation.set(0, 0, 0);
    if (parts.body) parts.body.position.y = PIVOT_Y;
    if (parts.reverseLamps) parts.reverseLamps.visible = false;
  }

  /** Przechyły, lampy, ślady i kurz — wołane co klatkę podczas jazdy. */
  drive(
    dt: number,
    car: CarState,
    spec: CarSpec,
    parts: VehicleParts,
    tail: THREE.MeshBasicMaterial,
    lean: THREE.Object3D,
    x: number,
    z: number,
    yaw: number,
    surface: SurfaceId,
    air: boolean,
    wet: boolean,
    /** ugięcie resorów [m] */
    heave: number,
  ): void {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // resory: dodatnie ay (skręt w lewo) kładzie nadwozie na prawo, hamowanie pochyla nos
    const rollTo = THREE.MathUtils.clamp(car.ay * 0.0042 * spec.soft, -0.075, 0.075);
    const pitchTo = THREE.MathUtils.clamp(-car.ax * 0.0034 * spec.soft, -0.045, 0.05);
    const k = 90 / spec.soft;
    const c = 2 * Math.sqrt(k) * 0.9;
    const h = Math.min(dt, 1 / 40);
    this.rollVel += ((rollTo - this.roll) * k - this.rollVel * c) * h;
    this.roll += this.rollVel * h;
    this.pitchVel += ((pitchTo - this.pitch) * k - this.pitchVel * c) * h;
    this.pitch += this.pitchVel * h;
    if (spec.moto) {
      // motocykl kładzie się w zakręt
      const to = THREE.MathUtils.clamp(-Math.atan(car.ay / 11) * 0.75, -0.55, 0.55);
      lean.rotation.z += (to - lean.rotation.z) * Math.min(1, 8 * dt);
    } else {
      lean.rotation.z = 0;
      parts.body?.rotation.set(this.pitch, 0, this.roll);
      if (parts.body) parts.body.position.y = PIVOT_Y + THREE.MathUtils.clamp(heave, -0.12, 0.14);
    }
    tail.color.setHex(TAIL).multiplyScalar(car.braking ? 2.6 : 0.75);
    if (parts.reverseLamps) parts.reverseLamps.visible = car.reversing;

    const speed = Math.abs(car.u);
    const skidding = !air && car.slip > 0.25 && (speed > 3 || (car.spin > 0.3 && speed > 0.4));
    for (let i = 0; i < 2; i++) {
      const side = parts.track === 0 ? 0 : i === 0 ? -parts.track : parts.track;
      if (!skidding || (i === 1 && parts.track === 0)) {
        this.hasLast[i] = false;
        continue;
      }
      this.mark(i, x + sin * parts.rearZ + cos * side, z + cos * parts.rearZ - sin * side);
    }

    // kurz spod tylnych kół, a na twardym dym z poślizgu
    const [dustHex, dustAmount] = DUST[surface];
    const dusty = !air && speed > 4 && dustAmount > 0 && !wet ? dustAmount * Math.min(1, speed / 22) : 0;
    const hard = surface === 'asphalt' || surface === 'cobble';
    const smoke = skidding && hard && !wet ? car.slip : 0;
    const spray = !air && wet && hard && speed > 9 ? Math.min(1, speed / 30) : 0;
    const rate = dusty * 34 + smoke * 34 + spray * 22;
    this.puffDebt = rate > 0 ? Math.min(3, this.puffDebt + rate * dt) : 0;
    while (this.puffDebt >= 1) {
      this.puffDebt--;
      const side = (Math.random() < 0.5 ? -1 : 1) * parts.track;
      const back = parts.rearZ - 0.25;
      this.color.setHex(smoke > 0 ? 0xc9c6c0 : spray > 0 ? 0xaab4bc : dustHex);
      this.puff(
        x + sin * back + cos * side,
        this.heightAt(x, z) + 0.2,
        z + cos * back - sin * side,
        sin * car.u * 0.18 + (Math.random() - 0.5) * 1.4,
        0.5 + Math.random() * 0.8,
        cos * car.u * 0.18 + (Math.random() - 0.5) * 1.4,
        smoke > 0 ? 0.8 : 1.1,
        smoke > 0 ? 0.3 * smoke : 0.24 * Math.min(1, dusty + spray),
        smoke > 0 ? 2.4 : 2.8,
      );
    }
  }

  private mark(i: number, x: number, z: number): void {
    const y = this.heightAt(x, z) + 0.065;
    const prev = this.last[i];
    if (!this.hasLast[i]) {
      prev.set(x, y, z);
      this.hasLast[i] = true;
      return;
    }
    const dx = x - prev.x;
    const dz = z - prev.z;
    const flat = Math.hypot(dx, dz);
    if (flat < 0.45) return;
    if (flat < 4) {
      const dy = y - prev.y;
      this.dummy.position.set((x + prev.x) / 2, (y + prev.y) / 2, (z + prev.z) / 2);
      this.dummy.rotation.set(-Math.atan2(dy, flat), Math.atan2(dx, dz), 0, 'YXZ');
      this.dummy.scale.set(0.17, 1, Math.hypot(flat, dy) + 0.02);
      this.dummy.updateMatrix();
      this.marks.setMatrixAt(this.nextMark, this.dummy.matrix);
      this.nextMark = (this.nextMark + 1) % MARKS;
      this.marks.instanceMatrix.needsUpdate = true;
    }
    prev.set(x, y, z);
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, peak: number, grow: number): void {
    const i = this.nextPuff;
    this.nextPuff = (i + 1) % PUFFS;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = this.color.r;
    this.col[i * 3 + 1] = this.color.g;
    this.col[i * 3 + 2] = this.color.b;
    this.age[i] = 0;
    this.life[i] = life * (0.8 + Math.random() * 0.5);
    this.peak[i] = peak;
    this.grow[i] = grow;
    this.live = 2.2;
    this.points.visible = true;
  }

  /** Ruch chmurek — także po wysiadce, aż opadną. */
  update(dt: number, pixelScale: number, light: number): void {
    if (this.live <= 0) return;
    this.live -= dt;
    this.uniforms.uScale.value = pixelScale;
    this.uniforms.uLight.value = light;
    const drag = Math.exp(-2.2 * dt);
    for (let i = 0; i < PUFFS; i++) {
      if (this.age[i] >= this.life[i]) {
        this.alpha[i] = 0;
        continue;
      }
      this.age[i] += dt;
      const t = Math.min(1, this.age[i] / this.life[i]);
      for (let k = 0; k < 3; k++) {
        this.vel[i * 3 + k] *= drag;
        this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
      }
      this.size[i] = 0.5 + this.grow[i] * t;
      this.alpha[i] = this.peak[i] * Math.min(1, t * 8) * (1 - t);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.aColor.needsUpdate = a.aAlpha.needsUpdate = a.aSize.needsUpdate = true;
    if (this.live <= 0) this.points.visible = false;
  }
}
