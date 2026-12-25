/**
 * FarView.ts — tania panorama 30 × 30 km pod samolotem: siatka terenu co 100 m i sylwetka miasta.
 * W oknie 5 × 5 kafli świata (tam, gdzie jest szczegółowa geometria) panorama jest wycinana w shaderze.
 */

import * as THREE from 'three';
import { sliceEnd } from './arrival';
import { CAPITAL_CITY_BOUNDS, PROVINCE_VILLAGES } from './CapitalWorldBuilder';
import { WILD_LAKES } from '../data/wildlands';
import { pointInPoly } from './wildTerrain';
import { getTerrainHeight } from './Terrain';
import { farHeight, inMassif } from './massifTerrain';
import { AIRPORT_MAP, inAirport } from '../data/airport';
import { coastX, SEA_Y } from './SeaBuilder';
import { CITY_RING, inCity, cityAreaAt } from '../data/cityStreets';
import { CROP_COLORS, LAND_PONDS, LAND_RIVER, LAND_STREAMS, LAND_WOODS, plotAt } from '../data/landscape';
import { woodAt } from './landTerrain';
import { inWildForest, noise, smooth } from './wildTerrain';
import { applyAtmosphere } from './Shaders';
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

/** Góry mają własną sylwetkę: zgrubna wysokość zamiast liczenia ich dokładnych kafli (100 ms na sztukę). */
const ground = (x: number, z: number): number => (inMassif(x, z) ? farHeight(x, z) : getTerrainHeight(x, z));

/** Wycięcia na strefy rysowane osobno. */
const CUT_RECTS = [[-1400, 1400, -1400, 1400], [-230, 250, -2640, -545], [-2260, -105, -3560, -1540], [8400, 15000, -15000, -9200]];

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
  // obwodnica Solnogrodu
  g.strokeStyle = '#3a3937';
  g.lineWidth = 1.4;
  path(CITY_RING, true);
  g.stroke();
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
  const STEP = 100;
  const N = 300;
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      if (i % 75 === 0) yield;
      heights[j * (N + 1) + i] = ground(-15000 + i * STEP, -15000 + j * STEP);
    }
  }
  // kolory z tekstury (ok. 29 m na piksel), żeby działki, lasy i rzeki miały prawdziwe kształty
  const map = yield* paintProvince();
  const pos = new Float32Array((N + 1) * (N + 1) * 3);
  const uv = new Float32Array((N + 1) * (N + 1) * 2);
  const normal = new Float32Array((N + 1) * (N + 1) * 3);
  const index = new Uint32Array(N * N * 6);
  let ni = 0;
  const level = (i: number, j: number): number => {
    const wx = -15000 + i * STEP, wz = -15000 + j * STEP;
    // nieco niżej niż prawdziwy teren, żeby nie przebijać obiektów stałych
    return wx < coastX(wz) ? SEA_Y - 1.2 : heights[j * (N + 1) + i] - 3;
  };
  for (let j = 0; j <= N; j++) {
    if (j % 6 === 5) yield;
    for (let i = 0; i <= N; i++) {
      const at = j * (N + 1) + i;
      const wx = -15000 + i * STEP;
      const wz = -15000 + j * STEP;
      pos[at * 3] = wx;
      pos[at * 3 + 1] = level(i, j);
      pos[at * 3 + 2] = wz;
      uv[at * 2] = i / N;
      uv[at * 2 + 1] = 1 - j / N;
      // normalna prosto z różnic wysokości sąsiadów
      const i0 = Math.max(0, i - 1), i1 = Math.min(N, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(N, j + 1);
      const gx = (level(i1, j) - level(i0, j)) / ((i1 - i0) * STEP), gz = (level(i, j1) - level(i, j0)) / ((j1 - j0) * STEP);
      const l = Math.sqrt(gx * gx + gz * gz + 1);
      normal[at * 3] = -gx / l;
      normal[at * 3 + 1] = 1 / l;
      normal[at * 3 + 2] = -gz / l;
      if (i === N || j === N) continue;
      const mx = wx + STEP / 2;
      const mz = wz + STEP / 2;
      if (CUT_RECTS.some(([x0, x1, z0, z1]) => mx > x0 && mx < x1 && mz > z0 && mz < z1)) continue;
      for (const v of [at, at + N + 1, at + 1, at + N + 1, at + N + 2, at + 1]) index[ni++] = v;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setIndex(new THREE.BufferAttribute(index.slice(0, ni), 1));
  geo.computeBoundingSphere();
  const landMat = holed(new THREE.MeshLambertMaterial({ map }));
  group.add(new THREE.Mesh(geo, landMat));
  trash.push(geo, map, landMat);
  yield;

  // Kraj za granicą mapy: zaczyna się na wysokości ostatniego kafla i przechodzi w dalekie wzgórza. Nie da się tam wejść,
  // ale bez niego na skraju świata stała ciemna ściana albo ziała pustka.
  const EDGE = 15000;
  const roll = (x: number, z: number): number => (noise(x / 420, z / 420, 611) - 0.5) * 70 + (noise(x / 150, z / 150, 612) - 0.5) * 14;
  /** Punkt `d` metrów za granicą: `at` leży na krawędzi, a kolejne pierścienie to coraz większe kwadraty. */
  const beyond = (ax: number, az: number, edge: number, d: number): [number, number, number] => {
    const k = 1 + d / EDGE, x = ax * k, z = az * k;
    const hills = 7.4 + 0.9 * (260 + 180 * Math.sin(x * 0.00055) * Math.cos(z * 0.00048) + 95 * Math.sin((x + z) * 0.0011));
    const t = smooth(d / 2800);
    return [x, edge * (1 - t) + hills * t + roll(x, z) * Math.min(1, d / 450) * (1 - t * 0.5), z];
  };
  const landMats = applyAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true }));
  trash.push(landMats);
  const paint = new THREE.Color(), other = new THREE.Color();
  const patch = (x: number, z: number): number => noise(x / 330, z / 330, 613);
  /** Trzy lądowe boki; zachodni i dolne końce pozostałych zasłania morze. */
  const sides: Array<(u: number) => [number, number]> = [(u) => [EDGE, u], (u) => [-u, EDGE], (u) => [u, -EDGE]];
  const outskirts: number[] = [];
  for (const side of sides) {
    for (const [step, rings] of [[20, [-6, 0, 18, 45, 85, 135]], [100, [95, 180, 300, 480, 740, 1080, 1520, 2100, 2800, 3600]]] as const) {
      const cols = (EDGE * 2) / step, w = rings.length;
      const p: number[] = [], c: number[] = [], ix: number[] = [];
      for (let i = 0; i <= cols; i++) {
        if (i % 60 === 0) yield;
        const [ax, az] = side(-EDGE + i * step);
        const dry = ax > coastX(az) - 30;
        const edge = dry ? ground(ax, az) : SEA_Y - 14;
        rings.forEach((d, k) => {
          let [x, y, z] = beyond(ax, az, edge, Math.max(0, d));
          if (!dry) y = SEA_Y - 14;
          else if (k === 0) y -= step === 20 ? 0.5 : 2.5;
          if (d < 0) { x = ax * (1 + d / EDGE); z = az * (1 + d / EDGE); }
          p.push(x, y, z);
          const f = patch(x, z);
          paint.set(0x55663a).lerp(other.set(0x75794a), smooth((noise(x / 90, z / 90, 614) - 0.3) * 1.6));
          if (f > 0.56) paint.lerp(other.set(0x3b4a2e), smooth((f - 0.56) * 9));
          else if (f < 0.4) paint.lerp(other.set(noise(x / 700, z / 700, 615) > 0.5 ? 0x8a7a42 : 0x5b4a34), smooth((0.4 - f) * 9) * 0.8);
          c.push(paint.r, paint.g, paint.b);
          if (step === 100 && dry && k > 0 && d < 2200 && f > 0.6) for (let q = 0; q < (d < 200 ? 1 : d < 800 ? 4 : 3); q++) outskirts.push(ax, az, edge, d + hash(i, k * 3 + q) * (d < 800 ? 130 : 320), hash(k, i));
        });
        if (i === cols) continue;
        for (let k = 0; k + 1 < w; k++) {
          const a = i * w + k;
          ix.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
        }
      }
      const skirt = new THREE.BufferGeometry();
      skirt.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      skirt.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      skirt.setIndex(ix);
      skirt.computeVertexNormals();
      group.add(new THREE.Mesh(skirt, landMats));
      trash.push(skirt);
      yield;
    }
  }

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
      list.push(x, ground(x, z) - 3.5, z, h, own === 'bor' ? 0 : own === 'brzezina' ? 2 : 3);
    }
  }
  for (let i = 0; i < outskirts.length; i += 5) {
    const [x, y, z] = beyond(outskirts[i], outskirts[i + 1], outskirts[i + 2], outskirts[i + 3]);
    const key = `${Math.floor(x / 5000)}:${Math.floor(z / 5000)}`;
    (tiles.get(key) ?? tiles.set(key, []).get(key)!).push(x, y - 2, z, outskirts[i + 4], outskirts[i + 4] > 0.6 ? 0 : 3);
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

  // pas lotniska (parki i obwodnica są na mapie barw, bo leżą na pagórkach)
  const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const boxMat = holed(new THREE.MeshLambertMaterial());
  const items: Array<[number, number, number, number, number, number, number]> = [];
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
        const end = sliceEnd(5);
        do if (job.next().done) job = null;
        while (job && performance.now() < end);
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
