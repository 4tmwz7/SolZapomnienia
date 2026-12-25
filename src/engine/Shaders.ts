/**
 * Shaders.ts — autorskie shadery GLSL dla „Soli Zapomnienia” (Three.js / WebGL2).
 *
 * Zawiera:
 *   • PALETTE, SUN_DIRECTION, FOG_COLOR, FOG_DENSITY — wspólna paleta i oświetlenie sceny
 *   • createWaterMaterial()      — ciemna, stylizowana rzeka: fale, piana przy brzegu (z heightmapy),
 *                                  bursztynowe refleksy słońca, pierścień sonaru na wodzie
 *                                  (uniformy: uSonarOrigin, uSonarRadius, uSonarAlpha oraz uWaterLevel)
 *   • createWaterGeometry()      — siatka tafli (XZ, gotowa do ustawienia w y)
 *   • createTerrainHeightTexture() — heightmapa (half float) terenu do piany i głębi wody
 *   • createSonarRingMaterial()  — ekspandujący pierścień sonaru (mosiądz #c8a258 + fosfor #6E8F63)
 *   • createMotesMaterial() / createMotesGeometry() — unoszące się drobinki popiołu i soli
 *   • createSkyMaterial() / createSkyGeometry()     — malarskie niebo: niskie słońce, trzy warstwy chmur
 *                                  z podświetlonymi krawędziami, pasma wzgórz na horyzoncie
 *   • ATMOSPHERE + applyAtmosphere() — wspólna perspektywa powietrzna (ciepła ku słońcu, chłodna
 *                                  od niego), wilgotna linia brzegu i czoło sonaru na materiałach PBR
 *   • createSmokeMaterial() / createSmokeGeometry() — dym z kominów (jeden draw call)
 *   • createGodRaysMaterial() / createGodRaysGeometry() — ukośne snopy słońca w mgle (jeden draw call)
 *   • createGroundMistMaterial() / createGroundMistGeometry() — niska mgła sunąca nad gruntem i wodą
 *   • createLampConeMaterial() / createLampConeGeometry() — miękkie stożki światła pod latarniami
 *
 * Wszystkie materiały są THREE.ShaderMaterial z włączonym tone mappingiem i konwersją barw
 * (#include <tonemapping_fragment> / <colorspace_fragment>), więc kolory z PALETTE (THREE.Color)
 * są podawane w przestrzeni liniowej i wyglądają spójnie z materiałami PBR reszty sceny.
 */

import * as THREE from 'three';
import { rainOnRoads } from './paving';

// ─────────────────────────────────────────────────────────────────────────────
//  Paleta, słońce, mgła
// ─────────────────────────────────────────────────────────────────────────────

export const PALETTE = {
  skyZenith: 0x34505f,
  skyHorizon: 0xc2a67f,
  skyBelow: 0xb5a78d,
  sunColor: 0xffd9a2,
  cloudLit: 0xe8d2b2,
  cloudShade: 0x6c737b,
  fog: 0xb5a78d,
  waterDeep: 0x0f2a30,
  waterShallow: 0x3a5450,
  foam: 0xe2d9c2,
  brass: 0xc8a258,
  phosphor: 0x6e8f63,
  ash: 0xd9d2c0,
  moteWarm: 0xf1cf92,
  moteGreen: 0x9cc491,
} as const;

/** Kierunek ku słońcu (wektor jednostkowy). Niskie, bursztynowe słońce pod zachód/południowy zachód. */
export const SUN_DIRECTION = new THREE.Vector3(-0.68, 0.26, 0.4).normalize();

/** Kolor i gęstość mgły (do scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY)). */
export const FOG_COLOR = PALETTE.fog;
export const FOG_DENSITY = 0.0024;

/** Dekodowanie heightmapy: h = texel * scale + offset  (zakres -4..12 m). */
export const HEIGHT_DECODE = { scale: 16, offset: -4 } as const;

// ─────────────────────────────────────────────────────────────────────────────
//  Wspólna atmosfera (niebo, woda, teren i budynki liczą ją tym samym kodem)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Uniformy współdzielone przez wszystkie materiały zewnętrzne (te same obiekty `{ value }`).
 * `syncAtmosphere(scene.fog)` przepisuje do nich mgłę sceny, więc pogoda ustawiana w silniku
 * zmienia naraz niebo, wodę i perspektywę powietrzną.
 */
export const ATMOSPHERE = {
  uAtTime: { value: 0 },
  uAtFog: { value: new THREE.Color(PALETTE.fog) },
  /** Barwa nieba kilkanaście stopni nad horyzontem: w nią, a nie w jasny horyzont, rozpływają się wysokie góry. */
  uAtUp: { value: new THREE.Color(PALETTE.fog) },
  /** Zachmurzenie całkowite: 0 = obłoki na błękicie, 1 = jednolity pułap w kolorze mgły (deszcz, burza solna). */
  uAtVeil: { value: 0 },
  uAtDeck: { value: new THREE.Color(PALETTE.fog) },
  uAtDensity: { value: FOG_DENSITY as number },
  /** Stosunek koloru mgły do domyślnej — barwi niebo zgodnie z pogodą. */
  uAtTint: { value: new THREE.Color(1, 1, 1) },
  /** 1 = bursztynowy zmierzch z widocznym słońcem, 0 = pełne zachmurzenie. */
  uAtClear: { value: 1 },
  uAtSunDir: { value: SUN_DIRECTION.clone() },
  uAtSunColor: { value: new THREE.Color(PALETTE.sunColor) },
  uAtWater: { value: 4.8 },
  /** Zasięg widzenia: przed tą odległością nizina całkiem rozpływa się w mgle, więc culling jest niewidoczny. */
  uAtRange: { value: 640 },
  /** 1 = otwarte województwo: poza doliną Przypławia nie ma kurtyny, bo teren rysuje się aż po horyzont. */
  uAtOpen: { value: 0 },
  /** Pozycja gracza (stopy) — odsłanianie widoku między kamerą a postacią. */
  uAtFocus: { value: new THREE.Vector3(0, -1000, 0) },
  /** Bryła budynku, w której akurat stoi kamera: świat → kostka jednostkowa, oraz jej wymiary (x = 0: brak). */
  uAtRoom: { value: new THREE.Matrix4() },
  uAtRoomSize: { value: new THREE.Vector3(0, 0, 0) },
  /** x, z, promień, alfa fali sonaru */
  uAtSonar: { value: new THREE.Vector4(0, 0, 0, 0) },
};

const _defaultFog = new THREE.Color(FOG_COLOR);

/** Przepisuje mgłę sceny do wspólnych uniformów (wołać tuż przed renderem świata zewnętrznego). */
export function syncAtmosphere(fog: THREE.Fog | THREE.FogExp2 | null): void {
  if (!fog || !(fog as THREE.FogExp2).isFogExp2) return;
  const c = fog.color;
  ATMOSPHERE.uAtFog.value.copy(c);
  ATMOSPHERE.uAtDensity.value = (fog as THREE.FogExp2).density;
  ATMOSPHERE.uAtTint.value.setRGB(c.r / _defaultFog.r, c.g / _defaultFog.g, c.b / _defaultFog.b);
  // im mniej ciepła w mgle i im gęstsza, tym mniej słońca
  const warmth = (c.r - c.b) / Math.max(0.05, _defaultFog.r - _defaultFog.b);
  const thick = Math.max(0, (fog as THREE.FogExp2).density / FOG_DENSITY - 1) * 0.35;
  ATMOSPHERE.uAtClear.value = Math.min(1, Math.max(0.12, warmth - thick));
}

export const NOISE_GLSL = /* glsl */ `
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
`;

export const ATMOSPHERE_GLSL = /* glsl */ `
uniform vec3 uAtFog;
uniform vec3 uAtUp;
uniform float uAtVeil;
uniform vec3 uAtDeck;
uniform float uAtDensity;
uniform float uAtClear;
uniform vec3 uAtSunDir;
uniform vec3 uAtSunColor;
uniform float uAtWater;
uniform float uAtRange;
uniform float uAtOpen;

// normalizacja odporna na wektor zerowy (kierunek pionowy nie ma skladowej poziomej)
vec2 safeDir(vec2 v) {
  return v / max(length(v), 1e-5);
}

// barwa powietrza w danym kierunku: zloto ku sloncu, cynowy chlod po przeciwnej stronie
vec3 atmosColor(vec3 rd) {
  vec2 a = normalize(rd.xz + vec2(1e-5));
  vec2 b = normalize(uAtSunDir.xz);
  float side = 0.5 + 0.5 * dot(a, b);
  float s = max(dot(rd, uAtSunDir), 0.0);
  vec3 cool = uAtFog * mix(vec3(0.92, 0.96, 1.0), vec3(0.50, 0.66, 0.92), uAtClear);
  vec3 warm = uAtFog * mix(vec3(1.0), vec3(1.34, 1.02, 0.70), uAtClear);
  vec3 c = mix(cool, warm, smoothstep(0.12, 0.98, side));
  c = mix(c, uAtUp, smoothstep(0.03, 0.30, rd.y) * 0.85);
  c += uAtSunColor * vec3(1.0, 0.72, 0.42) * (pow(s, 10.0) * 0.34 + pow(s, 3.0) * 0.07) * uAtClear;
  return c;
}

// mgla wykladnicza, gestsza tuz nad woda
float atmosAmount(vec3 wp, float dist) {
  float low = exp(-max(wp.y - uAtWater, 0.0) * 0.085);
  float d = uAtDensity * dist * mix(0.92, 1.42, low);
  // kurtyna na granicy zasiegu; szczyty i wieze przebijaja ja dluzej niz nizina
  float edge = max(abs(wp.x), abs(wp.z));
  // stoki wokol doliny wystaja ponad przyziemna mgle razem z lasem; gesta mgla pogodowa zakrywa je tak jak dotad
  // z grani patrzy sie ponad mgla: dno doliny odslania sie razem z czubkami drzew, inaczej stalyby na bieli
  float clearHill = max(smoothstep(9.0, 46.0, wp.y), 0.8 * smoothstep(24.0, 84.0, cameraPosition.y)) * (1.0 - smoothstep(1500.0, 1800.0, edge)) * (1.0 - smoothstep(0.0032, 0.0058, uAtDensity));
  d *= 1.0 - 0.6 * clearHill;
  float veil = smoothstep(uAtRange * 0.62, uAtRange, dist) * (1.0 - 0.8 * smoothstep(16.0, 62.0, wp.y)) * (1.0 - clearHill);
  // z województwa widac cala doline: kurtyna ochrania tylko patrzacego z jej wnetrza
  veil *= 1.0 - max(uAtOpen * smoothstep(1400.0, 1700.0, edge), smoothstep(0.62, 1.0, uAtOpen));
  return 1.0 - exp(-d * d) * (1.0 - veil);
}
`;

export const SKY_GLSL = /* glsl */ `
uniform vec3 uAtTint;

float cloudFbm(vec2 p) {
  float s = vnoise(p) * 0.5;
  p = mat2(1.62, 1.18, -1.18, 1.62) * p + 7.1;
  s += vnoise(p) * 0.26;
  p = mat2(1.62, 1.18, -1.18, 1.62) * p + 3.7;
  s += vnoise(p) * 0.15;
  return s / 0.91;
}

// sam gradient: bursztyn na horyzoncie, rozbielony pas, cynowy blekit w zenicie
vec3 skyGradient(vec3 d, vec3 zenith, vec3 horizon) {
  float h = max(d.y, 0.0);
  float side = 0.5 + 0.5 * dot(normalize(d.xz + vec2(1e-5)), normalize(uAtSunDir.xz));
  vec2 flatDir = safeDir(d.xz);
  vec3 rim = atmosColor(vec3(flatDir.x, 0.0, flatDir.y));
  vec3 mid = horizon * uAtTint * mix(vec3(0.50, 0.62, 0.80), vec3(1.0, 0.82, 0.60), side * uAtClear + (1.0 - uAtClear) * 0.4);
  vec3 top = zenith * mix(vec3(1.0), uAtTint, 0.75);
  vec3 c = mix(rim, mid, smoothstep(0.0, 0.17, h));
  c = mix(c, top, smoothstep(0.06, 0.62, h));
  float s = max(dot(d, uAtSunDir), 0.0);
  c += uAtSunColor * vec3(1.0, 0.70, 0.40) * (pow(s, 26.0) * 0.42 + pow(s, 5.0) * 0.12) * uAtClear;
  return mix(c, uAtDeck, uAtVeil * smoothstep(0.0, 0.12, h));
}
`;

/** Opcje wzbogacenia materiału PBR przez `applyAtmosphere`. */
export interface AtmosphereOptions {
  /** Zawilgocenie i zacieki ścian (wymaga atrybutu `aWall`: metry od podstawy i od szczytu). */
  grime?: THREE.Texture;
  grimeStrength?: number;
  /** Teren: atrybut `aSplat` (trawa, glina, szuter, sól) + tekstura detalu RGBA. */
  ground?: THREE.Texture;
  /** Kołysanie roślin na wietrze (metry na szczycie; waga z atrybutu `aSway`). */
  sway?: number;
  /** Liście: normalna bez odwracania + prześwit pod słońce. */
  foliage?: boolean;
  /** Tkanina: łopotanie poniżej ramion, uniform 0..1 = tempo marszu. */
  cloth?: { value: number };
  /** Światło krawędziowe (0..1). */
  rim?: number;
  /** Mech na powierzchniach zwróconych ku górze (0..1). */
  moss?: number;
  /** Snop światła: krawędzie stożka rozpływają się zależnie od kąta patrzenia. */
  beam?: boolean;
  /** Addytywne światła: gasną w mgle zamiast się w niej rozjaśniać. */
  additive?: boolean;
}

/**
 * Wpina materiał w atmosferę świata: perspektywę powietrzną liczoną przed tone mappingiem
 * (jak niebo i woda), wilgotny pas nad lustrem wody oraz cienkie czoło fali sonaru.
 */
export function applyAtmosphere<T extends THREE.Material>(material: T, options: AtmosphereOptions = {}): T {
  const lit = (material as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
  const sprite = (material as unknown as THREE.SpriteMaterial).isSpriteMaterial === true;
  const defines: string[] = [];
  if (options.grime) defines.push('#define AT_GRIME');
  if (options.ground) defines.push('#define AT_GROUND');
  if (options.sway) defines.push('#define AT_SWAY');
  if (options.foliage) defines.push('#define AT_FOLIAGE');
  if (options.cloth) defines.push('#define AT_CLOTH');
  if (options.moss) defines.push('#define AT_MOSS');
  if (options.additive) defines.push('#define AT_ADDITIVE');
  if (options.beam) defines.push('#define AT_BEAM');
  if (!options.ground && !options.additive && !sprite) defines.push('#define AT_SEE');
  if (lit) defines.push('#define AT_LIT');
  const head = defines.join('\n') + '\n';
  (material as unknown as { fog: boolean }).fog = false; // mgłę liczymy sami

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ATMOSPHERE);
    shader.uniforms.uAtSway = { value: options.sway ?? 0 };
    shader.uniforms.uAtMove = options.cloth ?? { value: 0 };
    shader.uniforms.uAtRim = { value: options.rim ?? 0 };
    shader.uniforms.uAtMoss = { value: options.moss ?? 0 };
    if (options.grime) {
      shader.uniforms.uAtGrime = { value: options.grime };
      shader.uniforms.uAtGrimeK = { value: options.grimeStrength ?? 1 };
    }
    if (options.ground) {
      shader.uniforms.uAtGround = { value: options.ground };
      shader.uniforms.uRoadWet = rainOnRoads.wet;
      shader.uniforms.uRoadSky = rainOnRoads.sky;
    }

    shader.vertexShader =
      head +
      /* glsl */ `
varying vec3 vAtPos;
uniform float uAtTime;
#ifdef AT_GRIME
attribute vec2 aWall;
varying vec2 vAtWall;
varying vec3 vAtN;
#endif
#ifdef AT_GROUND
attribute vec4 aSplat;
varying vec4 vAtSplat;
#endif
#ifdef AT_SWAY
attribute float aSway;
uniform float uAtSway;
#endif
#ifdef AT_CLOTH
uniform float uAtMove;
#endif
` +
      shader.vertexShader;

    const worldPos = sprite
      ? 'vAtPos = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;'
      : /* glsl */ `
  vec4 atWp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    atWp = instanceMatrix * atWp;
  #endif
  vAtPos = (modelMatrix * atWp).xyz;
  #ifdef AT_GRIME
    vAtWall = aWall;
    vAtN = mat3(modelMatrix) * objectNormal;
  #endif
  #ifdef AT_GROUND
    vAtSplat = aSplat;
  #endif`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
  #ifdef AT_SWAY
  {
    vec3 o = vec3(0.0);
    #ifdef USE_INSTANCING
      o = instanceMatrix[3].xyz;
    #endif
    float ph = uAtTime * 1.15 + o.x * 0.17 + o.z * 0.13;
    float gust = 0.55 + 0.45 * sin(uAtTime * 0.31 + o.x * 0.021 + o.z * 0.017);
    float w = aSway * uAtSway * gust;
    transformed.x += (sin(ph) + 0.35 * sin(ph * 2.7 + position.y * 2.1 + position.z * 3.0)) * w;
    transformed.z += (cos(ph * 0.83 + 1.1) + 0.3 * sin(ph * 3.1 + position.y * 1.7 + position.x * 3.0)) * w * 0.7;
  }
  #endif
  #ifdef AT_CLOTH
  {
    float loose = smoothstep(1.35, 0.35, position.y);
    float ang = atan(position.x, position.z);
    float back = 0.5 - 0.5 * cos(ang);
    transformed.z -= loose * (0.03 + 0.17 * uAtMove) * back;
    float fl = sin(uAtTime * (2.0 + 5.5 * uAtMove) + ang * 3.0 + position.y * 5.0);
    transformed.xz *= 1.0 + fl * loose * (0.012 + 0.05 * uAtMove);
    transformed.y += loose * back * 0.05 * uAtMove;
  }
  #endif`,
    );
    shader.vertexShader = sprite
      ? shader.vertexShader.replace('#include <logdepthbuf_vertex>', '#include <logdepthbuf_vertex>\n  ' + worldPos)
      : shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + worldPos);

    let fs = shader.fragmentShader;
    fs = fs.replace(
      '#include <common>',
      '#include <common>\n' +
        /* glsl */ `
varying vec3 vAtPos;
uniform float uAtTime;
uniform vec4 uAtSonar;
uniform float uAtRim;
uniform float uAtMoss;
#ifdef AT_SEE
uniform vec3 uAtFocus;
uniform mat4 uAtRoom;
uniform vec3 uAtRoomSize;
#endif
${ATMOSPHERE_GLSL}
#ifdef AT_GRIME
varying vec2 vAtWall;
varying vec3 vAtN;
uniform sampler2D uAtGrime;
uniform float uAtGrimeK;
#endif
#ifdef AT_GROUND
varying vec4 vAtSplat;
uniform sampler2D uAtGround;
uniform float uRoadWet;
uniform vec3 uRoadSky;
float atPool = 0.0;
vec2 atHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float atNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(atHash(i).x, atHash(i + vec2(1.0, 0.0)).x, f.x), mix(atHash(i + vec2(0.0, 1.0)).x, atHash(i + vec2(1.0, 1.0)).x, f.x), f.y);
}
#endif
#ifdef AT_GROUND
float atRock(vec2 p) {
  return atNoise(p * vec2(1.7, 2.3)) * 0.45 + atNoise(p * vec2(5.3, 6.1)) * 0.3 + atNoise(p * vec2(0.6, 0.8)) * 0.25;
}
#endif
float atRough = 0.0;
float atHeight = 0.0;
#ifdef AT_LIT
vec3 atBump(vec3 pos, vec3 n, float h, float fd) {
  vec3 sx = dFdx(pos);
  vec3 sy = dFdy(pos);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 b = abs(det) * n - g;
  float l = dot(b, b);
  return l > 1e-18 ? b * inversesqrt(l) : n; // trojkat ustawiony krawedzia do kamery ma zerowe pochodne
}
#endif
`,
    );

    // kolor: mokry pas przy wodzie, zawilgocenie ścian, detal gruntu
    fs = fs.replace(
      '#include <color_fragment>',
      /* glsl */ `#include <color_fragment>
  #ifdef AT_SEE
  {
    // bryly stojace miedzy kamera a graczem rozpraszaja sie (kamera nie zna scian)
    vec3 ax = uAtFocus + vec3(0.0, 1.3, 0.0) - cameraPosition;
    float axLen = length(ax);
    vec3 fr = vAtPos - cameraPosition;
    float along = dot(fr, ax) / max(axLen, 1e-3);
    float gap = axLen - along;
    if (uAtRoomSize.x > 0.0 && gap > 1.2) {
      // kamera wewnatrz bryly budynku: znika cala bryla z oknami, balkonami i dachem
      vec3 q = (uAtRoom * vec4(vAtPos, 1.0)).xyz * uAtRoomSize;
      vec3 h = uAtRoomSize * 0.5;
      bool within = abs(q.x) < h.x + 0.05 && abs(q.z) < h.z + 0.05;
      if (abs(q.x) < h.x + 1.7 && abs(q.z) < h.z + 1.7 && q.y < h.y + 4.0 && q.y > (within ? -h.y - 1.5 : -h.y + 0.4)) discard;
    }
    if (axLen < 40.0 && gap > 1.7 && vAtPos.y > uAtFocus.y + 0.9) {
      float off = length(fr - ax * (along / axLen));
      float rad = mix(1.3, 5.6, clamp(gap / axLen, 0.0, 1.0));
      float keep = smoothstep(rad * 0.72, rad, off) + (1.0 - smoothstep(1.7, 2.6, gap)) + (1.0 - smoothstep(0.9, 1.9, vAtPos.y - uAtFocus.y));
      if (keep < 0.02 + 0.96 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
    }
  }
  #endif
  #ifdef AT_GROUND
  {
    float dist = length(vAtPos - cameraPosition);
    // normalna wygladzona miedzy wezlami: liczona z trojkata (dFdx) rysowala na stokach kanciaste laty
    vec3 fn = abs(inverseTransformDirection(normalize(vNormal), viewMatrix));
    float level = smoothstep(0.86, 0.95, fn.y);
    // rzut z gory siega na stromiznie najdrobniejszego poziomu tekstury i trawa iskrzy ziarnem
    vec4 g1 = texture2D(uAtGround, vAtPos.xz / 5.2, 1.4 - 1.4 * level);
    vec4 g2 = texture2D(uAtGround, vec2(vAtPos.z, -vAtPos.x) / 29.0 + 0.37);
    // otoczaki w tej skali miałyby metr i udawałyby bruk na łąkach
    float broad = atNoise(vAtPos.xz * 0.043 + 5.0), patchy = atNoise(vAtPos.xz * 0.29 + 11.0) * 0.6 + atNoise(vAtPos.xz * 0.81) * 0.4;
    g2.z = 0.28 + 0.42 * patchy;
    // zwarty bruk tylko tam, gdzie zwir rzadzi (ulice i place); na lace otoczaki wychodza latami
    float cobbled = level * smoothstep(0.5, 0.72, vAtSplat.z / max(vAtSplat.x + vAtSplat.y + vAtSplat.z + vAtSplat.w, 1e-3));
    g1.z = mix(0.30 + 0.34 * g1.y, g1.z, max(cobbled, level * smoothstep(0.56, 0.72, patchy)));
    vec4 w = max(vAtSplat * (0.35 + g1 * 0.9 + g2 * 0.4) - 0.2 * max(max(vAtSplat.x, vAtSplat.y), max(vAtSplat.z, vAtSplat.w)), 0.0);
    w /= max(w.x + w.y + w.z + w.w, 1e-3);
    float near = dot(w, g1);
    float far = dot(w, g2);
    float fade = 1.0 - smoothstep(45.0, 170.0, dist);
    vec3 bare = diffuseColor.rgb;
    diffuseColor.rgb *= mix(1.0, mix(0.42, 0.62, w.z) + near * mix(1.22, 0.86, w.z), 0.45 + 0.55 * fade) * (0.66 + far * 0.76);
    // jesienna trawa: sloma na zdzblach, wilgotna zielen w glebi
    vec3 grassTint = mix(vec3(0.74, 0.92, 0.60), vec3(1.30, 1.10, 0.70), smoothstep(0.22, 0.66, near * 0.55 + far * 0.6));
    diffuseColor.rgb *= mix(vec3(1.0), grassTint, w.x);
    // łaty: płowa trawa, wilgotna zieleń i prześwitująca ziemia
    vec3 mottle = mix(vec3(0.80, 0.92, 0.70), vec3(1.24, 1.10, 0.86), smoothstep(0.3, 0.7, broad));
    mottle = mix(mottle, vec3(0.74, 0.62, 0.50), smoothstep(0.60, 0.78, patchy) * 0.7);
    diffuseColor.rgb *= mix(vec3(1.0), mottle, w.x * (0.4 + 0.6 * fade));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.69, 0.62) * (0.55 + near * 0.7), w.w * 0.42);
    atHeight = near * (1.0 - smoothstep(9.0, 42.0, dist)) * mix(mix(0.075, 0.042, w.z), 0.04, w.x);
    atRough = -w.y * 0.16 * smoothstep(0.62, 0.3, near);
    // sciany skalne w gorach: rysunek rzutowany z boku, ulozone warstwy i rysy zamiast rozciagnietego zwiru
    if (w.z > 0.2) {
      float k = smoothstep(0.2, 0.55, w.z) * mix(smoothstep(0.86, 0.72, fn.y), smoothstep(0.9, 0.74, fn.y), smoothstep(9.0, 15.0, vAtPos.y));
      if (k > 0.01) {
        float side = smoothstep(0.35, 0.65, fn.x / (fn.x + fn.z + 1e-4));
        // szum zamiast tekstury otoczakow: na scianie rysowala plaster miodu
        // miesza sie dwa gotowe rysunki, nie wspolrzedne: x i z dzieli nawet kilkanascie km i kazda zmiana kierunku stoku robila z tego ziarno
        float r1 = 0.0;
        if (side < 0.99) r1 += (1.0 - side) * atRock(vAtPos.xy);
        if (side > 0.01) r1 += side * atRock(vAtPos.zy);
        float along = vAtPos.x * 0.83 + vAtPos.z * 0.57;
        float warp = atNoise(vec2(along * 0.05, vAtPos.y * 0.03)) * 5.0 + atNoise(vec2(along * 0.012 + 7.0, vAtPos.y * 0.01)) * 22.0;
        float tilt = vAtPos.y + along * 0.3 + warp;
        float band = atNoise(vec2(tilt * 0.24, along * 0.02)) - 0.5;
        float fine = atNoise(vec2(tilt * 1.1, along * 0.13)) - 0.5;
        float crack = smoothstep(0.09, 0.0, abs(atNoise(vec2(along * 0.2 + warp * 0.08, vAtPos.y * 0.035)) - 0.5));
        float gully = smoothstep(0.5, 0.8, atNoise(vec2(along * 0.055 + warp * 0.02, vAtPos.y * 0.009)));
        float tuft = smoothstep(0.56, 0.7, atNoise(vec2(along * 0.09 + 31.0, tilt * 0.16)) * 0.7 + atNoise(vec2(along * 0.6, vAtPos.y * 0.7)) * 0.3) * smoothstep(0.3, 0.62, fn.y);
        bare *= (0.94 + (r1 - 0.5) * 0.5 * fade) * (1.04 + band * 0.46 + fine * 0.3 - crack * 0.26 - gully * 0.36) * mix(vec3(0.9, 0.97, 1.05), vec3(1.14, 1.02, 0.86), atNoise(vec2(along * 0.03, tilt * 0.05)));
        bare = mix(bare, vec3(0.098, 0.12, 0.045) * (0.8 + fine + r1 * 0.5), tuft * 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, bare, k);
        atHeight = mix(atHeight, (r1 * 0.1 + band * 0.3 - crack * 0.2) * (1.0 - smoothstep(14.0, 90.0, dist)), k);
      }
    }
    // solna skorupa: wielokaty z wypietrzonymi krawedziami, jak na wyschnietym jeziorze
    if (w.w > 0.55 && dist < 150.0) {
      vec2 q = vAtPos.xz / 3.6;
      vec2 c = floor(q);
      vec2 f = q - c;
      float d1 = 8.0;
      float d2 = 8.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 r = g + atHash(c + g) * 0.86 - f;
        float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      float ridge = 1.0 - smoothstep(0.02, 0.16, sqrt(d2) - sqrt(d1));
      float k = smoothstep(0.55, 0.9, w.w) * (1.0 - smoothstep(70.0, 150.0, dist));
      diffuseColor.rgb *= 1.0 + k * (ridge * 0.34 - 0.13);
      atHeight += k * ridge * 0.09 * (1.0 - smoothstep(12.0, 60.0, dist));
    }
    // deszcz: na bruku i ubitej ziemi stoja kaluze, reszta tylko ciemnieje
    if (uRoadWet > 0.01) {
      float hard = level * smoothstep(0.34, 0.72, w.z + w.y * 0.5);
      float pit = atNoise(vAtPos.xz / 3.4 + 71.0) * 0.62 + atNoise(vAtPos.xz / 0.9 + 13.0) * 0.38;
      atPool = smoothstep(0.60, 0.68, pit) * hard * uRoadWet;
      diffuseColor.rgb *= 1.0 - uRoadWet * mix(0.16 + 0.14 * hard, 0.58, atPool);
      atRough -= uRoadWet * mix(0.26 * hard, 0.80, atPool);
      atHeight *= 1.0 - 0.94 * atPool;
    }
  }
  #endif
  #ifdef AT_GRIME
  {
    vec3 an = abs(vAtN);
    float along = an.x > an.z ? vAtPos.z : vAtPos.x;
    float vert = smoothstep(0.55, 0.2, an.y);
    vec3 low = texture2D(uAtGrime, vec2(along / 6.0, clamp(vAtWall.x / 2.7, 0.004, 0.996))).rgb;
    vec3 high = texture2D(uAtGrime, vec2(along / 5.0 + 0.37, clamp(1.0 - vAtWall.y / 3.4, 0.004, 0.996))).rgb;
    float inLow = step(vAtWall.x, 2.7);
    float damp = low.r * inLow * uAtGrimeK * vert;
    float salt = low.g * inLow * uAtGrimeK * vert;
    float drip = high.b * uAtGrimeK * vert;
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50, 0.45, 0.36), damp * 0.86);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.60, 0.53), salt * 0.5);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.46, 0.43, 0.38), drip * 0.72);
    // miekka okluzja: u podstawy i pod okapem
    diffuseColor.rgb *= (0.62 + 0.38 * smoothstep(0.0, 0.75, vAtWall.x)) * mix(1.0, 0.52 + 0.48 * smoothstep(0.0, 0.8, vAtWall.y), vert);
    atRough = -damp * 0.3;
  }
  #endif
  #ifdef AT_LIT
  {
    // swiezo odslonieta, mokra powierzchnia nad lustrem wody
    float up = vAtPos.y - uAtWater;
    float wob = sin(vAtPos.x * 0.7 + vAtPos.z * 0.4) * 0.07 + sin(vAtPos.z * 1.3) * 0.05;
    #ifdef AT_GROUND
      // mul wygladzony woda, lustra stoja tylko w zaglebieniach: caly mokry grunt blyszczalby jak chrom
      float wet = smoothstep(0.46, 0.05, up + wob);
      float pool = smoothstep(0.52, 0.66, atNoise(vAtPos.xz * 0.31 + 3.0) * 0.7 + atNoise(vAtPos.xz * 1.1) * 0.3);
      diffuseColor.rgb *= mix(1.0, mix(0.70, 0.46, pool), wet);
      atRough -= wet * mix(0.14, 0.56, pool);
      atHeight *= 1.0 - wet * mix(0.45, 0.92, pool);
    #else
      float wet = smoothstep(0.62, 0.05, up + wob);
      diffuseColor.rgb *= mix(1.0, 0.46, wet);
      atRough -= wet * 0.5;
    #endif
  }
  #endif`,
    );

    // dwustronne karty liści: obie strony świecą tak samo, inaczej połowa korony jest czarna
    if (!lit && options.foliage) fs = fs.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(vNormal);');
    if (lit) {
      fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor + atRough, 0.12, 1.0);');
      fs = fs.replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
  #ifdef AT_FOLIAGE
    normal = normalize(vNormal);
  #endif
  #ifdef AT_GROUND
    normal = atBump(-vViewPosition, normal, atHeight, faceDirection);
  #endif
  #ifdef AT_MOSS
  {
    float upN = inverseTransformDirection(normal, viewMatrix).y;
    float m = smoothstep(0.35, 0.85, upN + (diffuseColor.r - 0.2) * 0.6) * uAtMoss;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.125, 0.045) * (0.7 + diffuseColor.g * 2.0), m);
  }
  #endif`,
      );
    }

    fs = fs.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
  vec3 atRay = vAtPos - cameraPosition;
  float atDist = length(atRay);
  atRay /= max(atDist, 1e-3);
  #ifdef AT_LIT
  {
    vec3 vn = normalize(vViewPosition);
    float sunView = max(dot(atRay, uAtSunDir), 0.0);
    // miekkie swiatlo nieba w cieniach: chlod z gory, cieply odblask od ziemi
    float skyUp = 0.5 + 0.5 * inverseTransformDirection(normal, viewMatrix).y;
    outgoingLight += diffuseColor.rgb * mix(vec3(0.13, 0.10, 0.075), vec3(0.22, 0.27, 0.35), skyUp) * mix(vec3(1.0), uAtFog * 2.4, 0.5);
    if (uAtRim > 0.0) {
      float fr = pow(1.0 - clamp(abs(dot(normal, vn)), 0.0, 1.0), 2.6);
      vec3 rimCol = mix(vec3(0.20, 0.27, 0.34), uAtSunColor * 1.25, smoothstep(-0.3, 0.8, dot(inverseTransformDirection(normal, viewMatrix), uAtSunDir)));
      outgoingLight += rimCol * fr * uAtRim;
    }
    #ifdef AT_GROUND
    if (atPool > 0.01) outgoingLight = mix(outgoingLight, uRoadSky, atPool * (0.06 + 0.82 * pow(1.0 - clamp(dot(normal, vn), 0.0, 1.0), 4.0)));
    #endif
    #ifdef AT_FOLIAGE
      outgoingLight += diffuseColor.rgb * uAtSunColor * (pow(sunView, 5.0) * 1.7 + 0.10) * uAtClear;
    #endif
    // czolo fali sonaru przesuwajace sie po swiecie: cienka linia + krotki ogon
    if (uAtSonar.w > 0.004) {
      float dr = distance(vAtPos.xz, uAtSonar.xy) - uAtSonar.z;
      float line = exp(-dr * dr / 0.07);
      float tail = step(dr, 0.0) * exp(min(dr, 0.0) / 3.2) * 0.16;
      float echo = exp(-(dr + 7.0) * (dr + 7.0) / 0.10) * 0.28;
      outgoingLight += (vec3(0.82, 0.55, 0.20) * line * 1.35 + vec3(0.21, 0.39, 0.17) * (tail + echo) * 1.5) * uAtSonar.w;
    }
  }
  #endif
  float atFog = atmosAmount(vAtPos, atDist);
  #ifdef AT_ADDITIVE
    diffuseColor.a *= 1.0 - atFog * 0.8;
    #ifdef AT_BEAM
    {
      vec3 bn = normalize(cross(dFdx(vAtPos), dFdy(vAtPos)));
      float facing = abs(dot(bn, atRay));
      diffuseColor.a *= facing * facing * smoothstep(0.0, 6.0, atDist);
    }
    #endif
  #else
    outgoingLight = mix(outgoingLight, atmosColor(atRay), atFog);
  #endif
#include <opaque_fragment>`,
    );
    shader.fragmentShader = head + fs;
  };
  material.customProgramCacheKey = () => 'sol-atmos|' + (sprite ? 's' : '') + defines.join('');
  return material;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Woda
// ─────────────────────────────────────────────────────────────────────────────

const WATER_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uWaveScale;
uniform vec3 uSonarOrigin;
uniform float uSonarRadius;
uniform float uSonarAlpha;

varying vec3 vWorldPos;
varying float vWave;

// fala Gerstnera: xy = kierunek, z = liczba falowa, w = amplituda
vec3 gerstner(vec2 p, vec4 w, float speed) {
  float ph = dot(p, w.xy) * w.z + uTime * speed;
  return vec3(w.xy * cos(ph) * w.w * 1.6, sin(ph) * w.w).xzy;
}

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 p = wp.xz;
  vec3 d = gerstner(p, vec4(0.89, 0.45, 0.105, 0.075), 0.62)
         + gerstner(p, vec4(-0.33, 0.94, 0.148, 0.055), 0.78)
         + gerstner(p, vec4(0.62, -0.78, 0.213, 0.034), 1.05);
  d *= uWaveScale;

  // pierscien sonaru: niski, gladki garb
  float dr = distance(p, uSonarOrigin.xz) - uSonarRadius;
  float hump = exp(-(dr * dr) / 14.0) * uSonarAlpha;
  d.y += hump * 0.16;

  wp.xyz += d;
  vWorldPos = wp.xyz;
  vWave = d.y / 0.164;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uWaterLevel;
uniform vec3 uSunDirection;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uFoamColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uSunColor;

uniform vec3 uSonarOrigin;
uniform float uSonarRadius;
uniform float uSonarAlpha;
uniform vec3 uSonarColorA;
uniform vec3 uSonarColorB;

uniform sampler2D uHeightTex;
uniform vec4 uHeightRect;    // minX, minZ, sizeX, sizeZ
uniform vec2 uHeightDecode;  // scale, offset
uniform float uHasHeightMap;

varying vec3 vWorldPos;
varying float vWave;

${NOISE_GLSL}
${ATMOSPHERE_GLSL}
${SKY_GLSL}

float terrainAt(vec2 p) {
  vec2 uv = (p - uHeightRect.xy) / uHeightRect.zw;
  vec2 q = abs(uv - 0.5);
  float inside = step(max(q.x, q.y), 0.498);
  return mix(-3.0, texture2D(uHeightTex, uv).r * uHeightDecode.x + uHeightDecode.y, inside);
}

// siatka zalamanego swiatla na dnie plycizny: grzbiety dwoch plynacych szumow
float caustics(vec2 p, float t) {
  vec2 w = vec2(vnoise(p * 0.55 + t * 0.21), vnoise(p * 0.55 - t * 0.17 + 9.0)) * 1.5;
  float a = 1.0 - abs(vnoise(p * 1.15 + w + vec2(t * 0.24, t * 0.1)) * 2.0 - 1.0);
  float b = 1.0 - abs(vnoise(p.yx * 1.45 - w + vec2(-t * 0.19, t * 0.22) + 4.3) * 2.0 - 1.0);
  return pow(a, 7.0) + pow(b, 7.0) + pow(a * b, 3.0) * 1.4;
}

// szum z analityczna pochodna: (dn/dx, dn/dy)
vec2 noiseSlope(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  float k = a - b - c + d;
  return du * vec2(b - a + k * u.y, c - a + k * u.x);
}

vec2 waveSlope(vec2 p, float t, float detail) {
  vec2 s = vec2(0.0);
  s += vec2(0.89, 0.45) * 0.0079 * cos(dot(p, vec2(0.89, 0.45)) * 0.105 + t * 0.62);
  s += vec2(-0.33, 0.94) * 0.0081 * cos(dot(p, vec2(-0.33, 0.94)) * 0.148 + t * 0.78);
  s += vec2(0.62, -0.78) * 0.0072 * cos(dot(p, vec2(0.62, -0.78)) * 0.213 + t * 1.05);
  s += vec2(0.98, -0.20) * 0.016 * cos(dot(p, vec2(0.98, -0.20)) * 0.61 + t * 1.6);
  s += vec2(0.55, 0.83) * 0.015 * cos(dot(p, vec2(0.55, 0.83)) * 0.93 - t * 1.9);
  // zmarszczki wiatrowe: trzy warstwy szumu plynace w roznych kierunkach
  vec2 w1 = vec2(0.32, -0.21) * t;
  s += noiseSlope(p * vec2(0.34, 0.52) + w1) * 0.055;
  // drobne warstwy w oddali maja nachylenie ponizej progu widocznosci
  if (detail > 0.04) s += noiseSlope(p.yx * vec2(1.35, 0.95) - w1 * 1.9 + 4.7) * 0.060 * detail;
  if (detail > 0.16) s += noiseSlope(p * vec2(2.9, 3.7) + w1.yx * 3.1 + 9.2) * 0.040 * detail * detail;
  return s;
}

void main() {
  vec2 p = vWorldPos.xz;
  float t = uTime;
  vec3 toCam = cameraPosition - vWorldPos;
  float camDist = length(toCam);
  vec3 V = toCam / camDist;
  vec3 L = normalize(uSunDirection);
  float detail = exp(-camDist * 0.011);

  // za kurtyna mgly nie ma czego liczyc: sama barwa powietrza
  float fogF = atmosAmount(vWorldPos, camDist);
  if (fogF > 0.992) {
    gl_FragColor = vec4(atmosColor(-V), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }

  // glebokosc i odleglosc od brzegu (glebokosc / nachylenie dna)
  float depth = 3.0;
  float shoreDist = 40.0;
  if (uHasHeightMap > 0.5) {
    depth = uWaterLevel - terrainAt(p);
    if (depth < 3.0) {
      const float e = 2.8;
      vec2 grad = vec2(terrainAt(p + vec2(e, 0.0)) - terrainAt(p - vec2(e, 0.0)), terrainAt(p + vec2(0.0, e)) - terrainAt(p - vec2(0.0, e))) / (2.0 * e);
      shoreDist = depth / max(length(grad), 0.035);
    }
  }

  // spokojne i zmarszczone laty (powiewy wiatru na tafli)
  float gust = smoothstep(0.30, 0.72, vnoise(p * 0.017 + vec2(t * 0.022, -t * 0.013)) * 0.7 + vnoise(p * 0.06 - t * 0.03) * 0.3);
  vec2 slope = waveSlope(p, t, detail) * mix(0.42, 1.22, gust);

  // sonar: precyzyjna zmarszczka zalamujaca odbicie
  vec2 d2 = p - uSonarOrigin.xz;
  float dR = length(d2);
  float dr = dR - uSonarRadius;
  float packet = exp(-(dr * dr) / 7.0) * uSonarAlpha;
  slope += d2 / max(dR, 0.001) * cos(dr * 2.4) * packet * 0.22;

  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  float NoV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = 0.022 + 0.978 * pow(1.0 - NoV, 5.0);
  fresnel = mix(fresnel, 0.62, smoothstep(60.0, 520.0, camDist) * 0.35);
  // w oddali jeden piksel obejmuje wiele fal: widac ich zwrocone ku nam stoki, a nie lustro z pasem mgly
  float rough01 = smoothstep(120.0, 900.0, camDist);
  fresnel = mix(fresnel, min(fresnel, 0.46), rough01);

  // odbicie nieba z chmurami, lekko rozciagniete w pionie
  vec3 R = reflect(-V, normalize(vec3(-slope.x, 1.35, -slope.y)));
  R.y = abs(R.y) + 0.004 + 0.16 * rough01;
  R = normalize(R);
  vec3 refl = skyGradient(R, uSkyZenith, uSkyHorizon);
  vec2 cuv = R.xz / (R.y + 0.22) * vec2(0.62, 0.98) + vec2(t * 0.006, t * 0.0035);
  float cn = cloudFbm(cuv * 1.05);
  float cl = smoothstep(0.42, 0.72, cn);
  float rs = max(dot(R, L), 0.0);
  if (cl > 0.0) {
    // podswietlone krawedzie lawic: gestosc siegnieta raz jeszcze w strone slonca
    float edge = clamp((cn - vnoise((cuv + normalize(L.xz) * 0.22) * 1.05) * 0.5 - 0.24) * 3.2 + 0.4, 0.0, 1.0) * uAtClear;
    vec3 cloudCol = mix(vec3(0.15, 0.185, 0.23), vec3(0.82, 0.53, 0.29), clamp(0.12 + edge * 0.42 + 0.7 * pow(rs, 2.0), 0.0, 1.0)) * uAtTint;
    refl = mix(refl, cloudCol, cl * smoothstep(0.015, 0.16, R.y) * 0.68);
  }
  // odbita tarcza niskiego slonca: cieply trzon i szeroka aureola
  refl += uSunColor * vec3(1.0, 0.66, 0.34) * (pow(rs, 220.0) * 2.6 + pow(rs, 26.0) * 0.30) * uAtClear * (1.0 - cl * 0.5);

  // odbicie brzegow: marsz odbitego promienia po heightmapie
  if (uHasHeightMap > 0.5 && camDist < 260.0) {
    float bank = 0.0;
    float st = 2.5;
    for (int i = 0; i < 5; i++) {
      vec3 q = vWorldPos + R * st;
      bank = max(bank, smoothstep(-0.15, 0.5, terrainAt(q.xz) - q.y) * (1.0 - float(i) * 0.13));
      st *= 2.1;
    }
    refl = mix(refl, vec3(0.045, 0.043, 0.030) + atmosColor(R) * 0.05, bank * 0.86);
  }

  // ton: glebia, swiatlo przechodzace przez grzbiety fal, zloty mul na plyciznie
  // czerwien ginie w wodzie pierwsza: od zlotego piasku przez butelkowa zielen po granatowa glebine
  vec3 absorb = exp(-max(depth, 0.0) * vec3(1.35, 0.62, 0.50));
  vec3 body = mix(uDeepColor, uShallowColor * vec3(1.42, 1.22, 0.92), absorb) * mix(vec3(1.0), uAtTint, 0.4);
  body = mix(body, uDeepColor * vec3(0.50, 0.66, 0.84), smoothstep(2.2, 6.0, depth) * 0.7);
  if (depth < 1.7 && camDist < 90.0) {
    float ca = caustics(p + slope * 5.0, t);
    body += uSunColor * vec3(0.62, 0.60, 0.36) * ca * smoothstep(0.02, 0.22, depth) * (1.0 - smoothstep(0.5, 1.7, depth)) * (1.0 - smoothstep(35.0, 90.0, camDist)) * (0.05 + 0.15 * uAtClear);
  }
  body *= 0.8 + 0.3 * vnoise(p * 0.045 + t * 0.012);
  float sss = pow(max(dot(-V, vec3(L.x, 0.0, L.z)), 0.0), 3.0) * smoothstep(-0.2, 1.0, vWave + slope.x * 6.0);
  body += vec3(0.10, 0.12, 0.055) * sss * uAtClear;

  vec3 col = mix(body, refl, clamp(fresnel, 0.0, 1.0));

  // sciezka slonca: szeroka poswiata + pojedyncze iskry na zmarszczkach
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float rough = mix(180.0, 60.0, smoothstep(20.0, 320.0, camDist));
  float sheen = pow(nh, rough) * 0.75;
  float spark = smoothstep(0.55, 1.0, pow(nh, 900.0)) * detail * 5.0;
  float twinkle = pow(nh, 46.0) * detail * 4.0;
  if (twinkle > 0.002) twinkle *= smoothstep(0.80, 0.97, vnoise(p * 5.5 + vec2(t * 1.5, -t * 1.1)));
  // dalekie luski blasku ukladaja sie w swietlna droge ku sloncu
  float lane = pow(max(dot(safeDir(-V.xz), safeDir(L.xz)), 0.0), 28.0) * smoothstep(0.42, 0.06, V.y);
  float path = lane * smoothstep(14.0, 70.0, camDist) * 1.15;
  if (path > 0.002) path *= smoothstep(0.60, 0.92, vnoise(vec2(dot(p, normalize(L.xz)) * 0.34, dot(p, vec2(-L.z, L.x)) * 1.5) + vec2(t * 0.9, t * 0.35)));
  col += uSunColor * vec3(1.0, 0.72, 0.40) * (sheen * 1.35 + spark * 1.3 + twinkle * 1.25 + path) * uAtClear;

  // organiczna piana: dwa jezyki fali naplywajace na brzeg + koronkowe resztki
  float foam = 0.0;
  if (uHasHeightMap > 0.5 && depth < 3.0) {
    float n1 = vnoise(p * 0.9 + vec2(t * 0.16, -t * 0.11));
    float n2 = vnoise(p * 3.1 - vec2(t * 0.22, t * 0.1));
    float lace = 1.0 - abs(n1 * 0.62 + n2 * 0.38 - 0.5) * 4.6;
    float edge = shoreDist + (n1 - 0.5) * 1.3;
    float swash = 0.55 + 0.45 * sin(t * 0.7 + vnoise(p * 0.08) * 9.0);
    float rimLine = smoothstep(0.55, 0.08, abs(edge - 0.25 - swash * 0.55)) * (0.45 + 0.55 * n2);
    float second = smoothstep(0.5, 0.0, abs(edge - 2.3 - swash * 1.3)) * smoothstep(0.42, 0.7, n1) * 0.5;
    float residue = smoothstep(0.25, 0.95, lace) * smoothstep(4.2, 0.3, shoreDist) * 0.24;
    foam = clamp((rimLine * 0.72 + second + residue) * smoothstep(-0.7, 0.05, depth), 0.0, 1.0);
  }
  vec3 foamCol = uFoamColor * (0.36 + 0.3 * uAtClear * max(dot(normalize(vec3(-slope.x, 0.6, -slope.y)), L), 0.0) + 0.12) * mix(vec3(1.0), uAtTint, 0.5);
  col = mix(col, foamCol, foam * 0.8);

  // sonar na wodzie: ostre czolo, krotki ogon, cichsze echo wtorne
  float line = 0.0;
  if (uSonarAlpha > 0.0) {
    line = exp(-(dr * dr) / 0.05);
    float tail = step(dr, 0.0) * exp(min(dr, 0.0) / 4.0);
    float echo = exp(-(dr + 7.0) * (dr + 7.0) / 0.09) * 0.32;
    float gl = 0.7 + 0.3 * vnoise(p * 1.4 + t);
    col += (uSonarColorA * (line * 1.25 + packet * 0.12) + uSonarColorB * (tail * 0.16 + echo)) * gl * uSonarAlpha;
  }

  col = mix(col, atmosColor(-V), fogF);

  // przejrzystosc: brzeg rozplywa sie w piasku, glebia jest nieprzenikniona
  float alpha = 0.92;
  if (uHasHeightMap > 0.5) {
    alpha = mix(0.34, 0.985, 1.0 - exp(-max(depth, 0.0) * 1.9));
    alpha = max(alpha, fresnel * 0.9) * smoothstep(-0.10, 0.10, depth);
  }
  alpha = clamp(alpha + foam * 0.55 + (line + packet * 0.2) * uSonarAlpha, 0.0, 1.0);
  alpha = max(alpha, fogF);
  if (uHasHeightMap > 0.5) alpha *= smoothstep(-0.16, 0.10, depth); // miekki brzeg niezalezny od trojkatow terenu

  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface WaterMaterialOptions {
  /** Heightmapa terenu (createTerrainHeightTexture). Bez niej woda korzysta z proceduralnej piany. */
  heightTexture?: THREE.Texture | null;
  /** Połowa boku obszaru pokrytego heightmapą (świat jest kwadratem [-half, +half]). */
  heightHalfSize?: number;
  /** Rozdzielczość heightmapy, gdy jej skrajne teksele leżą dokładnie na ±heightHalfSize (węzły siatki terenu). */
  heightVertices?: number;
  sunDirection?: THREE.Vector3;
  fogColor?: THREE.ColorRepresentation;
  fogDensity?: number;
}

function makeDummyHeightTexture(): THREE.DataTexture {
  const data = new Uint8Array([128, 128, 128, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Materiał wody. Uniformy aktualizowane przez silnik:
 *   uTime, uWaterLevel (aktualny poziom tafli w y),
 *   uSonarOrigin (vec3 — punkt wybuchu sonaru), uSonarRadius, uSonarAlpha (0..1).
 */
export function createWaterMaterial(options: WaterMaterialOptions = {}): THREE.ShaderMaterial {
  if (options.fogColor !== undefined) ATMOSPHERE.uAtFog.value.set(options.fogColor);
  if (options.fogDensity !== undefined) ATMOSPHERE.uAtDensity.value = options.fogDensity;
  const world = options.heightHalfSize ?? 500;
  // teksel-węzeł leży w środku teksela, więc prostokąt UV wystaje o pół oczka poza świat
  const half = options.heightVertices ? (world * options.heightVertices) / (options.heightVertices - 1) : world;
  const hasMap = !!options.heightTexture;
  const material = new THREE.ShaderMaterial({
    name: 'SolWaterMaterial',
    uniforms: {
      ...ATMOSPHERE,
      uTime: { value: 0 },
      uWaveScale: { value: 1 },
      uWaterLevel: { value: 4.8 },
      uSunDirection: { value: (options.sunDirection ?? SUN_DIRECTION).clone() },
      uDeepColor: { value: new THREE.Color(PALETTE.waterDeep) },
      uShallowColor: { value: new THREE.Color(PALETTE.waterShallow) },
      uFoamColor: { value: new THREE.Color(PALETTE.foam) },
      uSkyZenith: { value: new THREE.Color(PALETTE.skyZenith) },
      uSkyHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
      uSunColor: { value: new THREE.Color(PALETTE.sunColor) },
      uSonarOrigin: { value: new THREE.Vector3(0, 0, 0) },
      uSonarRadius: { value: 0 },
      uSonarAlpha: { value: 0 },
      uSonarColorA: { value: new THREE.Color(0xe8c47a) },
      uSonarColorB: { value: new THREE.Color(0x7fa872) },
      uHeightTex: { value: options.heightTexture ?? makeDummyHeightTexture() },
      uHeightRect: { value: new THREE.Vector4(-half, -half, half * 2, half * 2) },
      uHeightDecode: { value: new THREE.Vector2(HEIGHT_DECODE.scale, HEIGHT_DECODE.offset) },
      uHasHeightMap: { value: hasMap ? 1 : 0 },
    },
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    fog: false,
    side: THREE.FrontSide,
  });
  return material;
}

/** Siatka tafli wody w płaszczyźnie XZ (y = 0), wyśrodkowana w (0, 0). */
export function createWaterGeometry(size = 1700, segments = 200): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generuje heightmapę terenu (THREE.RedFormat, half float — bez schodków na linii brzegu) pokrywającą kwadrat [-halfSize, halfSize]².
 * Wartość zdekodowana: h = texel * 16 - 4 (metry). Rozmiar 384 daje ok. 2.6 m na piksel przy 1000 m.
 */
export function createTerrainHeightTexture(
  sample: (x: number, z: number) => number,
  halfSize = 500,
  size = 384,
): THREE.DataTexture {
  const data = new Uint16Array(size * size);
  for (let iy = 0; iy < size; iy++) {
    const z = -halfSize + ((iy + 0.5) / size) * halfSize * 2;
    for (let ix = 0; ix < size; ix++) {
      const x = -halfSize + ((ix + 0.5) / size) * halfSize * 2;
      const h = sample(x, z);
      const v = (h - HEIGHT_DECODE.offset) / HEIGHT_DECODE.scale;
      data[iy * size + ix] = THREE.DataUtils.toHalfFloat(Math.min(1, Math.max(0, v)));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Heightmapa z gotowej siatki wysokości (wiersze wzdłuż z): bez ponownego próbkowania terenu. */
export function createHeightTextureFromGrid(heights: Float32Array, size: number): THREE.DataTexture {
  const data = new Uint16Array(size * size);
  for (let i = 0; i < data.length; i++) {
    data[i] = THREE.DataUtils.toHalfFloat(Math.min(1, Math.max(0, (heights[i] - HEIGHT_DECODE.offset) / HEIGHT_DECODE.scale)));
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Pierścień sonaru
// ─────────────────────────────────────────────────────────────────────────────

const SONAR_RING_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SONAR_RING_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uProgress;
uniform float uRadius;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec2 vUv;

${NOISE_GLSL}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  // odleglosc za czolem fali, w metrach swiata; grubosc nie rosnie wiec z promieniem
  float R = max(uRadius, 1.0);
  float front = 1.0 - 0.6 / R;
  float back = (front - r) * R;
  float aa = max(fwidth(back), 0.02);
  float ang = atan(p.y, p.x);

  // cisnienie fali nie jest rowne na calym obwodzie — bardzo subtelnie
  float breath = 0.78 + 0.22 * vnoise(vec2(ang * 5.0 + 20.0, uTime * 0.8));

  // czolo: ostra, jasna nitka z miekka otoczka
  float core = smoothstep(0.075 + aa, 0.03, abs(back));
  float bloom = exp(-abs(back) / 0.42) * 0.30;
  // ogon: jednostronne wygaszanie za czolem
  float tail = step(0.0, back) * exp(-back / (2.4 + 3.0 * uProgress)) * 0.15;
  // echo wtorne (slabsze, zielone) i trzeciorzedne — ledwie wlos
  float e1 = back - 7.0;
  float e2 = back - 15.0;
  float echo = smoothstep(0.05 + aa, 0.015, abs(e1)) * 0.34 + exp(-abs(e1) / 0.5) * 0.07;
  echo += smoothstep(0.04 + aa, 0.01, abs(e2)) * 0.13;
  // podzialka hydrofonu: krotkie, wlosowe kreski tuz za czolem
  float deg = ang * 57.29578 / 6.0;
  float tickW = fwidth(deg) + 0.012;
  float tick = smoothstep(tickW, tickW * 0.35, abs(fract(deg + 0.5) - 0.5));
  tick *= smoothstep(0.35, 0.5, back) * smoothstep(1.25, 1.05, back) * 0.26 * smoothstep(6.0, 16.0, R);

  float warm = core + bloom;
  float green = tail + echo + tick;
  float a = (warm + green) * breath * uOpacity;
  a *= smoothstep(1.0, 1.0 - 0.15 / R, r);
  if (a < 0.003) discard;
  vec3 col = mix(uColorB, uColorA, clamp(warm / max(warm + green, 1e-3), 0.0, 1.0));
  gl_FragColor = vec4(col * (1.0 + core * 0.9), min(a, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Materiał ekspandującego pierścienia sonaru. Nakładany na płaszczyznę 2×2 (skalowaną do promienia)
 * leżącą płasko (rotacja X = -PI/2). Uniformy:
 *   uTime, uOpacity (0..1 — silnik wygasza w czasie), uProgress (0..1 — faza rozwinięcia),
 *   uRadius (promień w metrach — utrzymuje stałą, cienką grubość czoła fali).
 */
export function createSonarRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SolSonarRingMaterial',
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uProgress: { value: 0 },
      uRadius: { value: 40 },
      uColorA: { value: new THREE.Color(0xe8c47a) },
      uColorB: { value: new THREE.Color(0x7fa872) },
    },
    vertexShader: SONAR_RING_VERTEX,
    fragmentShader: SONAR_RING_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: true,
    fog: false,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Cząsteczki popiołu i soli
// ─────────────────────────────────────────────────────────────────────────────

const MOTES_VERTEX = /* glsl */ `
attribute vec3 aBase;
attribute vec4 aSeed;

uniform float uTime;
uniform vec3 uCameraPos;
uniform vec3 uVolume;
uniform vec3 uWind;
uniform float uPixelRatio;
uniform float uSize;
uniform float uOpacity;
uniform vec3 uColorAsh;
uniform vec3 uColorWarm;
uniform vec3 uColorGreen;

varying vec3 vColor;
varying float vAlpha;

void main() {
  // dryf: wiatr + powolne opadanie/wznoszenie + kolysanie
  vec3 drift = uWind * (0.55 + 0.75 * aSeed.y) + vec3(0.0, 0.2 * (aSeed.z - 0.65), 0.0);
  vec3 p = aBase * uVolume + drift * uTime;
  p.x += sin(uTime * 0.55 + aSeed.x * 39.0) * 0.9;
  p.z += cos(uTime * 0.47 + aSeed.z * 31.0) * 0.9;
  p.y += sin(uTime * 0.8 + aSeed.w * 23.0) * 0.4;

  // nieskonczone zawijanie wokol kamery
  p = mod(p - uCameraPos + uVolume * 0.5, uVolume) - uVolume * 0.5 + uCameraPos;

  vec4 mv = viewMatrix * vec4(p, 1.0);
  float dist = max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * (0.55 + aSeed.w * 0.9) * uPixelRatio * 34.0 / dist, 1.0, 26.0);

  vec3 col = uColorAsh;
  if (aSeed.x > 0.9) {
    col = uColorGreen;
  } else if (aSeed.x > 0.69) {
    col = uColorWarm;
  }
  vColor = col * (0.65 + 0.6 * aSeed.z);

  float nearFade = smoothstep(0.5, 2.2, dist);
  float farFade = 1.0 - smoothstep(uVolume.x * 0.32, uVolume.x * 0.5, dist);
  vAlpha = nearFade * farFade * uOpacity * (0.45 + 0.55 * aSeed.y);
}
`;

const MOTES_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float core = smoothstep(0.22, 0.0, d);
  float glow = smoothstep(0.5, 0.05, d);
  float a = (glow * 0.55 + core * 0.85) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface MotesMaterialOptions {
  volume?: { x: number; y: number; z: number };
  wind?: { x: number; y: number; z: number };
  colorAsh?: THREE.ColorRepresentation;
  colorWarm?: THREE.ColorRepresentation;
  colorGreen?: THREE.ColorRepresentation;
}

/**
 * Materiał unoszących się drobinek (THREE.Points). Uniformy aktualizowane przez silnik:
 *   uTime, uCameraPos, uPixelRatio; opcjonalnie uOpacity / uSize / uWind.
 */
export function createMotesMaterial(options: MotesMaterialOptions = {}): THREE.ShaderMaterial {
  const v = options.volume ?? { x: 120, y: 30, z: 120 };
  const w = options.wind ?? { x: 0.75, y: 0, z: 0.32 };
  return new THREE.ShaderMaterial({
    name: 'SolMotesMaterial',
    uniforms: {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3(0, 8, 0) },
      uVolume: { value: new THREE.Vector3(v.x, v.y, v.z) },
      uWind: { value: new THREE.Vector3(w.x, w.y, w.z) },
      uPixelRatio: { value: 1 },
      uSize: { value: 1.15 },
      uOpacity: { value: 0.9 },
      uColorAsh: { value: new THREE.Color(options.colorAsh ?? PALETTE.ash) },
      uColorWarm: { value: new THREE.Color(options.colorWarm ?? PALETTE.moteWarm) },
      uColorGreen: { value: new THREE.Color(options.colorGreen ?? PALETTE.moteGreen) },
    },
    vertexShader: MOTES_VERTEX,
    fragmentShader: MOTES_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: true,
    fog: false,
  });
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Geometria cząsteczek (atrybuty aBase, aSeed; pozycje zerowe — shader liczy wszystko z kamery). */
export function createMotesGeometry(count = 1500, seed = 20261122): THREE.BufferGeometry {
  const rand = seededRandom(seed);
  const positions = new Float32Array(count * 3);
  const base = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    base[i * 3 + 0] = rand();
    base[i * 3 + 1] = rand();
    base[i * 3 + 2] = rand();
    seeds[i * 4 + 0] = rand();
    seeds[i * 4 + 1] = rand();
    seeds[i * 4 + 2] = rand();
    seeds[i * 4 + 3] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aBase', new THREE.BufferAttribute(base, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return geo;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Niebo
// ─────────────────────────────────────────────────────────────────────────────

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uSunDirection;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform float uTime;
varying vec3 vDir;

${NOISE_GLSL}
${ATMOSPHERE_GLSL}
${SKY_GLSL}

// grzbiet wzgorz: wysokosc katowa w funkcji azymutu
float ridge(vec2 a, float f, float seed) {
  vec2 q = a * f + seed;
  return vnoise(q) * 0.6 + vnoise(q * 2.3 + 5.0) * 0.27 + vnoise(q * 5.9 + 2.0) * 0.13;
}

float noise3(vec3 p) {
  float z = floor(p.z), f = fract(p.z);
  f = f * f * (3.0 - 2.0 * f);
  return mix(vnoise(p.xy + z * vec2(37.1, 17.7)), vnoise(p.xy + (z + 1.0) * vec2(37.1, 17.7)), f);
}

// klebiasta chmura widziana z boku: zarys z plaszczyzny nad glowa, ale szczegol liczony
// na sferze (rowny we wszystkich kierunkach na ekranie), wiec brzegi sa kalafiorowe, nie rozmazane
float cloudBody(vec3 d, float detail) {
  float h = max(d.y, 0.0);
  vec2 c = d.xz / (h + 0.42);
  float n = cloudFbm(c * 1.75 + uTime * vec2(0.0062, 0.0030) + 3.3);
  vec3 q = vec3(d.x, d.y * 1.35, d.z) * 6.5 + vec3(uTime * 0.010, 0.0, 4.0);
  float a = (1.0 - abs(noise3(q) * 2.0 - 1.0)) * 0.50;
  a += (1.0 - abs(noise3(q * 2.17 + 4.7) * 2.0 - 1.0)) * 0.28;
  if (detail > 0.0) a += (1.0 - abs(noise3(q * 4.7 + 9.1) * 2.0 - 1.0)) * 0.15 + noise3(q * 10.3) * 0.07;
  else a += 0.14;
  return n + (a - 0.62) * 0.33;
}

void main() {
  vec3 dir = normalize(vDir);
  vec3 sun = normalize(uSunDirection);
  float h = dir.y;
  float sd = max(dot(dir, sun), 0.0);
  vec3 col = skyGradient(dir, uZenith, uHorizon);

  // tarcza slonca za mgla: miekka krawedz, potrojna aureola
  float disc = smoothstep(0.99895, 0.99945, sd);
  float halo = pow(sd, 900.0) * 0.85 + pow(sd, 130.0) * 0.36 + pow(sd, 22.0) * 0.16;
  vec3 sunCol = uSunColor * vec3(1.0, 0.80, 0.52);
  col += sunCol * (disc * 1.7 + halo) * uAtClear;

  if (h > 0.004) {
    vec2 toSun = normalize(sun.xz);
    // 1. wysokie, wlokniste cirrusy
    vec2 c1 = dir.xz / (h + 0.30);
    float ci = smoothstep(0.06, 0.4, h);
    if (ci > 0.0) ci *= smoothstep(0.50, 0.86, cloudFbm(vec2(dot(c1, vec2(0.82, 0.57)) * 0.7, dot(c1, vec2(-0.57, 0.82)) * 3.4) + uTime * vec2(0.004, 0.0015)));
    vec3 cirrus = mix(uCloudLit * 0.62, uCloudLit * vec3(1.12, 0.92, 0.70), pow(sd, 1.5)) * uAtTint;
    col = mix(col, cirrus, ci * 0.30);

    // 2. klebiaste chmury; druga probka lezy blizej slonca i zenitu, stad jasne czuby i ciemne spody
    float cover = mix(0.44, 0.535, uAtClear);
    float body = cloudBody(dir, 1.0);
    if (body > cover) {
    float dens = smoothstep(cover, cover + mix(0.18, 0.115, uAtClear), body);
    float toward = cloudBody(normalize(dir + vec3(toSun.x * 0.05, 0.075, toSun.y * 0.05)), 0.0);
    float litSide = clamp((body - toward) * 2.6 + 0.52, 0.0, 1.0);
    float thick = smoothstep(cover + 0.03, cover + 0.30, body);
    float rim = 1.0 - smoothstep(cover + 0.03, cover + 0.20, body);
    vec3 shadeC = uCloudShade * mix(vec3(0.74, 0.80, 0.92), vec3(0.90, 0.78, 0.68), sd) * uAtTint;
    vec3 litC = mix(uCloudLit * vec3(1.10, 1.07, 1.05), uSunColor * vec3(1.08, 0.82, 0.58), 0.12 + 0.66 * pow(sd, 1.6)) * uAtTint;
    vec3 cc = mix(shadeC, litC, litSide * mix(0.45, 1.0, uAtClear) * (1.0 - 0.25 * thick * (1.0 - litSide)));
    // ciemniejsze brzuchy: nad glowa widac spod, przy horyzoncie bok chmury
    cc *= 1.0 - 0.18 * thick * smoothstep(0.25, 0.8, h);
    cc += sunCol * rim * (0.04 + 0.42 * pow(sd, 5.0)) * uAtClear;
    // perspektywa powietrzna: dalekie chmury blakna w kolor nieba
    cc = mix(col, cc, smoothstep(0.02, 0.26, h) * 0.45 + 0.55);
    col = mix(col, cc, dens * smoothstep(0.02, 0.10, h) * 0.96);
    }

    // 3. niskie, plaskie pasma tuz nad horyzontem
    if (h < 0.24) {
    float az = atan(dir.x, dir.z);
    float st = cloudFbm(vec2(az * 3.2 + uTime * 0.004, h * 46.0));
    // kąt przeskakuje z +PI na -PI: łączymy oba końce, żeby niebo nie miało cięcia
    float seam = smoothstep(2.55, 3.14159, abs(az)) * 0.5;
    if (seam > 0.0) st = mix(st, cloudFbm(vec2((az - sign(az) * 6.28318) * 3.2 + uTime * 0.004, h * 46.0)), seam);
    float band = smoothstep(0.52, 0.74, st) * smoothstep(0.012, 0.05, h) * (1.0 - smoothstep(0.10, 0.24, h));
    vec3 bandC = mix(uCloudShade * vec3(0.62, 0.70, 0.86), uSunColor * vec3(0.95, 0.50, 0.28), pow(sd, 2.2) * uAtClear + 0.12) * uAtTint;
    col = mix(col, bandC, band * 0.22);
    }
  }

  // pulap: przy pelnym zachmurzeniu blekit i obloki znikaja, zostaje poklebiona szarosc w kolorze mgly
  if (uAtVeil > 0.0 && h > 0.0) {
    vec2 cp = dir.xz / (h + 0.42);
    float lump = cloudFbm(cp * 1.4 + uTime * vec2(0.012, 0.006)) * 0.65 + vnoise(cp * 5.3 + uTime * vec2(0.02, 0.01)) * 0.35;
    col = mix(col, uAtDeck * mix(1.12, 0.80, smoothstep(0.25, 0.75, lump) * smoothstep(0.03, 0.4, h)), uAtVeil * smoothstep(0.0, 0.09, h));
  }

  // trzy pasma odleglych wzgorz doliny — kazde blizsze ciemniejsze
  vec2 a = normalize(dir.xz + vec2(1e-5));
  vec2 flatDir = safeDir(dir.xz);
  vec3 air = atmosColor(vec3(flatDir.x, 0.0, flatDir.y));
  float aa = fwidth(h) + 0.0006;
  if (h < 0.1) { // najwyzszy grzbiet siega 0.088
  float r1 = 0.030 + 0.058 * ridge(a, 2.1, 3.0);
  float r2 = 0.012 + 0.052 * ridge(a, 3.3, 17.0);
  float r3 = -0.002 + 0.036 * ridge(a, 6.1, 41.0);
  float vis = mix(0.45, 1.0, uAtClear);
  col = mix(col, air * 0.86, smoothstep(r1 + aa, r1 - aa, h) * 0.62 * vis);
  col = mix(col, air * vec3(0.66, 0.70, 0.76), smoothstep(r2 + aa, r2 - aa, h) * 0.72 * vis);
  col = mix(col, air * vec3(0.47, 0.52, 0.58), smoothstep(r3 + aa, r3 - aa, h) * 0.80 * vis);
  }
  // opar u podnozy i zanik ponizej horyzontu
  col = mix(col, air, smoothstep(0.034, -0.012, h));

  // drobny dithering — bez pasm na gradiencie
  col += (hash21(gl_FragCoord.xy) - 0.5) * 0.006;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Materiał proceduralnego nieba (sfera 700–900 jednostek, BackSide, bez mgły). */
export function createSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SolSkyMaterial',
    uniforms: {
      ...ATMOSPHERE,
      uSunDirection: { value: SUN_DIRECTION.clone() },
      uZenith: { value: new THREE.Color(PALETTE.skyZenith) },
      uHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
      uSunColor: { value: new THREE.Color(PALETTE.sunColor) },
      uCloudLit: { value: new THREE.Color(PALETTE.cloudLit) },
      uCloudShade: { value: new THREE.Color(PALETTE.cloudShade) },
      uTime: { value: 0 },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    transparent: false,
    toneMapped: true,
  });
}

/** Geometria kopuły nieba (sfera o promieniu ~820). */
export function createSkyGeometry(radius = 820): THREE.SphereGeometry {
  return new THREE.SphereGeometry(radius, 48, 24);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Dym z kominów
// ─────────────────────────────────────────────────────────────────────────────

const SMOKE_VERTEX = /* glsl */ `
attribute vec3 aSource;
attribute vec3 aPuff; // faza, losowosc, sila
uniform float uAtTime;
varying vec2 vUv;
varying float vLife;
varying float vAlpha;
varying vec3 vAtPos;

void main() {
  float life = fract(uAtTime * (0.050 + aPuff.y * 0.016) + aPuff.x);
  float up = 1.0 - exp(-life * 1.6);
  vec3 c = aSource;
  c.y += up * (6.2 + aPuff.y * 2.6);
  // slup dymu kladzie sie z wiatrem
  c.xz += vec2(0.92, 0.39) * (life * life * 8.5 + life * 0.8);
  c.x += sin(life * 9.0 + aPuff.x * 40.0 + uAtTime * 0.5) * 0.34 * life;
  c.z += cos(life * 7.0 + aPuff.x * 31.0) * 0.34 * life;
  float size = mix(0.42, 3.5, pow(life, 0.72)) * (0.8 + aPuff.y * 0.45);
  float rot = aPuff.x * 6.28 + life * (aPuff.y - 0.5) * 3.0;
  vec2 q = position.xy;
  q = mat2(cos(rot), sin(rot), -sin(rot), cos(rot)) * q * size;
  vec4 mv = viewMatrix * vec4(c, 1.0);
  mv.xy += q;
  vUv = uv;
  vLife = life;
  vAlpha = smoothstep(0.0, 0.07, life) * pow(max(1.0 - life, 0.0), 1.5) * aPuff.z;
  vAtPos = c;
  gl_Position = projectionMatrix * mv;
}
`;

const SMOKE_FRAGMENT = /* glsl */ `
uniform sampler2D uSmoke;
varying vec2 vUv;
varying float vLife;
varying float vAlpha;
varying vec3 vAtPos;
${ATMOSPHERE_GLSL}

void main() {
  vec4 tx = texture2D(uSmoke, vUv);
  float a = tx.a * vAlpha * 0.95;
  if (a < 0.004) discard;
  vec3 rd = vAtPos - cameraPosition;
  float dist = length(rd);
  rd /= dist;
  vec3 air = atmosColor(rd);
  float back = pow(max(dot(rd, uAtSunDir), 0.0), 3.0) * uAtClear;
  vec3 col = mix(vec3(0.15, 0.15, 0.17), air * 0.92, 0.30 + 0.45 * vLife) * (0.55 + 0.75 * tx.r) + uAtSunColor * back * 0.32;
  col = mix(col, air, atmosAmount(vAtPos, dist));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Materiał smug dymu (instancjonowane billboardy animowane w całości na GPU). */
export function createSmokeMaterial(smokeTexture: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SolSmokeMaterial',
    uniforms: { ...ATMOSPHERE, uSmoke: { value: smokeTexture } },
    vertexShader: SMOKE_VERTEX,
    fragmentShader: SMOKE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
}

/** Geometria dymu: `sources` = wyloty kominów w świecie, `strength` = gęstość 0..1. */
export function createSmokeGeometry(
  sources: ReadonlyArray<{ x: number; y: number; z: number; strength: number }>,
  puffs = 14,
): THREE.InstancedBufferGeometry {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  const n = sources.length * puffs;
  const src = new Float32Array(n * 3);
  const puff = new Float32Array(n * 3);
  const rand = seededRandom(1987);
  let k = 0;
  for (const s of sources) {
    const shift = rand();
    for (let i = 0; i < puffs; i++, k += 3) {
      src[k] = s.x;
      src[k + 1] = s.y;
      src[k + 2] = s.z;
      puff[k] = (i / puffs + shift) % 1;
      puff[k + 1] = rand();
      puff[k + 2] = s.strength;
    }
  }
  geo.setAttribute('aSource', new THREE.InstancedBufferAttribute(src, 3));
  geo.setAttribute('aPuff', new THREE.InstancedBufferAttribute(puff, 3));
  geo.instanceCount = n;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return geo;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Snopy słońca w mgle (God Rays)
// ─────────────────────────────────────────────────────────────────────────────

const GOD_RAYS_VERTEX = /* glsl */ `
attribute vec4 aShaft; // x, y, z podstawy, szerokosc
attribute vec3 aRay;   // dlugosc, sila, ziarno
uniform float uAtTime;
uniform vec3 uAtSunDir;
uniform float uAtClear;
uniform float uReach;
varying vec2 vUv;
varying float vPower;
varying float vSeed;
varying vec3 vAtPos;

void main() {
  vec3 base = aShaft.xyz;
  float d = distance(base.xz, cameraPosition.xz);
  float breath = 0.62 + 0.38 * sin(uAtTime * (0.13 + aRay.z * 0.11) + aRay.z * 41.0);
  vPower = aRay.y * breath * smoothstep(5.0, 26.0, d) * (1.0 - smoothstep(uReach * 0.62, uReach, d)) * smoothstep(0.2, 0.75, uAtClear);
  vUv = uv;
  vSeed = aRay.z;
  vAtPos = base;
  if (vPower < 0.004) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // poza zasiegiem: trojkat znika przed rasteryzacja
    return;
  }
  // snop biegnie ku sloncu, ale nigdy nie kladzie sie calkiem na ziemi
  vec3 axis = normalize(vec3(uAtSunDir.x, max(uAtSunDir.y, 0.62), uAtSunDir.z));
  vec3 side = normalize(cross(axis, cameraPosition - base));
  float w = aShaft.w * mix(0.72, 1.5, uv.y);
  vAtPos = base + axis * (uv.y * aRay.x - 1.5) + side * (uv.x - 0.5) * w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vAtPos, 1.0);
}
`;

const GOD_RAYS_FRAGMENT = /* glsl */ `
uniform float uAtTime;
uniform float uStrength;
varying vec2 vUv;
varying float vPower;
varying float vSeed;
varying vec3 vAtPos;
${NOISE_GLSL}
${ATMOSPHERE_GLSL}

void main() {
  float x = vUv.x * 2.0 - 1.0;
  float body = 1.0 - x * x;
  body *= body;
  // drobniejsze promyki wewnatrz snopa i plynacy w nich pyl
  float streak = 0.45 + 0.55 * vnoise(vec2(vUv.x * 7.0 + vSeed * 61.0, vUv.y * 0.6 + uAtTime * 0.035));
  float dust = 0.72 + 0.28 * vnoise(vec2(vUv.x * 4.0 + vSeed * 17.0, vUv.y * 6.0 - uAtTime * 0.10));
  float along = smoothstep(0.0, 0.16, vUv.y) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.25);
  vec3 ray = vAtPos - cameraPosition;
  float dist = length(ray);
  ray /= dist;
  float toSun = max(dot(ray, uAtSunDir), 0.0);
  float a = body * streak * dust * along * vPower * uStrength * (0.34 + 1.1 * toSun * toSun);
  a *= smoothstep(2.0, 12.0, dist) * (1.0 - atmosAmount(vAtPos, dist) * 0.55);
  if (a < 0.002) discard;
  gl_FragColor = vec4(uAtSunColor * vec3(1.0, 0.78, 0.50), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Snop słońca: `y` = grunt, `width`/`length` w metrach, `power` 0..1. */
export interface GodRaySource {
  x: number;
  y: number;
  z: number;
  width: number;
  length: number;
  power: number;
}

/** Jeden addytywny materiał dla wszystkich snopów (układ i wygaszanie liczy vertex shader). */
export function createGodRaysMaterial(options: { strength?: number; reach?: number } = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SolGodRaysMaterial',
    uniforms: { ...ATMOSPHERE, uStrength: { value: options.strength ?? 0.3 }, uReach: { value: options.reach ?? 300 } },
    vertexShader: GOD_RAYS_VERTEX,
    fragmentShader: GOD_RAYS_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
}

/** Instancjonowany prostokąt z atrybutami podanymi jako listy liczb. */
function instancedQuad(base: THREE.BufferGeometry, attributes: Record<string, { size: number; data: number[] }>, count: number): THREE.InstancedBufferGeometry {
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.attributes.position);
  geo.setAttribute('uv', base.attributes.uv);
  if (base.attributes.normal) geo.setAttribute('normal', base.attributes.normal);
  for (const [name, a] of Object.entries(attributes)) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(a.data), a.size));
  geo.instanceCount = count;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return geo;
}

export function createGodRaysGeometry(rays: readonly GodRaySource[]): THREE.InstancedBufferGeometry {
  const rand = seededRandom(4747);
  const shaft: number[] = [];
  const ray: number[] = [];
  for (const r of rays) {
    shaft.push(r.x, r.y, r.z, r.width);
    ray.push(r.length, r.power, rand());
  }
  return instancedQuad(new THREE.PlaneGeometry(1, 1), { aShaft: { size: 4, data: shaft }, aRay: { size: 3, data: ray } }, rays.length);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Niska mgła dolinna (Ground Mist)
// ─────────────────────────────────────────────────────────────────────────────

const MIST_HEIGHT_GLSL = /* glsl */ `
uniform sampler2D uHeightTex;
uniform vec4 uHeightRect;
uniform vec2 uHeightDecode;
float mistGround(vec2 p) {
  return max(texture2D(uHeightTex, (p - uHeightRect.xy) / uHeightRect.zw).r * uHeightDecode.x + uHeightDecode.y, uAtWater);
}
`;

const MIST_VERTEX = /* glsl */ `
attribute vec4 aPatch; // x, z w kaflu 0..1, warstwa, ziarno
uniform float uAtTime;
uniform float uSpan;
uniform float uLow;
varying vec2 vUv;
varying float vFade;
varying float vSeed;
varying vec3 vAtPos;
${ATMOSPHERE_GLSL}
${MIST_HEIGHT_GLSL}

void main() {
  // platy plyna z wiatrem i zawijaja sie wokol kamery, wiec kilkadziesiat starcza na caly swiat
  vec2 c = aPatch.xy * uSpan + vec2(0.92, 0.39) * uAtTime * (0.55 + aPatch.w * 0.7);
  c = mod(c - cameraPosition.xz + uSpan * 0.5, uSpan) - uSpan * 0.5 + cameraPosition.xz;
  float size = 58.0 + aPatch.w * 46.0;
  float ang = aPatch.w * 6.283;
  vec2 q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * position.xy * size;
  float lift = 0.45 + aPatch.z * 1.15;
  // plat dopasowuje sie do rzezby terenu: kazdy wierzcholek siedzi nad wlasnym gruntem
  float centre = mistGround(c);
  float y = mix(centre, mistGround(c + q), 0.82) + lift;
  vAtPos = vec3(c.x + q.x, y, c.y + q.y);
  vUv = uv;
  vSeed = aPatch.w;
  float d = distance(c, cameraPosition.xz);
  // mgla lezy w dolinach i nad woda, rzednie na wzgorzach
  vFade = (1.0 - smoothstep(uSpan * 0.30, uSpan * 0.48, d)) * (1.0 - 0.72 * smoothstep(3.5, 13.0, centre - max(uAtWater, uLow)));
  gl_Position = vFade < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vAtPos, 1.0);
}
`;

const MIST_FRAGMENT = /* glsl */ `
uniform float uAtTime;
uniform float uStrength;
varying vec2 vUv;
varying float vFade;
varying float vSeed;
varying vec3 vAtPos;
${NOISE_GLSL}
${ATMOSPHERE_GLSL}
${MIST_HEIGHT_GLSL}

void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float edge = 1.0 - dot(c, c);
  if (edge <= 0.0) discard;
  vec3 ray = vAtPos - cameraPosition;
  float dist = length(ray);
  ray /= dist;
  vec2 p = vAtPos.xz;
  float drift = uAtTime * 0.05;
  float n = vnoise(p * 0.052 + vec2(drift, -drift * 0.6) + vSeed * 9.0) * 0.62 + vnoise(p * 0.15 - vec2(drift * 1.7, drift) + vSeed * 23.0) * 0.38;
  float a = smoothstep(0.30, 0.80, n) * edge * edge;
  // rozplywa sie na styku z ziemia, pod nogami i gdy patrzymy wzdluz plata
  a *= smoothstep(0.0, 0.85, vAtPos.y - mistGround(p));
  a *= smoothstep(5.0, 20.0, dist) * smoothstep(0.015, 0.13, abs(ray.y));
  a *= vFade * uStrength * clamp(uAtDensity / 0.0024, 0.8, 1.5);
  if (a < 0.004) discard;
  float s = max(dot(ray, uAtSunDir), 0.0);
  vec3 col = atmosColor(ray) * 1.05 + uAtSunColor * vec3(1.0, 0.74, 0.46) * s * s * 0.22 * uAtClear;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface GroundMistOptions {
  /** Wysokość powierzchni (gruntu albo wody), nad którą leży mgła. */
  surface: (x: number, z: number) => number;
  /** Czy poziomem odniesienia dolin jest woda zalewu, a nie najniższy grunt w okolicy. */
  atReservoir: (x: number, z: number) => boolean;
  strength?: number;
  /** Bok kafla (m), w którym płaty zawijają się wokół kamery. */
  span?: number;
}

/** Oczka i bok mapki wysokości wokół kamery; zapas ponad zasięg płatów pozwala odświeżać ją co kilkadziesiąt metrów. */
const MIST_CELLS = 80, MIST_SIDE = 640;

/**
 * Mgła układa się na terenie całego świata, a nie samej doliny, więc nosi ze sobą małą mapkę wysokości wokół kamery.
 * `follow` dolicza ją po kilka rzędów na klatkę; po teleportacji liczy całość od razu.
 */
export function createGroundMistMaterial(options: GroundMistOptions): { material: THREE.ShaderMaterial; follow: (x: number, z: number) => void } {
  const n = MIST_CELLS, step = MIST_SIDE / n;
  const tex = new THREE.DataTexture(new Uint16Array(n * n), n, n, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  const rect = new THREE.Vector4(0, 0, MIST_SIDE, MIST_SIDE), decode = new THREE.Vector2(1, 0);
  const material = new THREE.ShaderMaterial({
    name: 'SolGroundMistMaterial',
    uniforms: {
      ...ATMOSPHERE,
      uHeightTex: { value: tex },
      uHeightRect: { value: rect },
      uHeightDecode: { value: decode },
      uLow: { value: -1000 },
      uStrength: { value: options.strength ?? 0.42 },
      uSpan: { value: options.span ?? 380 },
    },
    vertexShader: MIST_VERTEX,
    fragmentShader: MIST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const next = new Float32Array(n * n);
  let atX = 1e9, atZ = 1e9, toX = 0, toZ = 0, row = n;
  const follow = (x: number, z: number): void => {
    const jump = Math.max(Math.abs(x - atX), Math.abs(z - atZ));
    if (row >= n) {
      if (jump < 30) return;
      toX = x; toZ = z; row = 0;
    } else if (jump > 200 && Math.max(Math.abs(x - toX), Math.abs(z - toZ)) > 60) { toX = x; toZ = z; row = 0; }
    for (const end = jump > 200 ? n : Math.min(n, row + 4); row < end; row++) {
      for (let i = 0; i < n; i++) next[row * n + i] = options.surface(toX - MIST_SIDE / 2 + (i + 0.5) * step, toZ - MIST_SIDE / 2 + (row + 0.5) * step);
    }
    if (row < n) return;
    // połówkowa precyzja wystarcza dopiero względem wysokości środka
    const base = next[(n >> 1) * n + (n >> 1)], data = tex.image.data as Uint16Array;
    for (let i = 0; i < next.length; i++) data[i] = THREE.DataUtils.toHalfFloat(next[i] - base);
    tex.needsUpdate = true;
    decode.y = base;
    rect.x = toX - MIST_SIDE / 2; rect.y = toZ - MIST_SIDE / 2;
    const some = next.filter((_, i) => i % 13 === 0).sort();
    material.uniforms.uLow.value = options.atReservoir(toX, toZ) ? -1000 : some[some.length >> 3] - 2;
    atX = toX; atZ = toZ;
  };
  return { material, follow };
}

/** Płaty mgły rozłożone równo po kaflu (ciąg złoty), naprzemiennie w dwóch warstwach. */
export function createGroundMistGeometry(count = 34): THREE.InstancedBufferGeometry {
  const data: number[] = [];
  for (let i = 0; i < count; i++) data.push((i * 0.754877666) % 1, (i * 0.569840291) % 1, i % 2, (i * 0.618033989) % 1);
  return instancedQuad(new THREE.PlaneGeometry(1, 1, 12, 12), { aPatch: { size: 4, data } }, count);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Stożki światła pod latarniami
// ─────────────────────────────────────────────────────────────────────────────

const LAMP_CONE_VERTEX = /* glsl */ `
attribute vec4 aLamp;  // x, y, z zarowki, wysokosc nad gruntem
attribute vec4 aLight; // barwa, promien u podstawy
uniform float uReach;
varying float vDown;
varying vec3 vColor;
varying vec3 vNormalW;
varying float vFade;
varying vec3 vAtPos;
void main() {
  float d = distance(aLamp.xz, cameraPosition.xz);
  vFade = 1.0 - smoothstep(uReach * 0.6, uReach, d);
  vDown = 1.0 - uv.y;
  float r = mix(0.10, aLight.w, vDown);
  vAtPos = aLamp.xyz + vec3(position.x * r, -vDown * aLamp.w, position.z * r);
  vNormalW = normalize(vec3(position.x, (aLight.w - 0.10) / aLamp.w, position.z));
  vColor = aLight.rgb;
  gl_Position = vFade < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vAtPos, 1.0);
}
`;

const LAMP_CONE_FRAGMENT = /* glsl */ `
uniform float uAtTime;
uniform float uStrength;
varying float vDown;
varying vec3 vColor;
varying vec3 vNormalW;
varying float vFade;
varying vec3 vAtPos;
${NOISE_GLSL}
${ATMOSPHERE_GLSL}
void main() {
  vec3 ray = vAtPos - cameraPosition;
  float dist = length(ray);
  ray /= dist;
  float facing = abs(dot(normalize(vNormalW.xz), safeDir(ray.xz)));
  float a = facing * facing * pow(clamp(1.0 - vDown, 0.0, 1.0), 1.35) * smoothstep(0.0, 0.05, vDown);
  a *= 0.72 + 0.28 * vnoise(vAtPos.xz * 0.9 + vec2(uAtTime * 0.25, vAtPos.y - uAtTime * 0.12));
  // o zmroku i w gestej mgle stozki sa wyrazniejsze niz w sloncu
  float dusk = 1.0 - smoothstep(0.25, 0.95, dot(uAtSunColor, vec3(0.3, 0.6, 0.1)) * uAtClear);
  a *= uStrength * mix(0.55, 1.25, dusk) * vFade * smoothstep(1.0, 5.0, dist) * (1.0 - atmosAmount(vAtPos, dist) * 0.7);
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface LampConeSource {
  x: number;
  y: number;
  z: number;
  /** wysokość żarówki nad gruntem */
  height: number;
  radius: number;
  color: THREE.Color;
}

export function createLampConeMaterial(options: { strength?: number; reach?: number } = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'SolLampConeMaterial',
    uniforms: { ...ATMOSPHERE, uStrength: { value: options.strength ?? 0.34 }, uReach: { value: options.reach ?? 190 } },
    vertexShader: LAMP_CONE_VERTEX,
    fragmentShader: LAMP_CONE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });
}

export function createLampConeGeometry(lamps: readonly LampConeSource[]): THREE.InstancedBufferGeometry {
  const lamp: number[] = [];
  const light: number[] = [];
  for (const l of lamps) {
    lamp.push(l.x, l.y, l.z, l.height);
    light.push(l.color.r, l.color.g, l.color.b, l.radius);
  }
  return instancedQuad(new THREE.CylinderGeometry(1, 1, 1, 20, 4, true), { aLamp: { size: 4, data: lamp }, aLight: { size: 4, data: light } }, lamps.length);
}

/** Góra ma być widać z doliny, więc mgła działa na nią słabiej (wzór: drzewa w SceneBuilder). */
const MOUNTAIN_FOG = 0.3;

/**
 * U podnóża góry mgła jest taka jak na sąsiednich polach (inaczej dalszy las na stoku odcina się
 * ciemną plamą od bliższych, zamglonych drzew), a rzednie dopiero z wysokością.
 */
const thinFogGlsl = (src: string): string => src
  .replace(
    'float d = uAtDensity * dist * mix(0.92, 1.42, low);',
    `float d = uAtDensity * dist * mix(0.92, 1.42, low);
  d *= mix(${(1 / MOUNTAIN_FOG).toFixed(3)}, 1.0, max(smoothstep(20.0, 130.0, wp.y), smoothstep(3500.0, 4500.0, max(abs(wp.x), abs(wp.z)))));
  // w deszczu i burzy szczyty też giną w chmurach
  d *= 1.0 + 4.0 * uAtVeil * uAtVeil * smoothstep(400.0, 3000.0, dist);`,
  )
  .replace('smoothstep(0.0032, 0.0058, uAtDensity)', `smoothstep(0.0032, 0.0058, uAtDensity * ${(1 / MOUNTAIN_FOG).toFixed(3)})`);

/** Osłabia mgłę materiału, który ma już `applyAtmosphere`. */
export function thinFog<T extends THREE.Material>(mat: T, seeThrough = true): T {
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.uniforms.uAtRange = { value: 1e5 };
    shader.uniforms.uAtDensity = {
      get value() {
        return ATMOSPHERE.uAtDensity.value * MOUNTAIN_FOG;
      },
    };
    shader.fragmentShader = thinFogGlsl(shader.fragmentShader);
    if (!seeThrough) {
      // grunt nie może się rozpraszać między kamerą a graczem
      shader.vertexShader = shader.vertexShader.replace('#define AT_SEE\n', '');
      shader.fragmentShader = shader.fragmentShader.replace('#define AT_SEE\n', '');
    }
  };
  mat.customProgramCacheKey = () => `${key.call(mat)}|mountain${seeThrough ? '' : '-solid'}`;
  return mat;
}

export const farFog = <T extends THREE.Material>(mat: T, seeThrough = true): T => thinFog(applyAtmosphere(mat), seeThrough);

/**
 * Światełko z daleka (przeszkodowe na maszcie, pas startowy): okrągłe i miękkie, a od `full` metrów coraz
 * mniejsze. Zwykły punkt o stałym rozmiarze jest kwadratem i z kilku kilometrów zasłaniał cały maszt.
 */
export function roundLights<T extends THREE.PointsMaterial>(mat: T, full = 700): T {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <logdepthbuf_vertex>', `gl_PointSize *= clamp(${full.toFixed(1)} / max(1.0, gl_Position.w), 0.4, 1.0);\n  #include <logdepthbuf_vertex>`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  float dotR = length(gl_PointCoord - 0.5) * 2.0;\n  if (dotR > 1.0) discard;\n  diffuseColor.a *= 1.0 - smoothstep(0.35, 1.0, dotR) * 0.85;');
  };
  mat.customProgramCacheKey = () => `round-lights-${full}`;
  return mat;
}
