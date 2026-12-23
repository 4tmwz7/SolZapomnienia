/**
 * FarView.ts — tania panorama 30 × 30 km pod samolotem: siatka terenu co 200 m i sylwetka miasta.
 * W oknie 5 × 5 kafli świata (tam, gdzie jest szczegółowa geometria) panorama jest wycinana w shaderze.
 */

import * as THREE from 'three';
import { CAPITAL_CITY_BOUNDS, CITY_DISTRICTS, PROVINCE_VILLAGES } from './CapitalWorldBuilder';
import { WILD_LAKES } from '../data/wildlands';
import { pointInPoly } from './wildTerrain';
import { getTerrainHeight } from './Terrain';
import { AIRPORT_MAP, inAirport } from '../data/airport';
import { coastX, SEA_Y } from './SeaBuilder';
import { inCity, cityAreaAt } from '../data/cityStreets';
import { CROP_COLORS, LAND_PONDS, LAND_RIVER, LAND_STREAMS, LAND_WOODS, plotAt } from '../data/landscape';
import { woodAt } from './landTerrain';
import { inWildForest } from './wildTerrain';
import { FAR_TINT, treeKit } from './landTrees';

export interface FarView {
  group: THREE.Group;
  update(x: number, z: number, agl: number): void;
  dispose(): void;
}

const hash = (a: number, b: number): number => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Wycięcia na strefy rysowane osobno. */
const CUT_RECTS = [[-1400, 1400, -1400, 1400], [-230, 250, -2620, -545], [-2260, -105, -3560, -1540], [8400, 15000, -15000, -9200]];

/** Mapa barw województwa dla panoramy: pola, łąki, lasy, woda, wsie i miasto. */
function* paintProvince(): Generator<void, THREE.CanvasTexture> {
  const SIZE = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(SIZE, SIZE);
  const C = CAPITAL_CITY_BOUNDS;
  const rgb = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  const crops = CROP_COLORS.map(rgb);
  const [town, strip, sea, sand] = [0x746f62, 0x66703f, 0x1c4552, 0xb9a476].map(rgb);
  const [meadowA, meadowB] = [0x45572d, 0x6a7238].map(rgb);
  const [garden, estate] = [0x66694a, 0x6b6c58].map(rgb);
  const meadow: [number, number, number] = [0, 0, 0];
  for (let py = 0; py < SIZE; py++) {
    const z = -15000 + ((py + 0.5) / SIZE) * 30000;
    const coast = coastX(z);
    if (py % 8 === 0) yield;
    for (let px = 0; px < SIZE; px++) {
      const x = -15000 + ((px + 0.5) / SIZE) * 30000;
      let col: [number, number, number];
      let k = 0.93 + hash(px, py) * 0.14;
      if (x < coast) col = sea;
      else if (x < coast + 200) col = sand;
      else if (inCity(x, z) && x > C.minX && x < C.maxX) {
        // dzielnice różnią się odcieniem także z daleka
        const style = cityAreaAt(x, z)?.style;
        col = style === 'park' ? meadowA : style === 'suburb' || style === 'allotments' ? garden : style === 'blocks' ? estate : town;
      }
      else if (inAirport(x, z, 100)) col = strip;
      else {
        const p = plotAt(x, z);
        if (p.inside) {
          col = crops[p.crop];
          k *= p.edge < 9 ? 0.82 : 0.9 + hash(p.u, p.v) * 0.2;
        } else {
          const t = hash(px >> 4, py >> 4) * 0.6 + hash(px >> 2, py >> 2) * 0.4;
          for (let n = 0; n < 3; n++) meadow[n] = meadowA[n] + (meadowB[n] - meadowA[n]) * t;
          col = meadow;
        }
      }
      const at = (py * SIZE + px) * 4;
      for (let n = 0; n < 3; n++) img.data[at + n] = col[n] * k;
      img.data[at + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const sx = (x: number): number => ((x + 15000) / 30000) * SIZE;
  const path = (pts: ReadonlyArray<readonly [number, number]>, close: boolean): void => {
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(sx(x), sx(z)) : g.moveTo(sx(x), sx(z))));
    if (close) g.closePath();
  };
  for (const w of LAND_WOODS) {
    path(w.poly, true);
    g.fillStyle = w.kind === 'bor' ? '#2e3f24' : w.kind === 'sad' ? '#52682f' : '#40522a';
    g.fill();
  }
  g.lineCap = g.lineJoin = 'round';
  for (const [list, width] of [[[LAND_RIVER], 2.6], [LAND_STREAMS, 1.2]] as const) {
    for (const s of list) {
      path(s.pts, false);
      g.strokeStyle = '#41687a';
      g.lineWidth = width;
      g.stroke();
    }
  }
  for (const p of LAND_PONDS) {
    path(p.poly, true);
    g.fillStyle = '#3d6272';
    g.fill();
  }
  for (const l of WILD_LAKES) {
    path(l.poly, true);
    g.fillStyle = l.id === 'turkus' ? '#2a8f8a' : '#3d6272';
    g.fill();
  }
  g.fillStyle = '#8a7a5a';
  for (const v of PROVINCE_VILLAGES) {
    g.beginPath();
    g.arc(sx(v.x), sx(v.z), 6, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildFarView(parent: THREE.Object3D): FarView {
  const group = new THREE.Group();
  group.name = 'far-view';
  const hole = { value: new THREE.Vector4() };
  const holed = <T extends THREE.Material>(m: T): T => {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uHole = hole;
      shader.vertexShader = 'varying vec2 vFar;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vec4 farP = vec4(transformed, 1.0);\n  #ifdef USE_INSTANCING\n    farP = instanceMatrix * farP;\n  #endif\n  vFar = (modelMatrix * farP).xz;',
      );
      shader.fragmentShader = 'varying vec2 vFar;\nuniform vec4 uHole;\n' + shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\n  if (vFar.x > uHole.x && vFar.x < uHole.y && vFar.y > uHole.z && vFar.y < uHole.w) discard;',
      );
    };
    m.customProgramCacheKey = () => 'far-view';
    return m;
  };

  parent.add(group);
  group.visible = false;

  const trash: Array<{ dispose(): void }> = [];

  /** Panorama powstaje porcjami przez kilkadziesiąt klatek, żeby nie zatrzymać gry. */
  function* build(): Generator<void, void> {
  // teren
  const STEP = 200;
  const N = 150;
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) heights[j * (N + 1) + i] = getTerrainHeight(-15000 + i * STEP, -15000 + j * STEP);
    yield;
  }
  // kolory z tekstury (ok. 29 m na piksel), żeby działki, lasy i rzeki miały prawdziwe kształty
  const map = yield* paintProvince();
  const pos: number[] = [];
  const uv: number[] = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const mx = -15000 + (i + 0.5) * STEP;
      const mz = -15000 + (j + 0.5) * STEP;
      if (CUT_RECTS.some(([x0, x1, z0, z1]) => mx > x0 && mx < x1 && mz > z0 && mz < z1)) continue;
      // nieco niżej niż prawdziwy teren, żeby nie przebijać obiektów stałych
      for (const [a, b] of [[i, j], [i, j + 1], [i + 1, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]) {
        const wx = -15000 + a * STEP;
        const wz = -15000 + b * STEP;
        pos.push(wx, wx < coastX(wz) ? SEA_Y - 1.2 : heights[b * (N + 1) + a] - 3, wz);
        uv.push(a / N, 1 - b / N);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const landMat = holed(new THREE.MeshLambertMaterial({ map }));
  group.add(new THREE.Mesh(geo, landMat));
  trash.push(geo, map, landMat);
  yield;

  // lasy: kępy koron w kaflach 5 × 5 km
  const kit = treeKit();
  const clumpMat = holed(new THREE.MeshLambertMaterial({ map: (kit.farMat as THREE.MeshLambertMaterial).map, vertexColors: true, alphaTest: 0.35, side: THREE.DoubleSide }));
  kit.clump.computeBoundingBox();
  const cb = kit.clump.boundingBox!;
  const sw = 66 / Math.max(1, cb.max.x - cb.min.x);
  const sh = 17 / Math.max(1, cb.max.y - cb.min.y);
  const tiles = new Map<string, number[]>();
  const GAP = 52;
  for (let gz = -15000 + GAP / 2; gz < 15000; gz += GAP) {
    yield;
    for (let gx = -15000 + GAP / 2; gx < 15000; gx += GAP) {
      const h = hash(gx | 0, gz | 0);
      const x = gx + (h - 0.5) * GAP * 0.8;
      const z = gz + (hash(gz | 0, gx | 0) - 0.5) * GAP * 0.8;
      const own = woodAt(x, z).kind;
      if (!own && !inWildForest(x, z)) continue;
      const key = `${Math.floor(x / 5000)}:${Math.floor(z / 5000)}`;
      let list = tiles.get(key);
      if (!list) tiles.set(key, (list = []));
      list.push(x, getTerrainHeight(x, z) - 3.5, z, h, own === 'bor' ? 0 : own === 'brzezina' ? 2 : 3);
    }
  }
  const fm = new THREE.Matrix4();
  const tint = new THREE.Color();
  const turn = new THREE.Quaternion();
  const vp = new THREE.Vector3();
  const vs = new THREE.Vector3();
  for (const list of tiles.values()) {
    const im = new THREE.InstancedMesh(kit.clump, clumpMat, list.length / 5);
    for (let i = 0; i < im.count; i++) {
      const o = i * 5;
      const [x, y, z, h, g] = [list[o], list[o + 1], list[o + 2], list[o + 3], list[o + 4]];
      im.setMatrixAt(i, fm.compose(vp.set(x, y, z), turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, h * 6.283), vs.set(sw, sh * (0.75 + h * 0.5), sw)));
      im.setColorAt(i, tint.set(FAR_TINT[g]).multiplyScalar(0.8 + h * 0.4));
    }
    im.computeBoundingSphere();
    group.add(im);
    trash.push(im);
    yield;
  }
  const c = new THREE.Color();

  // parki, pas obwodnicy, pas lotniska
  const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const boxMat = holed(new THREE.MeshLambertMaterial());
  const items: Array<[number, number, number, number, number, number, number]> = [];
  for (let bx = 1750; bx < 11300; bx += 250) {
    for (let bz = -7250; bz < 2300; bz += 250) {
      const d = CITY_DISTRICTS.find((q) => bx + 125 > q.area.x0 && bx + 125 < q.area.x1 && bz + 125 > q.area.z0 && bz + 125 < q.area.z1);
      // zabudowę rysuje sylwetka z CityArchitecture
      if (d?.style === 'park') items.push([bx + 125, bz + 125, 220, 3, 220, 0x46602f, 9]);
    }
  }
  const ring = [[6500, -7300, 9600, 26], [6500, 2300, 9600, 26], [1700, -2500, 26, 9600], [11300, -2500, 26, 9600]];
  for (const [x, z, w, d] of ring) items.push([x, z, w, 0.6, d, 0x3a3937, 10]);
  const rw = AIRPORT_MAP.runway;
  items.push([(rw.x0 + rw.x1) / 2, rw.z0, rw.x1 - rw.x0, 0.6, rw.width, 0x3b3b3a, 23]);
  const im = new THREE.InstancedMesh(boxGeo, boxMat, items.length);
  const m = new THREE.Matrix4();
  items.forEach(([x, z, w, h, d, hex, y], i) => {
    im.setMatrixAt(i, m.makeScale(w, h, d).setPosition(x, y, z));
    im.setColorAt(i, c.set(hex));
  });
  im.computeBoundingSphere();
  group.add(im);
  trash.push(clumpMat, boxGeo, boxMat, im);
  }

  let job: Generator<void, void> | null = build();
  return {
    group,
    update(x, z, agl) {
      if (job) {
        const end = performance.now() + 5;
        while (job && performance.now() < end) if (job.next().done) job = null;
      }
      group.visible = agl > 12 || Math.abs(x) > 1400 || Math.abs(z) > 1400;
      const x0 = (Math.floor(x / 500) - 2) * 500;
      const z0 = (Math.floor(z / 500) - 2) * 500;
      hole.value.set(x0 + 15, x0 + 2485, z0 + 15, z0 + 2485);
    },
    dispose() {
      job = null;
      for (const t of trash) t.dispose();
      group.removeFromParent();
    },
  };
}
