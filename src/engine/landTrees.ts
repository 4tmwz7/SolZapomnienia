/**
 * landTrees.ts — wspólny zestaw drzew świata: pełne drzewo z bliska, sylwetki z liści w średnim
 * planie i kępy w dalekim. Próg liczony w shaderze dla każdej instancji. Użycie:
 *
 *   const kit = treeKit();
 *   const las = kit.cluster([{ x, y, z, s: 1, kind: 'sosna' }, …]);   // y = wysokość gruntu
 *   scene.add(las.group);  …  las.update(playerX, playerZ);  …  las.dispose();
 *
 * Kafel klastra najlepiej trzymać do ok. 300 m boku (przełączanie pełnych drzew działa na cały klaster).
 */

import * as THREE from 'three';
import { cullInstances } from './InstanceCulling';
import { applyAtmosphere, thinFog } from './Shaders';
import {
  growBranches, makeBirch, makeNeedleTexture, makePine, makeRock, makeSpruce, newParts, partsGeometry, pushCard, pushTube, type TreeProto,
} from './SceneBuilder';
import { makeTwigs, makeWillow } from './ProceduralTextures';
import { merge } from './wildKit';
import { clamp, hash2 } from './wildTerrain';
import { gameStore } from '../systems/GameStore';

export interface Quality { near: number; mid: number; grass: number; dense: number }
const QUALITY: Record<'low' | 'medium' | 'high', Quality> = {
  low: { near: 75, mid: 300, grass: 36, dense: 0.6 },
  medium: { near: 105, mid: 430, grass: 50, dense: 0.8 },
  high: { near: 135, mid: 560, grass: 64, dense: 1 },
};
export const readQuality = (): Quality => QUALITY[gameStore.getSaveData().settings.shadowQuality] ?? QUALITY.medium;

/** Warianty drzew: kolejność odpowiada tablicy prototypów. */
export const enum V { Spruce, Spruce2, Pine, Pine2, Birch, Birch2, Lime, Oak, Poplar, Pollard, Weeping, Apple }
/** Grupa sylwetki średniego planu: świerk, sosna, brzoza, liściaste, topola, wierzba. */
export const GROUP = [0, 0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 3];
export const GROUPS = 6;
export const TRUNK = [0.3, 0.3, 0.28, 0.28, 0.2, 0.2, 0.34, 0.34, 0.24, 0.5, 0.45, 0.18];
export const LEAF_TINT = [0xffffff, 0xd4e4c8, 0xffffff, 0xe6e2b8, 0xfff0c0, 0xf2e8a8, 0xb4c884, 0xccb876, 0xc2cc90, 0xe4eab0, 0xf0f0b4, 0xb4cc80];
export const FAR_TINT = [0x607a48, 0x536a38, 0xa89448, 0x637834, 0x748040, 0x86884a];

export type TreeKind = 'swierk' | 'sosna' | 'brzoza' | 'lipa' | 'dab' | 'topola' | 'wierzba' | 'jablon';
const KIND: Record<TreeKind, [number, number]> = {
  swierk: [V.Spruce, V.Spruce2], sosna: [V.Pine, V.Pine2], brzoza: [V.Birch, V.Birch2], lipa: [V.Lime, V.Lime],
  dab: [V.Oak, V.Oak], topola: [V.Poplar, V.Poplar], wierzba: [V.Pollard, V.Weeping], jablon: [V.Apple, V.Apple],
};

interface Crown {
  /** wysokość pnia do rozwidlenia */
  bole: number;
  radius: number;
  /** środek korony i jej półosie */
  cy: number;
  rx: number;
  ry: number;
  cards: number;
  size: number;
  hang?: boolean;
}

/** Gęsta, jajowata korona: pień z konarami i pęki liści wypełniające elipsoidę. */
function makeCrowned(seed: number, o: Crown): TreeProto {
  let s = seed * 9973 + 7;
  const rnd = (): number => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
  const wood = newParts();
  const leaves = newParts();
  const centre = new THREE.Vector3(0, o.cy, 0);
  if (o.bole > 0) {
    growBranches(wood, rnd, { height: o.bole, radius: o.radius, lean: 0.03, levels: 1, children: 4, spread: (o.rx / o.ry) * 0.75, lift: 0.9, gnarl: 0.2 });
    pushTube(wood, [new THREE.Vector3(0, o.bole * 0.6, 0), new THREE.Vector3(0.1, o.cy, -0.05), new THREE.Vector3(0, o.cy + o.ry * 0.6, 0)], [o.radius * 0.55, o.radius * 0.3, 0.02], 5, 1, 0.1, o.cy * 2);
  }
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const right = new THREE.Vector3();
  const bend = new THREE.Vector3(0, o.hang ? -0.3 : -0.08, 0);
  for (let i = 0; i < o.cards; i++) {
    const t = (i + 0.5) / o.cards;
    const y = 1 - 2 * t;
    // jajowaty obrys: dół szerszy, czubek zwężony
    const ring = Math.sqrt(Math.max(0, 1 - y * y)) * (1 - 0.16 * y);
    const a = i * 2.39996 + rnd() * 0.8;
    const reach = i % 4 === 0 ? 0.3 + rnd() * 0.3 : 0.66 + rnd() * 0.3;
    const root = new THREE.Vector3(Math.cos(a) * ring * o.rx * reach, o.cy + y * o.ry * reach, Math.sin(a) * ring * o.rx * reach);
    // karty stoją niemal pionowo (z boku nie widać ich jako poziomych kresek) i są obrócone różnie
    dir.set(Math.cos(a) * ring * 0.45, o.hang ? -0.9 : 0.9, Math.sin(a) * ring * 0.45).normalize();
    const turn = a + Math.PI / 2 + (rnd() - 0.5) * 1.8;
    right.set(Math.cos(turn), 0, Math.sin(turn));
    root.addScaledVector(dir, -o.size * 0.5);
    pushCard(leaves, root, right, dir.clone(), bend, o.size * (0.9 + rnd() * 0.4), o.size * (0.9 + rnd() * 0.3), centre, 0.6 + (y + 1) * 0.22 + rnd() * 0.22, o.hang ?? false, 2);
  }
  return { wood: partsGeometry(wood), leaves: partsGeometry(leaves) };
}

/** Wierzba głowiasta: krępy, sękaty pień i gęsta kula witek z listkami. */
function makeWillowHead(seed: number): TreeProto {
  const p = makeCrowned(seed, { bole: 0, radius: 0, cy: 3.3, rx: 1.9, ry: 1.7, cards: 70, size: 1.35 });
  const wood = newParts();
  const pts = [0, 0.5, 1.2, 1.9, 2.3, 2.7].map((y, i) => new THREE.Vector3(Math.sin(i * 1.7 + seed) * 0.08, y - 0.3, Math.cos(i + seed) * 0.06));
  pushTube(wood, pts, [0.58, 0.42, 0.4, 0.55, 0.68, 0.2], 10, 1, 0, 6);
  p.wood.dispose();
  return { wood: partsGeometry(wood), leaves: p.leaves };
}

const dot = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, col: string, a = 0): void => {
  g.fillStyle = col;
  g.beginPath();
  g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
  g.fill();
};

// ── karty koron dla dalszych planów ──

/** Atlas 2 × 2 sylwetek w skali szarości: liściasta, smukła, świerk, sosna. Kolor daje wierzchołek i instancja. */
function crownAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  let s = 977;
  const r = (): number => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
  const leafDots = (cx: number, cy: number, rx: number, ry: number, n: number, size: number): void => {
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const k = Math.pow(r(), 0.45);
      const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k;
      const v = Math.round(150 + (1 - (y - cy + ry) / (2 * ry)) * 80 + (r() - 0.5) * 80);
      dot(g, x, y, size * (0.6 + r() * 0.8), size * 0.55 * (0.6 + r() * 0.8), `rgb(${v},${v},${v})`, r() * 3);
    }
  };
  // liściasta: kilka kęp wokół środka
  for (const [x, y, rx, ry] of [[128, 104, 96, 80], [76, 140, 66, 56], [184, 138, 62, 58], [128, 172, 84, 56], [130, 58, 60, 46]]) leafDots(x, y, rx, ry, 330, 7);
  // smukła (brzoza, topola): luźniejsza, wysoka
  for (const [x, y, rx, ry] of [[384, 70, 46, 62], [352, 130, 60, 60], [420, 140, 58, 62], [384, 184, 72, 54]]) leafDots(x, y, rx, ry, 250, 5.5);
  // świerk: piętra trójkątne
  for (let k = 0; k < 11; k++) {
    const y = 270 + k * 19, w = 16 + k * 9.4;
    for (let i = 0; i < 24 + k * 9; i++) {
      const u = r() * 2 - 1;
      const v = Math.round(120 + r() * 110 - Math.abs(u) * 20);
      dot(g, 128 + u * w, y + Math.abs(u) * 24 + r() * 12, 9, 4.5, `rgb(${v},${v},${v})`, u * 0.5);
    }
  }
  // sosna: płaskie czapy wysoko
  for (const [x, y, rx, ry] of [[384, 300, 62, 34], [342, 344, 66, 30], [428, 352, 70, 30], [380, 394, 92, 30]]) leafDots(x, y, rx, ry, 270, 6);
  g.globalCompositeOperation = 'destination-over';
  g.globalAlpha = 0.02;
  g.fillStyle = '#b0b0b0';
  g.fillRect(0, 0, 512, 512);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  // biały pełny kwadrat na pnie
  g.fillStyle = '#ffffff';
  g.fillRect(244, 244, 24, 24);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Czworokąt atlasu: środek dołu (x,y,z), szerokość, wysokość, obrót; `flat` kładzie go poziomo. */
function atlasCard(cell: number, x: number, y: number, z: number, w: number, h: number, ry: number, hex: number, flat = false): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  if (flat) g.rotateX(-Math.PI / 2);
  else g.translate(0, h / 2, 0);
  g.rotateY(ry).translate(x, y, z);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, ((cell % 2) + uv.getX(i)) * 0.5, (1 - Math.floor(cell / 2) + uv.getY(i)) * 0.5);
    n.setXYZ(i, (pos.getX(i) - x) / w, 0.9, (pos.getZ(i) - z) / w);
    const k = flat ? 1.05 : 0.72 + 0.38 * clamp((pos.getY(i) - y) / h, 0, 1);
    col.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Pień jako dwa wąskie paski (teksel z pełnym kryciem). */
function atlasTrunk(h: number, w: number, hex: number): THREE.BufferGeometry[] {
  return [0, Math.PI / 2].map((a) => {
    const g = atlasCard(0, 0, -0.3, 0, w, h, a, hex);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.5);
    return g;
  });
}

/** Drzewo średniego planu: pień, dwie skrzyżowane sylwetki i pozioma czapa (widok z góry). */
function cardTree(group: number): THREE.BufferGeometry {
  const P = Math.PI / 2;
  const parts: THREE.BufferGeometry[] = [];
  const crown = (cell: number, y: number, w: number, h: number, hex: number, cap: number, capY: number): void => {
    parts.push(atlasCard(cell, 0, y, 0, w, h, 0.3, hex), atlasCard(cell, 0, y, 0, w, h, 0.3 + P, hex));
    parts.push(atlasCard(0, 0, capY, 0, cap, cap, 0.7, hex, true));
  };
  if (group === 0) {
    parts.push(...atlasTrunk(3, 0.45, 0x4a3a2c));
    crown(2, 1.2, 6.2, 10.4, 0x6a8850, 3.4, 4.4);
  } else if (group === 1) {
    parts.push(...atlasTrunk(7, 0.45, 0x80583c));
    crown(3, 4.6, 6.6, 7.2, 0x536a38, 4.4, 8.6);
  } else if (group === 2) {
    parts.push(...atlasTrunk(5, 0.3, 0xd8d5c8));
    crown(1, 2.2, 5.4, 7.4, 0xb09a48, 3.2, 6);
  } else if (group === 3) {
    parts.push(...atlasTrunk(3.4, 0.55, 0x4c4034));
    crown(0, 1.8, 8.6, 7.6, 0x637834, 6.4, 5.6);
  } else if (group === 4) {
    parts.push(...atlasTrunk(2.6, 0.4, 0x4c4034));
    crown(1, 1, 3.2, 10, 0x748040, 1.6, 6);
  } else {
    parts.push(...atlasTrunk(2.4, 0.8, 0x4c4034));
    crown(0, 1.4, 5.8, 4.6, 0x8a8a44, 4.4, 3.8);
  }
  return merge(parts);
}

/** Daleka kępa: trzy drzewa na kilku czworokątach. */
function cardClump(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [cell, x, z, w, h, a] of [[0, -3, 0.8, 8.6, 9, 0.2], [2, 2.8, -1.8, 6.2, 11.5, 1.1], [0, 1.2, 3.4, 7.6, 7.8, 2.3]]) {
    parts.push(atlasCard(cell, x, -0.4, z, w, h, a, 0xffffff), atlasCard(cell, x, -0.4, z, w, h, a + Math.PI / 2, 0xffffff), atlasCard(0, x, h * 0.55, z, w * 0.8, w * 0.8, a, 0xffffff, true));
  }
  return merge(parts);
}


export interface Range { value: THREE.Vector2 }

/** Ogranicza widzialność każdej instancji do przedziału odległości; `shrink` chowa runo w ziemię. */
export function ranged<T extends THREE.Material>(m: T, range: Range, shrink = false): T {
  const base = m.onBeforeCompile;
  const key = m.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uLandRange = range;
    shader.vertexShader = 'uniform vec2 uLandRange;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
  {
    float ld = distance(instanceMatrix[3].xz, cameraPosition.xz) / (0.94 + 0.12 * fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 437.5453));
    ${shrink
      ? '// runo wyrasta z ziemi na skraju zasięgu\n    mvPosition = modelViewMatrix * instanceMatrix * vec4(transformed * (1.0 - smoothstep(uLandRange.y * 0.68, uLandRange.y, ld)), 1.0);\n    gl_Position = projectionMatrix * mvPosition;'
      : 'if (ld < uLandRange.x || ld >= uLandRange.y) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);'}
  }`,
    );
  };
  m.customProgramCacheKey = () => `${key.call(m)}|land${shrink ? 's' : ''}`;
  return m;
}

export const leafMaterial = (map: THREE.Texture, sway: number, range: Range, shrink = false, color = 0xffffff): THREE.MeshStandardMaterial =>
  ranged(applyAtmosphere(new THREE.MeshStandardMaterial({ map, color, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.92, vertexColors: true }), { foliage: true, sway }), range, shrink);

export interface TreeItem { x: number; y: number; z: number; s: number; kind: TreeKind }
export interface Wood { group: THREE.Group; dispose(): void }
export interface WoodOptions {
  /** góry widoczne z daleka: słabsza mgła na sylwetkach */
  mountain?: boolean;
  /** co które drzewo staje się w oddali kępą (domyślnie co trzecie) */
  clumpEvery?: number;
}

export interface TreeKit {
  quality: Quality;
  /** pełne drzewa według wariantu */
  full: Array<{ wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry; woodMat: THREE.Material; leafMat: THREE.Material }>;
  mid: THREE.BufferGeometry[];
  clump: THREE.BufferGeometry;
  midMat: THREE.Material;
  farMat: THREE.Material;
  /** przelicza zasięgi po zmianie jakości; zwraca true, gdy się zmieniła */
  refresh(): boolean;
  cluster(items: ReadonlyArray<TreeItem>): { group: THREE.Group; update(px: number, pz: number): void; dispose(): void };
  /**
   * Las bez limitu wielkości kafla: sylwetki i kępy leżą w `group`, a pełne drzewa bierze wspólna
   * pula `near` wokół gracza. Pula działa po dodaniu `near` do sceny i wołaniu `roam` co klatkę.
   */
  wood(items: ReadonlyArray<TreeItem>, options?: WoodOptions): Wood;
  near: THREE.Group;
  roam(px: number, pz: number): void;
}

let shared: TreeKit | null = null;

/** Kosodrzewina: rozłożysty, niski krzew z kart igliwia (ok. 2,4 m szerokości). */
function makeDwarfPine(seed: number): THREE.BufferGeometry {
  let s = seed * 7919 + 3;
  const rnd = (): number => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
  const p = newParts();
  const centre = new THREE.Vector3(0, 0.1, 0);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996 + rnd() * 0.5;
    const r = Math.sqrt(i / 26) * 0.85;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const face = a + Math.PI / 2 + (rnd() - 0.5) * 1.2;
    pushCard(p, out.clone().multiplyScalar(r), new THREE.Vector3(Math.cos(face), 0, Math.sin(face)), new THREE.Vector3(out.x * (0.35 + r * 0.5), 1 - r * 0.45, out.z * (0.35 + r * 0.5)).normalize(), new THREE.Vector3(out.x * 0.1, 0.05, out.z * 0.1), 0.95 + rnd() * 0.35, 1.25 - r * 0.45 + rnd() * 0.3, centre, 0.62 + rnd() * 0.45, false, 1);
  }
  return partsGeometry(p);
}

/** Krzew: kilka kęp prętów wyrastających z ziemi i przewieszających się na boki (ok. 1,7 m wysokości). */
export function makeThicket(seed: number, clumps = 5): THREE.BufferGeometry {
  let s = seed * 6151 + 11;
  const rnd = (): number => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
  const p = newParts();
  const centre = new THREE.Vector3(0, 0.25, 0);
  for (let c = 0; c < clumps; c++) {
    const ca = (c / clumps) * 6.283 + rnd() * 0.9, cr = c ? 0.28 + rnd() * 0.38 : 0;
    const tall = (c ? 0.72 : 1.05) + rnd() * 0.4;
    for (let i = 0; i < 7; i++) {
      const a = i * 2.39996 + rnd() * 0.7, r = Math.sqrt(i / 7) * 0.34;
      const root = new THREE.Vector3(Math.cos(ca) * cr + Math.cos(a) * r * 0.5, 0, Math.sin(ca) * cr + Math.sin(a) * r * 0.5);
      const out = new THREE.Vector3(Math.cos(ca) * cr + Math.cos(a) * r * 1.5, 0, Math.sin(ca) * cr + Math.sin(a) * r * 1.5);
      const face = a + Math.PI / 2 + (rnd() - 0.5) * 1.6;
      pushCard(p, root, new THREE.Vector3(Math.cos(face), 0, Math.sin(face)), new THREE.Vector3(out.x * 0.42, 1, out.z * 0.42).normalize(), new THREE.Vector3(out.x * 0.24, -0.05 - rnd() * 0.12, out.z * 0.24), 0.9 + rnd() * 0.4, tall * (1.3 + rnd() * 0.55), centre, 0.8 + rnd() * 0.5, false, 2);
    }
  }
  return partsGeometry(p);
}

/** Podrost świerkowy: okółki igliwia na wysokość ok. 1,6 m. */
export function makeSapling(seed: number): THREE.BufferGeometry {
  let s = seed * 5237 + 17;
  const rnd = (): number => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
  const p = newParts();
  const centre = new THREE.Vector3(0, 0.3, 0);
  for (let k = 0; k < 6; k++) {
    const y = 0.12 + k * 0.24, len = 0.78 * (1 - k / 7.2);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.2566 + k * 0.8 + rnd() * 0.4;
      const out = new THREE.Vector3(Math.cos(a), 0.34, Math.sin(a)).normalize();
      pushCard(p, new THREE.Vector3(0, y, 0), new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), out, new THREE.Vector3(0, -0.12, 0), len * 0.8, len * (0.9 + rnd() * 0.25), centre, 0.6 + k * 0.06 + rnd() * 0.15, false, 1);
    }
  }
  for (const a of [0.3, 1.87]) pushCard(p, new THREE.Vector3(0, 1.05, 0), new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.3, 0.62, centre, 1.05, false, 1);
  return partsGeometry(p);
}

/** Barwy krzewów późną jesienią: tarnina, leszczyna, dereń, dzika róża. */
export const BUSH_TINT = [0x9fb070, 0xc4b46a, 0xc08a5c, 0xaab878];

let brush: { thicket: THREE.BufferGeometry[]; sapling: THREE.BufferGeometry } | null = null;
export const underwood = (): NonNullable<typeof brush> => (brush ??= { thicket: [makeThicket(301), makeThicket(302, 4)], sapling: makeSapling(303) });

let alpine: { dwarf: THREE.BufferGeometry; dwarfMat: THREE.Material; rock: THREE.BufferGeometry; rockMat: THREE.Material } | null = null;

/** Kosodrzewina i głazy gór; promień głazu przy skali 1 to ok. 1 m. */
export function alpinePlants(): NonNullable<typeof alpine> {
  return (alpine ??= {
    dwarf: makeDwarfPine(61),
    dwarfMat: thinFog(leafMaterial(makeNeedleTexture(), 0.03, { value: new THREE.Vector2(0, 620) }, false, 0xb4c890)),
    rock: makeRock(63, 2).scale(2.1, 1.7, 2.1),
    rockMat: thinFog(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0x9a958a, roughness: 0.95 }), { moss: 0.35 })),
  });
}

export function treeKit(): TreeKit {
  if (shared) return shared;
  const q = readQuality();
  const rNear: Range = { value: new THREE.Vector2(0, q.near) };
  const rMid: Range = { value: new THREE.Vector2(q.near, q.mid) };
  const rFar: Range = { value: new THREE.Vector2(q.mid, 1e6) };

  const needle = leafMaterial(makeNeedleTexture(), 0.09, rNear);
  const twig = leafMaterial(makeTwigs(), 0.12, rNear);
  const willow = leafMaterial(makeWillow(), 0.22, rNear);
  const bark = ranged(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0x6b5a48, roughness: 0.95, vertexColors: true }), { sway: 0.05, moss: 0.3 }), rNear);
  const birchBark = ranged(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xf2eee2, roughness: 0.88, vertexColors: true }), { sway: 0.05 }), rNear);
  const atlas = crownAtlas();
  const midMat = leafMaterial(atlas, 0.05, rMid);
  const farMat = ranged(applyAtmosphere(new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, alphaTest: 0.35, side: THREE.DoubleSide }), { foliage: true }), rFar);

  const lime: Crown = { bole: 2.6, radius: 0.34, cy: 6.3, rx: 2.9, ry: 4.1, cards: 150, size: 1.45 };
  const protos: TreeProto[] = [
    makeSpruce(211), makeSpruce(212), makePine(231), makePine(232), makeBirch(241), makeBirch(242),
    makeCrowned(5, lime),
    makeCrowned(11, { bole: 2.4, radius: 0.46, cy: 5.8, rx: 3.9, ry: 3.6, cards: 170, size: 1.6 }),
    makeCrowned(251, { bole: 1.6, radius: 0.26, cy: 6.6, rx: 1.15, ry: 5.6, cards: 110, size: 1.2 }),
    makeWillowHead(3),
    makeCrowned(271, { bole: 2.8, radius: 0.4, cy: 4.4, rx: 3.2, ry: 2.6, cards: 110, size: 2.1, hang: true }),
    makeCrowned(23, { ...lime, cy: 5.4, rx: 3.2, ry: 3.2, cards: 110 }),
  ];
  const leafFor = [needle, needle, needle, needle, willow, willow, twig, twig, twig, willow, willow, twig];
  const full = protos.map((p, v) => ({ wood: p.wood, leaves: p.leaves!, woodMat: v === V.Birch || v === V.Birch2 ? birchBark : bark, leafMat: leafFor[v] }));
  const mid = [0, 1, 2, 3, 4, 5].map((g) => cardTree(g));
  const clump = cardClump();
  const leafTint = LEAF_TINT.map((h) => new THREE.Color(h));
  const farTint = FAR_TINT.map((h) => new THREE.Color(h));

  // ── wspólna pula pełnych drzew dla lasów z `wood` ──
  /** na drzewo: x, y, z, skala, wariant, los */
  interface Stand { t: Float32Array; box: THREE.Box2; mid: THREE.InstancedMesh[]; far: THREE.InstancedMesh | null }
  const stands = new Set<Stand>();
  const nearGroup = new THREE.Group();
  nearGroup.name = 'drzewa-blisko';
  nearGroup.matrixAutoUpdate = false;
  const POOL_CAP = 460;
  let pools: Array<{ wood: THREE.InstancedMesh; leaves: THREE.InstancedMesh }> | null = null;
  let mountainMats: [THREE.Material, THREE.Material] | null = null;
  let roamX = Infinity, roamZ = Infinity;
  let stale = false;
  const pm = new THREE.Matrix4(), pq = new THREE.Quaternion(), pUp = new THREE.Vector3(0, 1, 0), pp = new THREE.Vector3(), ps = new THREE.Vector3(), pc = new THREE.Color();
  const poseAt = (t: Float32Array, k: number): THREE.Matrix4 =>
    pm.compose(pp.set(t[k], t[k + 1], t[k + 2]), pq.setFromAxisAngle(pUp, t[k + 5] * 6.283), ps.set(t[k + 3], t[k + 3] * (0.9 + t[k + 5] * 0.25), t[k + 3]));
  const makePools = (): NonNullable<typeof pools> => full.map((f) => {
    const [wood, leaves] = [[f.wood, f.woodMat], [f.leaves, f.leafMat]].map(([g, m]) => {
      const im = new THREE.InstancedMesh(g as THREE.BufferGeometry, m as THREE.Material, POOL_CAP);
      im.setColorAt(0, pc.setScalar(1));
      im.count = 0;
      im.visible = im.frustumCulled = false;
      im.castShadow = im.receiveShadow = true;
      im.matrixAutoUpdate = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      nearGroup.add(im);
      return im;
    });
    return { wood, leaves };
  });

  const kit: TreeKit = {
    near: nearGroup,
    wood(items, o = {}) {
      const group = new THREE.Group();
      const t = new Float32Array(items.length * 6);
      const box = new THREE.Box2();
      const counts = new Array<number>(GROUPS).fill(0);
      items.forEach((it, i) => {
        const v = KIND[it.kind][hash2(Math.round(it.x), Math.round(it.z), 61) > 0.5 ? 1 : 0];
        t.set([it.x, it.y - 0.25, it.z, it.s, v, hash2(Math.round(it.x * 2), Math.round(it.z * 2), 62)], i * 6);
        box.expandByPoint(new THREE.Vector2(it.x, it.z));
        counts[GROUP[v]]++;
      });
      if (o.mountain) mountainMats ??= [thinFog(leafMaterial(atlas, 0.05, rMid)), thinFog(ranged(applyAtmosphere(new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true, alphaTest: 0.35, side: THREE.DoubleSide }), { foliage: true }), rFar))];
      const [mMid, mFar] = o.mountain ? mountainMats! : [midMat, farMat];
      const every = o.clumpEvery ?? 3;
      const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh => {
        const im = new THREE.InstancedMesh(geo, mat, n);
        im.count = 0;
        im.receiveShadow = true;
        im.matrixAutoUpdate = false;
        group.add(im);
        return im;
      };
      const byGroup = counts.map((n, g) => (n ? mesh(mid[g], mMid, n) : null));
      const far = items.length ? mesh(clump, mFar, Math.ceil(items.length / every) + 1) : null;
      let acc = every;
      for (let k = 0; k < t.length; k += 6) {
        const g = GROUP[t[k + 4]], h = t[k + 5];
        const im = byGroup[g]!;
        im.setMatrixAt(im.count, poseAt(t, k));
        im.setColorAt(im.count++, pc.setScalar(0.82 + h * 0.32));
        if ((acc += 1) < every || !far) continue;
        acc -= every;
        if (far.count >= far.instanceMatrix.count) continue;
        far.setMatrixAt(far.count, pm);
        far.setColorAt(far.count++, pc.copy(farTint[g]).multiplyScalar(0.85 + h * 0.3));
      }
      for (const im of group.children as THREE.InstancedMesh[]) im.computeBoundingSphere();
      const stand: Stand = { t, box, mid: byGroup.filter((m) => m !== null), far };
      stands.add(stand);
      stale = true;
      return {
        group,
        dispose() {
          stands.delete(stand);
          stale = true;
          for (const im of group.children as THREE.InstancedMesh[]) im.dispose();
          group.clear();
          group.removeFromParent();
        },
      };
    },
    roam(px, pz) {
      if (!stale && Math.abs(px - roamX) < 16 && Math.abs(pz - roamZ) < 16) return;
      roamX = px;
      roamZ = pz;
      stale = false;
      const R = kit.quality.near * 1.07 + 24;
      if (pools) for (const p of pools) p.wood.count = p.leaves.count = 0;
      const at = new THREE.Vector2(px, pz);
      for (const s of stands) {
        // kafel rysuje tylko te poziomy, które w ogóle mogą wypaść w swoim zasięgu
        const d0 = s.box.distanceToPoint(at);
        const d1 = Math.hypot(Math.max(px - s.box.min.x, s.box.max.x - px), Math.max(pz - s.box.min.y, s.box.max.y - pz));
        const on = d0 < kit.quality.mid * 1.07 + 40;
        for (const m of s.mid) m.visible = on;
        if (s.far) s.far.visible = d1 > kit.quality.mid * 0.93 - 40;
        if (d0 > R) continue;
        const t = s.t;
        for (let k = 0; k < t.length; k += 6) {
          const dx = t[k] - px, dz = t[k + 2] - pz;
          if (dx * dx + dz * dz > R * R) continue;
          pools ??= makePools();
          const p = pools[t[k + 4]], n = p.wood.count;
          if (n >= POOL_CAP) continue;
          p.wood.setMatrixAt(n, poseAt(t, k));
          p.leaves.setMatrixAt(n, pm);
          p.wood.setColorAt(n, pc.setScalar(0.8 + t[k + 5] * 0.3));
          p.leaves.setColorAt(n, pc.copy(leafTint[t[k + 4]]).multiplyScalar(0.86 + ((t[k + 5] * 5) % 1) * 0.28));
          p.wood.count = p.leaves.count = n + 1;
        }
      }
      if (!pools) return;
      for (const p of pools) for (const im of [p.wood, p.leaves]) {
        im.visible = im.count > 0;
        if (!im.count) continue;
        for (const a of [im.instanceMatrix, im.instanceColor!]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, im.count * a.itemSize);
          a.needsUpdate = true;
        }
      }
    },
    quality: q,
    full, mid, clump, midMat, farMat,
    refresh() {
      const next = readQuality();
      if (next === kit.quality) return false;
      kit.quality = next;
      rNear.value.y = next.near;
      rMid.value.set(next.near, next.mid);
      rFar.value.x = next.mid;
      stale = true;
      return true;
    },
    cluster(items) {
      const group = new THREE.Group();
      const near: THREE.InstancedMesh[] = [];
      const meshes: THREE.InstancedMesh[] = [];
      const m4 = new THREE.Matrix4();
      const rot = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      const p = new THREE.Vector3();
      const size = new THREE.Vector3();
      const tint = new THREE.Color();
      const box = new THREE.Box3();
      for (const it of items) box.expandByPoint(p.set(it.x, it.y, it.z));
      const variantOf = (it: TreeItem): number => KIND[it.kind][hash2(Math.round(it.x), Math.round(it.z), 61) > 0.5 ? 1 : 0];
      const add = (geo: THREE.BufferGeometry, mat: THREE.Material, list: TreeItem[], scale: number, color: (v: number, h: number) => THREE.Color): THREE.InstancedMesh => {
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((it, i) => {
          const h = hash2(Math.round(it.x * 2), Math.round(it.z * 2), 62);
          im.setMatrixAt(i, m4.compose(p.set(it.x, it.y - 0.25, it.z), rot.setFromAxisAngle(up, h * 6.283), size.set(it.s * scale, it.s * scale * (0.9 + h * 0.25), it.s * scale)));
          im.setColorAt(i, color(variantOf(it), h));
        });
        im.computeBoundingSphere();
        im.receiveShadow = true;
        im.matrixAutoUpdate = false;
        group.add(im);
        meshes.push(im);
        return im;
      };
      const byVariant = new Map<number, TreeItem[]>();
      for (const it of items) {
        const v = variantOf(it);
        let l = byVariant.get(v);
        if (!l) byVariant.set(v, (l = []));
        l.push(it);
      }
      const byGroup = new Map<number, TreeItem[]>();
      for (const [v, list] of byVariant) {
        const f = full[v];
        near.push(add(f.wood, f.woodMat, list, 1, (_, h) => tint.setScalar(0.8 + h * 0.3)), add(f.leaves, f.leafMat, list, 1, (k, h) => tint.copy(leafTint[k]).multiplyScalar(0.86 + h * 0.28)));
        byGroup.set(GROUP[v], [...(byGroup.get(GROUP[v]) ?? []), ...list]);
      }
      for (const m of near) {
        m.castShadow = true;
        cullInstances(m, { shadowOnly: true });
      }
      for (const [g, list] of byGroup) add(mid[g], midMat, list, 1, (_, h) => tint.setScalar(0.82 + h * 0.32));
      if (items.length) add(clump, farMat, items.filter((_, i) => i % 3 === 0), 0.95, (v, h) => tint.copy(farTint[GROUP[v]]).multiplyScalar(0.85 + h * 0.3));
      const eye = new THREE.Vector3();
      return {
        group,
        update(px, pz) {
          const d = items.length ? box.distanceToPoint(eye.set(px, clamp(box.min.y, box.min.y, box.max.y), pz)) : 1e9;
          for (const m of near) m.visible = d < kit.quality.near * 1.08;
        },
        dispose() {
          for (const m of meshes) m.dispose();
          group.clear();
          group.removeFromParent();
        },
      };
    },
  };
  shared = kit;
  return kit;
}
