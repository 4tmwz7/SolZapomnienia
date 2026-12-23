/**
 * Szybsze przeliczanie macierzy świata.
 *
 * three.js co klatkę składa macierz każdego obiektu sceny, także ukrytego i nieruchomego (tu ok. 16 tys.,
 * z czego widać kilka tysięcy). Ten przebieg pomija ukryte gałęzie, a macierz składa tylko temu,
 * co się ruszyło. Ukryta gałąź, której rodzic się przesunął, zostaje oznaczona i nadrabia po pokazaniu.
 */

import * as THREE from 'three';

interface Tracked extends THREE.Object3D {
  /** Ostatnio użyte: pozycja, kwaternion, skala. */
  solTrs?: Float64Array;
  solParent?: THREE.Object3D | null;
}

const plain = THREE.Object3D.prototype.updateMatrixWorld;

function moved(o: Tracked): boolean {
  const p = o.position;
  const q = o.quaternion;
  const s = o.scale;
  let c = o.solTrs;
  if (c === undefined) c = o.solTrs = new Float64Array(10).fill(NaN);
  else if (
    c[0] === p.x && c[1] === p.y && c[2] === p.z &&
    c[3] === q.x && c[4] === q.y && c[5] === q.z && c[6] === q.w &&
    c[7] === s.x && c[8] === s.y && c[9] === s.z
  ) return false;
  c[0] = p.x; c[1] = p.y; c[2] = p.z;
  c[3] = q.x; c[4] = q.y; c[5] = q.z; c[6] = q.w;
  c[7] = s.x; c[8] = s.y; c[9] = s.z;
  return true;
}

function visit(o: Tracked, force: boolean): void {
  if (o.solParent !== o.parent) {
    o.solParent = o.parent;
    force = true;
  }
  if (!o.visible) {
    if (force) o.matrixWorldNeedsUpdate = true;
    return;
  }
  // kości, kamery i inne klasy z własną wersją metody
  if (o.updateMatrixWorld !== plain) {
    o.updateMatrixWorld(force);
    return;
  }
  if (o.matrixAutoUpdate && moved(o)) o.updateMatrix();
  if (force || o.matrixWorldNeedsUpdate) {
    if (o.matrixWorldAutoUpdate) {
      if (o.parent === null) o.matrixWorld.copy(o.matrix);
      else o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
    }
    o.matrixWorldNeedsUpdate = false;
    force = true;
  }
  const { children } = o;
  for (let i = 0; i < children.length; i++) visit(children[i], force);
}

/** Zastępuje automatyczne `scene.updateMatrixWorld()`; wołać tuż przed renderem. */
export function updateSceneMatrices(scene: THREE.Scene): void {
  scene.matrixWorldAutoUpdate = false; // inaczej renderer powtórzyłby pełny przebieg
  const { children } = scene;
  for (let i = 0; i < children.length; i++) visit(children[i], false);
}
