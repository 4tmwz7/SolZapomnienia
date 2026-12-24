/**
 * creatureSkin.ts — faktura przeciwników liczona w pikselu z położenia w bryle (nie w świecie),
 * więc nie pływa po ciele, gdy postać się rusza. Bez tekstur; z daleka gaśnie, żeby nie migotać.
 */
import type * as THREE from 'three';

export type SkinKind = 'skala' | 'tkanina' | 'szlam';

const HEAD = /* glsl */ `#include <common>
varying vec3 vCs;
float csRelief = 0.0;
float csHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float csNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(1.0, 0.0);
  return mix(mix(mix(csHash(i), csHash(i + e.xyy), f.x), mix(csHash(i + e.yxy), csHash(i + e.xxy), f.x), f.y),
             mix(mix(csHash(i + e.yyx), csHash(i + e.xyx), f.x), mix(csHash(i + e.yxx), csHash(i + e.xxx), f.x), f.y), f.z);
}
vec3 csBump(vec3 pos, vec3 n, float h, float fd) {
  vec3 sx = dFdx(pos), sy = dFdy(pos), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2), b = abs(det) * n - g;
  float l = dot(b, b);
  return l > 1e-18 ? b * inversesqrt(l) : n;
}`;

const BODY: Record<SkinKind, string> = {
  // spękana skała z solnymi żyłami i nalotem
  skala: /* glsl */ `
    float broad = csNoise(p * 2.1 + 3.0), mid = csNoise(p * 7.0), fine = csNoise(p * 27.0) * 0.6 + csNoise(p * 61.0) * 0.4;
    float bed = csNoise(vec3(p.x * 1.6, (p.y + p.x * 0.35 + p.z * 0.2) * 13.0, p.z * 1.6));
    float crack = 1.0 - smoothstep(0.0, 0.045, abs(csNoise(p * vec3(3.6, 2.4, 3.6) + 19.0) - 0.5));
    float salt = 1.0 - smoothstep(0.0, 0.026, abs(csNoise(p * vec3(2.2, 2.9, 2.2) + 47.0) - 0.52));
    c *= mix(1.0, (0.62 + 0.5 * broad) * (0.76 + 0.48 * mid) * (0.72 + 0.56 * fine) * (0.84 + 0.32 * bed), near) * mix(vec3(0.92, 0.98, 1.05), vec3(1.12, 1.0, 0.86), broad);
    c *= 1.0 - 0.6 * crack * near;
    c = mix(c, vec3(0.50, 0.52, 0.47) * (0.7 + 0.6 * fine), salt * smoothstep(0.38, 0.6, broad) * smoothstep(0.35, 0.62, mid * 0.6 + fine * 0.4) * 0.8 * near);
    csRelief = (mid * 0.022 + bed * 0.016 + fine * 0.010 - crack * 0.026 + salt * 0.008) * near;`,
  // gruby samodział: splot, zacieki spływające w dół, sól wyschnięta na fałdach
  tkanina: /* glsl */ `
    float turn = atan(p.x, p.z), around = turn * max(length(p.xz), 0.12);
    vec2 w = vec2(around, p.y) * 190.0;
    float weave = sin(w.x) * sin(w.y) * (1.0 - smoothstep(1.2, 5.0, d));
    float run = csNoise(vec3(p.x * 9.0, p.y * 1.1, p.z * 9.0)), blot = csNoise(p * 3.4 + 7.0), nap = csNoise(p * 38.0);
    c *= 1.0 + near * (0.13 * weave + 0.34 * (nap - 0.5) + 0.5 * (blot - 0.5));
    c *= 1.0 - 0.42 * near * smoothstep(0.55, 0.8, run);
    c = mix(c, vec3(0.42, 0.45, 0.41), near * smoothstep(0.60, 0.86, csNoise(vec3(p.x * 21.0, p.y * 2.6, p.z * 21.0) + 23.0) * 0.6 + nap * 0.3 + blot * 0.1) * 0.4);
    csRelief = (weave * 0.0016 + nap * 0.006 + run * 0.007) * near;`,
  // śliski muł: guzy, pory, mokre żyłki i ziarna soli
  szlam: /* glsl */ `
    float lump = csNoise(p * 8.0), pore = csNoise(p * 30.0), fine = csNoise(p * 74.0), drip = csNoise(vec3(p.x * 13.0, p.y * 1.8, p.z * 13.0));
    float vein = 1.0 - smoothstep(0.0, 0.05, abs(csNoise(p * vec3(4.4, 3.0, 4.4) + 11.0) - 0.5));
    c *= mix(1.0, (0.66 + 0.62 * lump) * (0.74 + 0.52 * pore), near);
    c = mix(c, c * vec3(0.52, 0.62, 0.50), near * smoothstep(0.5, 0.78, drip) * 0.8);
    c = mix(c, c * vec3(1.5, 1.32, 0.86), near * vein * 0.55);
    float grain = smoothstep(0.84, 0.95, fine) * smoothstep(0.5, 0.75, csNoise(p * 3.1 + 31.0));
    c = mix(c, vec3(0.62, 0.65, 0.58), grain * near * 0.8);
    csRelief = (lump * 0.018 + pore * 0.009 + vein * 0.006 + grain * 0.004) * near;`,
};

export function creatureSkin<T extends THREE.MeshStandardMaterial>(mat: T, kind: SkinKind): T {
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.vertexShader = 'varying vec3 vCs;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCs = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', HEAD)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 p = vCs, c = diffuseColor.rgb;
    float d = length(vViewPosition), near = 1.0 - smoothstep(12.0, 34.0, d);
    if (near > 0.0) {${BODY[kind]}
      diffuseColor.rgb = c;
    }
  }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  if (csRelief != 0.0) normal = csBump(-vViewPosition, normal, csRelief, faceDirection);');
  };
  mat.customProgramCacheKey = () => `${key}|${kind}`;
  return mat;
}
