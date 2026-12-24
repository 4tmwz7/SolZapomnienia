/**
 * paving.ts — nawierzchnie liczone w pikselu: asfalt, płyty z krawężnikiem, kostka, żwir i deptak.
 *
 * Siatka niesie tylko kolor i `aLane` (droga wzdłuż, odległość w bok, połowa jezdni, rodzaj z `SURF`),
 * więc plac czy ulica to kilka trójkątów, a fugi, łaty i studzienki dorysowuje shader.
 */

import * as THREE from 'three';

/** Nawierzchnie rozróżniane w shaderze. */
export const SURF = { PLAIN: 0, ASPHALT: 1, SLABS: 2, COBBLE: 3, GRAVEL: 4, CHEQUER: 5, ROAD: 6, TRACK: 7, PAINT: 8 } as const;

const FRAG = /* glsl */ `
varying vec2 vLaneXZ;
float lnHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float lnNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lnHash(i), lnHash(i + vec2(1, 0)), f.x), mix(lnHash(i + vec2(0, 1)), lnHash(i + vec2(1, 1)), f.x), f.y);
}
/* fuga o szerokości w; gaśnie z odległością, żeby nie migotać */
float lnJoint(vec2 p, vec2 s, float w, float px) {
  vec2 d = min(fract(p / s), 1.0 - fract(p / s)) * s;
  return (1.0 - smoothstep(w, w + px, min(d.x, d.y))) * (1.0 - smoothstep(s.y * 0.12, s.y * 0.5, px));
}
vec3 lanePaving(vec3 c, vec4 lane, vec2 p) {
  int kind = int(lane.w + 0.5);
  if (kind == 0) return c;
  // pobocze szosy: ta sama taśma, tylko dalej od osi
  if (kind == 6 && abs(lane.y) > lane.z && lane.z < 500.0) kind = 4;
  float px = max(length(fwidth(p)) * 0.7, 1e-4);
  float near = 1.0 - smoothstep(0.05, 0.3, px), side = abs(lane.y);
  float big = lnNoise(p / 13.0), mid = lnNoise(p / 2.7), fine = mix(0.5, lnNoise(p * 9.0) * 0.6 + lnNoise(p * 23.0) * 0.4, near);
  if (kind == 1 || kind == 6) {
    c *= (0.86 + 0.3 * big) * (0.66 + 0.68 * fine) * (0.93 + 0.14 * mid);
    // koleiny wyślizgane przez koła, brud i piach pod krawężnikiem
    float half_ = lane.z, track = abs(abs(side - half_ * 0.5) - 0.78);
    c *= 1.0 + 0.16 * (1.0 - smoothstep(0.1, 0.5, track));
    c = mix(c, vec3(0.16, 0.14, 0.11) * (0.7 + 0.6 * fine), smoothstep(half_ - 0.75, half_ - 0.05, side) * (0.3 + 0.4 * mid));
    // łaty z ciemniejszego asfaltu z zalaną smołą krawędzią
    vec2 cell = floor(vec2(lane.x / 7.0, (lane.y + 40.0) / 2.3)), at = fract(vec2(lane.x / 7.0, (lane.y + 40.0) / 2.3));
    float r = lnHash(cell + 3.0);
    if (r < 0.09) {
      vec2 d = min(at - vec2(0.1 + r * 2.0, 0.08), vec2(0.96 - r * 3.0, 0.92) - at) * vec2(7.0, 2.3);
      float in_ = min(d.x, d.y);
      c = mix(c, vec3(0.032, 0.032, 0.034) * (0.75 + 0.6 * fine), smoothstep(0.0, px + 0.01, in_) * 0.7);
      c *= 1.0 - 0.55 * smoothstep(0.0, 0.02 + px, in_) * (1.0 - smoothstep(0.05, 0.07 + px, in_)) * near;
    }
    // pęknięcia
    // odległość od linii w metrach (wartość szumu przez jego nachylenie), więc rysa wszędzie ma ten sam centymetr
    vec2 w = p + (vec2(lnNoise(p * 1.7), lnNoise(p * 1.7 + 9.0)) - 0.5) * 1.1 + (vec2(lnNoise(p * 6.5), lnNoise(p * 6.5 + 5.0)) - 0.5) * 0.3;
    float v = lnNoise(w * 0.42) - 0.5, slope = max(length(vec2(dFdx(v), dFdy(v))) / px * 0.7, 0.12);
    float wide = 0.006 + 0.012 * lnNoise(p * 2.1 + 3.0);
    float crack = 1.0 - smoothstep(wide, wide + 0.006 + px, abs(v) / slope);
    c *= 1.0 - 0.6 * crack * smoothstep(0.5, 0.66, lnNoise(p / 9.0 + 31.0)) * near;
    c *= 1.0 - 0.4 * smoothstep(0.74, 0.88, lnNoise(p / 1.3 + 57.0)) * smoothstep(0.5, 0.8, big);
    if (kind == 6) {
      // wykruszony brzeg szosy
      c = mix(c, vec3(0.15, 0.13, 0.10) * (0.7 + 0.6 * fine), smoothstep(0.0, 0.12, side - half_ + 0.42 * lnNoise(p / 0.8 + 3.0)) * 0.8 * step(half_, 500.0));
      return c;
    }
    // studzienki
    float well = floor(lane.x / 37.0);
    vec2 o = vec2(lane.x - (well + 0.5) * 37.0, lane.y - (lnHash(vec2(well, 7.0)) - 0.5) * half_);
    float rad = length(o);
    if (rad < 0.5 && lnHash(vec2(well, 2.0)) < 0.6) {
      float lid = 1.0 - smoothstep(0.36, 0.36 + px, rad);
      float rib = mix(0.8, step(0.5, fract(o.x * 9.0)) * step(0.3, fract(o.y * 9.0)), near);
      c = mix(c, vec3(0.075, 0.07, 0.066) * (0.6 + 0.8 * rib), lid);
      c *= 1.0 - 0.6 * smoothstep(0.35, 0.37, rad) * (1.0 - smoothstep(0.41, 0.41 + px, rad));
    }
  } else if (kind == 2) {
    float kerb = side - lane.z;
    vec2 q = vec2(lane.x, side);
    if (kerb < 0.22) {
      c = vec3(0.34, 0.33, 0.31) * (0.8 + 0.3 * mid + 0.2 * (fine - 0.5));
      c *= 1.0 - 0.5 * lnJoint(vec2(lane.x, 0.5), vec2(1.0, 1.0), 0.012, px);
      c *= 1.0 - 0.35 * smoothstep(0.17, 0.19, kerb) * near;
    } else {
      vec2 id = floor(q / 0.5);
      c *= mix(1.0, 0.8 + 0.34 * lnHash(id + floor(lane.y)), 1.0 - smoothstep(0.2, 0.6, px)) * (0.84 + 0.26 * big) * (0.85 + 0.3 * fine);
      float joint = lnJoint(q, vec2(0.5), 0.008, px);
      c = mix(c, mix(vec3(0.09, 0.08, 0.065), vec3(0.07, 0.11, 0.03), smoothstep(0.45, 0.65, mid)), joint * 0.75);
      // pęknięta płyta i plamy
      float broken = step(0.93, lnHash(id * 1.3 + 11.0));
      c *= 1.0 - 0.45 * broken * near * (1.0 - smoothstep(0.02, 0.05, abs(lnNoise(p * 2.6) - 0.5)));
      c *= 1.0 - 0.22 * smoothstep(0.62, 0.8, lnNoise(p / 1.9 + 21.0));
    }
  } else if (kind == 3) {
    vec2 q = vec2(lane.x + mod(floor(lane.y / 0.22), 2.0) * 0.11, lane.y) + (mid - 0.5) * 0.08;
    c *= mix(1.0, 0.66 + 0.6 * lnHash(floor(q / 0.22)), 1.0 - smoothstep(0.08, 0.25, px)) * (0.82 + 0.34 * big) * (0.9 + 0.2 * fine);
    c = mix(c, vec3(0.06, 0.055, 0.045), lnJoint(q, vec2(0.22), 0.012, px) * 0.75);
  } else if (kind == 5) {
    // deptak: pola 2 × 2 m w dwóch odcieniach, co któreś ceglaste, ciemny pas przy brzegu
    vec2 q = vec2(lane.x, lane.y + 400.0), f = floor(q / 2.0), id = floor(q / 0.5);
    float far = 1.0 - smoothstep(0.7, 2.2, px), r = lnHash(f + 5.0);
    c *= 1.0 + (mod(f.x + f.y, 2.0) - 0.5) * 0.16 * far;
    c = mix(c, c * vec3(1.04, 0.74, 0.62), step(r, 0.12) * far * 0.8);
    c *= 1.0 - 0.3 * step(lane.z - 1.0, side);
    c *= mix(1.0, 0.86 + 0.26 * lnHash(id), 1.0 - smoothstep(0.2, 0.6, px)) * (0.86 + 0.24 * big) * (0.86 + 0.28 * fine);
    c = mix(c, vec3(0.10, 0.09, 0.075), max(lnJoint(q, vec2(0.5), 0.007, px) * 0.55, lnJoint(q, vec2(2.0), 0.016, px) * 0.8));
    c *= 1.0 - 0.2 * smoothstep(0.62, 0.8, lnNoise(p / 1.9 + 21.0));
  } else if (kind == 7) {
    // droga polna: dwie ubite koleiny, trawa pośrodku i po brzegach
    // brzeg postrzępiony: kępy i łachy ziemi wchodzą na pobocze, więc nie widać taśmy położonej na trawie
    float rag = lnNoise(p * 0.9 + 5.0) * 0.5 + lnNoise(p * 3.7) * 0.3 + lnNoise(p * 14.0) * 0.2;
    float rim = lane.z - side - (rag - 0.12) * min(1.25, lane.z * 0.5);
    float grit = mix(0.5, lnNoise(p * 31.0) * 0.55 + lnHash(floor(p * 58.0)) * 0.45, near);
    if (rim < (grit - 0.35) * 0.5) discard;
    c = mix(c, vec3(0.105, 0.085, 0.05), (1.0 - smoothstep(0.0, 0.75, rim)) * 0.7);
    float rut = 1.0 - smoothstep(0.22, 0.52, abs(side - 0.86) + (mid - 0.5) * 0.24);
    float grass = smoothstep(0.38, 0.62, fine * 0.5 + mid * 0.6) * (1.0 - rut);
    c *= (0.7 + 0.55 * fine) * (0.86 + 0.26 * big);
    c = mix(c, c * vec3(0.74, 0.70, 0.66), rut * 0.75);
    c = mix(c, vec3(0.085, 0.115, 0.03) * (0.7 + 0.7 * fine), grass * mix(0.75, 0.55, smoothstep(1.2, 1.9, side)));
  } else if (kind == 8) {
    // farba na jezdni: przetarta i popękana
    float worn = smoothstep(0.52, 0.74, lnNoise(p * 3.1) * 0.55 + lnNoise(p / 2.2 + 17.0) * 0.6);
    c = mix(c * (0.86 + 0.2 * fine), vec3(0.055, 0.053, 0.05), worn * 0.72 * near);
  } else {
    c *= (0.72 + 0.5 * fine) * (0.86 + 0.28 * mid);
    c *= 1.0 - 0.25 * smoothstep(0.55, 0.75, big);
  }
  return c;
}
`;

/** Deszcz na nawierzchniach: `wet` 0..1, `sky` to barwa nieba odbita w mokrej jezdni. Ustawia silnik gry. */
export const rainOnRoads = { wet: { value: 0 }, sky: { value: new THREE.Color(0x8a949c) } };

/**
 * Dokłada nawierzchnie do materiału. Bez `lane` siatka musi mieć atrybut `aLane`; z `lane` podajemy
 * wyrażenie GLSL typu vec4 z położenia `vLaneXZ` albo z `vMapUv` (drogi bez dodatkowych danych).
 */
export function patchLanes<T extends THREE.MeshStandardMaterial>(mat: T, lane = ''): T {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.uniforms.uRoadWet = rainOnRoads.wet;
    shader.uniforms.uRoadSky = rainOnRoads.sky;
    shader.vertexShader = (lane ? '' : 'attribute vec4 aLane;\nvarying vec4 vLane;\n') + 'varying vec2 vLaneXZ;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n  ${lane ? '' : 'vLane = aLane;'}\n  vLaneXZ = position.xz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + (lane ? '' : 'varying vec4 vLane;\n') + 'uniform float uRoadWet;\nuniform vec3 uRoadSky;\nfloat roadPool = 0.0;\n' + FRAG)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  {
    vec4 ln = ${lane || 'vLane'};
    diffuseColor.rgb = lanePaving(diffuseColor.rgb, ln, vLaneXZ);
    if (uRoadWet > 0.01) {
      // kałuże zbierają się w koleinach i zagłębieniach, reszta tylko ciemnieje
      float pit = lnNoise(vLaneXZ / 3.4 + 71.0) * 0.62 + lnNoise(vLaneXZ / 0.9 + 13.0) * 0.38;
      roadPool = smoothstep(0.60, 0.68, pit) * uRoadWet;
      diffuseColor.rgb *= 1.0 - uRoadWet * mix(0.36, 0.62, roadPool);
    }
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, mix(0.42, 0.08, roadPool), uRoadWet);')
      .replace('#include <opaque_fragment>', /* glsl */ `if (uRoadWet > 0.01) {
    float graze = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 4.0);
    outgoingLight = mix(outgoingLight, uRoadSky, uRoadWet * mix(0.30, 0.86, roadPool) * graze + roadPool * 0.05);
  }
  #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => key + '|lanes' + lane;
  return mat;
}

/** Prostokąt nawierzchni; `lane` podaje dla punktu (x, z) drogę wzdłuż i odległość od osi. */
export function paved(
  x0: number, z0: number, x1: number, z1: number, y: number, hex: number, kind: number, half: number,
  lane: (x: number, z: number) => readonly [number, number],
): THREE.BufferGeometry {
  const c = new THREE.Color(hex), pos: number[] = [], nor: number[] = [], col: number[] = [], at: number[] = [];
  for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z1], [x1, z0], [x0, z0]]) {
    pos.push(x, y, z);
    nor.push(0, 1, 0);
    col.push(c.r, c.g, c.b);
    at.push(...lane(x, z), half, kind);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLane', new THREE.Float32BufferAttribute(at, 4));
  return g;
}
