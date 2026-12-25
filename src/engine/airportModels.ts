/** Bryły lotniska: pomocnicze geometrie, samoloty „Aero-Sól” i awionetka PZL-104. Nos zawsze w +z, koła na y = 0. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyAtmosphere, roundLights } from './Shaders';

const color = new THREE.Color();

/** Nieindeksowana kopia z kolorem wierzchołków (i bez UV), gotowa do scalenia. */
export function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  color.set(hex);
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([color.r, color.g, color.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);

export const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, hex: number, seg = 16): THREE.BufferGeometry =>
  paint(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y, z), hex);

/** Walec leżący wzdłuż osi X (koła) lub Z. */
export const axle = (r: number, len: number, x: number, y: number, z: number, hex: number, along: 'x' | 'z' = 'x', seg = 16): THREE.BufferGeometry => {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  if (along === 'x') g.rotateZ(Math.PI / 2);
  else g.rotateX(Math.PI / 2);
  return paint(g.translate(x, y, z), hex);
};

/** Belka między dwoma punktami. */
export function strut(a: number[], b: number[], r: number, hex: number): THREE.BufferGeometry {
  const va = new THREE.Vector3(...(a as [number, number, number]));
  const vb = new THREE.Vector3(...(b as [number, number, number]));
  const d = vb.clone().sub(va);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((va.x + vb.x) / 2, (va.y + vb.y) / 2, (va.z + vb.z) / 2);
  return paint(g, hex);
}

const bevel = (t: number): THREE.ExtrudeGeometryOptions => ({ bevelEnabled: true, bevelThickness: t, bevelSize: t, bevelOffset: -t, bevelSegments: 2, curveSegments: 8 });

/** Profil boczny [z, y] wyciągnięty na szerokość `w` (zaokrąglone krawędzie). */
export function sideProfile(pts: number[][], w: number, hex: number, t = 0.08, x = 0): THREE.BufferGeometry {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, w - 2 * t), ...bevel(t) });
  g.translate(0, 0, -(w - 2 * t) / 2).rotateY(-Math.PI / 2).translate(x, 0, 0);
  return paint(g, hex);
}

/** Obrys z góry [x, z] o grubości `h`, dolna powierzchnia na `y`. */
export function planform(pts: number[][], h: number, y: number, hex: number, t = 0.05): THREE.BufferGeometry {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, h - 2 * t), ...bevel(t) });
  g.rotateX(Math.PI / 2).translate(0, y + h - t, 0);
  return paint(g, hex);
}

export function solidMat(rough = 0.72, metal = 0.08): THREE.MeshStandardMaterial {
  return applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }));
}

export function textTexture(text: string, w: number, h: number, fg: string, bg: string | null, font = '700 {s}px "IBM Plex Sans Condensed", "Arial Narrow", sans-serif', glow = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  }
  let size = Math.floor(h * 0.74);
  g.font = font.replace('{s}', String(size));
  const measured = g.measureText(text).width;
  if (measured > w * 0.92) size = Math.floor((size * w * 0.92) / measured);
  g.font = font.replace('{s}', String(size));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (glow) {
    g.shadowColor = fg;
    g.shadowBlur = h * 0.18;
  }
  g.fillStyle = fg;
  g.fillText(text, w / 2, h * 0.53);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function lightPoints(positions: number[], hex: number, size: number): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeBoundingSphere();
  return new THREE.Points(g, roundLights(new THREE.PointsMaterial({ color: hex, size, sizeAttenuation: false, transparent: true, depthWrite: false, toneMapped: false })));
}

// ─────────────────────────────────────────────────────────────────────────────
//  Śmigła
// ─────────────────────────────────────────────────────────────────────────────

export interface Prop {
  root: THREE.Group;
  blades: THREE.Mesh;
  disc: THREE.Mesh;
}

export function makeProp(r: number, blades: number, mat: THREE.Material): Prop {
  const parts: THREE.BufferGeometry[] = [paint(new THREE.ConeGeometry(r * 0.14, r * 0.32, 16).rotateX(Math.PI / 2).translate(0, 0, r * 0.12), 0xb8302a)];
  for (let i = 0; i < blades; i++) {
    const blade = merge([
      paint(new THREE.SphereGeometry(1, 10, 6).scale(r * 0.085, r * 0.43, r * 0.016).translate(0, r * 0.5, 0), 0x2a2a2c),
      box(r * 0.1, r * 0.1, r * 0.035, 0, r * 0.9, 0, 0xd8b23a),
    ]);
    blade.rotateZ((i / blades) * Math.PI * 2);
    parts.push(blade);
  }
  const root = new THREE.Group();
  const bladeMesh = new THREE.Mesh(merge(parts), mat);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r * 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xb8b4a8, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  disc.visible = false;
  root.add(bladeMesh, disc);
  return { root, blades: bladeMesh, disc };
}

export function spinProp(p: Prop, rpm: number, dt: number): void {
  p.blades.rotation.z = (p.blades.rotation.z + rpm * dt) % (Math.PI * 2);
  p.disc.visible = rpm > 14;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Samoloty pasażerskie
// ─────────────────────────────────────────────────────────────────────────────

export type AirlinerType = 'tu134' | 'il18' | 'an24';

export interface Airliner {
  root: THREE.Group;
  gear: THREE.Group;
  props: Prop[];
  nav: THREE.Points[];
  beacon: THREE.Points;
  door: { x: number; y: number; z: number };
  /** połówki kadłuba do kolizji na ziemi */
  halfW: number;
  halfL: number;
}

export function makeAirliner(type: AirlinerType, mat: THREE.Material): Airliner {
  const R = type === 'an24' ? 1.45 : 1.6;
  const L = type === 'il18' ? 34 : type === 'tu134' ? 33 : 24;
  const cy = type === 'an24' ? 2.6 : type === 'tu134' ? 3.1 : 3.5;
  const white = 0xe8e6de;
  const grey = 0x9aa0a3;
  const blue = 0x2c4a7c;
  const red = 0xa83a2c;
  const parts: THREE.BufferGeometry[] = [];

  // kadłub: toczony profil (ogon → nos), pasy malowane po trójkątach
  const profile: Array<[number, number]> = [[0.04, -0.5], [0.3, -0.44], [0.66, -0.33], [0.95, -0.2], [1, -0.08], [1, 0.3], [0.96, 0.37], [0.82, 0.43], [0.55, 0.475], [0.28, 0.494], [0.02, 0.5]];
  const hull = paint(new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r * R, z * L)), 40).rotateX(Math.PI / 2), white);
  {
    const pos = hull.getAttribute('position');
    const col = hull.getAttribute('color');
    for (let i = 0; i < pos.count; i += 3) {
      // wysokość względem promienia w danym miejscu — pas nie „schodkuje” na zwężeniach
      let x = 0;
      let y = 0;
      for (let k = 0; k < 3; k++) {
        x += pos.getX(i + k);
        y += pos.getY(i + k);
      }
      // cała kolumna toczenia dostaje jeden kolor — inaczej krawędź pasa wychodzi w ząbki
      const step = (Math.PI * 2) / 40;
      const side = -Math.cos((Math.floor(Math.atan2(x, -y) / step) + 0.5) * step);
      const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      // ogon unosi się ku górze
      color.set(side < -0.36 ? grey : side < 0.1 ? blue : white);
      if (z > L * 0.475) color.set(0x33363a);
      for (let k = 0; k < 3; k++) col.setXYZ(i + k, color.r, color.g, color.b);
    }
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      if (z < -L * 0.22) pos.setY(i, pos.getY(i) + ((-L * 0.22 - z) / (L * 0.28)) * R * 0.62);
    }
    hull.computeVertexNormals();
    hull.translate(0, cy, 0);
  }
  parts.push(hull);

  // okna i kabina
  const wy = R * 0.38;
  const wx = Math.sqrt(R * R - wy * wy);
  for (let z = -L * 0.2; z < L * 0.3; z += 1.15) {
    for (const s of [-1, 1]) parts.push(paint(new THREE.SphereGeometry(1, 10, 8).scale(0.05, 0.24, 0.2).translate(s * (wx + 0.005), cy + wy, z), 0x26303a));
  }
  for (const s of [-1, 1]) {
    parts.push(box(0.5, 0.4, 0.75, s * R * 0.52, cy + R * 0.5, L * 0.42, 0x18222c));
    // drzwi
    parts.push(box(0.04, 1.7, 0.9, s * (R - 0.005), cy + 0.12, L * 0.335, 0xc9c6bc));
  }
  parts.push(box(0.62, 0.4, 0.55, 0, cy + R * 0.6, L * 0.425, 0x18222c));

  // skrzydła
  const span = type === 'il18' ? 17 : type === 'tu134' ? 14 : 14;
  const wingY = type === 'an24' ? cy + R * 0.72 : cy - R * 0.62;
  const sweep = type === 'tu134' ? 8.5 : type === 'il18' ? 1.6 : 0.8;
  const root = type === 'tu134' ? 6.6 : 4.4;
  const wz = type === 'tu134' ? 0.5 : 2;
  for (const s of [-1, 1]) {
    const pts = [[s * 0.6, wz + root / 2], [s * span, wz + root / 2 - sweep - 0.6], [s * span, wz + root / 2 - sweep - 2], [s * 0.6, wz - root / 2]];
    parts.push(planform(s > 0 ? pts : pts.reverse(), 0.3, wingY, 0xc6c8c6, 0.1));
  }

  // ogon
  const tailZ = -L * 0.42;
  const fin = type === 'an24' ? 4.4 : 5;
  const tailBase = cy + R * 0.7;
  parts.push(sideProfile([[tailZ + 4.2, tailBase], [tailZ + 0.2, tailBase + fin], [tailZ - 2.2, tailBase + fin], [tailZ - 1.6, tailBase]], 0.34, red, 0.12));
  parts.push(sideProfile([[tailZ + 1.3, tailBase + fin * 0.55], [tailZ - 0.3, tailBase + fin * 0.74], [tailZ - 1.8, tailBase + fin * 0.74], [tailZ - 1.6, tailBase + fin * 0.55]], 0.38, white, 0.05));
  const stabY = type === 'tu134' ? tailBase + fin - 0.15 : cy + R * 0.55;
  for (const s of [-1, 1]) {
    const pts = [[s * 0.1, tailZ + 1.2], [s * 6, tailZ - 1.7], [s * 6, tailZ - 2.8], [s * 0.1, tailZ - 1.7]];
    parts.push(planform(s > 0 ? pts : pts.reverse(), 0.2, stabY, 0xc6c8c6, 0.07));
  }

  // silniki
  const props: Prop[] = [];
  const nacelle = (x: number, y: number, z: number, r: number, len: number): void => {
    const pr: Array<[number, number]> = [[0.55, -0.5], [0.8, -0.4], [1, -0.1], [1, 0.4], [0.86, 0.5]];
    parts.push(paint(new THREE.LatheGeometry(pr.map(([a, b]) => new THREE.Vector2(a * r, b * len)), 24).rotateX(Math.PI / 2).translate(x, y, z), 0xd5d4ce));
    parts.push(paint(new THREE.CircleGeometry(r * 0.86, 24).translate(x, y, z + len * 0.495), 0x202226));
    parts.push(paint(new THREE.CircleGeometry(r * 0.55, 20).rotateY(Math.PI).translate(x, y, z - len * 0.5), 0x2c2a28));
  };
  const gearZ = wz - 0.8;
  if (type === 'tu134') {
    for (const s of [-1, 1]) {
      nacelle(s * (R + 0.85), cy + 0.45, -L * 0.26, 0.82, 5.4);
      parts.push(box(1, 0.25, 2.2, s * (R + 0.1), cy + 0.45, -L * 0.26, 0xc6c8c6));
    }
  } else {
    const xs = type === 'il18' ? [4.6, 9.2] : [4.4];
    for (const x of xs) {
      for (const s of [-1, 1]) {
        const ey = type === 'an24' ? wingY - 0.15 : wingY + 0.25;
        nacelle(s * x, ey, wz + 1.2, 0.68, 4.4);
        const p = makeProp(type === 'an24' ? 1.85 : 1.75, 4, mat);
        p.root.position.set(s * x, ey, wz + 3.6);
        props.push(p);
      }
    }
  }

  const group = new THREE.Group();
  const body = new THREE.Mesh(merge(parts), mat);
  body.castShadow = true;
  group.add(body);
  for (const p of props) group.add(p.root);

  // napisy
  const logo = new THREE.MeshBasicMaterial({ map: textTexture('AERO-SÓL', 512, 80, '#23385e', null), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const reg = new THREE.MeshBasicMaterial({ map: textTexture(type === 'tu134' ? 'SP-LHA' : type === 'il18' ? 'SP-LSB' : 'SP-LTC', 256, 64, '#f2efe6', null), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const phi = 0.86;
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.95), logo);
    m.position.set(s * Math.cos(phi) * (R + 0.04), cy + Math.sin(phi) * (R + 0.04), L * 0.12);
    m.rotation.order = 'YXZ';
    m.rotation.set(-phi, (s * Math.PI) / 2, 0);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), reg);
    n.position.set(s * 0.2, tailBase + 1.1, tailZ + 0.4);
    n.rotation.y = (s * Math.PI) / 2;
    group.add(m, n);
  }

  // podwozie
  const gear = new THREE.Group();
  const gp: THREE.BufferGeometry[] = [];
  const wheel = (x: number, z: number, r: number): void => {
    gp.push(axle(r, 0.34, x, r, z, 0x1d1d1f), axle(r * 0.45, 0.37, x, r, z, 0x9a9c9e));
  };
  const mainX = type === 'il18' ? 4.6 : type === 'an24' ? 4.4 : 3.6;
  const top = type === 'an24' ? wingY - 0.6 : wingY + 0.2;
  for (const s of [-1, 1]) {
    gp.push(strut([s * mainX, 0.6, gearZ], [s * mainX, top, gearZ], 0.14, 0x8c8f92), axle(0.07, 1, s * mainX, 0.55, gearZ, 0x55585a));
    wheel(s * mainX - 0.36, gearZ, 0.55);
    wheel(s * mainX + 0.36, gearZ, 0.55);
  }
  const noseZ = L * 0.33;
  gp.push(strut([0, 0.45, noseZ], [0, cy - R * 0.8, noseZ], 0.1, 0x8c8f92), axle(0.05, 0.6, 0, 0.4, noseZ, 0x55585a));
  wheel(-0.25, noseZ, 0.4);
  wheel(0.25, noseZ, 0.4);
  gear.add(new THREE.Mesh(merge(gp), mat));
  group.add(gear);

  const tipY = wingY + 0.2;
  const tipZ = wz + root / 2 - sweep - 1.2;
  const nav = [lightPoints([span + 0.1, tipY, tipZ], 0xff2a20, 5), lightPoints([-span - 0.1, tipY, tipZ], 0x28ff5a, 5), lightPoints([0, tailBase - 0.4, -L * 0.5, 0, wingY, noseZ], 0xfff4d8, 4)];
  const beacon = lightPoints([0, tailBase + fin + 0.3, tailZ - 1, 0, cy - R - 0.1, 0], 0xff3020, 7);
  group.add(...nav, beacon);
  group.rotation.order = 'YXZ';
  return { root: group, gear, props, nav, beacon, door: { x: R, y: cy - 0.7, z: L * 0.335 }, halfW: R + 0.4, halfL: L / 2 };
}

// ─────────────────────────────────────────────────────────────────────────────
//  PZL-104 Wilga
// ─────────────────────────────────────────────────────────────────────────────

export interface Wilga {
  root: THREE.Group;
  /** kadłub z kabiną — chowany w widoku pilota */
  shell: THREE.Mesh;
  cockpit: THREE.Group;
  prop: Prop;
  nav: THREE.Points[];
}

export function makeWilga(mat: THREE.Material): Wilga {
  const cream = 0xe6dcc0;
  const red = 0xa63a2a;
  const dark = 0x2b2d30;
  const glass = 0x2b4350;
  const shell: THREE.BufferGeometry[] = [];
  const rest: THREE.BufferGeometry[] = [];

  // kadłub: kabina i cienka belka ogonowa
  shell.push(sideProfile([[1.75, 0.95], [1.85, 1.55], [1.25, 1.72], [0.75, 2.34], [-0.75, 2.36], [-1.5, 1.95], [-4.5, 1.72], [-4.55, 1.42], [-1.5, 1.02], [-0.6, 0.86]], 1.24, cream, 0.2));
  shell.push(sideProfile([[1.72, 1.02], [1.8, 1.3], [-1.4, 1.34], [-4.5, 1.56], [-4.5, 1.46], [-1.4, 1.1]], 1.27, red, 0.04));
  // oszklenie
  shell.push(sideProfile([[1.18, 1.72], [0.73, 2.24], [0.14, 2.24], [0.14, 1.66]], 1.27, glass, 0.03));
  shell.push(sideProfile([[0.02, 1.66], [0.02, 2.24], [-0.72, 2.26], [-1.25, 1.96], [-1.15, 1.66]], 1.27, glass, 0.03));
  shell.push(paint(new THREE.BoxGeometry(1.02, 0.05, 0.76).rotateX(0.89).translate(0, 2.035, 1.02), glass));

  // silnik: gwiazdowy w okrągłej osłonie
  shell.push(paint(new THREE.LatheGeometry([[0.5, -0.45], [0.6, -0.2], [0.62, 0.25], [0.52, 0.45], [0.4, 0.44]].map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateX(Math.PI / 2).translate(0, 1.34, 2.15), red));
  shell.push(paint(new THREE.CircleGeometry(0.42, 28).translate(0, 1.34, 2.55), 0x1c1c1e));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    shell.push(strut([0, 1.34, 2.57], [Math.sin(a) * 0.37, 1.34 + Math.cos(a) * 0.37, 2.57], 0.055, 0x6a6d70));
  }

  // górne skrzydło z czerwonymi końcówkami i zastrzały
  const wing = (x0: number, x1: number, hex: number): THREE.BufferGeometry => planform([[x0, 0.9], [x1, 0.9], [x1, -0.55], [x0, -0.55]], 0.17, 2.34, hex, 0.07);
  rest.push(wing(-4.7, 4.7, cream), wing(4.62, 5.5, red), wing(-5.5, -4.62, red));
  for (const s of [-1, 1]) {
    rest.push(strut([s * 0.6, 1.05, 0.25], [s * 2.6, 2.38, 0.25], 0.055, dark));
    // wysokie, wysunięte nogi podwozia
    rest.push(strut([s * 0.55, 1.15, 0.5], [s * 1.15, 0.95, 0.85], 0.075, cream), strut([s * 1.15, 0.95, 0.85], [s * 1.4, 0.34, 1], 0.065, dark));
    rest.push(axle(0.34, 0.24, s * 1.45, 0.34, 1, 0x1c1c1e), axle(0.15, 0.27, s * 1.45, 0.34, 1, 0xb8b4a6));
    const tp = [[s * 0.1, -3.55], [s * 1.95, -3.95], [s * 1.95, -4.55], [s * 0.1, -4.6]];
    rest.push(planform(s > 0 ? tp : tp.reverse(), 0.09, 1.66, cream, 0.035));
  }
  rest.push(sideProfile([[-3.2, 1.7], [-4.2, 3.2], [-4.85, 3.2], [-4.6, 1.5]], 0.13, red, 0.045));
  rest.push(strut([0, 1.45, -4.1], [0, 0.18, -4.45], 0.045, dark), axle(0.17, 0.12, 0, 0.17, -4.45, 0x1c1c1e));

  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const shellMesh = new THREE.Mesh(merge(shell), mat);
  const restMesh = new THREE.Mesh(merge(rest), mat);
  shellMesh.castShadow = restMesh.castShadow = true;
  const prop = makeProp(1.15, 2, mat);
  prop.root.position.set(0, 1.34, 2.72);

  const reg = new THREE.MeshBasicMaterial({ map: textTexture('SP-WSL', 256, 72, '#2b2d30', null), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.34), reg);
    m.position.set(s * 0.64, 1.66, -2.05);
    m.rotation.y = (s * Math.PI) / 2;
    root.add(m);
  }

  // wnętrze do widoku z kabiny: maska silnika, deska rozdzielcza i cienkie słupki
  const cp: THREE.BufferGeometry[] = [
    sideProfile([[1.25, 1.45], [2.55, 1.45], [2.55, 1.6], [2.2, 1.72], [1.25, 1.8]], 0.78, red, 0.14),
    box(1.16, 0.3, 0.12, 0, 1.66, 1.22, 0x2a2c30),
    box(1.2, 0.035, 0.2, 0, 1.825, 1.2, 0x17181a),
  ];
  for (let i = 0; i < 5; i++) {
    const x = -0.36 + i * 0.18;
    cp.push(axle(0.068, 0.02, x, 1.72, 1.16, 0xd9d4c2, 'z'), axle(0.056, 0.024, x, 1.72, 1.155, 0x101114, 'z'), box(0.006, 0.044, 0.004, x, 1.737, 1.14, 0xf0ead8));
  }
  for (const s of [-1, 1]) cp.push(strut([s * 0.6, 1.8, 1.22], [s * 0.58, 2.36, 0.9], 0.018, dark));
  const cockpit = new THREE.Group();
  cockpit.add(new THREE.Mesh(merge(cp), mat));
  cockpit.visible = false;

  const nav = [lightPoints([5.55, 2.42, 0.2], 0xff2a20, 4), lightPoints([-5.55, 2.42, 0.2], 0x28ff5a, 4), lightPoints([0, 3.25, -4.6], 0xff3020, 4)];
  root.add(shellMesh, restMesh, prop.root, cockpit, ...nav);
  return { root, shell: shellMesh, cockpit, prop, nav };
}
