/** Tabliczka czytelna z obu stron: dwie płaszczyzny plecami do siebie zamiast lustrzanego odbicia napisu. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** `plane` leży w płaszczyźnie z = 0, przodem ku +z; materiał ma być jednostronny. */
export function twoFaced(plane: THREE.PlaneGeometry): THREE.BufferGeometry {
  const back = plane.clone().rotateY(Math.PI);
  const g = mergeGeometries([plane, back])!;
  plane.dispose();
  back.dispose();
  return g;
}
