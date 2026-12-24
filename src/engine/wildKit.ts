/**
 * wildKit.ts — warsztat brył dla dziczy: wszystko ląduje w kilku scalonych geometriach
 * z kolorem wierzchołków; do tego drzewa i napisy.
 */

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GROUND, type CollisionWorld, type Shape } from './Collision';
import { getTerrainHeight } from './Terrain';
import { tread, treadRect } from './footprints';
import { makeRock } from './SceneBuilder';
import { Skin, woodish } from './weathering';
import { hash2 } from './wildTerrain';

const color = new THREE.Color();

/** Nieindeksowana geometria z jednym kolorem (bez UV — materiały dziczy ich nie używają). */
export function paint(geo: THREE.BufferGeometry, hex: number, shade = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  color.set(hex);
  for (let i = 0; i < pos.count; i++) {
    // odcień z położenia wierzchołka: miękkie przejścia zamiast łaciatych trójkątów
    const k = shade ? 1 + (hash2(Math.round(pos.getX(i) * 7), Math.round((pos.getY(i) + pos.getZ(i)) * 7), 3) - 0.5) * shade : 1;
    col.set([color.r * k, color.g * k, color.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** Nierówna bryła (korona, głaz): wierzchołki rozsunięte deterministycznie, bez dziur. */
export function blob(r: number, detail: number, jitter: number, seed: number, soft = false): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (hash2(Math.round(p.getX(i) * 23) + seed, Math.round(p.getY(i) * 29 + p.getZ(i) * 31), 9) - 0.5) * jitter;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  if (soft) {
    // miękkie cieniowanie korony: normalne od środka
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const len = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)) || 1;
      n.setXYZ(i, p.getX(i) / len, p.getY(i) / len, p.getZ(i) / len);
    }
  }
  return g;
}

const boulders = new Map<number, THREE.BufferGeometry>();
/** Obły głaz o promieniu `s`: ścięte płaszczyzny z wygładzonymi krawędziami; duże mają gęstszą siatkę. */
export function boulder(s: number, i: number): THREE.BufferGeometry {
  const fine = s > 2.6, id = (i % 6) * 2 + (fine ? 1 : 0);
  let g = boulders.get(id);
  if (!g) {
    const raw = makeRock(40 + (i % 6), fine ? 2 : 1);
    raw.deleteAttribute('uv');
    raw.deleteAttribute('normal');
    const smooth = mergeVertices(raw, 1e-4);
    smooth.computeVertexNormals();
    boulders.set(id, (g = smooth.toNonIndexed()));
  }
  return g.clone().scale(s * 2, s * 2, s * 2);
}

/** Kolor w bajtach, a w alfie rodzaj powierzchni dla `weatherMaterial`. */
function dress(g: THREE.BufferGeometry, skin: Skin): THREE.BufferGeometry {
  const c = g.getAttribute('color') as THREE.BufferAttribute;
  const bytes = new Uint8Array(c.count * 4);
  for (let i = 0; i < c.count; i++) {
    for (let a = 0; a < 3; a++) bytes[i * 4 + a] = Math.min(255, Math.round(c.array[i * 3 + a] * 255));
    bytes[i * 4 + 3] = Math.round((skin / 8) * 255);
  }
  g.setAttribute('color', new THREE.BufferAttribute(bytes, 4, true));
  return g;
}

/** Zbieracz brył jednego miejsca. Wysokość `y` to zawsze spód bryły. */
export class Kit {
  private readonly solidParts: THREE.BufferGeometry[] = [];
  private readonly glowParts: THREE.BufferGeometry[] = [];
  private readonly waterParts: THREE.BufferGeometry[] = [];

  /** powierzchnia kolejnych brył; `null` = słoje na brązach, reszta gładka */
  skin: Skin | null = null;

  constructor(private readonly collision: CollisionWorld, private readonly shapes: Shape[]) {}

  h(x: number, z: number): number {
    return getTerrainHeight(x, z);
  }

  add(geo: THREE.BufferGeometry, hex: number, x: number, y: number, z: number, ry = 0, shade = 0.08): void {
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    this.solidParts.push(dress(paint(geo, hex, shade), this.skin ?? (woodish(hex) ? Skin.Wood : Skin.Plain)));
  }

  /** Gotowa, nieindeksowana geometria w układzie świata, z własnym kolorem wierzchołków. */
  raw(geo: THREE.BufferGeometry, skin: Skin): void {
    this.solidParts.push(dress(geo, skin));
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0): void {
    this.add(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), hex, x, y, z, ry);
  }

  /** Bryły dodane w `draw` dostają podaną powierzchnię. */
  as(skin: Skin, draw: () => void): void {
    const old = this.skin;
    this.skin = skin;
    draw();
    this.skin = old;
  }

  /** Prostopadłościan z zaokrąglonymi krawędziami. */
  round(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0, r = 0.18): void {
    this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)).translate(0, h / 2, 0), hex, x, y, z, ry);
  }

  cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, hex: number, seg = 14): void {
    this.add(new THREE.CylinderGeometry(rt, rb, h, seg).translate(0, h / 2, 0), hex, x, y, z);
  }

  /** Belka między dwoma punktami. */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, hex: number, seg = 6): void {
    const d = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    this.add(g, hex, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  }

  /** Profil [x, y] wyciągnięty wzdłuż osi Z na długość `len` (środek w punkcie). */
  extrude(profile: Array<[number, number]>, len: number, x: number, y: number, z: number, hex: number, ry = 0): void {
    const shape = new THREE.Shape(profile.map(([px, py]) => new THREE.Vector2(px, py)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, curveSegments: 10 });
    g.translate(0, 0, -len / 2);
    this.add(g, hex, x, y, z, ry);
  }

  /** Dach dwuspadowy z okapem; kalenica wzdłuż X. */
  roof(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0): void {
    const t = 0.24;
    const shape = new THREE.Shape([
      new THREE.Vector2(-d / 2, 0), new THREE.Vector2(0, h), new THREE.Vector2(d / 2, 0),
      new THREE.Vector2(d / 2 - t * 2, 0), new THREE.Vector2(0, h - t * 1.6), new THREE.Vector2(-d / 2 + t * 2, 0),
    ]);
    const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    g.translate(0, 0, -w / 2).rotateY(Math.PI / 2);
    // żółtawe i szerokie dachy to strzecha
    const straw = d > 4 && ((hex >> 8) & 255) / (hex >> 16) > 0.72 && (hex & 255) / (hex >> 16) < 0.52 && hex >> 16 > 0x80;
    this.as(straw ? Skin.Thatch : Skin.Tile, () => this.add(g, hex, x, y, z, ry));
  }

  /** Trójkątne szczyty pod dachem. */
  gables(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0): void {
    const shape = new THREE.Shape([new THREE.Vector2(-d / 2 + 0.3, 0), new THREE.Vector2(d / 2 - 0.3, 0), new THREE.Vector2(0, h - 0.3)]);
    const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    g.translate(0, 0, -w / 2).rotateY(Math.PI / 2);
    this.add(g, hex, x, y, z, ry);
  }

  /**
   * Dom: podmurówka, ściany, okna w rzędach pięter, drzwi z daszkiem od strony +z (przed obrotem),
   * dach z rynnami i kominem. Kolizja obejmuje obrys.
   */
  house(x: number, z: number, w: number, h: number, d: number, wall: number, roofHex: number, ry = 0, lit = 0.35): void {
    const y = this.h(x, z) - 0.1;
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    /** Prostopadłościan w układzie domu. */
    const put = (bw: number, bh: number, bd: number, lx: number, up: number, lz: number, hex: number): void => {
      const [px, pz] = at(lx, lz);
      this.box(bw, bh, bd, px, y + up, pz, hex, ry);
    };
    const luck = (k: number): number => hash2(Math.round(x * 3) + k * 17, Math.round(z * 3), 5);
    const timber = woodish(wall);
    this.as(Skin.Brick, () => put(w + 0.3, 0.6, d + 0.3, 0, -0.1, 0, 0x7d6f64));
    this.as(timber ? Skin.Plank : Skin.Plaster, () => {
      put(w, h, d, 0, 0.4, 0, wall);
      this.gables(w - 0.1, d * 0.42, d, x, y + 0.4 + h, z, wall, ry);
    });
    this.roof(w + 1, d * 0.46, d + 1.2, x, y + 0.34 + h, z, roofHex, ry);
    // komin z czapą, rynny, rury spustowe i narożniki
    this.as(Skin.Brick, () => put(0.62, d * 0.4 + 0.8, 0.62, w * 0.24, h + 0.5, -d * 0.16, 0x8a5040));
    put(0.84, 0.12, 0.84, w * 0.24, h + 1.3 + d * 0.4, -d * 0.16, 0x5c564e);
    for (const e of [-1, 1]) {
      const [ax, az] = at(-w / 2 - 0.5, e * (d / 2 + 0.6)), [bx, bz] = at(w / 2 + 0.5, e * (d / 2 + 0.6));
      this.beam(ax, y + h + 0.36, az, bx, y + h + 0.36, bz, 0.075, 0x565b5c, 5);
      const [px, pz] = at(e * (w / 2 - 0.12), e * (d / 2 + 0.09));
      this.beam(px, y + 0.2, pz, px, y + h + 0.4, pz, 0.05, 0x565b5c, 5);
      if (timber) for (const f of [-1, 1]) put(0.24, h, 0.24, e * (w / 2 - 0.06), 0.4, f * (d / 2 - 0.06), 0x4a3524);
      // okienko strychu z obu szczytów
      if (d > 5.5) {
        put(0.1, 0.95, 0.85, e * (w / 2 - 0.03), h + 0.75, 0, 0xe8e2d0);
        put(0.04, 0.75, 0.65, e * (w / 2 + 0.03), h + 0.85, 0, 0x2c3840);
      }
    }
    const n = Math.max(2, Math.floor(w / 2.6));
    const doorAt = -w / 2 + (((n >> 1) + 0.5) / n) * w;
    const floors = Math.max(1, Math.floor((h + 0.5) / 2.75));
    const rise = h / floors;
    const shutters = luck(1) < 0.55 && h < 7 ? [0x3f5a48, 0x6e3a2e, 0x4a6478, 0x7a6a48][Math.floor(luck(2) * 4)] : 0;
    for (let f = 0; f < floors; f++) {
      const sill = floors === 1 ? 1.35 : 0.4 + f * rise + (rise - 1.35) * 0.55;
      for (let i = 0; i < n; i++) {
        const lx = -w / 2 + ((i + 0.5) / n) * w;
        for (const side of [1, -1]) {
          if (side === 1 && f === 0 && i === (n >> 1)) continue;
          put(1.15, 1.35, 0.09, lx, sill, side * (d / 2 + 0.03), 0xe8e2d0);
          put(1.35, 0.07, 0.24, lx, sill - 0.06, side * (d / 2 + 0.12), timber ? 0x6b4a30 : 0xb7b0a0);
          const [gx, gz] = at(lx, side * (d / 2 + 0.09));
          if (hash2(Math.round(x + i * 7 + f * 31), Math.round(z + side), 5) < lit) this.glow(0.92, 1.12, 0.03, gx, y + sill + 0.11, gz, 0xffc678, ry);
          else put(0.92, 1.12, 0.03, lx, sill + 0.11, side * (d / 2 + 0.09), 0x2c3840);
          put(0.07, 1.12, 0.03, lx, sill + 0.11, side * (d / 2 + 0.11), 0xe8e2d0);
          put(0.92, 0.06, 0.03, lx, sill + 0.78, side * (d / 2 + 0.11), 0xe8e2d0);
          if (shutters) for (const e of [-1, 1]) put(0.46, 1.3, 0.06, lx + e * 0.84, sill + 0.02, side * (d / 2 + 0.05), shutters);
          else if (side === 1 && luck(i + 5) < 0.4) {
            // skrzynka z pelargoniami
            put(1.05, 0.2, 0.22, lx, sill + 0.01, d / 2 + 0.2, 0x6b4a30);
            for (let q = 0; q < 4; q++) {
              const [qx, qz] = at(lx - 0.38 + q * 0.25, d / 2 + 0.22);
              this.add(new THREE.IcosahedronGeometry(0.14, 0), q % 2 ? 0xb8433c : 0x5a7a3c, qx, y + sill + 0.27, qz);
            }
          }
        }
      }
    }
    // drzwi, próg i daszek na słupkach
    put(1.34, 2.3, 0.1, doorAt, 0.4, d / 2 + 0.03, 0xd8d0bc);
    this.as(Skin.Plank, () => put(1.08, 2.12, 0.12, doorAt, 0.42, d / 2 + 0.07, luck(3) < 0.5 ? 0x4a3b2a : 0x3f5a48));
    put(0.07, 0.07, 0.1, doorAt + 0.4, 1.4, d / 2 + 0.16, 0xb58a3e);
    put(1.9, 0.25, 1.3, doorAt, 0.12, d / 2 + 0.75, 0x8f897c);
    put(1.5, 0.14, 0.5, doorAt, 0, d / 2 + 1.55, 0x8f897c);
    const [cx, cz] = at(doorAt, d / 2 + 0.72);
    if (floors === 1 && h < 3) put(2.1, 0.1, 1.3, doorAt, 2.78, d / 2 + 0.7, roofHex);
    else this.roof(2.2, 0.55, 1.6, cx, y + 2.85, cz, roofHex, ry);
    for (const e of [-0.88, 0.88]) put(0.12, 2.5, 0.12, doorAt + e, 0.35, d / 2 + 1.25, timber ? 0x4a3524 : 0xd8d0bc);
    this.block(x, z, w / 2 + 0.1, d / 2 + 0.1, ry);
  }

  glow(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry = 0): void {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    this.glowParts.push(paint(g, hex));
  }

  /** Płaska tafla na wysokości `y`. */
  pool(w: number, d: number, x: number, y: number, z: number, hex: number): void {
    this.waterParts.push(paint(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z), hex));
  }

  /** Kolizja prostokąta obróconego (hx wzdłuż lokalnej osi X). */
  block(x: number, z: number, hx: number, hz: number, ry = 0): void {
    this.collision.addBox(x, z, Math.cos(ry), -Math.sin(ry), hx, hz, GROUND);
    treadRect(x, z, hx, hz, ry);
    this.shapes.push(this.collision.shapes[this.collision.shapes.length - 1]);
  }

  round_block(x: number, z: number, r: number): void {
    this.collision.addCircle(x, z, r, GROUND);
    tread(x, z, x, z, r);
    this.shapes.push(this.collision.shapes[this.collision.shapes.length - 1]);
  }

  /** Scala wszystko w co najwyżej trzy siatki. */
  finish(mats: { solid: THREE.Material; glow: THREE.Material; water: THREE.Material }, cast = true): THREE.Group {
    const group = new THREE.Group();
    for (const [parts, mat] of [[this.solidParts, mats.solid], [this.glowParts, mats.glow], [this.waterParts, mats.water]] as const) {
      if (!parts.length) continue;
      const mesh = new THREE.Mesh(merge(parts), mat);
      mesh.castShadow = cast && mat === mats.solid;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      parts.length = 0;
    }
    return group;
  }
}

/** Martwe drzewo (żywe drzewa daje `landTrees.treeKit`). */
export function deadTree(): THREE.BufferGeometry {
  const limb = (ax: number, ay: number, bx: number, by: number, bz: number, r: number): THREE.BufferGeometry => {
    const d = new THREE.Vector3(bx - ax, by - ay, bz);
    const g = new THREE.CylinderGeometry(r * 0.35, r, d.length(), 5, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((ax + bx) / 2, (ay + by) / 2, bz / 2);
    return paint(g, 0x827a72, 0.15);
  };
  const trunk = paint(new THREE.CylinderGeometry(0.12, 0.36, 7.5, 7, 3, true).translate(0, 3.75, 0), 0x77706a, 0.2);
  return merge([trunk, limb(0, 3.6, 1.7, 5.6, 0.2, 0.13), limb(0, 4.8, -1.5, 6.2, 0.7, 0.11), limb(0, 5.8, 0.8, 7.6, -0.9, 0.09), limb(1, 4.9, 1.9, 4.8, 0.5, 0.06)]);
}

export interface Sign { geo: THREE.PlaneGeometry; mat: THREE.MeshBasicMaterial; tex: THREE.CanvasTexture }

export function textPlane(lines: string[], w: number, h: number, bg: string, fg: string): Sign {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.max(48, Math.min(512, Math.round((512 * h) / w)));
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = Math.min((c.height * 0.76) / lines.length, 80);
  g.font = `bold ${size}px "Arial Narrow", "DejaVu Sans Condensed", Arial, sans-serif`;
  lines.forEach((line, i) => g.fillText(line, c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * size * 1.12, c.width - 40));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { geo: new THREE.PlaneGeometry(w, h), mat: new THREE.MeshBasicMaterial({ map: tex, color: 0xb8b2a6 }), tex };
}

/** Kępa trzcin z pałkami. */
export function lowPlants(): { reed: THREE.BufferGeometry } {
  const reed: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39996;
    const r = 1.3 * Math.sqrt(i / 22);
    const h = 1.2 + hash2(i, 81) * 1.1;
    const blade = new THREE.ConeGeometry(0.05, h, 3, 1, true).translate(0, h / 2, 0).rotateZ((hash2(i, 82) - 0.5) * 0.4).translate(Math.cos(a) * r, 0, Math.sin(a) * r);
    reed.push(paint(blade, i % 3 ? 0x8a9448 : 0xb3a45a, 0.2));
    if (i % 5 === 0) reed.push(paint(new THREE.CylinderGeometry(0.06, 0.06, 0.32, 5).translate(Math.cos(a) * r, h + 0.1, Math.sin(a) * r), 0x5a3420));
  }
  return { reed: merge(reed) };
}
