/**
 * MassifBuilder.ts — modele masywu Śpiącego Górnika.
 *
 * Teren: daleka siatka 64 m (zawsze, z dziurą pod oknem), stały płat grani rycerza 8 m
 * i okno 5×5 kafli po 512 m wokół gracza (8 m blisko, 16 m dalej), budowane po kawałku na klatkę.
 * Do tego drogi, szlaki, jeziora, potoki, kolejka, schronisko i życie. Język brył i materiałów
 * wspólny z Górą Solną (MountainZoneBuilder).
 */

import * as THREE from 'three';
import { patchLanes } from './paving';
import { cullInstances } from './InstanceCulling';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUND, type CollisionWorld } from './Collision';
import { getTerrainHeight } from './Terrain';
import { ATMOSPHERE } from './Shaders';
import {
  addInstanced, Batch, bench, canvasTexture, farFog, grassGeometry, makeMaterials, matrixAt,
  ribbon, signBoard, tint, type Ctx,
} from './MountainZoneBuilder';
import { alpinePlants, treeKit, type TreeItem, type Wood } from './landTrees';
import { mottleGround } from './weathering';
import { MASSIF_LAKES, MASSIF_RECT, type MassifLake } from '../data/massif';
import { countryColor } from './CapitalWorldBuilder';
import {
  clamp, farHeight, getMassifHeight, hash2, inMassif, lakeAt, lerp, lineHit, massifHeight, MASSIF_TARNS, meshY, surfaceVertex, noise, PADS, polyDist,
  queryRoadLine, queryStream, queryTrailLine, ROAD_LINES, smooth, snowCover, streamHit, STREAMS, tarnLevel, TILE_M, TILES_X, TILES_Z,
  TRAIL_LINES, warmTile, type Line,
} from './massifTerrain';

const R = MASSIF_RECT;
/** Płat grani rycerza (wyrównany do siatki 64 m): zawsze w pełnej rozdzielczości. */
const CREST = { x0: 11024, x1: 13008, z0: -12760, z1: -12184 } as const;
const FAR_STEP = 64;

const height = (x: number, z: number): number => (inMassif(x, z) ? massifHeight(x, z) : getTerrainHeight(x, z));

// ─────────────────────────────────────────────────────────────────────────────
//  Kolory podłoża: piętra roślinne
// ─────────────────────────────────────────────────────────────────────────────

const C = {
  low: new THREE.Color(0x66723c), beech: new THREE.Color(0x5f6838), rust: new THREE.Color(0x6e5530), spruce: new THREE.Color(0x4b5736),
  dwarf: new THREE.Color(0x626c3a), hala: new THREE.Color(0x8c8c4c), dry: new THREE.Color(0xa29457), rock: new THREE.Color(0x87847d),
  pale: new THREE.Color(0xaaa79d), dark: new THREE.Color(0x5e5c58), scree: new THREE.Color(0x99928a), snow: new THREE.Color(0xe9edf0),
  path: new THREE.Color(0x8d7c60), bed: new THREE.Color(0x4a5c58), gravel: new THREE.Color(0x857a66),
};
const col = new THREE.Color();
const rimCol = new THREE.Color();

/** `slope` = |grad h|, `north` > 0 gdy stok patrzy na północ. Wynik w `col`. */
function groundColor(x: number, h: number, z: number, slope: number, north: number): void {
  const n = noise(x / 47, z / 47);
  const y = h + n * 55 + noise(x / 13, z / 13) * 14;
  col.copy(C.low);
  col.lerp(C.beech, smooth((y - 90) / 80));
  col.lerp(C.rust, smooth((noise(x / 61 + 3, z / 61) - 0.15) / 0.35) * smooth((y - 90) / 80) * smooth((460 - y) / 60) * 0.8);
  col.lerp(C.spruce, smooth((y - 420) / 90));
  col.lerp(C.dwarf, smooth((y - 1180) / 90));
  col.lerp(C.hala, smooth((y - 1290) / 90));
  col.lerp(C.dry, smooth((noise(x / 29, z / 29 + 4) - 0.1) / 0.5) * smooth((y - 1290) / 90));
  col.lerp(C.rock, smooth((y - 1610) / 130));
  // skała na stromiznach, jaśniejsze i ciemniejsze ławice
  const rocky = smooth((slope - 0.82) / 0.45);
  if (rocky > 0) {
    const band = noise((h + (x * 0.83 + z * 0.57) * 0.34) / 31 + noise(x / 120, z / 120) * 3.4, 0.5) + noise(x / 26, z / 61) * 0.35;
    col.lerp(C.rock, rocky);
    col.lerp(band > 0 ? C.pale : C.dark, rocky * smooth((Math.abs(band) - 0.08) / 0.55) * 0.75);
  }
  // piargi: łagodniejsze półki pod ścianami
  col.lerp(C.scree, smooth((noise(x / 34, z / 90) + noise(x / 12, z / 40) * 0.4 + 0.2) / 0.4) * smooth((slope - 0.48) / 0.2) * smooth((1.0 - slope) / 0.2) * smooth((h - 1020) / 160));
  // płaty śniegu w żlebach od ok. 1500 m
  col.lerp(C.snow, snowCover(x, z, h, slope, north));
  // na granicy z niziną ta sama łąka co po drugiej stronie, żeby nie było szwu
  const rim = 1 - smooth((Math.min(x - MASSIF_RECT.x0, MASSIF_RECT.z1 - z) + noise(x / 70, z / 70) * 70 - 40) / 260);
  if (rim > 0) {
    countryColor(x, h, z, rimCol);
    col.lerp(rimCol, rim * (1 - rocky));
  }
  if (lakeAt(x, z, 16)) col.lerp(noise(x / 4, z / 4) > 0.1 ? C.scree : C.gravel, 0.55 + 0.35 * noise(x / 7 + 2, z / 7));
  if (queryStream(x, z, 8)) col.lerp(C.bed, 1 - smooth((streamHit.d - 2.5) / 4));
  col.multiplyScalar(0.9 + 0.1 * noise(x / 9, z / 9) + 0.07 * noise(x / 3.3 + 7, z / 3.3));
}

// ─────────────────────────────────────────────────────────────────────────────
//  Materiał skały: ziarno z trzech rzutów, ławice i szczeliny (bez rozciągania na ścianach)
// ─────────────────────────────────────────────────────────────────────────────

const ROCK_GLSL = /* glsl */ `
float mHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float mNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mHash(i), mHash(i + vec2(1.0, 0.0)), f.x), mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

function rockMaterial(map: THREE.Texture, hole: { value: THREE.Vector4 } | null, push: { value: number } | null, key: string): THREE.MeshStandardMaterial {
  const mat = farFog(
    new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.97, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    false,
  );
  const base = mat.onBeforeCompile;
  const baseKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    if (hole) shader.uniforms.uMassifHole = hole;
    if (push) shader.uniforms.uMassifPush = push;
    shader.fragmentShader = (hole ? 'uniform vec4 uMassifHole;\n' : '') + ROCK_GLSL + shader.fragmentShader
      .replace('#include <map_fragment>', /* glsl */ `
        ${hole ? 'if (vAtPos.x > uMassifHole.x && vAtPos.x < uMassifHole.y && vAtPos.z > uMassifHole.z && vAtPos.z < uMassifHole.w) discard;' : ''}
        vec3 mN = normalize(cross(dFdx(vAtPos), dFdy(vAtPos)));
        vec3 mW = pow(abs(mN), vec3(4.0));
        mW /= (mW.x + mW.y + mW.z);
        float grain = texture2D(map, vAtPos.zy / 7.0).r * mW.x + texture2D(map, vAtPos.xz / 7.0).r * mW.y + texture2D(map, vAtPos.xy / 7.0).r * mW.z;
        diffuseColor.rgb *= grain * 1.06;
        float mSteep = smoothstep(0.62, 0.32, abs(mN.y)) * smoothstep(180.0, 420.0, vAtPos.y);
        if (mSteep > 0.001) {
          float along = vAtPos.x * 0.83 + vAtPos.z * 0.57;
          float warp = mNoise(vec2(along * 0.045, vAtPos.y * 0.02)) * 9.0 + mNoise(vec2(along * 0.009 + 7.0, vAtPos.y * 0.006)) * 46.0;
          float tilt = vAtPos.y + along * 0.34 + warp;
          float broken = smoothstep(0.3, 0.7, mNoise(vec2(along * 0.021, vAtPos.y * 0.031)));
          float band = mNoise(vec2(tilt * 0.14, along * 0.012)) - 0.5;
          float fine = mNoise(vec2(tilt * 0.7, along * 0.09)) - 0.5;
          float crack = smoothstep(0.085, 0.0, abs(mNoise(vec2(along * 0.16 + warp * 0.05, vAtPos.y * 0.018)) - 0.5));
          float gully = smoothstep(0.56, 0.82, mNoise(vec2(along * 0.034 + warp * 0.012, vAtPos.y * 0.0035)) * 0.8 + mNoise(vec2(along * 0.11, vAtPos.y * 0.012)) * 0.2);
          float k = 1.04 + (band * 0.26 + fine * 0.12) * broken - crack * 0.24 - gully * 0.34;
          diffuseColor.rgb *= mix(1.0, k, mSteep);
        }`);
    if (push) {
      // z daleka góry są chłodniejsze i ciemniejsze od nieba, podnóże tonie w powietrzu; w gęstej mgle znikają
      const mix0 = 'outgoingLight = mix(outgoingLight, atmosColor(atRay), atFog);';
      if (!shader.fragmentShader.includes(mix0)) console.warn('masyw: brak miejsca na daleką mgłę');
      shader.fragmentShader = shader.fragmentShader.replace(mix0, /* glsl */ `
        float mFar = smoothstep(2500.0, 6500.0, atDist) * (1.0 - smoothstep(0.0012, 0.0021, uAtDensity)) * (1.0 - uAtVeil);
        float mHigh = smoothstep(60.0, 1100.0, vAtPos.y);
        vec3 mAir = atmosColor(atRay);
        atFog = max(atFog, smoothstep(4500.0, 10000.0, atDist) * (1.0 - smoothstep(30.0, 900.0, vAtPos.y)));
        outgoingLight = mix(outgoingLight, mix(mAir, mAir * mix(vec3(0.86, 0.91, 0.98), vec3(0.50, 0.60, 0.76), mHigh), mFar), mix(atFog, min(atFog, 0.97 - 0.2 * mHigh), mFar));`);
      // uMassifPush = zasięg kamery: dalej niż połowa zasięgu głębia jest ściskana do 70%, więc góry widać zza granicy, a przed kopułą nieba,
      // a bliżej zostaje prawdziwa i nie przebija się przez teren przed nią
      shader.vertexShader = 'uniform float uMassifPush;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
  float mzFrom = uMassifPush * 0.5, mz = -mvPosition.z;
  if (uMassifPush > 0.5 && mz > mzFrom) {
    float mzc = mzFrom + uMassifPush * 0.2 * (1.0 - exp((mzFrom - mz) / 8000.0));
    gl_Position.z = (projectionMatrix[3][2] / mzc - projectionMatrix[2][2]) * gl_Position.w;
  }`,
      );
    }
  };
  mat.customProgramCacheKey = () => `${baseKey.call(mat)}|massif-${key}`;
  return mat;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Siatki terenu
// ─────────────────────────────────────────────────────────────────────────────

function finish(pos: number[], nor: number[], colors: number[], index: number[], mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  return mesh;
}

/** Prostokąt siatki o rozmiarze nx×nz pól po `step` m; pola ze środkiem w `skip` są pomijane. */
function terrainPatch(
  x0: number, z0: number, nx: number, nz: number, step: number, mat: THREE.Material,
  h: (x: number, z: number) => number, skip: ((x: number, z: number) => boolean) | null, skirt: number,
): THREE.Mesh {
  const stride = nx + 3;
  const heights = new Float32Array(stride * (nz + 3));
  for (let b = 0; b < nz + 3; b++) {
    for (let a = 0; a < stride; a++) heights[a + b * stride] = h(x0 + (a - 1) * step, z0 + (b - 1) * step);
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  for (let b = 0; b <= nz; b++) {
    for (let a = 0; a <= nx; a++) {
      const x = x0 + a * step;
      const z = z0 + b * step;
      const k = a + 1 + (b + 1) * stride;
      const y = heights[k];
      const gx = (heights[k + 1] - heights[k - 1]) / (2 * step);
      const gz = (heights[k + stride] - heights[k - stride]) / (2 * step);
      const len = Math.hypot(gx, 1, gz);
      pos.push(x, y, z);
      nor.push(-gx / len, 1 / len, -gz / len);
      groundColor(x, y, z, Math.hypot(gx, gz), gz / len);
      colors.push(col.r, col.g, col.b);
    }
  }
  const row = nx + 1;
  for (let b = 0; b < nz; b++) {
    for (let a = 0; a < nx; a++) {
      if (skip?.(x0 + (a + 0.5) * step, z0 + (b + 0.5) * step)) continue;
      const p = a + b * row;
      // ta sama przekątna co w gridHeight — nogi stoją na siatce
      index.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
    }
  }
  if (skirt > 0) {
    const edge = (ids: number[]): void => {
      const first = pos.length / 3;
      for (const id of ids) {
        pos.push(pos[id * 3], pos[id * 3 + 1] - skirt, pos[id * 3 + 2]);
        nor.push(nor[id * 3], nor[id * 3 + 1], nor[id * 3 + 2]);
        colors.push(colors[id * 3], colors[id * 3 + 1], colors[id * 3 + 2]);
      }
      for (let k = 0; k + 1 < ids.length; k++) {
        const a = ids[k];
        const b = ids[k + 1];
        if (skip?.((pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2)) continue;
        const d = first + k;
        index.push(a, d, b, b, d, d + 1, a, b, d, b, d + 1, d);
      }
    };
    const xs = Array.from({ length: row }, (_, k) => k);
    const zs = Array.from({ length: nz + 1 }, (_, k) => k * row);
    edge(xs);
    edge(xs.map((k) => k + nz * row));
    edge(zs);
    edge(zs.map((k) => k + nx));
  }
  return finish(pos, nor, colors, index, mat);
}

const inCrest = (x: number, z: number): boolean => x > CREST.x0 && x < CREST.x1 && z > CREST.z0 && z < CREST.z1;

// ─────────────────────────────────────────────────────────────────────────────
//  Roślinność
// ─────────────────────────────────────────────────────────────────────────────

interface Plants {
  /** null: drzewo ze wspólnego zestawu (landTrees) */
  geo: THREE.BufferGeometry | null;
  mat?: THREE.Material;
  solid: number;
  cast: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Jeziora
// ─────────────────────────────────────────────────────────────────────────────

const HORIZON = 64;

/** Tekstura horyzontu: dla 64 azymutów tangens kąta, pod którym widać ściany nad taflą. */
function horizonTexture(l: MassifLake): THREE.DataTexture {
  const data = new Uint8Array(HORIZON * 4);
  for (let i = 0; i < HORIZON; i++) {
    const a = (i / HORIZON) * Math.PI * 2;
    let best = 0;
    for (let d = 150; d <= 1600; d += 50) best = Math.max(best, (farHeight(l.x + Math.cos(a) * d, l.z + Math.sin(a) * d) - l.y) / d);
    data.set([Math.min(255, Math.round(best * 160)), 0, 0, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, HORIZON, 1);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const lakeTime = { value: 0 };
const lakeNight = { value: 0 };

function lakeMaterial(l: MassifLake, deep: number, shallow: number, frozen: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: lakeTime,
      uNight: lakeNight,
      uHorizon: { value: horizonTexture(l) },
      uDeep: { value: new THREE.Color(deep) },
      uShallow: { value: new THREE.Color(shallow) },
      uFog: ATMOSPHERE.uAtFog,
      uDensity: ATMOSPHERE.uAtDensity,
      uSunDir: ATMOSPHERE.uAtSunDir,
      uSunColor: ATMOSPHERE.uAtSunColor,
    },
    vertexShader: /* glsl */ `
      attribute float aShore;
      varying float vShore;
      varying vec3 vPos;
      void main() {
        vShore = aShore;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight, uDensity;
      uniform sampler2D uHorizon;
      uniform vec3 uDeep, uShallow, uFog, uSunDir, uSunColor;
      varying float vShore;
      varying vec3 vPos;
      ${ROCK_GLSL}
      void main() {
        vec2 p = vPos.xz;
        float t = uTime;
        vec2 ripple = vec2(
          mNoise(p * 0.21 + vec2(t * 0.35, t * 0.17)) + 0.5 * mNoise(p * 0.77 - vec2(t * 0.5, 0.0)),
          mNoise(p * 0.19 - vec2(t * 0.22, t * 0.31)) + 0.5 * mNoise(p * 0.83 + vec2(0.0, t * 0.45))) - 0.75;
        vec3 n = normalize(vec3(ripple.x * 0.045, 1.0, ripple.y * 0.045));
        vec3 view = normalize(cameraPosition - vPos);
        vec3 r = reflect(-view, n);
        float day = 1.0 - uNight * 0.88;
        vec3 sky = mix(uFog * 1.12, vec3(0.30, 0.46, 0.66) * day, clamp(r.y * 2.2, 0.0, 1.0));
        float az = atan(r.z, r.x) / 6.2831853;
        float wall = texture2D(uHorizon, vec2(az, 0.5)).r * 255.0 / 160.0;
        float elev = r.y / max(0.001, length(r.xz));
        float crag = mNoise(vec2(az * 90.0, elev * 22.0)) * 0.6 + mNoise(vec2(az * 340.0, elev * 70.0)) * 0.4;
        vec3 rock = mix(vec3(0.085, 0.095, 0.09), vec3(0.24, 0.24, 0.22), crag) * day;
        rock = mix(rock, vec3(0.6) * day, step(0.72, crag) * smoothstep(0.25, 0.5, elev));
        vec3 refl = mix(sky, rock, smoothstep(0.02, -0.02, elev - wall * (0.92 + crag * 0.16)));
        float fres = 0.12 + 0.88 * pow(1.0 - clamp(dot(view, n), 0.0, 1.0), 3.0);
        vec3 body = mix(uShallow, uDeep, smoothstep(-4.0, 13.0, vShore)) * (0.35 + 0.65 * day);
        vec3 color = mix(body, refl, clamp(fres, 0.0, 0.85));
        color += uSunColor * pow(max(0.0, dot(r, normalize(uSunDir))), 220.0) * 0.7 * day;
        ${frozen ? `
        float edge = vShore + (mNoise(p * 0.31) - 0.5) * 5.0 + (mNoise(p * 1.3) - 0.5) * 2.0;
        float crust = 0.6 * smoothstep(8.0, 1.0, edge) * smoothstep(0.42, 0.7, mNoise(p * 0.09) * 0.7 + mNoise(p * 0.45) * 0.3);
        color = mix(color, vec3(0.52, 0.62, 0.69) * (0.4 + 0.6 * day) * (0.85 + mNoise(p * 1.7) * 0.3), crust);
        color = mix(color, mix(vec3(0.045, 0.05, 0.055), vec3(0.16, 0.16, 0.16), mNoise(p * 1.9)) * (0.3 + 0.7 * day), smoothstep(3.0, -4.0, edge) * 0.9);` : `
        float wet = smoothstep(4.0, -4.0, vShore + (mNoise(p * 0.31) - 0.5) * 5.0 + (mNoise(p * 1.3) - 0.5) * 2.0);
        color = mix(color, mix(vec3(0.05, 0.075, 0.05), vec3(0.17, 0.17, 0.14), mNoise(p * 1.9)) * (0.3 + 0.7 * day), wet * 0.9);`}
        float fog = 1.0 - exp(-pow(length(cameraPosition - vPos) * uDensity * 0.3, 2.0));
        gl_FragColor = vec4(mix(color, uFog, fog), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function buildLakes(c: Ctx): void {
  const style: Record<string, [number, number, boolean]> = { zielone: [0x06433c, 0x17684f, false], czarne: [0x03070f, 0x14283c, true] };
  for (const l of MASSIF_LAKES) {
    const xs = l.poly.map((p) => p[0]);
    const zs = l.poly.map((p) => p[1]);
    const step = 5;
    const x0 = Math.min(...xs) - step * 2, z0 = Math.min(...zs) - step * 2;
    const nx = Math.ceil((Math.max(...xs) + step * 2 - x0) / step), nz = Math.ceil((Math.max(...zs) + step * 2 - z0) / step);
    const pos: number[] = [];
    const shore: number[] = [];
    const index: number[] = [];
    for (let b = 0; b <= nz; b++) {
      for (let a = 0; a <= nx; a++) {
        const x = x0 + a * step, z = z0 + b * step;
        pos.push(x, l.y, z);
        shore.push(-polyDist(x, z, l.poly));
      }
    }
    for (let b = 0; b < nz; b++) {
      for (let a = 0; a < nx; a++) {
        const p = a + b * (nx + 1);
        if (Math.max(shore[p], shore[p + 1], shore[p + nx + 1], shore[p + nx + 2]) < -5) continue;
        index.push(p, p + nx + 1, p + 1, p + 1, p + nx + 1, p + nx + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    const [deep, shallow, frozen] = style[l.id];
    const mesh = new THREE.Mesh(geo, lakeMaterial(l, deep, shallow, frozen));
    mesh.matrixAutoUpdate = false;
    c.group.add(mesh);
  }
  // stawy na końcach potoków
  MASSIF_TARNS.forEach(([x, z, r], i) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(r + 2, 40).rotateX(-Math.PI / 2), c.mats.stream);
    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(mesh.geometry.getAttribute('position').count * 3).fill(0.55), 3));
    mesh.position.set(x, tarnLevel(i), z);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    c.group.add(mesh);
  });
  // kra na Czarnym Kagańcu i głazy nad oboma brzegami
  const rnd = (i: number, s: number): number => hash2(i * 7 + 3, s);
  const floeGeo = new THREE.CylinderGeometry(1, 0.94, 0.3, 7);
  const floeMat = farFog(new THREE.MeshStandardMaterial({ color: 0xc9dbe4, roughness: 0.25, metalness: 0.1 }));
  const floes: THREE.Matrix4[] = [];
  const black = MASSIF_LAKES[1];
  for (let i = 0; floes.length < 70 && i < 2000; i++) {
    const x = black.x + (rnd(i, 1) - 0.5) * 240, z = black.z + (rnd(i, 2) - 0.5) * 190;
    const d = polyDist(x, z, black.poly);
    if (d > -2 || (d < -26 && rnd(i, 3) < 0.9)) continue;
    const s = 0.5 + rnd(i, 4) ** 3 * 4;
    floes.push(new THREE.Matrix4().compose(new THREE.Vector3(x, black.y - 0.04, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd(i, 5) * 6, 0)), new THREE.Vector3(s, 0.6, s * (0.55 + rnd(i, 6) * 0.5))));
  }
  addInstanced(c.group, floeGeo, floeMat, floes, false);
  const rocks: THREE.Matrix4[] = [];
  MASSIF_LAKES.forEach((l, li) => {
    for (let i = 0; i < l.poly.length * 4; i++) {
      const [ax, az] = l.poly[i >> 2];
      const x = ax + (rnd(i, li + 20) - 0.5) * 22, z = az + (rnd(i, li + 30) - 0.5) * 22;
      const d = polyDist(x, z, l.poly);
      if (d < -5 || d > 14) continue;
      if (queryTrailLine(x, z) && lineHit.d < 4) continue;
      const s = 0.4 + rnd(i, li + 40) ** 4 * 3.6;
      rocks.push(matrixAt(x, height(x, z) + s * 0.1, z, rnd(i, 50) * 6, s, s * (0.7 + rnd(i, 51) * 0.5)));
      if (s > 1.3 && d > 1) c.collision.addCircle(x, z, s * 0.85, GROUND);
    }
  });
  addInstanced(c.group, alpinePlants().rock, alpinePlants().rockMat, rocks, true);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Potoki i wodospad
// ─────────────────────────────────────────────────────────────────────────────

function buildStreams(c: Ctx): { water: THREE.MeshStandardMaterial; spray: THREE.Points; update(t: number): void } {
  const water = c.mats.stream;
  const white = new THREE.Color(0xf4fbff);
  const deep = new THREE.Color(0x6f8f88);
  const tmp = new THREE.Color();
  const falls: number[] = [];
  STREAMS.forEach((s, si) => {
    let pos: number[] = [];
    let uv: number[] = [];
    let colors: number[] = [];
    let index: number[] = [];
    let run = 0;
    let row = 0;
    const flush = (): void => {
      if (index.length) ribbon(c.group, water, pos, uv, index, colors);
      // ostatni rząd przechodzi do następnego kawałka, żeby nie było przerw
      pos = pos.slice(-9); uv = uv.slice(-6); colors = colors.slice(-9); index = [];
      row = 1;
    };
    // co 1,5 m: teren nie przebija się przez wodę na progach
    const SUB = 4;
    for (let k = SUB; k <= (s.n - 2) * SUB; k++) {
      const i = Math.min(s.n - 3, Math.floor(k / SUB)), f = k / SUB - i;
      const x = lerp(s.xz[i * 2], s.xz[i * 2 + 2], f), z = lerp(s.xz[i * 2 + 1], s.xz[i * 2 + 3], f);
      const nx = -(s.xz[i * 2 + 3] - s.xz[i * 2 + 1]), nz = s.xz[i * 2 + 2] - s.xz[i * 2];
      const len = Math.hypot(nx, nz) || 1;
      const slope = lerp(Math.abs(s.floor[i - 1] - s.floor[i + 1]), Math.abs(s.floor[i] - s.floor[i + 2]), f) / 12;
      // w jeziorach i stawach wstęgi nie widać
      const lake = lakeAt(x, z);
      run += Math.hypot(1.5, slope * 1.5);
      const fall = smooth((slope - 0.45) / 0.5);
      const half = s.half * (1 + 0.7 * fall);
      tmp.copy(deep).lerp(white, smooth((slope - 0.18) / 0.4));
      const cx = (side: number): number => x + (nx / len) * side * half, cz = (side: number): number => z + (nz / len) * side * half;
      const floor = lerp(s.floor[i], s.floor[i + 1], f);
      const top = Math.max(height(x, z), height(cx(-1), cz(-1)) * fall, height(cx(1), cz(1)) * fall);
      for (const side of [-1, 0, 1]) {
        const y = lake ? lake.y - 0.3 : Math.max(lerp(height(cx(side), cz(side)), top, fall) + 0.2 + 0.7 * fall, floor + 0.75) + (side ? -0.1 * (1 + 3 * fall) : 0.08);
        pos.push(cx(side), y, cz(side));
        uv.push(side * 0.5 + 0.5, -run / 9);
        colors.push(tmp.r, tmp.g, tmp.b);
      }
      if (row > 0) {
        const q = (row - 1) * 3;
        for (let m = 0; m < 2; m++) index.push(q + m, q + m + 1, q + m + 3, q + m + 1, q + m + 4, q + m + 3);
      }
      if (si === 0 && slope > 0.45 && !lake && k % SUB === 0) falls.push(x, floor, z);
      row++;
      if (row >= 200) flush();
    }
    flush();
  });
  // bryzgi wodospadu na progu
  const dot = canvasTexture(32, 32, (g) => {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
  });
  const count = 320;
  const array = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(array, 3));
  const spray = new THREE.Points(geo, new THREE.PointsMaterial({ map: dot, color: 0xeaf6fb, size: 5.5, transparent: true, opacity: 0.4, depthWrite: false }));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(11870, 1230, -11720), 280);
  c.group.add(spray);
  const n = falls.length / 3;
  const update = (t: number): void => {
    water.map!.offset.y = (t * 0.75) % 1;
    if (n < 2) return;
    for (let i = 0; i < count; i++) {
      const age = (t * 0.55 + i * 0.618) % 1;
      const at = (i * 7 + Math.floor(t * 0.55 + i * 0.618) * 3) % (n - 1);
      const k = at * 3;
      array[i * 3] = lerp(falls[k], falls[k + 3], age) + Math.sin(i * 12.9) * 2.6 * (0.4 + age);
      array[i * 3 + 1] = lerp(falls[k + 1], falls[k + 4], age) + 1.1 + Math.sin(age * Math.PI) * 3;
      array[i * 3 + 2] = lerp(falls[k + 2], falls[k + 5], age) + Math.cos(i * 7.3) * 2.6 * (0.4 + age);
    }
    geo.attributes.position.needsUpdate = true;
  };
  update(0);
  return { water, spray, update };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Drogi i szlaki
// ─────────────────────────────────────────────────────────────────────────────

/** Wstęga wzdłuż linii: przekrój `across` = [odsunięcie, podniesienie, kolor]. */
function lineRibbon(c: Ctx, mat: THREE.Material, line: Line, across: ReadonlyArray<readonly [number, number, THREE.Color]>, lift: number, skip?: (x: number, z: number, midX: number, midZ: number) => boolean): void {
  // środek wstęgi względem osi: linie krawędziowe leżą z boku
  const mid = (across[0][0] + across[across.length - 1][0]) / 2;
  const CHUNK = 60;
  for (let start = 0; start + 1 < line.n; start += CHUNK) {
    const pos: number[] = [];
    const uv: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];
    const end = Math.min(line.n - 1, start + CHUNK);
    for (let i = start; i <= end; i++) {
      const x = line.xyz[i * 3], z = line.xyz[i * 3 + 1];
      const a = Math.max(0, i - 1), b = Math.min(line.n - 1, i + 1);
      const dx = line.xyz[b * 3] - line.xyz[a * 3], dz = line.xyz[b * 3 + 1] - line.xyz[a * 3 + 1];
      const len = Math.hypot(dx, dz) || 1;
      for (const [o, rise, color] of across) {
        const px = x - (dz / len) * o, pz = z + (dx / len) * o;
        pos.push(px, height(px, pz) + lift + rise, pz);
        uv.push(o / 3, line.s[i] / 3);
        colors.push(color.r, color.g, color.b);
      }
      if (i === end || skip?.(x, z, x - (dz / len) * mid, z + (dx / len) * mid)) continue;
      const row = (i - start) * across.length;
      for (let k = 0; k + 1 < across.length; k++) {
        const q = row + k;
        index.push(q, q + 1, q + across.length, q + 1, q + across.length + 1, q + across.length);
      }
    }
    ribbon(c.group, mat, pos, uv, index, colors);
  }
}

function buildRoads(c: Ctx, road: THREE.Material, mark: THREE.Material): void {
  const asphalt = new THREE.Color(0x45433f), shoulder = new THREE.Color(0x7c7262), bank = new THREE.Color(0x6d6a5c), paint = new THREE.Color(0xe4e0d0);
  const posts: THREE.Matrix4[] = [];
  const delineators: THREE.Matrix4[] = [];
  for (const line of ROAD_LINES) {
    // dojazd z Zarzecza ma nawierzchnię i linie z WildlandsBuilder; tu dostaje tylko bariery
    const paved = line.id === 'zarzecka';
    const verge = paved ? 5.3 : 4.3;
    /** Przez skrzyżowanie nie ciągnie się linii. */
    const junction = (x: number, z: number): boolean => ROAD_LINES.some((o) => {
      if (o === line) return false;
      for (let i = 0; i < o.n - 1; i++) {
        const ax = o.xyz[i * 3], az = o.xyz[i * 3 + 1];
        if (Math.abs(ax - x) > 40 || Math.abs(az - z) > 40) continue;
        const bx = o.xyz[i * 3 + 3] - ax, bz = o.xyz[i * 3 + 4] - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
        if (Math.hypot(ax + bx * t - x, az + bz * t - z) < 3.4) return true;
      }
      return false;
    });
    if (!paved) lineRibbon(c, road, line, [[-5.6, -2.6, bank], [-4.4, -0.05, shoulder], [-3.3, 0, shoulder], [-3.2, 0.03, asphalt], [-1.6, 0.05, asphalt], [0, 0.06, asphalt], [1.6, 0.05, asphalt], [3.2, 0.03, asphalt], [3.3, 0, shoulder], [4.4, -0.05, shoulder], [5.6, -2.6, bank]], 0.14);
    // przerywana oś i linie krawędziowe
    for (const [o, gap] of [[0, true], [-2.9, false], [2.9, false]] as const) {
      if (!paved) lineRibbon(c, mark, line, [[o - 0.08, 0, paint], [o + 0.08, 0, paint]], 0.23, (x, z, mx, mz) => (gap && (Math.floor((x + z) / 9) & 1) === 0) || junction(mx, mz));
    }
    // bariery od strony przepaści, słupki w pozostałych miejscach
    let prev: THREE.Vector3 | null = null;
    let prevSide = 0;
    for (let i = 2; i < line.n - 2; i += 2) {
      const x = line.xyz[i * 3], z = line.xyz[i * 3 + 1], y = line.xyz[i * 3 + 2];
      const dx = line.xyz[i * 3 + 3] - line.xyz[i * 3 - 3], dz = line.xyz[i * 3 + 4] - line.xyz[i * 3 - 2];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      const dl = y - height(x + nx * 13, z + nz * 13), dr = y - height(x - nx * 13, z - nz * 13);
      const side = dl > dr ? 1 : -1;
      const drop = Math.max(dl, dr);
      const px = x + nx * side * verge, pz = z + nz * side * verge;
      // inna nitka serpentyny przebiega przez to miejsce
      queryRoadLine(px, pz);
      // przejście w barierze tam, gdzie od drogi odchodzi szlak
      const clear = lineHit.d > 3.9 && !(queryTrailLine(px, pz) && lineHit.d < 6);
      if (!clear || PADS.some((p) => Math.hypot(px - p.x, pz - p.z) < p.r)) {
        prev = null;
        continue;
      }
      if (drop < 3.5) {
        prev = null;
        if (i % 8 === 2) delineators.push(matrixAt(px, height(px, pz) + 0.45, pz));
        continue;
      }
      const post = new THREE.Vector3(px, height(px, pz), pz);
      posts.push(matrixAt(post.x, post.y + 0.45, post.z));
      if (prev && side === prevSide && prev.distanceToSquared(post) < 260) {
        const up = (v: THREE.Vector3): THREE.Vector3 => new THREE.Vector3(v.x, v.y + 0.75, v.z);
        c.batch.beam(c.mats.white, up(prev), up(post), 0.14);
        const sx = post.x - prev.x, sz = post.z - prev.z;
        const l = Math.hypot(sx, sz) || 1;
        c.collision.addBox((post.x + prev.x) / 2, (post.z + prev.z) / 2, sx / l, sz / l, l / 2, 0.12, GROUND);
      }
      prev = post;
      prevSide = side;
    }
  }
  addInstanced(c.group, new THREE.BoxGeometry(0.16, 0.9, 0.16), c.mats.iron, posts, false);
  addInstanced(c.group, new THREE.BoxGeometry(0.16, 0.9, 0.16), c.mats.white, delineators, false);
}

const TRAIL_PAINT: Record<string, number> = { czerwony: 0xc0261c, niebieski: 0x1f4f9c, zielony: 0x2c7a3c, zolty: 0xe0b422 };

function buildTrails(c: Ctx, path: THREE.Material): void {
  const dirt = new THREE.Color(0x8f7d60), edge = new THREE.Color(0x7d775f), far = new THREE.Color(0x767263);
  const stones: THREE.Matrix4[] = [];
  const whites: THREE.Matrix4[] = [];
  const colored = new Map<string, THREE.Matrix4[]>();
  const colors = ['czerwony', 'niebieski', 'zielony', 'zolty'];
  const lines = TRAIL_LINES;
  const trailColor = ['czerwony', 'niebieski', 'zielony', 'zolty'];
  lines.forEach((line, li) => {
    lineRibbon(c, path, line, [[-5.8, -1.4, far], [-3, -0.06, edge], [-1.2, 0.02, dirt], [0, 0, dirt], [1.2, 0.02, dirt], [3, -0.06, edge], [5.8, -1.4, far]], 0.1,
      (x, z) => queryRoadLine(x, z) && lineHit.d < 5.5);
    // znaki PTTK: biały–kolor–biały na kamieniu
    const key = trailColor[li] ?? colors[0];
    let list = colored.get(key);
    if (!list) colored.set(key, (list = []));
    for (let i = 4; i < line.n - 1; i += 9) {
      const x = line.xyz[i * 3], z = line.xyz[i * 3 + 1];
      const dx = line.xyz[i * 3 + 3] - x, dz = line.xyz[i * 3 + 4] - z;
      const len = Math.hypot(dx, dz) || 1;
      const side = (i / 9) & 1 ? 1 : -1;
      const px = x - (dz / len) * side * 2, pz = z + (dx / len) * side * 2;
      const ry = Math.atan2(dx, dz);
      const y = height(px, pz);
      stones.push(matrixAt(px, y + 0.35, pz, ry, 1));
      const face = (off: number, into: THREE.Matrix4[]): void => {
        into.push(matrixAt(px, y + 0.55 + off, pz, ry, 1));
      };
      face(0.14, whites);
      face(0, list);
      face(-0.14, whites);
    }
  });
  addInstanced(c.group, new THREE.DodecahedronGeometry(0.55, 0).scale(0.55, 1.45, 0.9), c.mats.rock, stones, true);
  const stripe = new THREE.BoxGeometry(0.66, 0.14, 0.42);
  addInstanced(c.group, stripe, c.mats.white, whites, false);
  for (const [key, list] of colored) addInstanced(c.group, stripe, farFog(new THREE.MeshStandardMaterial({ color: TRAIL_PAINT[key], roughness: 0.7, emissive: TRAIL_PAINT[key], emissiveIntensity: 0.18 })), list, false);
}

/** Słupek z tabliczkami szlakowymi. */
function signpost(c: Ctx, x: number, z: number, boards: Array<[string, string]>, ry: number): void {
  const y = height(x, z);
  c.batch.cyl(c.mats.darkWood, x, y + 1.3, z, 0.09, 0.11, 2.7, 7);
  boards.forEach(([color, text], i) => {
    const by = y + 2.45 - i * 0.42;
    signBoard(c, [text], x + Math.cos(ry) * 0.92, by, z - Math.sin(ry) * 0.92, 1.75, 0.34, ry);
    c.batch.box(c.mats.white, x + Math.cos(ry) * 0.1, by, z - Math.sin(ry) * 0.1 + 0.001, 0.16, 0.36, 0.14, ry);
    const mat = color === 'czerwony' ? c.mats.cloth : farFog(new THREE.MeshStandardMaterial({ color: TRAIL_PAINT[color] }));
    c.batch.box(mat, x + Math.cos(ry) * 0.1, by, z - Math.sin(ry) * 0.1, 0.18, 0.13, 0.16, ry);
  });
  c.collision.addCircle(x, z, 0.14, GROUND);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Budowle
// ─────────────────────────────────────────────────────────────────────────────

/** Ściana z otworem drzwiowym/oknami wzdłuż osi; kolizja omija drzwi. */
function cabinWall(c: Ctx, cx: number, cz: number, y: number, alongX: boolean, at: number, from: number, to: number, h: number, door: [number, number] | null, windows: number[]): void {
  const piece = (a: number, b: number, lo: number, hi: number, mat: THREE.Material, t = 0.34): void => {
    if (b - a < 0.02 || hi - lo < 0.02) return;
    const mid = (a + b) / 2;
    if (alongX) c.batch.box(mat, cx + mid, y + (lo + hi) / 2, cz + at, b - a, hi - lo, t);
    else c.batch.box(mat, cx + at, y + (lo + hi) / 2, cz + mid, t, hi - lo, b - a);
  };
  const block = (a: number, b: number): void => {
    if (b - a < 0.02) return;
    if (alongX) c.collision.addAabb(cx + a, cx + b, cz + at - 0.2, cz + at + 0.2, GROUND);
    else c.collision.addAabb(cx + at - 0.2, cx + at + 0.2, cz + a, cz + b, GROUND);
  };
  const solid = (a: number, b: number): void => {
    piece(a, b, 0, Math.min(h, 0.8), c.mats.stone, 0.44);
    for (let lv = 0.8; lv < h - 0.01; lv += 0.32) piece(a, b, lv + 0.02, Math.min(h, lv + 0.32), c.mats.wood, 0.34);
    piece(a, b, 0.8, h, c.mats.darkWood, 0.22);
  };
  if (door) {
    solid(from, door[0]);
    solid(door[1], to);
    piece(door[0], door[1], 2.35, h, c.mats.wood);
    block(from, door[0]);
    block(door[1], to);
  } else {
    solid(from, to);
    block(from, to);
  }
  for (const w of windows) {
    const lit = (at > 0 ? 1 : -1) * 0.05;
    for (const off of [at + lit * 4, at - lit * 4]) {
      piece(w - 0.55, w + 0.55, 1.1, 2.2, c.mats.lamp, 0.001);
      if (alongX) {
        c.batch.box(c.mats.white, cx + w, y + 1.65, cz + off, 1.24, 0.07, 0.07);
        c.batch.box(c.mats.white, cx + w, y + 1.65, cz + off, 0.07, 1.2, 0.07);
        c.batch.box(c.mats.lamp, cx + w, y + 1.65, cz + off * 0.999, 1.1, 1.1, 0.02);
        for (const e of [-0.62, 0.62]) c.batch.box(c.mats.cloth, cx + w + e * 1.35, y + 1.65, cz + off, 0.42, 1.2, 0.06);
      } else {
        c.batch.box(c.mats.white, cx + off, y + 1.65, cz + w, 0.07, 0.07, 1.24);
        c.batch.box(c.mats.white, cx + off, y + 1.65, cz + w, 0.07, 1.2, 0.07);
        c.batch.box(c.mats.lamp, cx + off * 1.0, y + 1.65, cz + w, 0.02, 1.1, 1.1);
        for (const e of [-0.62, 0.62]) c.batch.box(c.mats.cloth, cx + off, y + 1.65, cz + w + e * 1.35, 0.06, 1.2, 0.42);
      }
    }
  }
}

/** Dach dwuspadowy z kalenicą wzdłuż Z, ze szczytami z desek i gontem w pasach. */
function gableRoof(c: Ctx, cx: number, y: number, cz: number, hx: number, hz: number, rise: number, over: number): void {
  const span = hx + over;
  const slope = Math.hypot(span, rise);
  const tilt = Math.atan2(rise, span);
  for (const s of [-1, 1]) {
    c.batch.box(c.mats.roof, cx + (s * span) / 2, y + rise / 2, cz, slope, 0.16, hz * 2 + over * 2, 0, 0, -s * tilt);
    for (let k = 0.15; k < 1; k += 0.14) {
      c.batch.box(c.mats.darkWood, cx + s * span * (1 - k), y + rise * k + 0.1, cz, 0.14, 0.05, hz * 2 + over * 2 + 0.04, 0, 0, -s * tilt);
    }
    c.batch.box(c.mats.darkWood, cx, y + rise / 2, cz + s * (hz + over), 0.1, 0.1, 0.1);
  }
  c.batch.box(c.mats.darkWood, cx, y + rise + 0.08, cz, 0.3, 0.2, hz * 2 + over * 2);
  for (const s of [-1, 1]) {
    for (let k = 0; k < rise - 0.2; k += 0.34) {
      const w = 2 * hx * (1 - k / rise);
      c.batch.box(c.mats.wood, cx, y + k + 0.17, cz + s * hz, w, 0.32, 0.22);
    }
    // pazdur na szczycie
    c.batch.box(c.mats.darkWood, cx, y + rise + 0.55, cz + s * (hz + over - 0.1), 0.12, 0.9, 0.12);
  }
}

const SHELTER = { x: 11610, z: -11188, hx: 6, hz: 8 } as const;

function buildShelter(c: Ctx): (t: number) => void {
  const { batch, mats, collision, group } = c;
  const { x, z, hx, hz } = SHELTER;
  const y = height(x, z) + 0.15;
  const H = 3.4;
  batch.box(mats.stone, x, y - 0.6, z, hx * 2 + 0.7, 1.2, hz * 2 + 0.7);
  for (let k = -hz + 0.25; k < hz; k += 0.5) batch.box(mats.plank, x, y - 0.03, z + k, hx * 2, 0.1, 0.47);
  // wejście od wschodu (z tarasu nad wodą)
  cabinWall(c, x, z, y, false, hx, -hz, hz, H, [-1.2, 1.2], [-5.6, -3.2, 3.2, 5.6]);
  cabinWall(c, x, z, y, false, -hx, -hz, hz, H, null, [-5, -1.7, 1.7, 5]);
  cabinWall(c, x, z, y, true, -hz, -hx, hx, H, null, [-3, 3]);
  cabinWall(c, x, z, y, true, hz, -hx, hx, H, null, [-3, 3]);
  for (const [px, pz] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]] as const) batch.box(mats.darkWood, x + px, y + H / 2, z + pz, 0.56, H, 0.56);
  // poddasze i stromy dach
  batch.box(mats.plank, x, y + H + 0.08, z, hx * 2 + 0.2, 0.16, hz * 2 + 0.2);
  gableRoof(c, x, y + H + 0.16, z, hx, hz, 5.4, 1.1);
  for (const s of [-1, 1]) {
    for (const dx of [-2, 2]) batch.box(mats.lamp, x + dx, y + H + 1.5, z + s * (hz + 0.13), 0.8, 0.9, 0.04);
  }
  // lukarny
  for (const dz of [-3.5, 3.5]) {
    batch.box(mats.wood, x + hx * 0.62, y + H + 2.1, z + dz, 1.8, 1.3, 1.5);
    batch.box(mats.lamp, x + hx * 0.62 + 0.92, y + H + 2.1, z + dz, 0.04, 0.7, 0.8);
    batch.box(mats.roof, x + hx * 0.62, y + H + 2.95, z + dz, 2.3, 0.14, 2.0, 0, 0, -0.16);
  }
  // komin
  batch.box(mats.stone, x - 2.4, y + H + 4.6, z - 3.6, 0.9, 3.4, 0.9);
  batch.box(mats.darkWood, x - 2.4, y + H + 6.4, z - 3.6, 1.15, 0.2, 1.15);
  // taras nad brzegiem: deski, słupy w wodzie, balustrada, stoły
  const tx = x + hx + 4.2;
  for (let k = -hz; k < hz; k += 0.45) batch.box(mats.plank, tx, y - 0.04, z + k + 0.22, 8.2, 0.12, 0.42);
  for (const px of [tx - 3.8, tx, tx + 3.8]) for (const pz of [-hz + 0.3, -hz / 3, hz / 3, hz - 0.3]) batch.cyl(mats.darkWood, px, y - 1.7, z + pz, 0.2, 0.24, 3.3, 8);
  const rail = (ax: number, az: number, bx: number, bz: number): void => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.6));
    for (let i = 0; i <= n; i++) batch.box(mats.darkWood, lerp(ax, bx, i / n), y + 0.55, lerp(az, bz, i / n), 0.14, 1.15, 0.14);
    for (const h of [0.6, 1.08]) batch.beam(mats.wood, new THREE.Vector3(ax, y + h, az), new THREE.Vector3(bx, y + h, bz), 0.1);
    const l = Math.hypot(bx - ax, bz - az);
    collision.addBox((ax + bx) / 2, (az + bz) / 2, (bx - ax) / l, (bz - az) / l, l / 2, 0.1, GROUND);
  };
  rail(tx + 4.05, z - hz, tx + 4.05, z + hz);
  rail(x + hx + 0.3, z - hz, tx + 4.05, z - hz);
  rail(x + hx + 2.6, z + hz, tx + 4.05, z + hz);
  for (const pz of [-5, 0, 5]) {
    const sx = tx + 1.2, sz = z + pz;
    batch.box(mats.plank, sx, y + 0.78, sz, 1.0, 0.08, 1.8);
    batch.box(mats.darkWood, sx, y + 0.38, sz, 0.14, 0.76, 1.2);
    for (const s of [-0.85, 0.85]) {
      batch.box(mats.plank, sx + s, y + 0.46, sz, 0.36, 0.08, 1.8);
      batch.box(mats.darkWood, sx + s, y + 0.22, sz, 0.1, 0.44, 1.4);
    }
    batch.cyl(mats.white, sx - 0.15, y + 0.9, sz - 0.3, 0.08, 0.07, 0.15, 8);
    batch.cyl(mats.cloth, sx + 0.2, y + 0.92, sz + 0.4, 0.09, 0.09, 0.2, 8);
    collision.addAabb(sx - 1.1, sx + 1.1, sz - 0.9, sz + 0.9, GROUND, true);
  }
  signBoard(c, ['SCHRONISKO PTTK', 'NAD ZIELONYM OKIEM · 1052 m'], x + hx + 0.26, y + 2.85, z, 5.2, 0.9, Math.PI / 2);
  // w środku: lada, kominek, stoły, dziennik gości
  batch.box(mats.wood, x - 3.6, y + 0.55, z + 1.5, 0.7, 1.1, 5);
  batch.box(mats.plank, x - 3.6, y + 1.14, z + 1.5, 0.9, 0.1, 5.2);
  collision.addAabb(x - 4.05, x - 3.15, z - 1, z + 4, GROUND);
  batch.cyl(mats.brass, x - 3.6, y + 1.45, z + 3, 0.22, 0.26, 0.55, 12);
  for (let k = 0; k < 9; k++) batch.cyl(k % 3 ? mats.white : mats.cloth, x - hx + 0.55, y + 1.85, z - 0.4 + k * 0.45, 0.1, 0.1, 0.24, 8);
  batch.box(mats.plank, x - hx + 0.55, y + 1.68, z + 1.4, 0.4, 0.08, 4.4);
  signBoard(c, ['HERBATA Z SOLĄ 4 zł · ŻUREK 18 zł', 'PRYCZA DO ODPOCZYNKU GRATIS'], x - hx + 0.24, y + 2.6, z + 1.5, 4.2, 0.8, Math.PI / 2);
  batch.box(mats.stone, x, y + 0.75, z - hz + 0.6, 2.4, 1.5, 0.8);
  batch.box(mats.iron, x, y + 0.6, z - hz + 1.02, 1.1, 0.8, 0.05);
  batch.box(mats.ember, x, y + 0.35, z - hz + 1.05, 0.7, 0.14, 0.05);
  collision.addAabb(x - 1.2, x + 1.2, z - hz, z - hz + 1.0, GROUND);
  for (const [sx, sz] of [[x + 2.6, z - 3.4], [x + 2.6, z + 3.8]] as const) {
    batch.box(mats.plank, sx, y + 0.78, sz, 2.2, 0.08, 1.0);
    for (const s of [-0.8, 0.8]) batch.box(mats.plank, sx, y + 0.46, sz + s, 2.2, 0.08, 0.34);
    for (const s of [-0.9, 0.9]) batch.box(mats.darkWood, sx + s, y + 0.38, sz, 0.12, 0.76, 0.8);
    collision.addAabb(sx - 1.1, sx + 1.1, sz - 0.5, sz + 0.5, GROUND);
  }
  // pulpit z dziennikiem przy drzwiach
  batch.box(mats.darkWood, x + hx - 0.6, y + 0.55, z - 2.4, 0.4, 1.1, 0.5);
  batch.box(mats.white, x + hx - 0.6, y + 1.13, z - 2.4, 0.42, 0.06, 0.6, 0, 0, 0.18);
  const lamp = new THREE.PointLight(0xffc37a, 40, 20, 1.6);
  lamp.position.set(x, y + 2.8, z);
  group.add(lamp);
  // dym z komina
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), farFog(new THREE.MeshStandardMaterial({ color: 0xcfd2d4, transparent: true, opacity: 0.35, depthWrite: false })), 12);
  puffs.frustumCulled = false;
  group.add(puffs);
  const m = new THREE.Matrix4();
  return (t: number): void => {
    for (let i = 0; i < 12; i++) {
      const age = (t * 0.12 + i / 12) % 1;
      const s = 0.6 + age * 2.6;
      m.makeScale(s, s * 0.8, s).setPosition(x - 2.4 + age * age * 9 + Math.sin(t + i) * 0.3, y + H + 6.6 + age * 9, z - 3.6 + age * 2);
      puffs.setMatrixAt(i, m);
    }
    puffs.instanceMatrix.needsUpdate = true;
    lamp.intensity = 40 + Math.sin(t * 11) * 3;
  };
}

function hut(c: Ctx, x: number, z: number, hx: number, hz: number, h: number, sign: string[]): number {
  const y = height(x, z) + 0.05;
  cabinWall(c, x, z, y, true, hz, -hx, hx, h, [-0.7, 0.7], []);
  cabinWall(c, x, z, y, true, -hz, -hx, hx, h, null, [0]);
  cabinWall(c, x, z, y, false, hx, -hz, hz, h, null, [0]);
  cabinWall(c, x, z, y, false, -hx, -hz, hz, h, null, [0]);
  gableRoof(c, x, y + h, z, hx, hz, hx * 0.9, 0.6);
  c.batch.box(c.mats.plank, x, y - 0.05, z, hx * 2, 0.1, hz * 2);
  c.batch.box(c.mats.darkWood, x, y + 1.2, z + hz - 0.02, 1.4, 2.4, 0.1);
  if (sign.length) signBoard(c, sign, x, y + h + 0.35, z + hz + 0.14, hx * 1.7, 0.7, 0);
  c.collision.addAabb(x - 0.7, x + 0.7, z + hz - 0.2, z + hz + 0.2, GROUND);
  return y;
}

function buildCross(c: Ctx, x: number, z: number, big: boolean): void {
  const y = height(x, z);
  const { batch, mats } = c;
  const H = big ? 17 : 3.2;
  const arm = big ? 4.2 : 1.05;
  const at = H * 0.72;
  batch.box(mats.stone, x, y + 0.2, z, big ? 3.2 : 1.1, 0.8, big ? 3.2 : 1.1);
  batch.box(mats.stone, x, y + 0.85, z, big ? 2.1 : 0.7, 0.7, big ? 2.1 : 0.7);
  if (!big) {
    batch.box(mats.iron, x, y + 1.2 + H / 2, z, 0.16, H, 0.16);
    batch.box(mats.iron, x, y + 1.2 + at, z, arm * 2, 0.16, 0.16);
    c.collision.addCircle(x, z, 0.5, GROUND);
    return;
  }
  const V = (a: number, b: number, d: number): THREE.Vector3 => new THREE.Vector3(x + a, y + 1.2 + b, z + d);
  // kratownica: cztery pasy słupa i ramion ze skratowaniem (ramiona wschód–zachód, czytelne z doliny)
  for (const [a, d] of [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.3], [0.45, 0.3]] as const) batch.beam(mats.iron, V(a, 0, d), V(a * 0.8, H, d * 0.8), 0.2);
  for (let k = 0; k < H - 1; k += 1.3) {
    for (const d of [-0.28, 0.28]) {
      batch.beam(mats.iron, V(-0.42, k, d), V(0.4, k + 1.3, d), 0.09);
      batch.beam(mats.iron, V(-0.42, k + 1.3, d), V(0.4, k + 1.3, d), 0.09);
    }
    for (const a of [-0.42, 0.42]) batch.beam(mats.iron, V(a, k, -0.28), V(a, k + 1.3, 0.28), 0.09);
  }
  for (const [b, d] of [[-0.45, -0.25], [0.45, -0.25], [-0.45, 0.25], [0.45, 0.25]] as const) batch.beam(mats.iron, V(-arm, at + b, d), V(arm, at + b, d), 0.18);
  for (let k = -arm; k < arm - 0.1; k += 1.05) {
    for (const d of [-0.25, 0.25]) {
      batch.beam(mats.iron, V(k, at - 0.45, d), V(k + 1.05, at + 0.45, d), 0.08);
      batch.beam(mats.iron, V(k, at - 0.45, d), V(k, at + 0.45, d), 0.08);
    }
  }
  for (const s of [-arm, arm]) batch.box(mats.iron, x + s, y + 1.2 + at, z, 0.16, 1.1, 0.7);
  batch.box(mats.iron, x, y + 1.2 + H, z, 1.0, 0.16, 0.7);
  // tablica z imionami
  batch.box(mats.brass, x, y + 0.95, z + 1.08, 1.2, 0.45, 0.06);
  c.collision.addCircle(x, z, 1.5, GROUND);
}

/** Łańcuchy wzdłuż ostatnich metrów szlaku na szczyt. */
function buildChains(c: Ctx): void {
  const line = TRAIL_LINES[0];
  if (!line) return;
  const total = line.s[line.n - 1];
  let prev: THREE.Vector3 | null = null;
  for (let i = 1; i < line.n - 1; i++) {
    if (line.s[i] < total - 170 || line.s[i] > total - 7 || i % 1 !== 0) continue;
    const x = line.xyz[i * 3], z = line.xyz[i * 3 + 1];
    const dx = line.xyz[i * 3 + 3] - x, dz = line.xyz[i * 3 + 4] - z;
    const len = Math.hypot(dx, dz) || 1;
    const px = x - (dz / len) * 1.35, pz = z + (dx / len) * 1.35;
    const post = new THREE.Vector3(px, height(px, pz) + 1.0, pz);
    c.batch.beam(c.mats.iron, new THREE.Vector3(px, post.y - 1.3, pz), post, 0.09);
    if (prev && prev.distanceTo(post) < 14) {
      let a = prev;
      for (let k = 1; k <= 5; k++) {
        const b = prev.clone().lerp(post, k / 5);
        b.y -= Math.sin((k / 5) * Math.PI) * 0.28;
        c.batch.beam(c.mats.iron, a, b, k % 2 ? 0.07 : 0.05);
        a = b;
      }
    }
    prev = post;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Kolejka linowa
// ─────────────────────────────────────────────────────────────────────────────

const CABLE_A = { x: 10420, z: -10420 } as const;
const CABLE_B = { x: 10738, z: -11238 } as const;
/** Czas przejazdu i postoju na stacji [s]. */
const CABLE_RUN = 75;
const CABLE_STOP = 14;

export interface Cableway {
  /** Punkt zawieszenia kabiny `side` (0 = zaczyna na dole) w chwili t. */
  cabin(t: number, side: number, out: THREE.Vector3): { docked: boolean; station: 0 | 1 };
  readonly length: number;
}

function buildCableway(c: Ctx): { api: Cableway; update(t: number): void } {
  const y0 = height(CABLE_A.x, CABLE_A.z) + 9;
  const y1 = height(CABLE_B.x, CABLE_B.z) + 9;
  const at = (u: number): [number, number] => [lerp(CABLE_A.x, CABLE_B.x, u), lerp(CABLE_A.z, CABLE_B.z, u)];
  // podpory: tam, gdzie lina prosta byłaby najbliżej gruntu
  const nodes: Array<{ u: number; y: number }> = [{ u: 0, y: y0 }, { u: 1, y: y1 }];
  for (let pass = 0; pass < 8; pass++) {
    let worst = 0, wu = -1, wy = 0;
    for (let i = 0; i + 1 < nodes.length; i++) {
      const a = nodes[i], b = nodes[i + 1];
      for (let k = 1; k < 30; k++) {
        const u = lerp(a.u, b.u, k / 30);
        const [x, z] = at(u);
        const need = height(x, z) + 16 - lerp(a.y, b.y, k / 30);
        if (need > worst && u - a.u > 0.04 && b.u - u > 0.04) { worst = need; wu = u; wy = height(x, z) + 24; }
      }
    }
    if (wu < 0) break;
    nodes.push({ u: wu, y: wy });
    nodes.sort((p, q) => p.u - q.u);
  }
  const dx = CABLE_B.x - CABLE_A.x, dz = CABLE_B.z - CABLE_A.z;
  const span = Math.hypot(dx, dz);
  const ux = dx / span, uz = dz / span;
  const lane = 3.2;
  const lengths = nodes.slice(1).map((b, i) => Math.hypot((b.u - nodes[i].u) * span, b.y - nodes[i].y));
  const total = lengths.reduce((a, b) => a + b, 0);
  const pointAt = (s: number, side: number, out: THREE.Vector3): void => {
    let i = 0;
    let rest = clamp(s, 0, 1) * total;
    while (i < lengths.length - 1 && rest > lengths[i]) rest -= lengths[i++];
    const k = rest / lengths[i];
    const a = nodes[i], b = nodes[i + 1];
    const u = lerp(a.u, b.u, k);
    const off = side ? lane : -lane;
    out.set(CABLE_A.x + dx * u - uz * off, lerp(a.y, b.y, k) - Math.sin(Math.PI * k) * Math.min(7, lengths[i] * 0.018), CABLE_A.z + dz * u + ux * off);
  };
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (const side of [0, 1]) {
    for (let i = 0; i < 90; i++) {
      pointAt(i / 90, side, v);
      pointAt((i + 1) / 90, side, w);
      c.batch.beam(c.mats.iron, v, w, 0.16);
    }
  }
  for (const n of nodes.slice(1, -1)) {
    const [x, z] = at(n.u);
    const g = height(x, z);
    for (const s of [-1, 1]) {
      c.batch.beam(c.mats.iron, new THREE.Vector3(x + ux * s * 3.2, g - 1, z + uz * s * 3.2), new THREE.Vector3(x + ux * s * 0.6, n.y + 0.6, z + uz * s * 0.6), 0.55);
    }
    for (let h = g + 4; h < n.y - 3; h += 5) {
      const k = 1 - (h - g) / (n.y - g);
      c.batch.beam(c.mats.iron, new THREE.Vector3(x - ux * (0.6 + 2.6 * k), h, z - uz * (0.6 + 2.6 * k)), new THREE.Vector3(x + ux * (0.6 + 2.6 * k), h, z + uz * (0.6 + 2.6 * k)), 0.22);
    }
    c.batch.box(c.mats.iron, x, n.y + 0.5, z, 1.2, 0.5, lane * 2 + 1.4, Math.atan2(ux, uz) + Math.PI / 2 - Math.PI / 2);
    c.batch.beam(c.mats.white, new THREE.Vector3(x + uz * (lane + 0.7), n.y + 0.5, z - ux * (lane + 0.7)), new THREE.Vector3(x - uz * (lane + 0.7), n.y + 0.5, z + ux * (lane + 0.7)), 0.4);
    c.collision.addCircle(x, z, 1.5, GROUND);
  }
  // stacje: peron, słupy, dach, maszynownia
  const ry = Math.atan2(ux, uz);
  const station = (px: number, pz: number, away: number, name: string): void => {
    const y = height(px, pz);
    const P = (side: number, fwd: number): [number, number] => [px - uz * side + ux * fwd, pz + ux * side + uz * fwd];
    for (const side of [-6.4, 6.4]) {
      for (const fwd of [-4, 4]) {
        const [x, z] = P(side, fwd);
        c.batch.box(c.mats.stone, x, y + 5.6, z, 0.7, 11.2, 0.7, ry);
        c.collision.addCircle(x, z, 0.45, GROUND);
      }
    }
    c.batch.box(c.mats.roof, px, y + 11.5, pz, 14.6, 0.4, 10.4, ry);
    c.batch.box(c.mats.white, px, y + 11.05, pz, 13.8, 0.6, 9.6, ry);
    const [mx, mz] = P(0, away * 6.2);
    c.batch.box(c.mats.white, mx, y + 4, mz, 9, 8, 3, ry);
    c.batch.box(c.mats.cloth, mx, y + 7.2, mz, 9.1, 0.8, 3.1, ry);
    c.batch.cyl(c.mats.iron, px, y + 9.6, pz, 2.4, 2.4, 0.4, 16);
    c.collision.addBox(mx, mz, Math.cos(ry), -Math.sin(ry), 4.5, 1.5, GROUND);
    const [sx, sz] = P(0, away * -5.4);
    signBoard(c, ['KOLEJ LINOWA „KOPIENIEC”', name], sx, y + 9.9, sz, 8, 1.3, ry + (away > 0 ? Math.PI : 0));
  };
  station(CABLE_A.x, CABLE_A.z, -1, 'STACJA DOLNA');
  station(CABLE_B.x, CABLE_B.z, 1, 'STACJA GÓRNA · 1461 m');

  const cabins = [0, 1].map((side) => {
    const g = new THREE.Group();
    const b = new Batch();
    b.box(c.mats.iron, 0, -1.6, 0, 0.18, 3.2, 0.18);
    b.box(c.mats.iron, 0, -0.1, 0, 0.5, 0.28, 1.6);
    b.box(c.mats.white, 0, -3.25, 0, 2.7, 0.22, 3.6);
    b.box(c.mats.cloth, 0, -5.1, 0, 2.7, 1.1, 3.6);
    b.box(c.mats.glass, 0, -3.95, 0, 2.6, 1.3, 3.5);
    for (const sx of [-1.3, 1.3]) for (const sz of [-1.75, -0.6, 0.6, 1.75]) b.box(c.mats.cloth, sx, -3.95, sz, 0.12, 1.35, 0.12);
    b.box(c.mats.darkWood, 0, -5.72, 0, 2.6, 0.18, 3.5);
    b.flush(g);
    for (const m of g.children) (m as THREE.Mesh).matrixAutoUpdate = false;
    g.rotation.y = ry;
    c.group.add(g);
    return { g, side };
  });
  const cabin = (t: number, side: number, out: THREE.Vector3): { docked: boolean; station: 0 | 1 } => {
    const cycle = (CABLE_RUN + CABLE_STOP) * 2;
    const p = ((t + side * (CABLE_RUN + CABLE_STOP)) % cycle + cycle) % cycle;
    let s: number;
    let docked = false;
    let st: 0 | 1 = 0;
    const ease = (k: number): number => k * k * (3 - 2 * k) * 0.35 + k * 0.65;
    if (p < CABLE_STOP) { s = 0; docked = true; }
    else if (p < CABLE_STOP + CABLE_RUN) s = ease((p - CABLE_STOP) / CABLE_RUN);
    else if (p < CABLE_STOP * 2 + CABLE_RUN) { s = 1; docked = true; st = 1; }
    else s = 1 - ease((p - CABLE_STOP * 2 - CABLE_RUN) / CABLE_RUN);
    // na stacjach kabina zjeżdża na poziom peronu
    pointAt(s, side, out);
    const low = Math.max(0, 1 - Math.min(s, 1 - s) / 0.04);
    out.y -= low * (9 - 6.05);
    return { docked, station: st };
  };
  return {
    api: { cabin, length: total },
    update(t: number): void {
      for (const k of cabins) cabin(t, k.side, k.g.position);
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Miejsca i ludzie
// ─────────────────────────────────────────────────────────────────────────────

/** Figurka turysty: nogi, kurtka, głowa, czapka, plecak. */
function personGeometry(jacket: number, sit = false): THREE.BufferGeometry {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
  const cap = (r: number, h: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry => tint(new THREE.CapsuleGeometry(r, h, 3, 8).translate(x, y, z), hex);
  const down = sit ? -0.38 : 0;
  return mergeGeometries([
    ...[-0.13, 0.13].map((s) => (sit ? box(0.16, 0.16, 0.6, s, 0.52, 0.22, 0x2f3540) : cap(0.09, 0.66, s, 0.42, 0, 0x2f3540))),
    cap(0.23, 0.42, 0, 1.18 + down, 0, jacket),
    ...[-0.31, 0.31].map((s) => cap(0.07, 0.5, s, 1.16 + down, 0, jacket)),
    tint(new THREE.SphereGeometry(0.16, 10, 8).translate(0, 1.72 + down, 0), 0xd2a183),
    tint(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.76 + down, 0), 0x7c2f28),
    box(0.34, 0.46, 0.2, 0, 1.22 + down, -0.28, 0x5b4a2c),
  ])!;
}

function quadGeometry(body: number, head: number, horns: boolean, scale: number): THREE.BufferGeometry {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, rx = 0): THREE.BufferGeometry => tint(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), hex);
  const parts = [
    tint(new THREE.CapsuleGeometry(0.28, 0.55, 3, 8).rotateX(Math.PI / 2).translate(0, 0.78, 0), body),
    box(0.18, 0.4, 0.18, 0, 1.0, 0.5, body, 0.5),
    box(0.22, 0.22, 0.34, 0, 1.2, 0.68, head),
    ...[[-0.16, -0.32], [0.16, -0.32], [-0.16, 0.32], [0.16, 0.32]].map(([x, z]) => box(0.09, 0.56, 0.09, x, 0.28, z, 0x3a2e24)),
  ];
  if (horns) for (const s of [-0.07, 0.07]) parts.push(box(0.035, 0.24, 0.035, s, 1.4, 0.66, 0x221c18, -0.2), box(0.035, 0.035, 0.1, s, 1.5, 0.59, 0x221c18));
  return mergeGeometries(parts)!.scale(scale, scale, scale);
}

interface Mover { mesh: THREE.Object3D; x: number; z: number; step(t: number): void }

function buildLife(c: Ctx): Mover[] {
  const mat = c.mats.needle;
  const movers: Mover[] = [];
  const add = (geo: THREE.BufferGeometry, x: number, z: number, ry: number, lift = 0): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, height(x, z) + lift, z);
    m.rotation.y = ry;
    m.castShadow = true;
    c.group.add(m);
    return m;
  };
  const still = (geo: THREE.BufferGeometry, x: number, z: number, ry: number, lift = 0): void => {
    const m = add(geo, x, z, ry, lift);
    movers.push({ mesh: m, x, z, step: () => {} });
  };
  // turyści: taras, parking, szczyt, ratownik, baca
  const jackets = [0xb4432f, 0x2f6090, 0xc7932c, 0x3e7a52, 0x8a3f7a];
  const sitting = jackets.map((j) => personGeometry(j, true));
  const standing = jackets.map((j) => personGeometry(j));
  still(sitting[0], SHELTER.x + 11.2, SHELTER.z - 5, -Math.PI / 2, 0.25);
  still(sitting[1], SHELTER.x + 11.2, SHELTER.z + 5.3, -Math.PI / 2, 0.25);
  still(standing[2], SHELTER.x + 13, SHELTER.z + 1, Math.PI / 2, 0.2);
  still(standing[3], 11962, -11047, 1.2);
  still(standing[4], 11963.5, -11046, -2);
  still(standing[1], 11795, -12494, 2.6);
  still(personGeometry(0xd03a24), 11992, -10987, 0.3);
  still(personGeometry(0xd8d2c0), 12456, -9750, -0.6);
  // wędrowcy chodzący tam i z powrotem po szlakach
  const walk = (line: Line, from: number, to: number, speed: number, geo: THREE.BufferGeometry, phase: number): void => {
    if (!line) return;
    const m = add(geo, line.xyz[0], line.xyz[1], 0);
    const mover: Mover = {
      mesh: m, x: line.xyz[from * 3], z: line.xyz[from * 3 + 1],
      step: (t: number): void => {
        const span = line.s[to] - line.s[from];
        const u = ((t * speed + phase * span) % (span * 2)) / span;
        const s = line.s[from] + span * (u < 1 ? u : 2 - u);
        let i = from;
        while (i < to - 1 && line.s[i + 1] < s) i++;
        const k = (s - line.s[i]) / Math.max(0.01, line.s[i + 1] - line.s[i]);
        const x = lerp(line.xyz[i * 3], line.xyz[i * 3 + 3], k), z = lerp(line.xyz[i * 3 + 1], line.xyz[i * 3 + 4], k);
        m.position.set(x, massifHeight(x, z) + Math.abs(Math.sin(t * 5 + phase * 9)) * 0.05, z);
        m.rotation.y = Math.atan2(line.xyz[i * 3 + 3] - line.xyz[i * 3], line.xyz[i * 3 + 4] - line.xyz[i * 3 + 1]) + (u < 1 ? 0 : Math.PI);
        mover.x = x;
        mover.z = z;
      },
    };
    movers.push(mover);
  };
  const wokol = TRAIL_LINES[1];
  if (wokol) {
    walk(wokol, 0, wokol.n - 1, 1.1, standing[0], 0.1);
    walk(wokol, 0, wokol.n - 1, 0.9, standing[3], 1.2);
  }
  const main = TRAIL_LINES[0];
  if (main) {
    walk(main, Math.floor(main.n * 0.3), Math.floor(main.n * 0.55), 0.7, standing[4], 0.6);
    walk(main, Math.floor(main.n * 0.75), main.n - 4, 0.55, standing[2], 0.4);
  }
  // owce przy bacówce
  const sheep = quadGeometry(0xddd8c8, 0x2e2823, false, 0.85);
  for (let i = 0; i < 16; i++) {
    const a = hash2(i, 91) * Math.PI * 2, d = 9 + hash2(i, 92) * 30;
    const x = 12470 + Math.cos(a) * d, z = -9772 + Math.sin(a) * d * 0.7;
    const m = add(sheep, x, z, hash2(i, 93) * 6);
    movers.push({ mesh: m, x, z, step: (t) => { m.rotation.x = Math.max(0, Math.sin(t * 0.5 + i * 1.7)) * 0.16; } });
  }
  // pies pasterski
  still(quadGeometry(0xe8e4d8, 0xe8e4d8, false, 0.62), 12458, -9756, 1.8);
  // kozice na graniach i półkach
  const chamois = quadGeometry(0x6a4a30, 0xd8c9a8, true, 1);
  for (const [x0, z0] of [[11330, -12400], [11337, -12392], [11344, -12406], [11180, -11990], [12560, -11930], [12552, -11920]] as const) {
    const m = add(chamois, x0, z0, hash2(x0, z0) * 6);
    movers.push({
      mesh: m, x: x0, z: z0,
      step: (t) => {
        const a = Math.sin(t * 0.11 + x0) * 6;
        const x = x0 + Math.cos(z0) * a, z = z0 + Math.sin(z0) * a;
        m.position.set(x, massifHeight(x, z), z);
        m.rotation.y = z0 + (Math.cos(t * 0.11 + x0) > 0 ? 1.57 : -1.57);
      },
    });
  }
  // świstaki: wychylają się znad nor
  const marmot = mergeGeometries([
    tint(new THREE.CapsuleGeometry(0.17, 0.26, 3, 8).translate(0, 0.3, 0), 0x8a6a42),
    tint(new THREE.SphereGeometry(0.13, 8, 6).translate(0, 0.62, 0.04), 0x9a7a4e),
    tint(new THREE.SphereGeometry(0.035, 6, 4).translate(0, 0.62, 0.17), 0x2c2018),
  ])!;
  for (const [x, z] of [[11592, -12052], [11599, -12046], [11586, -12040], [11560, -11655], [11548, -11662]] as const) {
    const m = add(marmot, x, z, hash2(x, z) * 6);
    const y = m.position.y;
    movers.push({ mesh: m, x, z, step: (t) => { m.position.y = y - 0.55 + clamp(Math.sin(t * 0.37 + x) * 3, 0, 0.55); } });
  }
  // orzeł krążący pod granią
  const eagle = new THREE.Group();
  const bodyGeo = mergeGeometries([
    tint(new THREE.CapsuleGeometry(0.22, 0.7, 3, 8).rotateX(Math.PI / 2), 0x3a2a1c),
    tint(new THREE.SphereGeometry(0.17, 8, 6).translate(0, 0.08, 0.6), 0xc9a860),
    tint(new THREE.BoxGeometry(0.5, 0.05, 0.6).translate(0, 0, -0.75), 0x2c2015),
  ])!;
  eagle.add(new THREE.Mesh(bodyGeo, mat));
  const wingGeo = tint(new THREE.BoxGeometry(1.9, 0.05, 0.62).translate(0.95, 0, 0), 0x33261a);
  const wings = [-1, 1].map((s) => {
    const w = new THREE.Mesh(wingGeo, mat);
    w.scale.x = s;
    w.material = mat;
    eagle.add(w);
    return w;
  });
  eagle.scale.setScalar(1.5);
  c.group.add(eagle);
  movers.push({
    mesh: eagle, x: 11800, z: -12100,
    step: (t) => {
      const a = t * 0.09;
      eagle.position.set(11800 + Math.cos(a) * 320, 1900 + Math.sin(t * 0.05) * 90, -12200 + Math.sin(a) * 260);
      eagle.rotation.set(0, -a, 0.22);
      const flap = Math.sin(t * 2.2) * Math.max(0, Math.sin(t * 0.3)) * 0.4;
      wings[0].rotation.z = -flap - 0.08;
      wings[1].rotation.z = flap + 0.08;
    },
  });
  return movers;
}

function buildPlaces(c: Ctx): void {
  const { batch, mats, collision } = c;
  // parking: wiata PKS, tablica, dorożka
  {
    const y = height(11975, -11030);
    const g = new THREE.CircleGeometry(27, 36).rotateX(-Math.PI / 2);
    batch.add(mats.road, g, 11975, y + 0.07, -11030);
    g.dispose();
    for (const s of [-2.2, 2.2]) batch.box(mats.iron, 11992 + s, y + 1.3, -11044, 0.14, 2.6, 0.14);
    batch.box(mats.roof, 11992, y + 2.65, -11043.4, 5.2, 0.12, 2.2, 0, 0.08);
    batch.box(mats.plank, 11992, y + 1.4, -11044.4, 4.4, 2.0, 0.08);
    bench(c, 11992, y, -11043.6, 0);
    signBoard(c, ['PKS', 'ZIELONE OKO'], 11992, y + 2.1, -11044.32, 1.7, 0.8, 0);
    // dorożka z koniem
    const wx = 11965, wz = -11016;
    const wy = height(wx, wz);
    batch.box(mats.darkWood, wx, wy + 1.0, wz, 1.5, 0.5, 2.6);
    batch.box(mats.cloth, wx, wy + 1.45, wz - 0.9, 1.5, 0.6, 0.6);
    for (const s of [-0.85, 0.85]) {
      for (const [dz, r] of [[-0.8, 0.65], [0.9, 0.5]] as const) {
        const wheel = new THREE.TorusGeometry(r, 0.07, 6, 16).rotateY(Math.PI / 2);
        batch.add(mats.wood, wheel, wx + s, wy + r, wz + dz);
        wheel.dispose();
        for (let k = 0; k < 4; k++) batch.box(mats.wood, wx + s, wy + r, wz + dz, 0.06, r * 2, 0.06, 0, (k * Math.PI) / 4);
      }
      batch.beam(mats.wood, new THREE.Vector3(wx + s * 0.6, wy + 0.85, wz + 1.2), new THREE.Vector3(wx + s * 0.5, wy + 0.95, wz + 3.4), 0.09);
    }
    const horse = new THREE.Mesh(quadGeometry(0x5a3620, 0x4a2c1a, false, 1.5), mats.needle);
    horse.position.set(wx, wy, wz + 2.9);
    horse.castShadow = true;
    c.group.add(horse);
    collision.addAabb(wx - 1.1, wx + 1.1, wz - 1.4, wz + 3.8, GROUND);
    signpost(c, 11948, -11049, [['czerwony', 'SCHRONISKO 20 min'], ['czerwony', 'CZARNY KAGANIEC 1 h 30'], ['czerwony', 'ŚPIĄCY GÓRNIK 3 h 20']], 0.9);
  }
  signpost(c, 11603, -11208, [['czerwony', 'ŚPIĄCY GÓRNIK 3 h'], ['niebieski', 'WOKÓŁ OKA 45 min'], ['zielony', 'KOPIENIEC 1 h 30']], 1.9);
  signpost(c, 11326, -12372, [['czerwony', 'SZCZYT 25 min · ŁAŃCUCHY'], ['czerwony', 'SCHRONISKO 2 h']], 0.1);
  signpost(c, 13312, -10930, [['zolty', 'KARBIDÓWKA 1 h 10'], ['zolty', 'PRZEŁĘCZ SZTOLNI']], 2.4);
  signpost(c, 10745, -11256, [['zielony', 'SCHRONISKO 1 h 10']], -0.6);
  // bacówka z oscypkami
  {
    const y = hut(c, 12460, -9762, 3.2, 2.6, 2.5, ['BACÓWKA · OSCYPKI']);
    batch.box(mats.plank, 12452.5, y + 0.85, -9754, 2.4, 0.1, 0.9);
    for (const s of [-1, 1]) batch.box(mats.darkWood, 12452.5 + s, y + 0.42, -9754, 0.14, 0.84, 0.7);
    for (let i = 0; i < 8; i++) {
      const g = new THREE.SphereGeometry(0.12, 10, 8).scale(1.5, 1, 1);
      batch.add(mats.brass, g, 12451.6 + (i % 4) * 0.55, y + 1.02, -9754.2 + Math.floor(i / 4) * 0.4);
      g.dispose();
    }
    collision.addAabb(12451.2, 12453.8, -9754.5, -9753.5, GROUND);
    // koszar dla owiec
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const x = 12480 + Math.cos(a) * 13, z = -9778 + Math.sin(a) * 10;
      const gy = height(x, z);
      batch.box(mats.darkWood, x, gy + 0.6, z, 0.16, 1.3, 0.16);
      const b = ((i + 1) / 26) * Math.PI * 2;
      const nx = 12480 + Math.cos(b) * 13, nz = -9778 + Math.sin(b) * 10;
      if (i > 2) for (const h of [0.55, 1.05]) batch.beam(mats.wood, new THREE.Vector3(x, gy + h, z), new THREE.Vector3(nx, height(nx, nz) + h, nz), 0.1);
    }
  }
  // dyżurka GOPR
  {
    const y = hut(c, 11990, -10996, 2.6, 2.2, 2.5, ['GOPR · DYŻURKA']);
    batch.box(mats.white, 11990, y + 4.0, -10993.6, 0.9, 0.9, 0.08);
    batch.box(mats.cloth, 11990, y + 4.0, -10993.55, 0.66, 0.22, 0.08);
    batch.box(mats.cloth, 11990, y + 4.0, -10993.55, 0.22, 0.66, 0.08);
  }
  // grota: łuk ze skał i świecące kryształy soli
  {
    const x = 12130, z = -11656;
    const y = height(x, z);
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI;
      const g = new THREE.DodecahedronGeometry(1.5 + hash2(i, 5) * 0.9, 0);
      for (let k = 0; k < 3; k++) batch.add(mats.stone, g, x + Math.cos(a) * (4.2 + k * 0.5), y + Math.sin(a) * 4.2 + k * 0.3, z - k * 1.8, 1, 1, 1.2, i * 1.7 + k);
      g.dispose();
    }
    batch.box(mats.darkWood, x, y + 1.6, z - 5.2, 7.6, 3.6, 0.3);
    const crystal = farFog(new THREE.MeshStandardMaterial({ color: 0xf2e8c8, emissive: 0xd9a84c, emissiveIntensity: 0.9, roughness: 0.2 }));
    const shard = new THREE.ConeGeometry(0.16, 1, 5);
    for (let i = 0; i < 44; i++) {
      const a = hash2(i, 61) * Math.PI;
      const up = i % 2 === 0;
      const px = x + Math.cos(a) * (up ? 3.3 : 2.4 * (hash2(i, 64) * 2 - 1));
      const s = 0.5 + hash2(i, 62) * 1.3;
      batch.add(crystal, shard, px, up ? y + Math.sin(a) * 3.4 : y + s * 0.4, z - 1 - hash2(i, 63) * 3.6, s, s, s, 0, up ? Math.PI : 0, (hash2(i, 65) - 0.5) * 0.7);
    }
    shard.dispose();
    for (const s of [-4.4, 4.4]) collision.addCircle(x + s, z - 1, 1.6, GROUND);
    collision.addAabb(x - 4, x + 4, z - 5.6, z - 4.8, GROUND);
  }
  // wrak szybowca
  {
    const x = 12850, z = -13500;
    const y = height(x, z);
    const body = new THREE.CapsuleGeometry(0.55, 4.4, 4, 10).rotateX(Math.PI / 2);
    batch.add(mats.white, body, x, y + 0.5, z, 1, 1, 1, 0.7, 0.06, 0.35);
    body.dispose();
    batch.beam(mats.white, new THREE.Vector3(x - 1.8, y + 0.6, z - 2.2), new THREE.Vector3(x - 4.4, y + 0.9, z - 5.4), 0.28);
    batch.box(mats.white, x - 4.5, y + 1.7, z - 5.5, 0.12, 1.8, 1.0, 0.7);
    batch.box(mats.cloth, x - 4.5, y + 2.3, z - 5.5, 0.14, 0.5, 1.02, 0.7);
    batch.box(mats.white, x + 3.6, y + 0.65, z - 2.6, 7.4, 0.1, 1.1, 0.62, 0, -0.14);
    batch.box(mats.white, x - 4.2, height(x - 4.2, z + 4) + 0.2, z + 4, 6.2, 0.1, 1.0, -0.4, 0, 0.04);
    batch.box(mats.glass, x + 1.2, y + 0.95, z + 1.4, 0.7, 0.5, 1.6, 0.7);
    collision.addCircle(x, z, 1.4, GROUND);
  }
  // stara sztolnia: portal, tory, hałda
  {
    const x = 13424, z = -11010;
    const y = height(x, z);
    for (const s of [-1.5, 1.5]) batch.box(mats.darkWood, x + s, y + 1.4, z, 0.35, 2.9, 0.45);
    batch.box(mats.darkWood, x, y + 2.95, z, 3.9, 0.4, 0.5);
    batch.box(mats.iron, x, y + 1.35, z - 0.5, 2.7, 2.7, 0.1);
    for (let i = 0; i < 22; i++) {
      const g = new THREE.DodecahedronGeometry(1.1 + hash2(i, 71) * 1.2, 0);
      const s = i % 2 ? 1 : -1;
      batch.add(mats.stone, g, x + s * (2.7 + hash2(i, 72) * 2.4), y + hash2(i, 73) * 3.4, z - 1 - hash2(i, 74) * 2.5, 1, 1, 1, i);
      if (i < 7) batch.add(mats.stone, g, x - 3 + i, y + 4.2 + hash2(i, 75), z - 1.8, 1, 0.7, 1, i * 2);
      g.dispose();
    }
    for (const s of [-0.45, 0.45]) batch.box(mats.iron, x + s, y + 0.12, z + 5, 0.09, 0.09, 11);
    for (let k = 0; k < 11; k++) batch.box(mats.darkWood, x, y + 0.06, z + k, 1.5, 0.09, 0.22);
    collision.addAabb(x - 4.5, x + 4.5, z - 3, z - 0.3, GROUND);
  }
  // krzyże i kopczyki wierzchołkowe
  buildCross(c, 11800, -12500, true);
  buildCross(c, 11780, -11870, false);
  for (const [x, z, name, h] of [[9550, -12150, 'KOPA SZTYGARA', 1080], [13800, -10750, 'WARZELNA CZUBA', 1190], [12600, -11900, 'KARBIDÓWKA', 1540], [10750, -11250, 'KOPIENIEC SŁONY', 1460]] as const) {
    const px = x + 7, pz = z + 6;
    const y = height(px, pz);
    for (let k = 0; k < 4; k++) {
      const g = new THREE.DodecahedronGeometry(0.7 - k * 0.13, 0);
      batch.add(mats.stone, g, px - 2.6, height(px - 2.6, pz) + 0.3 + k * 0.62, pz, 1, 0.8, 1, k);
      g.dispose();
    }
    for (const s of [-1.2, 1.2]) batch.box(mats.darkWood, px + s, y + 0.8, pz, 0.14, 1.7, 0.14);
    signBoard(c, [name, `${h} m n.p.m.`], px, y + 1.5, pz + 0.09, 3, 0.85, 0);
    // na szczyt z drogą ławka nie wchodzi na jezdnię
    const [bx, bz] = ([[-7, 8], [2, 12], [12, -2], [-12, -4], [0, -13]] as const).map(([u, v]): [number, number] => [x + u, z + v]).find(([u, v]) => !queryRoadLine(u, v) || lineHit.d > 5.5) ?? [x - 7, z + 8];
    bench(c, bx, height(bx, bz), bz, 0);
    collision.addCircle(px - 2.6, pz, 0.7, GROUND);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Całość: strumieniowanie
// ─────────────────────────────────────────────────────────────────────────────

interface Chunk { key: number; i: number; j: number; lod: number; group: THREE.Group; wood?: Wood }

export interface Massif {
  group: THREE.Group;
  cable: Cableway;
  update(t: number, px: number, pz: number, camera: THREE.Camera | null, night: number): void;
  /** Rzecz do zrobienia w zasięgu ręki: bufet, prycza, bacówka, kolejka. */
  candidate(px: number, pz: number, t: number): MassifSpot | null;
  act(id: string, t: number): MassifAction | null;
}

export interface MassifSpot { id: string; label: string; sublabel: string; x: number; z: number; dist: number }
export interface MassifAction { kicker: string; title: string; text: string; cost?: number; heal?: number; contemplation?: boolean; /** wsiadamy do kabiny `ride` */ ride?: number }

const STATIONS: ReadonlyArray<{ x: number; z: number }> = [CABLE_A, CABLE_B];

const SPOTS: Array<{ id: string; x: number; z: number; r: number; label: string; sublabel: string; action: MassifAction }> = [
  { id: 'massif:herbata', x: SHELTER.x - 2.6, z: SHELTER.z + 2.6, r: 2.2, label: 'Herbata z solą', sublabel: 'Bufet schroniska · 4 zł', action: { kicker: 'Schronisko', title: 'Herbata z solą', text: 'Szklanka w metalowym koszyczku, za gorąca, żeby ją trzymać. Gospodyni mówi, że sól jest od wysokości. Na wszystko mówi, że od wysokości.', cost: 4, heal: 30 } },
  { id: 'massif:zurek', x: SHELTER.x - 2.6, z: SHELTER.z, r: 1.6, label: 'Żurek z jajkiem', sublabel: 'Bufet schroniska · 18 zł', action: { kicker: 'Schronisko', title: 'Żurek', text: 'Łyżka stoi. Kiełbasa jedna, ale uczciwa. Ktoś przy stole obok je drugi i nie wygląda, żeby żałował.', cost: 18, heal: 70 } },
  { id: 'massif:prycza', x: SHELTER.x - 4.6, z: SHELTER.z - 5.6, r: 2.2, label: 'Odpocznij na pryczy', sublabel: 'Schronisko · za darmo', action: { kicker: 'Schronisko', title: 'Godzina pod kocem', text: 'Koc pachnie dymem i mokrym swetrem. Ktoś chrapie po czesku. Wstajesz i nogi znów są twoje.', heal: 999 } },
  { id: 'massif:oscypek', x: 12453.3, z: -9753, r: 1.5, label: 'Oscypek od bacy', sublabel: 'Bacówka · 8 zł', action: { kicker: 'Bacówka Hanysów', title: 'Oscypek', text: 'Jeszcze ciepły, skrzypi w zębach. „Solony u nas, nie żadną z kopalni” — mówi baca i patrzy, czy to usłyszałeś.', cost: 8, heal: 25 } },
];

export function buildMassif(collision: CollisionWorld): Massif {
  const group = new THREE.Group();
  group.name = 'massif';
  const mats = makeMaterials();
  const c: Ctx = { group, batch: new Batch(), mats, collision };
  const grain = mats.ground.map!;

  const hole = { value: new THREE.Vector4(0, 0, 0, 0) };
  const push = { value: 0 };
  const groundMat = mottleGround(rockMaterial(grain, null, null, 'near'));
  const farMat = rockMaterial(grain, hole, push, 'far');
  const crestMat = rockMaterial(grain, null, push, 'crest');

  getMassifHeight(11800, -12500);
  const nxFar = Math.ceil((R.x1 - R.x0) / FAR_STEP), nzFar = Math.ceil((R.z1 - R.z0) / FAR_STEP);
  // drogi w oddali zaznaczone jaśniejszym śladem robi kolor; kształt z bryły bez kafli
  const far = terrainPatch(R.x0, R.z0, nxFar, nzFar, FAR_STEP, farMat,
    (x, z) => farHeight(clamp(x, R.x0, R.x1), clamp(z, R.z0, R.z1)) - 1.5, inCrest, 0);
  const crest = terrainPatch(CREST.x0, CREST.z0, (CREST.x1 - CREST.x0) / 8, (CREST.z1 - CREST.z0) / 8, 8, crestMat, (x, z) => surfaceVertex(Math.round((x - R.x0) / 8), Math.round((z - R.z0) / 8)), null, 14);
  far.frustumCulled = false;
  group.add(far, crest);

  const path = (): THREE.MeshStandardMaterial => farFog(new THREE.MeshStandardMaterial({ map: mats.road.map, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), false);
  const markMat = farFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), false);

  // UV wstęgi to metry przez trzy: x w poprzek, y wzdłuż drogi
  buildRoads(c, patchLanes(path(), 'vec4(vMapUv.y * 3.0, vMapUv.x * 3.0, 3.25, 6.0)'), patchLanes(markMat, 'vec4(0.0, 0.0, 1000.0, 8.0)'));
  buildTrails(c, path());
  buildLakes(c);
  const streams = buildStreams(c);
  const smoke = buildShelter(c);
  buildPlaces(c);
  buildChains(c);
  const cableway = buildCableway(c);
  const movers = buildLife(c);
  c.batch.flush(group);

  // ── roślinność ──
  const plants: Record<string, Plants> = {
    beech: { geo: null, solid: 0.34, cast: true },
    spruce: { geo: null, solid: 0.28, cast: true },
    pine: { geo: null, solid: 0.42, cast: true },
    dwarf: { geo: alpinePlants().dwarf, mat: alpinePlants().dwarfMat, solid: 0.6, cast: true },
    grass: { geo: grassGeometry(), solid: 0, cast: false },
    boulder: { geo: alpinePlants().rock, mat: alpinePlants().rockMat, solid: 0.8, cast: true },
  };
  const solidDone = new Set<number>();
  const zielone = MASSIF_LAKES[0];

  function vegetation(ch: Chunk): void {
    const lists: Record<string, THREE.Matrix4[]> = { beech: [], spruce: [], pine: [], dwarf: [], grass: [], boulder: [] };
    const trees: TreeItem[] = [];
    const near = ch.lod === 0;
    const spacing = 11;
    const n = Math.floor(TILE_M / spacing);
    const x0 = R.x0 + ch.i * TILE_M, z0 = R.z0 + ch.j * TILE_M;
    const addSolid = near && !solidDone.has(ch.key);
    for (let b = 0; b < n; b++) {
      for (let a = 0; a < n; a++) {
        const gx = ch.i * n + a, gz = ch.j * n + b;
        // z daleka wystarczy co drugie drzewo
        if (!near && ((gx + gz) & 1)) continue;
        const r = hash2(gx, gz);
        const x = x0 + (a + 0.15 + hash2(gx, gz + 7001) * 0.7) * (TILE_M / n);
        const z = z0 + (b + 0.15 + hash2(gx + 5003, gz) * 0.7) * (TILE_M / n);
        if (x > R.x1 || z > R.z1) continue;
        const y = massifHeight(x, z);
        if (y < 55 && r < 0.7) continue;
        const slope = Math.hypot(massifHeight(x + 3, z) - y, massifHeight(x, z + 3) - y) / 3;
        const edge = y + noise(x / 90, z / 90) * 70;
        let kind: string | null = null;
        let scale = 0.8 + hash2(gx + 17, gz + 31) * 0.7;
        const byLake = Math.abs(x - zielone.x) < 330 && Math.abs(z - zielone.z) < 360 && y < 1180;
        if (byLake && slope < 1.15) {
          if (r < 0.14) kind = 'pine';
          else if (r < 0.62) kind = 'spruce';
          else if (r < 0.78) kind = 'dwarf';
          else if (r < 0.84) { kind = 'boulder'; scale = 0.4 + hash2(gx, gz + 3) ** 3 * 2.4; }
        } else if (slope > 1.15) {
          if (edge > 900 && edge < 1600 && r < 0.05) { kind = 'boulder'; scale = 0.8 + hash2(gx, gz + 3) * 1.8; }
          else if (edge > 940 && edge < 1550 && r < 0.14) kind = 'dwarf';
        } else if (edge < 420) kind = r < 0.7 ? 'beech' : r < 0.8 ? 'spruce' : null;
        else if (edge < 1180) kind = r < 0.86 ? 'spruce' : r < 0.89 ? 'boulder' : null;
        else if (edge < 1300) { kind = r < 0.4 ? 'spruce' : r < 0.8 ? 'dwarf' : r < 0.84 ? 'boulder' : null; if (kind === 'spruce') scale *= 0.65; }
        else if (edge < 1500) kind = r < 0.6 ? 'dwarf' : r < 0.66 ? 'boulder' : r < 0.82 ? 'grass' : null;
        else if (edge < 1720) kind = r < 0.3 ? 'grass' : r < 0.38 ? 'boulder' : r < 0.43 ? 'dwarf' : null;
        else if (r < 0.08) { kind = 'boulder'; scale = 0.5 + hash2(gx, gz + 3) * 1.2; }
        if (!kind || (!near && plants[kind].geo)) continue;
        if (queryRoadLine(x, z) && lineHit.d < 8) continue;
        if (queryTrailLine(x, z) && lineHit.d < (kind === 'grass' ? 2.6 : 5)) continue;
        if (queryStream(x, z, 8) && streamHit.d < 5) continue;
        if (lakeAt(x, z, kind === 'boulder' ? 3 : 9)) continue;
        if (PADS.some((p) => Math.abs(x - p.x) < p.r + 6 && Math.abs(z - p.z) < p.r + 6)) continue;
        if (Math.abs(x - SHELTER.x - 5) < 16 && Math.abs(z - SHELTER.z) < 16) continue;
        // kolej: przecinka pod liną
        const along = ((x - CABLE_A.x) * (CABLE_B.x - CABLE_A.x) + (z - CABLE_A.z) * (CABLE_B.z - CABLE_A.z)) / ((CABLE_B.x - CABLE_A.x) ** 2 + (CABLE_B.z - CABLE_A.z) ** 2);
        if (along > 0 && along < 1 && Math.hypot(x - lerp(CABLE_A.x, CABLE_B.x, along), z - lerp(CABLE_A.z, CABLE_B.z, along)) < 11) continue;
        const sink = kind === 'boulder' ? 0.15 : kind === 'grass' ? 0.04 : 0.35;
        if (!plants[kind].geo) trees.push({ x, y: y - Math.min(0.5, slope * 0.35), z, s: scale * (kind === 'beech' ? 1.05 : 1), kind: kind === 'pine' ? 'sosna' : kind === 'spruce' ? 'swierk' : r < 0.42 ? 'lipa' : 'dab' });
        else lists[kind].push(matrixAt(x, y - sink * scale, z, r * 40, scale, scale * (0.85 + hash2(gx + 3, gz + 9) * 0.35)));
        if (addSolid && plants[kind].solid > 0 && (kind !== 'boulder' || scale > 0.9)) collision.addCircle(x, z, plants[kind].solid * scale, GROUND);
      }
    }
    if (addSolid) solidDone.add(ch.key);
    for (const [name, list] of Object.entries(lists)) {
      if (!list.length) continue;
      const p = plants[name];
      const im = new THREE.InstancedMesh(p.geo!, p.mat ?? mats.needle, list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.computeBoundingSphere();
      im.castShadow = p.cast;
      im.receiveShadow = true;
      im.matrixAutoUpdate = false;
      if (im.castShadow) cullInstances(im, { shadowOnly: true });
      ch.group.add(im);
    }
    if (trees.length) {
      ch.wood = treeKit().wood(trees, { mountain: true, clumpEvery: near ? 2.6 : 1.5 });
      ch.group.add(ch.wood.group);
    }
  }

  const chunks = new Map<number, Chunk>();
  const queue: Array<() => void> = [];
  let wantI = -99, wantJ = -99;
  let pending: Chunk[] = [];

  const dispose = (ch: Chunk): void => {
    ch.wood?.dispose();
    ch.group.removeFromParent();
    ch.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      else if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  };

  function plan(ci: number, cj: number): void {
    queue.length = 0;
    pending = [];
    const keep = new Set<number>();
    const order: Array<[number, number]> = [];
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) order.push([di, dj]);
    order.sort((a, b) => Math.max(Math.abs(a[0]), Math.abs(a[1])) - Math.max(Math.abs(b[0]), Math.abs(b[1])));
    for (const [di, dj] of order) {
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= TILES_X || j >= TILES_Z) continue;
      const lod = Math.max(Math.abs(di), Math.abs(dj)) <= 1 ? 0 : 1;
      const key = i * 64 + j;
      keep.add(key);
      const old = chunks.get(key);
      if (old && old.lod === lod) continue;
      const ch: Chunk = { key, i, j, lod, group: new THREE.Group() };
      pending.push(ch);
      const x0 = R.x0 + i * TILE_M, z0 = R.z0 + j * TILE_M;
      queue.push(() => warmTile(i, j));
      queue.push(() => {
        const step = lod === 0 ? 8 : 16;
        const skip = (x: number, z: number): boolean => inCrest(x, z) || x > R.x1 || z > R.z1;
        ch.group.add(terrainPatch(x0, z0, TILE_M / step, TILE_M / step, step, groundMat, (x, z) => (step === 8 ? surfaceVertex(Math.round((x - R.x0) / 8), Math.round((z - R.z0) / 8)) : meshY(clamp(x, R.x0, R.x1), clamp(z, R.z0, R.z1), step)), skip, 16));
      });
      queue.push(() => vegetation(ch));
    }
    queue.push(() => {
      // podmiana całego okna naraz — bez dziur w trakcie budowy
      for (const ch of pending) {
        const old = chunks.get(ch.key);
        if (old) dispose(old);
        chunks.set(ch.key, ch);
        group.add(ch.group);
      }
      for (const [key, ch] of chunks) {
        if (keep.has(key)) continue;
        dispose(ch);
        chunks.delete(key);
      }
      pending = [];
      hole.value.set(R.x0 + Math.max(0, ci - 2) * TILE_M, R.x0 + Math.min(TILES_X, ci + 3) * TILE_M, R.z0 + Math.max(0, cj - 2) * TILE_M, R.z0 + Math.min(TILES_Z, cj + 3) * TILE_M);
    });
  }

  function drop(): void {
    queue.length = 0;
    pending = [];
    for (const ch of chunks.values()) dispose(ch);
    chunks.clear();
    hole.value.set(0, 0, 0, 0);
    wantI = wantJ = -99;
  }

  const update = (t: number, px: number, pz: number, camera: THREE.Camera | null, night: number): void => {
    const dx = Math.max(R.x0 - px, 0, px - R.x1), dz = Math.max(R.z0 - pz, 0, pz - R.z1);
    const away = Math.hypot(dx, dz);
    if (away > 900) {
      if (chunks.size || queue.length) drop();
    } else {
      // histereza: nowe okno dopiero 40 m za granicą kafla
      const fi = (px - R.x0) / TILE_M, fj = (pz - R.z0) / TILE_M;
      const margin = 40 / TILE_M;
      if (fi < wantI - margin || fi > wantI + 1 + margin || fj < wantJ - margin || fj > wantJ + 1 + margin) {
        wantI = Math.floor(fi);
        wantJ = Math.floor(fj);
        plan(wantI, wantJ);
      }
      // po teleporcie (także w obrębie gór) budujemy wszystko od razu, bo pod nogami jest tylko zgrubna bryła;
      // w marszu po jednym kroku na klatkę
      const under = chunks.get(clamp(Math.floor(fi), 0, TILES_X - 1) * 64 + clamp(Math.floor(fj), 0, TILES_Z - 1));
      if (under?.lod !== 0) while (queue.length) queue.shift()!();
      else queue.shift()?.();
    }
    // sylwetka za płaszczyzną zasięgu kamery
    if (camera) {
      const cam = camera as THREE.PerspectiveCamera;
      const far = Math.hypot(Math.max(R.x1 - cam.position.x, cam.position.x - R.x0), Math.max(R.z1 - cam.position.z, cam.position.z - R.z0));
      push.value = far > cam.far * 0.5 ? cam.far : 0;
      crest.frustumCulled = push.value === 0;
    }
    const near = away < 1600;
    lakeTime.value = t;
    lakeNight.value = night;
    if (near) {
      streams.update(t);
      smoke(t);
      for (const m of movers) {
        const close = Math.abs(m.x - px) < 700 && Math.abs(m.z - pz) < 700;
        m.mesh.visible = close;
        if (close) m.step(t);
      }
    }
    cableway.update(t);
  };
  const probe = new THREE.Vector3();
  const candidate = (px: number, pz: number, t: number): MassifSpot | null => {
    for (const s of SPOTS) {
      const dist = Math.hypot(px - s.x, pz - s.z);
      if (dist < s.r) return { id: s.id, label: s.label, sublabel: s.sublabel, x: s.x, z: s.z, dist };
    }
    for (let st = 0; st < 2; st++) {
      const dist = Math.hypot(px - STATIONS[st].x, pz - STATIONS[st].z);
      if (dist > 9) continue;
      let ready = false;
      for (let side = 0; side < 2; side++) {
        const c0 = cableway.api.cabin(t, side, probe);
        if (c0.docked && c0.station === st) ready = true;
      }
      return { id: `massif:kolej:${st}`, label: st ? 'Zjedź kolejką na dół' : 'Wjedź kolejką na Kopieniec', sublabel: ready ? 'Kabina stoi · 30 zł' : 'Kabina w drodze, zaczekaj', x: STATIONS[st].x, z: STATIONS[st].z, dist };
    }
    return null;
  };
  const act = (id: string, t: number): MassifAction | null => {
    const spot = SPOTS.find((s) => s.id === id);
    if (spot) return spot.action;
    const st = Number(id.split(':')[2]);
    for (let side = 0; side < 2; side++) {
      const c0 = cableway.api.cabin(t, side, probe);
      if (c0.docked && c0.station === st) {
        return { kicker: 'Kolej linowa', title: st ? 'Na dół' : 'W górę', text: st ? 'Kabina rusza z szarpnięciem. Konduktor nie patrzy w dół, ty patrzysz.' : 'Drzwi trzaskają, lina śpiewa. Po prawej rośnie grań z leżącym rycerzem.', cost: 30, ride: side };
      }
    }
    return { kicker: 'Kolej linowa', title: 'Kabina w drodze', text: 'Poczekaj na peronie. Kursuje co półtorej minuty, o ile nie wieje.' };
  };
  return { group, cable: cableway.api, update, candidate, act };
}
