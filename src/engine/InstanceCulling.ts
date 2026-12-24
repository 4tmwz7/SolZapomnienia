/**
 * Odcinanie pojedynczych egzemplarzy w InstancedMesh.
 *
 * three.js odcina całą siatkę naraz, więc pula rozstawiona wokół gracza rysuje się zawsze w całości,
 * także za plecami, a do mapy cienia trafia wszystko w promieniu kilkuset metrów. Tutaj egzemplarze są
 * przestawiane w buforze: najpierw te, których cień może paść w pobliżu gracza, potem widoczne, na końcu reszta.
 * Obraz się nie zmienia, bo reszta i tak nie trafia na ekran.
 *
 * Założenie: siatka leży w układzie świata (bez przesunięcia rodziców).
 */

import * as THREE from 'three';

interface Entry {
  mesh: THREE.InstancedMesh;
  attrs: THREE.InstancedBufferAttribute[];
  onSwap?: (a: number, b: number) => void;
  /** Tylko cienie: kadr odcina three.js (całą siatką), więc bufor zmienia się rzadko. */
  shadowOnly: boolean;
  /** Uproszczona siatka dla egzemplarzy dalszych niż `dist`; ma własne bufory o tych samych nazwach. */
  far?: { mesh: THREE.InstancedMesh; dist: number };
  cast: boolean;
  /** Promień kuli wokół początku egzemplarza, przed skalą. */
  radius: number;
  total: number;
  shown: number;
  shadow: number;
  uploaded: number;
  dirty: boolean;
  view: number;
}

const entries = new Map<THREE.InstancedMesh, Entry>();

/** Zapas: przebudowa dopiero, gdy kamera lub gracz ruszą się bardziej. */
const MOVE = 3;
const TURN = Math.cos(0.05);
const TURN_SLACK = 0.09;
const MOVE_FAR = 12;
const SUN_TURN = Math.cos(0.012);

const planes = new Float64Array(16);
const eye = new THREE.Vector3(1e9, 0, 0);
const fwd = new THREE.Vector3();
const top = new THREE.Vector3();
const f = new THREE.Vector3();
const u = new THREE.Vector3();
const focus = new THREE.Vector3(1e9, 0, 0);
const focusFar = new THREE.Vector3(1e9, 0, 0);
const sun = new THREE.Vector3();
const sunFar = new THREE.Vector3();
const l = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const frustum = new THREE.Frustum();
const vp = new THREE.Matrix4();
let zoomX = 0;
let zoomY = 0;
let half = 0;
let view = 1;
let viewFar = 1;

/** Zgłasza siatkę do odcinania; `mesh.count` należy odtąd do tego modułu, a zmiany zgłasza `instancesChanged`. */
export function cullInstances(mesh: THREE.InstancedMesh, opts: { shadowOnly?: boolean; onSwap?: (a: number, b: number) => void; far?: { mesh: THREE.InstancedMesh; dist: number } } = {}): void {
  const { geometry } = mesh;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const b = geometry.boundingSphere!;
  const e: Entry = {
    mesh,
    attrs: [],
    onSwap: opts.onSwap,
    far: opts.far,
    shadowOnly: opts.shadowOnly === true,
    cast: mesh.castShadow,
    radius: b.center.length() + b.radius,
    total: mesh.count,
    shown: mesh.count,
    shadow: mesh.count,
    uploaded: 0,
    dirty: true,
    view: 0,
  };
  entries.set(mesh, e);
  if (e.cast) {
    mesh.onBeforeShadow = () => {
      mesh.count = e.shadow;
    };
    mesh.onAfterShadow = () => {
      mesh.count = e.shown;
    };
  }
  if (!e.shadowOnly) mesh.frustumCulled = false;
  if (opts.far) opts.far.mesh.frustumCulled = false;
  mesh.addEventListener('dispose', () => entries.delete(mesh));
}

/** Bufor siatki został przepisany; `total` = liczba ważnych egzemplarzy. */
export function instancesChanged(mesh: THREE.InstancedMesh, total: number): void {
  const e = entries.get(mesh);
  if (!e) return;
  e.total = total;
  e.dirty = true;
}

function swap(e: Entry, a: number, b: number): void {
  for (const at of e.attrs) {
    const { array, itemSize } = at;
    for (let k = 0, i = a * itemSize, j = b * itemSize; k < itemSize; k++, i++, j++) {
      const v = array[i];
      array[i] = array[j];
      array[j] = v;
    }
  }
  e.onSwap?.(a, b);
}

function reach(m: ArrayLike<number>, o: number, radius: number): number {
  const s = Math.max(
    m[o] * m[o] + m[o + 1] * m[o + 1] + m[o + 2] * m[o + 2],
    m[o + 4] * m[o + 4] + m[o + 5] * m[o + 5] + m[o + 6] * m[o + 6],
    m[o + 8] * m[o + 8] + m[o + 9] * m[o + 9] + m[o + 10] * m[o + 10],
  );
  return Math.sqrt(s) * radius;
}

function inView(m: ArrayLike<number>, o: number, radius: number): boolean {
  const r = reach(m, o, radius);
  if (r === 0) return false; // schowany egzemplarz ma skalę 0
  const x = m[o + 12], y = m[o + 13], z = m[o + 14];
  const slack = r + MOVE + TURN_SLACK * Math.hypot(x - eye.x, y - eye.y, z - eye.z);
  for (let p = 0; p < 16; p += 4) {
    if (planes[p] * x + planes[p + 1] * y + planes[p + 2] * z + planes[p + 3] < -slack) return false;
  }
  return true;
}

/** Czy cień może trafić w kwadrat mapy cienia (słup wzdłuż promieni słońca). */
function inShadow(x: number, y: number, z: number, r: number, at: THREE.Vector3, slack: number): boolean {
  const dx = x - at.x, dy = y - at.y, dz = z - at.z;
  const lim = half + r + slack;
  return Math.abs(dx * right.x + dy * right.y + dz * right.z) < lim && Math.abs(dx * up.x + dy * up.y + dz * up.z) < lim;
}

/** Przenosi dalekie egzemplarze z `[near, n)` do buforów uproszczonej siatki; zwraca liczbę bliskich. */
function splitFar(e: Entry, n: number, far: NonNullable<Entry['far']>): number {
  const m = e.mesh.instanceMatrix.array;
  let near = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    if ((m[o + 12] - eye.x) ** 2 + (m[o + 13] - eye.y) ** 2 + (m[o + 14] - eye.z) ** 2 > far.dist * far.dist) continue;
    if (i !== near) swap(e, i, near);
    near++;
  }
  const count = n - near;
  far.mesh.count = count;
  far.mesh.visible = count > 0;
  if (count === 0) return near;
  const copy = (src: THREE.InstancedBufferAttribute, dst: THREE.InstancedBufferAttribute): void => {
    dst.array.set(src.array.subarray(near * src.itemSize, n * src.itemSize));
    dst.clearUpdateRanges();
    dst.addUpdateRange(0, count * dst.itemSize);
    dst.needsUpdate = true;
  };
  copy(e.mesh.instanceMatrix, far.mesh.instanceMatrix);
  if (e.mesh.instanceColor && far.mesh.instanceColor) copy(e.mesh.instanceColor, far.mesh.instanceColor);
  const from = e.mesh.geometry.attributes, to = far.mesh.geometry.attributes;
  for (const name in from) {
    const at = from[name] as THREE.InstancedBufferAttribute;
    if (at.isInstancedBufferAttribute) copy(at, to[name] as THREE.InstancedBufferAttribute);
  }
  return near;
}

function repack(e: Entry): void {
  const { mesh } = e;
  const m = mesh.instanceMatrix.array;
  e.attrs.length = 0;
  e.attrs.push(mesh.instanceMatrix);
  if (mesh.instanceColor) e.attrs.push(mesh.instanceColor);
  const { attributes } = mesh.geometry;
  for (const name in attributes) {
    const at = attributes[name] as THREE.InstancedBufferAttribute;
    if (at.isInstancedBufferAttribute) e.attrs.push(at);
  }

  let swapped = false;
  let n = 0;
  if (e.cast) {
    const at = e.shadowOnly ? focusFar : focus;
    const slack = (e.shadowOnly ? MOVE_FAR : MOVE) + 3;
    const whole = e.shadowOnly ? mesh.boundingSphere : null;
    if (!whole || inShadow(whole.center.x, whole.center.y, whole.center.z, whole.radius, at, slack)) {
      for (let i = 0; i < e.total; i++) {
        const o = i * 16;
        const r = reach(m, o, e.radius);
        if (r === 0 || !inShadow(m[o + 12], m[o + 13], m[o + 14], r, at, slack)) continue;
        if (i !== n) {
          swap(e, i, n);
          swapped = true;
        }
        n++;
      }
    }
    e.shadow = n;
    mesh.castShadow = n > 0;
  }
  if (e.shadowOnly) n = e.total;
  else {
    for (let i = n; i < e.total; i++) {
      if (!inView(m, i * 16, e.radius)) continue;
      if (i !== n) {
        swap(e, i, n);
        swapped = true;
      }
      n++;
    }
    if (e.far) {
      const near = splitFar(e, n, e.far);
      swapped = true;
      n = near;
    }
    mesh.visible = n > 0;
  }
  e.shown = mesh.count = n;
  if (n > 0 && (swapped || e.dirty || n > e.uploaded)) {
    for (const at of e.attrs) {
      at.clearUpdateRanges();
      at.addUpdateRange(0, n * at.itemSize);
      at.needsUpdate = true;
    }
    e.uploaded = n;
  } else if (e.dirty) e.uploaded = 0;
  e.dirty = false;
}

function hidden(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return true;
  return false;
}

/** Wołać przed renderem, gdy kamera i słońce mają już położenie na tę klatkę. */
export function updateInstanceCulling(camera: THREE.PerspectiveCamera, light: THREE.DirectionalLight): void {
  camera.updateMatrixWorld();
  const c = camera.matrixWorld.elements;
  const pr = camera.projectionMatrix.elements;
  f.set(c[8], c[9], c[10]).normalize();
  u.set(c[4], c[5], c[6]).normalize();
  const target = light.target.position;
  l.copy(light.position).sub(target).normalize();
  const box = light.shadow.camera.right;

  const cx = c[12], cy = c[13], cz = c[14];
  const sunMoved = l.dot(sun) < SUN_TURN;
  if (
    (cx - eye.x) ** 2 + (cy - eye.y) ** 2 + (cz - eye.z) ** 2 > MOVE * MOVE ||
    f.dot(fwd) < TURN || u.dot(top) < TURN || pr[0] !== zoomX || pr[5] !== zoomY ||
    target.distanceToSquared(focus) > MOVE * MOVE || sunMoved || box !== half
  ) {
    view++;
    eye.set(cx, cy, cz);
    fwd.copy(f);
    top.copy(u);
    zoomX = pr[0];
    zoomY = pr[5];
    focus.copy(target);
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (let i = 0; i < 4; i++) {
      const p = frustum.planes[i];
      planes[i * 4] = p.normal.x;
      planes[i * 4 + 1] = p.normal.y;
      planes[i * 4 + 2] = p.normal.z;
      planes[i * 4 + 3] = p.constant;
    }
  }
  if (target.distanceToSquared(focusFar) > MOVE_FAR * MOVE_FAR || l.dot(sunFar) < SUN_TURN || box !== half) {
    viewFar++;
    focusFar.copy(target);
    sunFar.copy(l);
  }
  if (sunMoved) sun.copy(l);
  half = box;
  // te same osie co kamera cienia: pion świata, a potem dwa kierunki prostopadłe do promieni
  right.set(0, 1, 0).cross(l).normalize();
  up.copy(l).cross(right);

  for (const e of entries.values()) {
    const want = e.shadowOnly ? viewFar : view;
    if (!e.dirty && e.view === want) continue;
    if (hidden(e.mesh.parent)) continue;
    e.view = want;
    if (e.total === 0) {
      e.shown = e.shadow = e.uploaded = e.mesh.count = 0;
      e.mesh.visible = false;
      if (e.far) e.far.mesh.visible = false;
      e.dirty = false;
      continue;
    }
    repack(e);
  }
}
