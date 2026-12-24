/**
 * Wspólne narzędzia proceduralnego modelowania 3D (lofting przekrojów, kolorowanie wierzchołków,
 * scalanie geometrii po materiałach oraz obsługa wag kości dla SkinnedMesh).
 * Zero zewnętrznych plików — wszystko generowane matematycznie pod Three.js r174.
 */

import * as THREE from 'three';

export type V2 = readonly [number, number];
export type V3 = readonly [number, number, number];

export const TWO_PI = Math.PI * 2;

export function shadeHex(hex: number, factor: number): number {
  const c = new THREE.Color(hex);
  c.multiplyScalar(factor);
  return c.getHex();
}

export function mixHex(hexA: number, hexB: number, t: number): number {
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  a.lerp(b, t);
  return a.getHex();
}

/** Deterministyczny PRNG (Mulberry32) do subtelnego zabrudzenia, rdzy i wariacji. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Prosty deterministyczny szum 3D w [0, 1] na potrzeby zabrudzeń i rdzy w wierzchołkach. */
export function hashNoise3(x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x * 7.3 + seed * 1.7);
  const yi = Math.floor(y * 7.3 - seed * 2.3);
  const zi = Math.floor(z * 7.3 + seed * 3.1);
  let h = Math.imul(xi, 374761393) ^ Math.imul(yi, 668265263) ^ Math.imul(zi, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Gładki trójliniowy szum w [0, 1] do łagodnych plam brudu i rdzy. */
export function smoothNoise3(x: number, y: number, z: number, scale = 1.6, seed = 0): number {
  const sx = x * scale;
  const sy = y * scale;
  const sz = z * scale;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const z0 = Math.floor(sz);
  const fx = sx - x0;
  const fy = sy - y0;
  const fz = sz - z0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const n = (dx: number, dy: number, dz: number): number => {
    let h = Math.imul(x0 + dx + seed * 13, 374761393) ^ Math.imul(y0 + dy - seed * 7, 668265263) ^ Math.imul(z0 + dz + seed * 29, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const c00 = n(0, 0, 0) * (1 - ux) + n(1, 0, 0) * ux;
  const c10 = n(0, 1, 0) * (1 - ux) + n(1, 1, 0) * ux;
  const c01 = n(0, 0, 1) * (1 - ux) + n(1, 0, 1) * ux;
  const c11 = n(0, 1, 1) * (1 - ux) + n(1, 1, 1) * ux;
  const c0 = c00 * (1 - uy) + c10 * uy;
  const c1 = c01 * (1 - uy) + c11 * uy;
  return c0 * (1 - uz) + c1 * uz;
}

/** Opcjonalna funkcja kolorowania wierzchołków (AO, brud przy progach, rdza, cieniowanie fałd). */
export type VertexTintFn = (pos: THREE.Vector3, nor: THREE.Vector3, baseColor: THREE.Color, out: THREE.Color) => void;

/** Funkcja przypisująca wagi kości do wierzchołka (do 4 kości, znormalizowane). */
export type SkinWeightFn = (
  pos: THREE.Vector3,
  indices: [number, number, number, number],
  weights: [number, number, number, number],
) => void;

interface PartEntry {
  geometry: THREE.BufferGeometry;
  color: THREE.Color;
  tint: VertexTintFn | null;
  skin: SkinWeightFn | null;
}

const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _vec = new THREE.Vector3();
const _nor = new THREE.Vector3();
const _outCol = new THREE.Color();

/** Wartości 0..1 albo -1..1 na 16 bitach; dla normalnych, kolorów i wag bez widocznej różnicy. */
function packed(src: Float32Array, signed: boolean): Uint16Array | Int16Array {
  const out = signed ? new Int16Array(src.length) : new Uint16Array(src.length), top = signed ? 32767 : 65535, low = signed ? -1 : 0;
  for (let i = 0; i < src.length; i++) out[i] = Math.round(Math.max(low, Math.min(1, src[i])) * top);
  return out;
}

/**
 * Składa wiele brył proceduralnych w jedną BufferGeometry z kolorami wierzchołków
 * (opcjonalnie z atrybutami skinIndex / skinWeight dla SkinnedMesh).
 */
export class MeshAccumulator {
  private readonly parts: PartEntry[] = [];
  warp: ((v: THREE.Vector3) => void) | null = null;
  tint: VertexTintFn | null = null;
  skin: SkinWeightFn | null = null;

  /** Dodaje gotową geometrię z opcjonalnym transformem i kolorem bazowym. */
  push(
    geometry: THREE.BufferGeometry,
    color: number,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    customTint?: VertexTintFn | null,
    customSkin?: SkinWeightFn | null,
  ): void {
    // indeks zostaje: kolor i kości liczą się raz na wierzchołek, a nie raz na narożnik trójkąta
    let g: THREE.BufferGeometry;
    if (geometry.index && this.warp) g = geometry.toNonIndexed();
    else {
      // bez clone(): ten buduje najpierw bryłę o domyślnym podziale
      g = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'color']) {
        const at = geometry.getAttribute(name);
        if (at) g.setAttribute(name, at.clone());
      }
      g.setIndex(geometry.index);
    }
    geometry.dispose();
    if (x !== 0 || y !== 0 || z !== 0 || rx !== 0 || ry !== 0 || rz !== 0 || sx !== 1 || sy !== 1 || sz !== 1) {
      _euler.set(rx, ry, rz, 'YXZ');
      _quat.setFromEuler(_euler);
      _mat.compose(_pos.set(x, y, z), _quat, _scale.set(sx, sy, sz));
      g.applyMatrix4(_mat);
    }
    if (this.warp) {
      const pAttr = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pAttr.count; i++) {
        _vec.fromBufferAttribute(pAttr, i);
        this.warp(_vec);
        pAttr.setXYZ(i, _vec.x, _vec.y, _vec.z);
      }
      g.computeVertexNormals();
    } else if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    this.parts.push({
      geometry: g,
      color: new THREE.Color(color),
      tint: customTint === undefined ? this.tint : customTint,
      skin: customSkin === undefined ? this.skin : customSkin,
    });
  }

  box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): void {
    this.push(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }

  cyl(rt: number, rb: number, h: number, seg: number, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, openEnded = false): void {
    this.push(new THREE.CylinderGeometry(rt, rb, h, seg, 1, openEnded), color, x, y, z, rx, ry, rz);
  }

  ball(r: number, color: number, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, segW = 12, segH?: number): void {
    this.push(new THREE.SphereGeometry(r, segW, segH ?? Math.max(7, Math.round(segW * 0.72))), color, x, y, z, rx, ry, rz, sx, sy, sz);
  }

  dome(r: number, theta: number, color: number, x = 0, y = 0, z = 0, rx = 0, sx = 1, sy = 1, sz = 1, seg = 14): void {
    this.push(new THREE.SphereGeometry(r, seg, 8, 0, TWO_PI, 0, theta), color, x, y, z, rx, 0, 0, sx, sy, sz);
  }

  torus(radius: number, tube: number, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, arc = TWO_PI, seg = 18, radSeg = 6): void {
    this.push(new THREE.TorusGeometry(radius, tube, radSeg, seg, arc), color, x, y, z, rx, ry, rz);
  }

  rod(a: V3, b: V3, ra: number, rb: number, color: number, seg = 8): void {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = dir.length();
    if (len < 1e-5) return;
    const g = new THREE.CylinderGeometry(rb, ra, len, seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    this.push(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }

  lathe(pts: readonly V2[], color: number, x = 0, y = 0, z = 0, sx = 1, sz = 1, rz = 0, seg = 16): void {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const [r1, h1] = pts[i];
      const [r2, h2] = pts[(i + 1) % pts.length];
      area += r1 * h2 - r2 * h1;
    }
    const line = (area < 0 ? [...pts].reverse() : pts).map(([r, h]) => new THREE.Vector2(r, h));
    this.push(new THREE.LatheGeometry(line, seg), color, x, y, z, 0, 0, rz, sx, 1, sz);
  }

  /** Wyciągnięcie 2D kształtu w osi X (profil boczny [z, y]). */
  side(pts: readonly V2[], width: number, color: number, bevel = 0.025, x = 0): void {
    const shape = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
    const depth = Math.max(0.005, width - bevel * 2);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelOffset: -bevel,
      bevelSegments: 2,
      steps: 1,
    });
    g.translate(0, 0, -depth / 2);
    g.rotateY(-Math.PI / 2);
    this.push(g, color, x, 0, 0);
  }

  /** Wyciągnięcie przekroju poprzecznego [x, y] wzdłuż osi Z. */
  section(pts: readonly V2[], length: number, color: number, bevel = 0.03, z = 0): void {
    const shape = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
    const depth = Math.max(0.005, length - bevel * 2);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelOffset: -bevel,
      bevelSegments: 2,
      steps: 1,
    });
    g.translate(0, 0, -depth / 2);
    this.push(g, color, 0, 0, z);
  }

  /**
   * Loft z zamkniętych pierścieni punktów 3D (każdy pierścień ma tę samą liczbę wierzchołków).
   * Wygładzone normalne wzdłuż i wokół pierścieni, opcjonalne zamknięcie końców i ostre krawędzie przetłoczeń.
   */
  loftClosed(
    rings: readonly (readonly V3[])[],
    color: number,
    opts: { capStart?: boolean; capEnd?: boolean; creaseCols?: readonly number[]; flip?: boolean; tint?: VertexTintFn | null; skin?: SkinWeightFn | null } = {},
  ): void {
    if (rings.length < 2) return;
    const g = buildLoftGeometry(rings, {
      closedRing: true,
      capStart: opts.capStart ?? false,
      capEnd: opts.capEnd ?? false,
      creaseCols: opts.creaseCols,
      flip: opts.flip ?? false,
    });
    this.push(g, color, 0, 0, 0, 0, 0, 0, 1, 1, 1, opts.tint, opts.skin);
  }

  /**
   * Loft z otwartych przekrojów (np. połowa karoserii, łuk kadłuba, szyba, płaszcz z rozcięciem).
   */
  loftOpen(
    rows: readonly (readonly V3[])[],
    color: number,
    opts: { flip?: boolean; doubleSided?: boolean; tint?: VertexTintFn | null; skin?: SkinWeightFn | null } = {},
  ): void {
    if (rows.length < 2) return;
    const g = buildLoftGeometry(rows, {
      closedRing: false,
      capStart: false,
      capEnd: false,
      flip: opts.flip ?? false,
    });
    this.push(g, color, 0, 0, 0, 0, 0, 0, 1, 1, 1, opts.tint, opts.skin);
    if (opts.doubleSided) {
      const gBack = buildLoftGeometry(rows, {
        closedRing: false,
        capStart: false,
        capEnd: false,
        flip: !(opts.flip ?? false),
      });
      this.push(gBack, color, 0, 0, 0, 0, 0, 0, 1, 1, 1, opts.tint, opts.skin);
    }
  }

  /**
   * Buduje pojedynczą scaloną BufferGeometry (z kolorami wierzchołków i opcjonalnie wagami skinningu).
   * Postać (skinned) wychodzi z indeksem i zwartymi typami; reszta z rozwiniętymi trójkątami.
   */
  build(skinned = false): THREE.BufferGeometry {
    let total = 0, corners = 0;
    for (const p of this.parts) {
      const n = p.geometry.getAttribute('position').count;
      total += n;
      corners += p.geometry.index ? p.geometry.index.count : n;
    }
    const index = total < 65536 ? new Uint16Array(corners) : new Uint32Array(corners);
    let corner = 0;
    const positions = new Float32Array(total * 3);
    const normals = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const skinIndices = skinned ? new Uint8Array(total * 4) : null;
    const skinWeights = skinned ? new Float32Array(total * 4) : null;
    const idxTmp: [number, number, number, number] = [0, 0, 0, 0];
    const wgtTmp: [number, number, number, number] = [1, 0, 0, 0];

    let vertex = 0;
    for (const p of this.parts) {
      const pos = p.geometry.getAttribute('position');
      const nor = p.geometry.getAttribute('normal');
      const vcol = p.geometry.getAttribute('color');
      const count = pos.count;
      for (let i = 0; i < count; i++) {
        const o3 = (vertex + i) * 3;
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const nx = nor ? nor.getX(i) : 0;
        const ny = nor ? nor.getY(i) : 1;
        const nz = nor ? nor.getZ(i) : 0;
        positions[o3] = px;
        positions[o3 + 1] = py;
        positions[o3 + 2] = pz;
        normals[o3] = nx;
        normals[o3 + 1] = ny;
        normals[o3 + 2] = nz;

        if (vcol) {
          _outCol.setRGB(vcol.getX(i) * p.color.r, vcol.getY(i) * p.color.g, vcol.getZ(i) * p.color.b);
        } else {
          _outCol.copy(p.color);
        }
        if (p.tint) {
          _vec.set(px, py, pz);
          _nor.set(nx, ny, nz);
          p.tint(_vec, _nor, _outCol, _outCol);
        }
        colors[o3] = _outCol.r;
        colors[o3 + 1] = _outCol.g;
        colors[o3 + 2] = _outCol.b;

        if (skinned && skinIndices && skinWeights) {
          const o4 = (vertex + i) * 4;
          idxTmp[0] = 0;
          idxTmp[1] = 0;
          idxTmp[2] = 0;
          idxTmp[3] = 0;
          wgtTmp[0] = 1;
          wgtTmp[1] = 0;
          wgtTmp[2] = 0;
          wgtTmp[3] = 0;
          if (p.skin) {
            _vec.set(px, py, pz);
            p.skin(_vec, idxTmp, wgtTmp);
          }
          const sum = wgtTmp[0] + wgtTmp[1] + wgtTmp[2] + wgtTmp[3];
          const inv = sum > 1e-6 ? 1 / sum : 1;
          skinIndices[o4] = idxTmp[0];
          skinIndices[o4 + 1] = idxTmp[1];
          skinIndices[o4 + 2] = idxTmp[2];
          skinIndices[o4 + 3] = idxTmp[3];
          skinWeights[o4] = wgtTmp[0] * inv;
          skinWeights[o4 + 1] = wgtTmp[1] * inv;
          skinWeights[o4 + 2] = wgtTmp[2] * inv;
          skinWeights[o4 + 3] = wgtTmp[3] * inv;
        }
      }
      const own = p.geometry.index;
      if (own) for (let k = 0; k < own.count; k++) index[corner++] = vertex + own.getX(k);
      else for (let k = 0; k < count; k++) index[corner++] = vertex + k;
      vertex += count;
      p.geometry.dispose();
    }
    this.parts.length = 0;

    const merged = new THREE.BufferGeometry();
    if (skinned && skinIndices && skinWeights) {
      merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(packed(normals, true), 3, true));
      merged.setAttribute('color', new THREE.BufferAttribute(packed(colors, false), 3, true));
      merged.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndices, 4));
      merged.setAttribute('skinWeight', new THREE.BufferAttribute(packed(skinWeights, false), 4, true));
      merged.setIndex(new THREE.BufferAttribute(index, 1));
    } else {
      for (const [name, src] of [['position', positions], ['normal', normals], ['color', colors]] as const) {
        const out = new Float32Array(corners * 3);
        for (let k = 0; k < corners; k++) {
          const i = index[k] * 3, o = k * 3;
          out[o] = src[i];
          out[o + 1] = src[i + 1];
          out[o + 2] = src[i + 2];
        }
        merged.setAttribute(name, new THREE.BufferAttribute(out, 3));
      }
    }
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  }

  get isEmpty(): boolean {
    return this.parts.length === 0;
  }
}

/**
 * Buduje gładką (indeksowaną -> wygładzone normalne) geometrię loftu z tablicy przekrojów.
 * Kolumny wymienione w `creaseCols` rozszczepiają normalne, zachowując ostre przetłoczenia karoserii.
 */
export function buildLoftGeometry(
  rings: readonly (readonly V3[])[],
  opts: { closedRing: boolean; capStart?: boolean; capEnd?: boolean; creaseCols?: readonly number[]; flip?: boolean },
): THREE.BufferGeometry {
  const numR = rings.length;
  const numC = rings[0].length;
  const closed = opts.closedRing;
  const flip = opts.flip ?? false;
  const creaseSet = new Set(opts.creaseCols ?? []);

  // Rozwijamy kolumny wzdłuż pierścienia, duplikując wierzchołki w miejscu ostrych krawędzi (creaseCols)
  // i na szwie zamkniętego pierścienia, by gładkie normalne nie załamywały się ani nie przenikały przetłoczeń.
  const segments: Array<{ colA: number; colB: number }> = [];
  const segCount = closed ? numC : numC - 1;
  for (let j = 0; j < segCount; j++) {
    segments.push({ colA: j, colB: (j + 1) % numC });
  }

  // Grupujemy sąsiednie segmenty w gładkie pasma rozdzielone przez creaseCols
  const strips: number[][] = [];
  let cur: number[] = [0];
  for (let s = 0; s < segments.length; s++) {
    const nextCol = segments[s].colB;
    cur.push(nextCol);
    const isLast = s === segments.length - 1;
    if (!isLast && creaseSet.has(nextCol)) {
      strips.push(cur);
      cur = [nextCol];
    }
  }
  strips.push(cur);

  // Jeśli pierścień jest zamknięty i brak crease na kolumnie 0, możemy scalić pierwszy i ostatni punkt tego samego pasma.
  const posArr: number[] = [];
  const idxArr: number[] = [];

  for (const strip of strips) {
    const weldLoop = closed && strips.length === 1 && !creaseSet.has(0);
    const cols = weldLoop ? strip.slice(0, -1) : strip;
    const stride = cols.length;
    const baseVertex = posArr.length / 3;
    for (let i = 0; i < numR; i++) {
      const ring = rings[i];
      for (let k = 0; k < stride; k++) {
        const pt = ring[cols[k]];
        posArr.push(pt[0], pt[1], pt[2]);
      }
    }
    const colSegs = weldLoop ? stride : stride - 1;
    for (let i = 0; i < numR - 1; i++) {
      const r0 = baseVertex + i * stride;
      const r1 = baseVertex + (i + 1) * stride;
      for (let k = 0; k < colSegs; k++) {
        const kn = (k + 1) % stride;
        const a = r0 + k;
        const b = r0 + kn;
        const c = r1 + k;
        const d = r1 + kn;
        if (flip) {
          idxArr.push(a, c, b, b, c, d);
        } else {
          idxArr.push(a, b, c, b, d, c);
        }
      }
    }
  }

  // Opcjonalne płaskie zaślepki (osobne wierzchołki = ostra krawędź między bokiem a czołem)
  const addCap = (ring: readonly V3[], invert: boolean): void => {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let j = 0; j < numC; j++) {
      cx += ring[j][0];
      cy += ring[j][1];
      cz += ring[j][2];
    }
    cx /= numC;
    cy /= numC;
    cz /= numC;
    const centerIdx = posArr.length / 3;
    posArr.push(cx, cy, cz);
    const ringBase = posArr.length / 3;
    for (let j = 0; j < numC; j++) {
      posArr.push(ring[j][0], ring[j][1], ring[j][2]);
    }
    for (let j = 0; j < numC; j++) {
      const a = ringBase + j;
      const b = ringBase + ((j + 1) % numC);
      if (invert !== flip) {
        idxArr.push(centerIdx, b, a);
      } else {
        idxArr.push(centerIdx, a, b);
      }
    }
  };

  if (closed && opts.capStart) addCap(rings[0], true);
  if (closed && opts.capEnd) addCap(rings[numR - 1], false);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  g.setIndex(idxArr);
  g.computeVertexNormals();
  return g;
}

/**
 * Zwraca pozycję punktu na symetrycznym przekroju nadwozia w płaszczyźnie XY (na zadanej pozycji Z),
 * z miękkim zaokrągleniem dachu i progów.
 */
export function mirrorRingXY(halfRightToTop: readonly V2[], z: number): V3[] {
  const ring: V3[] = [];
  // prawa strona od dołu do środka dachu (+X)
  for (let i = 0; i < halfRightToTop.length; i++) {
    const [x, y] = halfRightToTop[i];
    ring.push([x, y, z]);
  }
  // lewa strona od góry do dołu (-X), pomijając punkty na osi x=0 by uniknąć duplikatów
  for (let i = halfRightToTop.length - 1; i >= 0; i--) {
    const [x, y] = halfRightToTop[i];
    if (Math.abs(x) < 1e-5) continue;
    ring.push([-x, y, z]);
  }
  return ring;
}

/** Zlicza draw calle i trójkąty dowolnego poddrzewa Three.js (do diagnostyki i raportu). */
export function measureModel(root: THREE.Object3D): { drawCalls: number; triangles: number } {
  let drawCalls = 0;
  let triangles = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !o.visible) return;
    drawCalls++;
    const g = m.geometry;
    if (g.index) triangles += g.index.count / 3;
    else if (g.attributes.position) triangles += g.attributes.position.count / 3;
  });
  return { drawCalls, triangles: Math.round(triangles) };
}
