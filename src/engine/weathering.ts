/**
 * weathering.ts — faktura ścian, dachów i drewna liczona w pikselu, bez tekstur i bez UV.
 *
 * Rodzaj powierzchni siedzi w alfie koloru wierzchołka (`SKIN / 8`), więc jeden materiał
 * obsługuje cały scalony dom: tynk, dachówkę, deski, strzechę, cegłę i beton.
 */

import * as THREE from 'three';

export const enum Skin { Plain, Plaster, Tile, Plank, Thatch, Brick, Concrete, Wood, Rock }

/** Brązy drewna: na nich domyślnie rysuje się słoje. */
export function woodish(hex: number): boolean {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  return r > g && g > b && r < 165 && g / r > 0.64 && g / r < 0.82 && (r - b) / r > 0.34;
}

export function weatherMaterial<T extends THREE.MeshStandardMaterial>(mat: T): T {
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
float skHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float skNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(skHash(i), skHash(i + vec2(1.0, 0.0)), f.x), mix(skHash(i + vec2(0.0, 1.0)), skHash(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
#ifdef USE_COLOR_ALPHA
  {
    int skin = int(floor(vColor.a * 8.0 + 0.5));
    diffuseColor.a = 1.0;
    vec3 sn = inverseTransformDirection(normalize(vNormal), viewMatrix);
    // współrzędna wzdłuż ściany: niezależna od tego, jak obrócony jest dom
    vec2 st = normalize(vec2(sn.z, -sn.x) + vec2(1e-4, 0.0));
    float u = dot(vAtPos.xz, st), h = vAtPos.y;
    float near = 1.0 - smoothstep(35.0, 120.0, length(vAtPos - cameraPosition));
    float k = 1.0;
    bool upright = abs(sn.y) < 0.3;
    if (skin == 1) {
      if (upright) {
        float run = skNoise(vec2(u * 2.6, h * 0.16));
        k = 0.92 + 0.14 * skNoise(vec2(u, h) * 0.45) + (0.08 * (skNoise(vec2(u, h) * 5.0) - 0.5) - 0.13 * smoothstep(0.62, 0.9, run)) * near;
      }
    } else if (skin == 2) {
      float row = h * 3.4, w = fwidth(row);
      float tile = skHash(vec2(floor(row), floor(u * 3.2 + mod(floor(row), 2.0) * 0.5)));
      k = 0.95 + 0.1 * skNoise(vec2(u, h) * 0.6) + (smoothstep(0.0, 0.35, fract(row)) * 0.28 - 0.19 + (tile - 0.5) * 0.24) * (1.0 - smoothstep(0.35, 0.9, w));
    } else if (skin == 3 || skin == 7) {
      float board = u * 5.2, w = fwidth(board);
      float id = floor(board);
      float grain = skNoise(vec2(u * 34.0 + skNoise(vec2(id, h * 1.7)) * 2.0, h * 1.6 + id * 7.0)) - 0.5;
      k = 1.0 + grain * 0.24 * near + 0.1 * (skNoise(vec2(u, h) * 0.8) - 0.5);
      if (skin == 3 && upright) k *= 1.0 + ((skHash(vec2(id, 3.0)) - 0.5) * 0.26 - 0.42 * (1.0 - smoothstep(0.03, 0.03 + max(w, 0.05), fract(board)))) * (1.0 - smoothstep(0.3, 0.8, w));
    } else if (skin == 4) {
      float row = h * 1.5 + skNoise(vec2(u * 1.3, h)) * 0.5;
      k = 0.86 + 0.3 * (skNoise(vec2(u * 15.0, h * 2.2)) - 0.5) * (0.4 + 0.6 * near) + 0.2 * fract(row) + 0.16 * (skNoise(vec2(u, h) * 0.5) - 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.16, 0.06), 0.45 * smoothstep(0.55, 0.85, skNoise(vec2(u, h) * 0.7 + 9.0)));
    } else if (skin == 8) {
      // głaz: ławice, ziarno i spękania; z góry liczone z rzutu, z boku wzdłuż ściany
      float top = smoothstep(0.45, 0.8, abs(sn.y));
      float a1 = mix(skNoise(vec2(u, h) * 0.9), skNoise(vAtPos.xz * 0.9), top), a2 = mix(skNoise(vec2(u * 2.3, h * 6.0)), skNoise(vAtPos.xz * 3.1 + 5.0), top);
      float a3 = mix(skNoise(vec2(u, h) * 15.0), skNoise(vAtPos.xz * 15.0), top);
      float cr = 1.0 - smoothstep(0.0, 0.05, abs(mix(skNoise(vec2(u * 1.5, h * 0.9) + 17.0), skNoise(vAtPos.xz * 1.4 + 17.0), top) - 0.5));
      k = (0.66 + 0.5 * a1) * (0.84 + 0.3 * a2) * (1.0 + (a3 - 0.5) * 0.4 * near) * (1.0 - 0.32 * cr * near);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.70, 0.50), smoothstep(0.55, 0.8, a1) * 0.7);
    } else if (skin == 5) {
      float row = h * 12.5, w = fwidth(row) + fwidth(u * 4.0);
      vec2 b = vec2(u * 4.0 + mod(floor(row), 2.0) * 0.5, row);
      float joint = max(1.0 - smoothstep(0.0, 0.16, fract(b.y)), 1.0 - smoothstep(0.0, 0.06, fract(b.x)));
      float fade = 1.0 - smoothstep(0.35, 0.9, w);
      k = 0.94 + 0.14 * skNoise(vec2(u, h) * 0.5) + (skHash(floor(b)) - 0.5) * 0.3 * fade;
      if (upright) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.39, 0.34), joint * 0.55 * fade);
    } else if (skin == 6) {
      vec2 p = upright ? vec2(u, h) : vAtPos.xz;
      k = 0.88 + 0.2 * skNoise(p * 0.35) + 0.1 * (skNoise(p * 4.0) - 0.5) * near;
      if (upright) k *= 1.0 - 0.18 * smoothstep(0.6, 0.9, skNoise(vec2(u * 1.8, h * 0.1)));
    } else {
      k = 0.95 + 0.1 * skNoise((upright ? vec2(u, h) : vAtPos.xz) * 1.3);
    }
    diffuseColor.rgb *= k;
  }
#endif`);
  };
  mat.customProgramCacheKey = () => key + '|faktura';
  return mat;
}

/** Trawa na styku stref (autostrada, Góra Solna) z województwem; jeden wzór dla obu stron granicy. */
export const meadowGlsl = (mid: string, n: string, p: string): string =>
  `mix(vec3(0.108, 0.138, 0.040) * (0.72 + 0.56 * ${mid}), mix(vec3(0.109, 0.102, 0.019), vec3(0.283, 0.235, 0.054), ${mid} * 0.7) * (0.8 + 0.4 * ${n}), 0.6 * smoothstep(-1640.0, -1480.0, ${p}.y))`;

/**
 * Runo na jednolitym gruncie gór i skarp: plamy trawy, ściółki, igliwia i jaśniejszych kęp
 * w trzech skalach. Skała i droga (kolor bez zieleni) zostają nietknięte.
 */
export function mottleGround<T extends THREE.MeshStandardMaterial>(mat: T, edge = ''): T {
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
float mgHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float mgNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mgHash(i), mgHash(i + vec2(1.0, 0.0)), f.x), mix(mgHash(i + vec2(0.0, 1.0)), mgHash(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  {
    float green = smoothstep(0.02, 0.16, (diffuseColor.g - diffuseColor.b) / max(diffuseColor.g, 0.001));
    float d = length(vAtPos - cameraPosition);
    vec2 p = vAtPos.xz;
    float wide = mgNoise(p * 0.021 + 3.0) * 0.6 + mgNoise(p * 0.067) * 0.4;
    float mid = mgNoise(p * 0.31 + 9.0) * 0.6 + mgNoise(p * 0.83) * 0.4;
    float fine = (mgNoise(p * 3.1) * 0.55 + mgNoise(p * 9.0) * 0.45) - 0.5;
    vec3 c = diffuseColor.rgb;
    c = mix(c, c * vec3(1.42, 1.30, 0.92), smoothstep(0.46, 0.66, wide));
    c = mix(c, c * vec3(1.30, 0.98, 0.72), smoothstep(0.56, 0.74, mid) * 0.65);
    c = mix(c, c * vec3(0.74, 0.82, 0.70), smoothstep(0.44, 0.26, mid) * 0.6);
    c *= 1.0 + fine * 0.62 * (1.0 - smoothstep(18.0, 90.0, d));
    diffuseColor.rgb = mix(diffuseColor.rgb, c * 1.12, green);
    ${edge && `float edge = ${edge}; // metry do granicy strefy
    if (edge < 90.0) {
      // przy granicy strefa zarasta płatami tą samą trawą, którą teren za nią maluje w borderMeadow
      float n = mgNoise(p / 23.0) * 0.6 + mgNoise(p / 6.1) * 0.4;
      diffuseColor.rgb = mix(diffuseColor.rgb, ${meadowGlsl('mid', 'n', 'p')} * (1.0 + fine * 0.5 * (1.0 - smoothstep(18.0, 90.0, d))), 1.0 - smoothstep(-0.12, 0.12, edge / 80.0 - n * 1.05 + 0.1));
    }`}
  }`);
  };
  mat.customProgramCacheKey = () => key + '|runo' + edge;
  return mat;
}

/** Żywopłoty (nasycona zieleń w kolorze wierzchołka): drobne liście i cień między nimi zamiast gładkiego plastiku. */
export function leafySkin<T extends THREE.MeshStandardMaterial>(mat: T): T {
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
float lfRelief = 0.0;
float lfHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** x: jasność liścia, y: bliskość środka */
vec2 lfLeaf(vec2 p) {
  vec2 c = floor(p), f = p - c; float best = 9.0, id = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)); float h = lfHash(c + g), a = h * 6.283;
    vec2 d = g + 0.5 + (vec2(h, lfHash(c + g + 7.0)) - 0.5) * 0.8 - f;
    d = vec2(d.x * cos(a) - d.y * sin(a), (d.x * sin(a) + d.y * cos(a)) * 1.9);
    float l = dot(d, d) + h * 0.12; if (l < best) { best = l; id = h; }
  }
  return vec2(id, 1.0 - smoothstep(0.05, 0.62, best));
}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  {
    float leafy = smoothstep(1.25, 1.55, vColor.g / max(vColor.r, 0.004)) * smoothstep(1.7, 2.4, vColor.g / max(vColor.b, 0.004));
    float d = length(vAtPos - cameraPosition), near = 1.0 - smoothstep(16.0, 48.0, d);
    if (leafy > 0.01 && near > 0.0) {
      vec3 n = abs(inverseTransformDirection(normalize(vNormal), viewMatrix));
      vec2 q = n.y > max(n.x, n.z) ? vAtPos.xz : n.x > n.z ? vAtPos.zy : vAtPos.xy;
      vec2 a = lfLeaf(q * 21.0);
      float k = (0.5 + 0.5 * a.y) * (0.86 + 0.44 * a.x);
      diffuseColor.rgb *= mix(vec3(1.0), k * mix(vec3(0.86, 0.96, 0.9), vec3(1.34, 1.16, 0.72), a.x), leafy * near);
      lfRelief = a.y * 0.02 * leafy * near;
    }
  }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  if (lfRelief > 0.0) normal = atBump(-vViewPosition, normal, lfRelief, faceDirection);');
  };
  mat.customProgramCacheKey = () => key + '|listowie';
  return mat;
}

/** Naturalny głaz: ziarno, żyły, spękania i porost liczone z położenia, bez tekstury (mur z cegieł na kamieniu razi). */
export function boulderSkin<T extends THREE.MeshStandardMaterial>(mat: T): T {
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
float bsHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float bsNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(1.0, 0.0);
  return mix(mix(mix(bsHash(i), bsHash(i + e.xyy), f.x), mix(bsHash(i + e.yxy), bsHash(i + e.xxy), f.x), f.y),
             mix(mix(bsHash(i + e.yyx), bsHash(i + e.xyx), f.x), mix(bsHash(i + e.yxx), bsHash(i + e.xxx), f.x), f.y), f.z);
}
float bsRelief = 0.0;`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  {
    vec3 p = vAtPos;
    float d = length(p - cameraPosition), near = 1.0 - smoothstep(14.0, 60.0, d);
    float broad = bsNoise(p * 0.9 + 4.0), mid = bsNoise(p * 3.4), fine = mix(0.5, bsNoise(p * 17.0) * 0.6 + bsNoise(p * 41.0) * 0.4, near);
    float bed = bsNoise(vec3(p.x * 0.7, (p.y + p.x * 0.3 + p.z * 0.17) * 6.0, p.z * 0.7));
    float crack = 1.0 - smoothstep(0.0, 0.035, abs(bsNoise(p * vec3(1.7, 1.1, 1.7) + 19.0) - 0.5));
    diffuseColor.rgb *= (0.62 + 0.5 * broad) * (0.74 + 0.5 * mid) * (0.7 + 0.6 * fine) * (0.86 + 0.28 * bed) * mix(vec3(0.92, 0.97, 1.05), vec3(1.10, 1.0, 0.86), broad);
    diffuseColor.rgb *= 1.0 - 0.55 * crack * near;
    // porosty: jasne, okrągłe łatki
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.43, 0.30) * (0.7 + 0.6 * fine), smoothstep(0.66, 0.76, bsNoise(p * 2.3 + 41.0)) * 0.6);
    bsRelief = (mid * 0.05 + bed * 0.03 + fine * 0.022 - crack * 0.05) * near;
  }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = atBump(-vViewPosition, normal, bsRelief, faceDirection);');
  };
  mat.customProgramCacheKey = () => key + '|glaz';
  return mat;
}
