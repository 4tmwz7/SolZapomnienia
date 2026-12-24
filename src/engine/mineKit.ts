/**
 * mineKit.ts — wspólny warsztat kopalni: tekstury i materiały soli, tablice, scalanie brył
 * oraz światło reflektorów w wielkich grotach.
 *
 * Reflektory grot nie są światłami three.js (ich liczba w scenie musi być stała). Materiały kopalni
 * liczą je same z tablicy `flood`: osiem lamp najbliższej groty, bez cieni w locie. Cienie skał są
 * policzone z góry i siedzą w wierzchołkach dna i ścian (`aVisA`, `aVisB`).
 */

import * as THREE from 'three';

export type Rng = () => number;

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function smooth(a: number, b: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function mat4(x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(sx, sy, sz),
  );
}

export type Span = [number, number];

export function subtract(spans: Span[], a: number, b: number): Span[] {
  const out: Span[] = [];
  for (const [p, q] of spans) {
    if (b <= p || a >= q) {
      out.push([p, q]);
      continue;
    }
    if (a > p) out.push([p, a]);
    if (b < q) out.push([b, q]);
  }
  return out.filter(([p, q]) => q - p > 1e-4);
}

/** Skleja geometrie (pozycja, normalna, uv) w jedną. */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const g of parts) {
    nv += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  const idx = new Uint32Array(ni);
  let v = 0;
  let i = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array as Float32Array, v * 3);
    nor.set(g.attributes.normal.array as Float32Array, v * 3);
    uv.set(g.attributes.uv.array as Float32Array, v * 2);
    const n = g.attributes.position.count;
    if (g.index) for (let k = 0; k < g.index.count; k++) idx[i++] = v + g.index.getX(k);
    else for (let k = 0; k < n; k++) idx[i++] = v + k;
    v += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}


// ─────────────────────────────────────────────────────────────────────────────
//  Tekstury
// ─────────────────────────────────────────────────────────────────────────────

export function canvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('MineBuilder: brak kontekstu 2D');
  draw(ctx);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export const TEX = 512;

/** Kafelkowalny szum wartości 0..1; `cx`, `cy` to liczba oczek kratki na kafel. */
export function field(rnd: Rng, cx: number, cy: number): (x: number, y: number) => number {
  const g = new Float32Array(cx * cy);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  return (x, y) => {
    const fx = (x / TEX) * cx;
    const fy = (y / TEX) * cy;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const u = smooth(0, 1, fx - ix);
    const v = smooth(0, 1, fy - iy);
    const at = (a: number, b: number): number => g[(((b % cy) + cy) % cy) * cx + (((a % cx) + cx) % cx)];
    const top = at(ix, iy) * (1 - u) + at(ix + 1, iy) * u;
    const bot = at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u;
    return top * (1 - v) + bot * v;
  };
}

export type Rgb = [number, number, number];

export function surface(paint: (x: number, y: number) => Rgb): THREE.CanvasTexture {
  const tex = canvas(TEX, TEX, (ctx) => {
    const img = ctx.createImageData(TEX, TEX);
    for (let y = 0; y < TEX; y++) {
      for (let x = 0; x < TEX; x++) {
        const c = paint(x, y);
        const i = (y * TEX + x) * 4;
        img.data[i] = c[0];
        img.data[i + 1] = c[1];
        img.data[i + 2] = c[2];
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function scaleRgb(a: Rgb, k: number): Rgb {
  return [a[0] * k, a[1] * k, a[2] * k];
}

/** Ściana solna: szare i rdzawe warstwy, białe żyły halitu, ciemne szczeliny. */
export function rockTexture(rnd: Rng): THREE.CanvasTexture {
  const big = field(rnd, 4, 4);
  const mid = field(rnd, 14, 18);
  const fine = field(rnd, 170, 170);
  const vein = field(rnd, 7, 11);
  return surface((x, y) => {
    const b = big(x, y);
    const m = mid(x, y);
    const f = fine(x, y);
    const layer = Math.sin(((y / TEX) * 4 + b * 0.9) * Math.PI * 2) * 0.5 + 0.5;
    let c = mix([160, 157, 150], [218, 212, 199], layer * 0.55 + m * 0.45);
    c = mix(c, [168, 128, 98], smooth(0.62, 0.9, b) * 0.45);
    const v = 1 - Math.min(1, Math.abs(vein(x, y) - 0.5) * 11);
    c = mix(c, [244, 241, 232], v * v * 0.6);
    c = mix(c, [96, 88, 78], (1 - Math.min(1, Math.abs(m - 0.42) * 30)) * 0.26);
    return scaleRgb(c, 0.82 + f * 0.24);
  });
}

export function speckTexture(rnd: Rng, a: Rgb, b: Rgb, cells: number, grit: number): THREE.CanvasTexture {
  const big = field(rnd, cells, cells);
  const mid = field(rnd, cells * 5, cells * 5);
  const fine = field(rnd, 240, 240);
  return surface((x, y) => scaleRgb(mix(a, b, big(x, y) * 0.6 + mid(x, y) * 0.4), 1 - grit / 2 + fine(x, y) * grit));
}

/** Drewno: słoje biegną wzdłuż V albo (`flat`) wzdłuż U. */
export function woodTexture(rnd: Rng, flat: boolean): THREE.CanvasTexture {
  const board = field(rnd, 8, 1);
  const grain = field(rnd, 70, 3);
  const wave = field(rnd, 18, 5);
  return surface((px, py) => {
    const [x, y] = flat ? [py, px] : [px, py];
    const c = mix([84, 62, 42], [150, 118, 80], board(x, y) * 0.35 + grain(x, y) * 0.4 + wave(x, y) * 0.25);
    return scaleRgb(c, x % 64 < 2 ? 0.45 : 1);
  });
}

export function tileTexture(): THREE.CanvasTexture {
  const rnd = makeRng(88);
  const dirt = field(rnd, 5, 5);
  return surface((x, y) => {
    const g = x % 64 < 3 || y % 64 < 3;
    return scaleRgb(g ? [120, 116, 104] : [214, 213, 200], 0.78 + dirt(x, y) * 0.24);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Materiały
// ─────────────────────────────────────────────────────────────────────────────

/** Najwyżej tyle reflektorów oświetla jedną grotę. */
export const FLOODS = 8;

/** Reflektory najbliższej groty: wspólne dla wszystkich materiałów kopalni. */
export const flood = {
  uFloodPos: { value: Array.from({ length: FLOODS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uFloodCol: { value: Array.from({ length: FLOODS }, () => new THREE.Vector3()) },
  uFloodMin: { value: new THREE.Vector3(1, 1, 1) },
  uFloodMax: { value: new THREE.Vector3(-1, -1, -1) },
  uFloodSky: { value: new THREE.Vector3() },
  uFloodGround: { value: new THREE.Vector3() },
};

/**
 * Dokłada do materiału światło reflektorów groty. `baked` = bryła ma policzone cienie skał w wierzchołkach.
 * `cut` = prostopadłościany (środek, połówki) wycięte z bryły: wloty chodników w ścianie groty.
 */
export function floodlit<T extends THREE.MeshStandardMaterial>(mat: T, o: { baked?: boolean; cut?: Array<{ c: THREE.Vector3; h: THREE.Vector3 }> } = {}): T {
  const base = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  const cuts = o.cut?.length ?? 0;
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    Object.assign(shader.uniforms, flood);
    if (cuts) shader.uniforms.uCut = { value: o.cut!.flatMap((b) => [b.c, b.h]) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFlood;${o.baked ? '\nattribute vec4 aVisA;\nattribute vec4 aVisB;\nvarying vec4 vVisA;\nvarying vec4 vVisB;' : ''}`)
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
	{
		vec4 fp = vec4( transformed, 1.0 );
		#ifdef USE_INSTANCING
			fp = instanceMatrix * fp;
		#endif
		vFlood = ( modelMatrix * fp ).xyz;
	}
	${o.baked ? 'vVisA = aVisA; vVisB = aVisB;' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec3 vFlood;
uniform vec4 uFloodPos[ ${FLOODS} ];
uniform vec3 uFloodCol[ ${FLOODS} ];
uniform vec3 uFloodMin;
uniform vec3 uFloodMax;
uniform vec3 uFloodSky;
uniform vec3 uFloodGround;
${o.baked ? 'varying vec4 vVisA;\nvarying vec4 vVisB;' : ''}
${cuts ? `uniform vec3 uCut[ ${cuts * 2} ];` : ''}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
	${Array.from({ length: cuts }, (_, i) => `if ( all( lessThan( abs( vFlood - uCut[ ${i * 2} ] ), uCut[ ${i * 2 + 1} ] ) ) ) discard;`).join('\n\t')}`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
	if ( all( greaterThan( vFlood, uFloodMin ) ) && all( lessThan( vFlood, uFloodMax ) ) ) {
		vec3 fn = inverseTransformDirection( normal, viewMatrix );
		vec3 irr = mix( uFloodGround, uFloodSky, fn.y * 0.5 + 0.5 );
		for ( int i = 0; i < ${FLOODS}; i ++ ) {
			vec4 fl = uFloodPos[ i ];
			if ( fl.w <= 0.0 ) break;
			vec3 fd = fl.xyz - vFlood;
			float r2 = dot( fd, fd );
			float nl = max( 0.0, dot( fn, fd ) * inversesqrt( r2 ) * 0.86 + 0.14 );
			${o.baked ? 'nl *= i < 4 ? vVisA[ i ] : vVisB[ i - 4 ];' : ''}
			irr += uFloodCol[ i ] * ( fl.w * nl / ( r2 + 30.0 ) );
		}
		reflectedLight.directDiffuse += irr * diffuseColor.rgb * RECIPROCAL_PI;
	}`);
  };
  mat.customProgramCacheKey = () => `${key()}|flood${o.baked ? 'B' : ''}${cuts}`;
  return mat;
}

/** UV w metrach liczone z pozycji w świecie: ten sam kafel na instancjach o dowolnej skali. */
export function metric(mat: THREE.MeshStandardMaterial, tile: number, bump: number): THREE.MeshStandardMaterial {
  mat.bumpMap = mat.map;
  mat.bumpScale = bump;
  const base = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.mineTile = { value: 1 / tile };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float mineTile;')
      .replace(
        '#include <uv_vertex>',
        /* glsl */ `#include <uv_vertex>
	{
		vec4 mineP = vec4( position, 1.0 );
		vec3 mineN = normal;
		#ifdef USE_INSTANCING
			mineP = instanceMatrix * mineP;
			mineN = mat3( instanceMatrix ) * mineN;
		#endif
		mineP = modelMatrix * mineP;
		mineN = abs( mat3( modelMatrix ) * mineN );
		vec2 mineUv = mineN.y > max( mineN.x, mineN.z ) ? mineP.xz : ( mineN.x > mineN.z ? mineP.zy : mineP.xy );
		mineUv *= mineTile;
		#ifdef USE_MAP
			vMapUv = mineUv;
		#endif
		#ifdef USE_BUMPMAP
			vBumpMapUv = mineUv;
		#endif
	}`,
      );
    // kamera ustawiona dokładnie wzdłuż płaszczyzny: pochodne się zerują i normalna z wypukłości nie istnieje
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n\tif ( ! ( dot( normal, normal ) > 0.5 ) ) normal = nonPerturbedNormal;')
      // z bliska ten sam wzór w drobniejszej skali, z daleka plamy w grubszej: kafel nie rzuca się w oczy
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
	#ifdef USE_MAP
	{
		vec3 mineAvg = max( texture2D( map, vMapUv, 9.0 ).rgb, 0.04 );
		// ta sama skała obrócona i przeskalowana, wymieszana plamami: na stumetrowej ścianie nie widać powtórek
		float minePatch = texture2D( map, vMapUv * 0.091 + 0.27 ).g / mineAvg.g;
		vec3 mineAlt = texture2D( map, mat2( 0.79, 0.61, -0.61, 0.79 ) * vMapUv * 0.67 + 0.43 ).rgb;
		diffuseColor.rgb *= mix( vec3( 1.0 ), mineAlt / max( sampledDiffuseColor.rgb, 0.05 ), smoothstep( 0.93, 1.07, minePatch ) );
		float mineNear = 1.0 - smoothstep( 4.0, 40.0, length( vViewPosition ) );
		diffuseColor.rgb *= mix( vec3( 1.0 ), texture2D( map, vMapUv * 6.13 + 0.37 ).rgb / mineAvg, 0.6 * mineNear );
		diffuseColor.rgb *= mix( vec3( 1.0 ), texture2D( map, vMapUv * 0.173 + 0.61 ).rgb / mineAvg, 0.6 );
	}
	#endif`);
  };
  mat.customProgramCacheKey = () => `${key()}|mine-metric`;
  return mat;
}

export function glow(color: number, opacity = 1): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  m.toneMapped = false;
  return m;
}

export function makeMaterials() {
  const rnd = makeRng(4704);
  const std = (color: number, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
    floodlit(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }));
  const concrete = speckTexture(rnd, [112, 109, 101], [150, 146, 136], 4, 0.3);
  const metalTex = speckTexture(rnd, [150, 150, 150], [230, 230, 230], 5, 0.22);
  const metal = (color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial =>
    metric(std(color, roughness, metalness, { map: metalTex }), 1.6, 0.6);
  const rockMap = rockTexture(rnd);
  const floorMap = speckTexture(rnd, [104, 98, 88], [172, 166, 154], 4, 0.36);
  const big = (map: THREE.Texture, tile: number, bump: number, o: Parameters<typeof floodlit>[1]): THREE.MeshStandardMaterial =>
    metric(floodlit(new THREE.MeshStandardMaterial({ map, roughness: 0.92, flatShading: true, vertexColors: true }), o), tile, bump);
  return {
    bigWall: (cut: Array<{ c: THREE.Vector3; h: THREE.Vector3 }>): THREE.MeshStandardMaterial => big(rockMap, 11, 4, { baked: true, cut }),
    bigRock: big(rockMap, 8.5, 3.4, { baked: true }),
    bigFloor: big(floorMap, 6.5, 2.4, { baked: true }),
    rock: metric(std(0xffffff, 0.86, 0, { map: rockMap, flatShading: true }), 5.5, 3),
    floor: metric(std(0xffffff, 0.95, 0, { map: floorMap }), 3.6, 2.5),
    wood: metric(std(0xffffff, 0.88, 0, { map: woodTexture(rnd, false) }), 1.6, 1.4),
    woodH: metric(std(0xffffff, 0.88, 0, { map: woodTexture(rnd, true) }), 1.6, 1.4),
    concrete: metric(std(0xffffff, 0.95, 0, { map: concrete }), 3, 1.6),
    tile: metric(std(0xffffff, 0.38, 0, { map: tileTexture() }), 1.2, 0.8),
    rail: metal(0x8a6f5c, 0.45, 0.6),
    iron: metal(0x34373b, 0.6, 0.55),
    steel: metal(0x7d878b, 0.5, 0.55),
    rust: metal(0x8d5030, 0.88, 0.2),
    green: metal(0x54705a, 0.6, 0.2),
    blue: metal(0x3f6277, 0.6, 0.2),
    red: metal(0x96301f, 0.6, 0.15),
    yellow: metal(0xd09a24, 0.6, 0.1),
    white: metal(0xdedace, 0.55, 0.05),
    brass: std(0xc09a45, 0.3, 0.85),
    black: std(0x0c0b0a, 0.9),
    paper: std(0xd8caa6, 0.95),
    cloth: std(0x6d6a58, 0.98),
    linen: std(0xc9c4b2, 0.98),
    blood: std(0x2a0a06, 0.7, 0, { polygonOffset: true, polygonOffsetFactor: -2 }),
    crystal: std(0xdfe9e4, 0.16, 0.05, { flatShading: true, emissive: 0x3f5f5a, emissiveIntensity: 0.32 }),
    glass: std(0xa8c4c2, 0.12, 0.1, { transparent: true, opacity: 0.28, depthWrite: false }),
    brine: std(0x2f6f63, 0.06, 0.25, { emissive: 0x0d3a33, emissiveIntensity: 0.55 }),
    void: new THREE.MeshBasicMaterial({ color: 0x020202 }),
    bulb: glow(0xffd08a),
    bulbCold: glow(0xdff2ff),
    bulbRed: glow(0xff4a30),
    bulbGreen: glow(0x7dffa0),
    ember: glow(0xff7a2c),
    door: glow(0xffd9a0),
  };
}

export type Mats = ReturnType<typeof makeMaterials>;

// ─────────────────────────────────────────────────────────────────────────────
//  Tablice
// ─────────────────────────────────────────────────────────────────────────────

export interface SignStyle {
  bg?: string;
  fg?: string;
  border?: string;
  /** Własne świecenie: tablicę da się przeczytać poza kręgiem lampy. */
  glow?: number;
}

export class Signs {
  private readonly cache = new Map<string, THREE.MeshStandardMaterial>();

  of(lines: string[], aspect: number, style: SignStyle = {}): THREE.MeshStandardMaterial {
    const key = `${lines.join('|')}:${aspect.toFixed(2)}:${style.bg ?? ''}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const w = 512;
    const h = Math.max(48, Math.round(w / aspect));
    const tex = canvas(w, h, (ctx) => {
      ctx.fillStyle = style.bg ?? '#1d2b26';
      ctx.fillRect(0, 0, w, h);
      const r = makeRng(key.length * 31 + h);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(${r() > 0.5 ? '255,245,220' : '0,0,0'},${0.02 + r() * 0.05})`;
        ctx.fillRect(r() * w, r() * h, 3 + r() * 40, 1 + r() * 4);
      }
      ctx.strokeStyle = style.border ?? '#b8903d';
      ctx.lineWidth = 6;
      ctx.strokeRect(7, 7, w - 14, h - 14);
      ctx.fillStyle = style.fg ?? '#f2dfae';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const row = (h - 26) / lines.length;
      lines.forEach((line, i) => {
        let size = row * (i === 0 ? 0.72 : 0.58);
        const font = (): string => `700 ${size}px "Arial Narrow", Arial, sans-serif`;
        ctx.font = font();
        const wide = ctx.measureText(line).width;
        if (wide > w - 44) {
          size *= (w - 44) / wide;
          ctx.font = font();
        }
        ctx.fillText(line, w / 2, 13 + row * (i + 0.54));
      });
    });
    return this.lit(key, tex, style.glow ?? 0.4);
  }

  lit(key: string, tex: THREE.Texture, power: number): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: power });
    this.cache.set(key, m);
    return m;
  }
}

/** Słup halitu: sześciokątny graniastosłup z zaostrzonym czubem, podstawa w y = 0, wysokość 1. */
export function crystalGeometry(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(0.82, 1, 0.74, 6, 1, true).translate(0, 0.37, 0);
  const tip = new THREE.ConeGeometry(0.82, 0.26, 6, 1, true).translate(0, 0.87, 0);
  return merge([body, tip]);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Warsztat brył: scala nieruchome części po materiale
// ─────────────────────────────────────────────────────────────────────────────

export interface Rot {
  rx?: number;
  ry?: number;
  rz?: number;
}

export class Kit {
  readonly group = new THREE.Group();
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  geo(mat: THREE.Material, g: THREE.BufferGeometry, m?: THREE.Matrix4): void {
    if (m) g.applyMatrix4(m);
    const list = this.parts.get(mat);
    if (list) list.push(g);
    else this.parts.set(mat, [g]);
  }

  /** Prostopadłościan stojący na wysokości `y` (spód). */
  box(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, r: Rot = {}): void {
    this.geo(mat, new THREE.BoxGeometry(w, h, d), mat4(x, y + h / 2, z, r.ry, 1, 1, 1, r.rx, r.rz));
  }

  /** Walec o środku w (x, y, z). */
  cyl(mat: THREE.Material, rt: number, rb: number, h: number, x: number, y: number, z: number, r: Rot & { seg?: number; open?: boolean } = {}): void {
    this.geo(mat, new THREE.CylinderGeometry(rt, rb, h, r.seg ?? 14, 1, r.open ?? false), mat4(x, y, z, r.ry, 1, 1, 1, r.rx, r.rz));
  }

  ball(mat: THREE.Material, rad: number, x: number, y: number, z: number, sy = 1): void {
    this.geo(mat, new THREE.SphereGeometry(rad, 12, 9), mat4(x, y, z, 0, 1, sy, 1));
  }

  ring(mat: THREE.Material, rad: number, tube: number, x: number, y: number, z: number, r: Rot = {}): void {
    this.geo(mat, new THREE.TorusGeometry(rad, tube, 8, 24), mat4(x, y, z, r.ry, 1, 1, 1, r.rx, r.rz));
  }

  plane(mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, r: Rot = {}): void {
    this.geo(mat, new THREE.PlaneGeometry(w, h), mat4(x, y, z, r.ry, 1, 1, 1, r.rx, r.rz));
  }

  finish(): THREE.Group {
    for (const [mat, list] of this.parts) {
      const mesh = new THREE.Mesh(merge(list), mat);
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      for (const g of list) g.dispose();
    }
    this.parts.clear();
    return this.group;
  }
}

