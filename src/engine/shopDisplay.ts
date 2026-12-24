/**
 * shopDisplay.ts — wystawy sklepowe i zasłony w oknach liczone w pikselu, bez tekstur.
 * Z tych samych wzorów korzysta Solnogród (CityArchitecture) i miasteczko nad morzem (SeasideTown).
 */
import * as THREE from 'three';
import { applyAtmosphere } from './Shaders';

/** Wymaga `float cH(vec2)`. `m`: metry od środka szyby, `qy`: −1..1 w pionie, `kind` i `hue`: los sklepu. */
export const SHOP_GLSL = /* glsl */ `
vec3 shopDisplay(vec2 m, float qy, float kind, float hue, vec2 id, float seed, float night) {
  vec3 room = mix(vec3(0.11, 0.09, 0.062), vec3(0.055, 0.072, 0.075), step(0.5, hue)) * (0.75 + 0.45 * smoothstep(-1.0, 1.0, qy));
  float base = m.y + 1.08;
  room = mix(room, vec3(0.2, 0.15, 0.09), step(base, 0.0));
  vec3 view = room;
  if (kind < 0.24) {
    // odzież: manekiny w płaszczach
    for (int k = 0; k < 2; k++) {
      float e = float(k) * 2.0 - 1.0, r = cH(id + vec2(float(k) * 5.0, seed));
      vec2 p = vec2(m.x - e * (0.55 + 0.16 * r), base);
      float up = clamp((p.y - 0.3) / 1.05, 0.0, 1.0);
      float coat = step(abs(p.x), mix(0.3, 0.15 + 0.05 * step(0.8, up), up) - 0.05 * smoothstep(0.92, 1.0, up)) * step(0.3, p.y) * step(p.y, 1.35);
      vec3 cloth = r < 0.3 ? vec3(0.3, 0.07, 0.05) : r < 0.55 ? vec3(0.09, 0.13, 0.2) : r < 0.8 ? vec3(0.36, 0.29, 0.17) : vec3(0.11, 0.17, 0.1);
      view = mix(view, vec3(0.16), step(abs(p.x), 0.022) * step(0.0, p.y) * step(p.y, 0.32));
      view = mix(view, cloth * (0.8 + 0.25 * sin(p.x * 46.0)) * (0.75 + 0.25 * step(0.012, abs(p.x))), coat);
      view = mix(view, vec3(0.42, 0.33, 0.25), step(length((p - vec2(0.0, 1.5)) * vec2(1.25, 1.0)), 0.12));
    }
  } else if (kind < 0.5) {
    // spożywczy: piramida puszek, za nią regał
    vec2 rack = vec2(m.x / 0.13, (m.y - 0.1) / 0.36), slot = floor(rack), in1 = fract(rack);
    float r1 = cH(slot + id * 5.0 + seed);
    float jar = step(0.0, slot.y) * step(slot.y, 2.5) * step(0.14, in1.x) * step(in1.x, 0.86) * step(in1.y, 0.4 + 0.35 * r1);
    view = mix(view, mix(vec3(0.3, 0.22, 0.1), vec3(0.16, 0.2, 0.13), step(0.5, r1)) * 0.75, jar);
    view *= 1.0 - 0.55 * step(0.94, in1.y) * step(-0.5, slot.y);
    float row = floor(base / 0.18);
    vec2 can = vec2(m.x / 0.15 + mod(row, 2.0) * 0.5, base / 0.18), at = fract(can);
    float heap = step(0.0, row) * step(row, 5.5) * step(abs(m.x), 0.98 - row * 0.15);
    float label = step(0.22, at.y) * step(at.y, 0.72);
    vec3 tin = mix(vec3(0.36, 0.36, 0.34), hue < 0.35 ? vec3(0.4, 0.08, 0.05) : hue < 0.7 ? vec3(0.08, 0.2, 0.12) : vec3(0.42, 0.3, 0.06), label);
    view = mix(view, tin * (0.55 + 0.6 * sqrt(max(0.0, 1.0 - 4.0 * (at.x - 0.5) * (at.x - 0.5)))), heap * step(0.06, at.x) * step(at.y, 0.95));
  } else if (kind < 0.68) {
    // radio i telewizja
    vec2 a = abs(vec2(m.x + 0.58, base - 0.42)) - vec2(0.5, 0.36), s1 = abs(vec2(m.x + 0.68, base - 0.44)) - vec2(0.33, 0.26);
    view = mix(view, vec3(0.24, 0.13, 0.06), step(max(a.x, a.y), 0.0));
    view = mix(view, mix(vec3(0.05, 0.07, 0.07), vec3(0.3, 0.38, 0.4), night * 0.8) * (0.8 + 0.3 * sin(m.y * 90.0)), step(max(s1.x, s1.y), 0.0));
    vec2 c2 = abs(vec2(m.x - 0.62, base - 0.24)) - vec2(0.42, 0.2);
    view = mix(view, mix(vec3(0.3, 0.19, 0.09), vec3(0.42, 0.36, 0.22), step(fract(m.x * 24.0), 0.45) * step(m.x, 0.72)), step(max(c2.x, c2.y), 0.0));
    view = mix(view, vec3(0.5, 0.42, 0.24), step(length(vec2(m.x - 0.88, base - 0.24)), 0.07));
    view = mix(view, vec3(0.44, 0.35, 0.2), step(abs(m.x - 0.5), 0.13 + (1.18 - base) * 0.3) * step(0.86, base) * step(base, 1.18));
    view = mix(view, vec3(0.16), step(abs(m.x - 0.5), 0.02) * step(0.44, base) * step(base, 0.86));
  } else if (kind < 0.86) {
    // zakład za firanką, z kartką w szybie
    view = mix(view, vec3(0.4, 0.39, 0.35) * (0.72 + 0.28 * sin(m.x * 30.0 + 2.0 * sin(m.x * 7.0))), step(m.y, 0.35) * 0.72);
    view = mix(view, vec3(0.3, 0.24, 0.12), step(abs(m.y - 0.37), 0.025));
    vec2 note = abs(vec2(m.x - (hue - 0.5) * 1.3, m.y - 0.75)) - vec2(0.24, 0.32);
    view = mix(view, mix(vec3(0.58, 0.55, 0.45), hue < 0.5 ? vec3(0.4, 0.07, 0.05) : vec3(0.07, 0.15, 0.27), step(m.y, 0.93) * step(0.5, fract(m.y * 9.0)) * step(note.x, -0.05)), step(max(note.x, note.y), 0.0));
  } else {
    // księgarnia: grzbiety na półkach
    vec2 rack = vec2(m.x / 0.062, base / 0.42), slot = floor(rack), at = fract(rack);
    float r1 = cH(slot + id * 7.0 + seed);
    vec3 back = r1 < 0.3 ? vec3(0.26, 0.08, 0.05) : r1 < 0.55 ? vec3(0.3, 0.24, 0.12) : r1 < 0.8 ? vec3(0.09, 0.14, 0.17) : vec3(0.3, 0.28, 0.23);
    view = mix(view, back * (0.7 + 0.4 * at.x), step(0.0, slot.y) * step(slot.y, 3.5) * step(at.y, 0.62 + 0.22 * r1) * step(0.08, r1));
    view = mix(view, vec3(0.17, 0.11, 0.06), step(0.92, at.y) * step(0.0, slot.y));
  }
  return view;
}
`;

/**
 * Szyby z zasłonami albo wystawą. Atrybut `aPane`: x, y w metrach od środka, z = los (0..1), w = rodzaj
 * (0 ciemne okno, 1 okno, w którym wieczorem ktoś jest, 2 sklep); `aHalf`: połowa szerokości i wysokości.
 */
export function paneMaterial(night: { value: number }): THREE.MeshStandardMaterial {
  const m = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0.12 }));
  const base = m.onBeforeCompile, key = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    shader.uniforms.uPaneNight = night;
    shader.vertexShader = 'attribute vec4 aPane;\nattribute vec2 aHalf;\nvarying vec4 vPane;\nvarying vec2 vHalf;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPane = aPane;\n  vHalf = aHalf;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPaneNight;
varying vec4 vPane;
varying vec2 vHalf;
vec3 paneGlow = vec3(0.0);
float cH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
${SHOP_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  {
    vec2 m = vPane.xy, q = m / vHalf;
    float seed = floor(vPane.z * 256.0 + 0.5) / 256.0, k = cH(vec2(seed, 3.7)), t = cH(vec2(seed, 9.1));
    float close = 1.0 - smoothstep(0.02, 0.09, max(fwidth(m.x), fwidth(m.y)));
    vec3 pane = vec3(0.035, 0.05, 0.062) * (1.0 + 0.5 * smoothstep(-1.0, 1.0, q.y)), inside = vec3(1.0);
    if (vPane.w > 1.5) {
      // szeroka szyba: towar powtarza się w modułach po ok. 2 m
      float bays = max(1.0, floor(vHalf.x / 1.0 + 0.3)), bay = vHalf.x * 2.0 / bays, at = floor((m.x + vHalf.x) / bay);
      vec3 view = shopDisplay(vec2(m.x + vHalf.x - (at + 0.5) * bay, m.y), q.y, k, t, vec2(floor(seed * 97.0) + at, 1.0), seed, uPaneNight);
      pane = mix(pane, view, 0.85 * close);
      inside = mix(vec3(0.55), view * 3.0 + 0.03, close);
    } else {
      // firanki po bokach, rolety albo doniczka na parapecie
      vec3 cloth = k < 0.35 ? vec3(0.40, 0.38, 0.33) : k < 0.6 ? vec3(0.30, 0.17, 0.10) : k < 0.8 ? vec3(0.24, 0.30, 0.24) : vec3(0.42, 0.33, 0.18);
      if (t < 0.6) pane = mix(pane, cloth * (0.78 + 0.22 * sin(m.x * 42.0 + k * 9.0)), smoothstep(0.0, 0.06, abs(q.x) - 0.35 - 0.4 * k) * 0.85 * close);
      else if (t < 0.8) pane = mix(pane, cloth * (0.8 + 0.2 * step(0.35, fract(m.y * 9.0))), step(0.8 - 1.3 * k, q.y) * 0.85 * close);
      if (t > 0.45) {
        vec2 leaf = m - vec2((k - 0.5) * vHalf.x, 0.2 - vHalf.y);
        float bush = step(length(leaf * vec2(1.0, 0.85)) + 0.05 * sin(atan(leaf.y, leaf.x) * 9.0 + k * 20.0), 0.2);
        pane = mix(pane, vec3(0.045, 0.10, 0.03) * (0.7 + 0.8 * cH(floor(leaf * 40.0))), bush * close);
      }
      inside = mix(vec3(0.8), pane * 2.0 + 0.42, close);
    }
    diffuseColor.rgb = pane;
    paneGlow = mix(vec3(0.95, 0.5, 0.17), vec3(0.95, 0.72, 0.4), k) * inside * step(0.5, vPane.w) * uPaneNight * (vPane.w > 1.5 ? 0.95 : 0.8);
  }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += paneGlow;');
  };
  m.customProgramCacheKey = () => key + '|szyba';
  return m;
}
