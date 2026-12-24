/** prlBottles.ts — butelki po oranżadzie do pozbierania: jedna siatka instancji z błyskiem nad szyjką. */
import * as THREE from 'three';
import { bottleSpots } from '../data/prlFun';
import { applyAtmosphere } from './Shaders';
import { getTerrainHeight } from './Terrain';

export class PrlBottles {
  private readonly glass: THREE.InstancedMesh;
  private readonly glint: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();

  constructor(parent: THREE.Object3D) {
    const n = bottleSpots().length;
    const profile = [[0, 0], [0.055, 0], [0.058, 0.02], [0.058, 0.17], [0.022, 0.25], [0.02, 0.31], [0.026, 0.315], [0.026, 0.33], [0, 0.33]].map(([x, y]) => new THREE.Vector2(x * 1.25, y * 1.25));
    this.glass = new THREE.InstancedMesh(new THREE.LatheGeometry(profile, 12), applyAtmosphere(new THREE.MeshStandardMaterial({ roughness: 0.18, metalness: 0.1 })), n);
    this.glint = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.06).scale(1, 1.7, 1), applyAtmosphere(new THREE.MeshBasicMaterial({ color: 0xffe2a0 })), n);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) this.glass.setColorAt(i, c.setHex([0x3f7a4a, 0x7a4a22, 0x4f8a8a][i % 3]));
    for (const mesh of [this.glass, this.glint]) {
      mesh.frustumCulled = false;
      parent.add(mesh);
    }
    this.set(new Set());
  }

  set(taken: ReadonlySet<string>): void {
    bottleSpots().forEach((b, i) => {
      const y = getTerrainHeight(b.x, b.z) + 0.05, s = taken.has(b.id) ? 0 : 1;
      this.glass.setMatrixAt(i, this.m.makeScale(s, s, s).setPosition(b.x, y, b.z));
      this.glint.setMatrixAt(i, this.m.makeScale(s, s, s).setPosition(b.x, y + 0.62, b.z));
    });
    this.glass.instanceMatrix.needsUpdate = this.glint.instanceMatrix.needsUpdate = true;
  }
}
