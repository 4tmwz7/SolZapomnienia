/**
 * packGeometry.ts — normalne i kolory gotowego świata na 16 bitach zamiast 32.
 *
 * Budowniczowie liczą na zwykłych liczbach, a dopiero gotowa scena przechodzi tędy raz, przed wysłaniem
 * do karty graficznej. Bufory współdzielone zostają współdzielone, zmienne (DynamicDraw) są pomijane.
 */

import * as THREE from 'three';

const done = new WeakMap<THREE.BufferAttribute, THREE.BufferAttribute>();

function pack(at: THREE.BufferAttribute, signed: boolean): THREE.BufferAttribute {
  const ready = done.get(at);
  if (ready) return ready;
  let out = at;
  const src = at.array;
  if (src instanceof Float32Array && at.usage === THREE.StaticDrawUsage && !at.normalized) {
    const low = signed ? -1.0001 : 0;
    let fits = true;
    for (let i = 0; i < src.length; i++) {
      // kolory jaśniejsze od bieli (świecące) i uszkodzone wartości zostają w pełnej precyzji
      if (!(src[i] >= low && src[i] <= 1.0001)) {
        fits = false;
        break;
      }
    }
    if (fits) {
      const dst = signed ? new Int16Array(src.length) : new Uint16Array(src.length), top = signed ? 32767 : 65535;
      for (let i = 0; i < src.length; i++) dst[i] = Math.round(Math.min(1, src[i]) * top);
      out = new THREE.BufferAttribute(dst, at.itemSize, true);
      out.name = at.name;
    }
  }
  done.set(at, out);
  done.set(out, out);
  return out;
}

/** Pakuje statyczne siatki pod `root`; wołać przed pierwszym renderem. */
export function packGeometries(root: THREE.Object3D): void {
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!(o as THREE.Mesh).isMesh || !g) return;
    for (const [name, signed] of [['normal', true], ['color', false]] as const) {
      const at = g.attributes[name] as THREE.BufferAttribute | undefined;
      if (!at || !(at as THREE.BufferAttribute).isBufferAttribute || (at as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) continue;
      const next = pack(at, signed);
      if (next !== at) g.setAttribute(name, next);
    }
  });
}
