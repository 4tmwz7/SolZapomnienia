/**
 * Realistyczne proceduralne modele ludzi (PRL 1987) — „Sól Zapomnienia”.
 *
 * - Dorosłe proporcje ~7,5 głowy (1,68–1,85 m), wyraźne barki, talia, biodra, nogi ~47% wzrostu.
 * - Zróżnicowane, rzeźbione twarze (4+ warianty płci i wieku, wyraźne wargi, nos ze skrzydełkami,
 *   oczodoły, otwarte oczy z tęczówką i powiekami, dopasowana broda/zarost/włosy).
 * - Zróżnicowane stroje PRL (płaszcz z klapami, zapięty płaszcz, sweter + kufajka/kurtka robocza,
 *   fartuch pielęgniarki/ekspedientki, mundur, peleryna + rzeźbiony szalik z frędzlami gracza).
 * - 14-kościowy SkinnedMesh (w tym kość rekwizytu wiszącego pionowo w dłoni) = 1 draw call
 *   (2 z latarnią), współdzielone geometrie, prosty LOD powyżej 60 m.
 */

import * as THREE from 'three';
import {
  MeshAccumulator,
  TWO_PI,
  mixHex,
  mulberry32,
  shadeHex,
  smoothNoise3,
  type SkinWeightFn,
  type V3,
  type VertexTintFn,
} from './MeshKit';

// ── Indeksy kości szkieletu (14 kości) ───────────────────────────────────────
const B_BODY = 0;
const B_TORSO = 1;
const B_HEAD = 2;
const B_ARM_L = 3;
const B_ELBOW_L = 4;
const B_ARM_R = 5;
const B_ELBOW_R = 6;
const B_LEG_L = 7;
const B_KNEE_L = 8;
const B_FOOT_L = 9;
const B_LEG_R = 10;
const B_KNEE_R = 11;
const B_FOOT_R = 12;
/** Kość dla wiszących rekwizytów w prawej dłoni (wiadro, siatka, teczka, latarnia) — kompensuje wychylenie ręki. */
const B_PROP_R = 13;

export type PersonHatKind = 'cap' | 'beret' | 'fedora' | 'kerchief' | 'helmet' | 'mo' | 'nurse' | 'army' | 'none';
export type PersonPropKind =
  | 'none'
  | 'siatka'
  | 'teczka'
  | 'latarnia'
  | 'klucz'
  | 'wiadro'
  | 'wedka'
  | 'torba'
  | 'karabin'
  | 'palka'
  | 'notes'
  | 'oar'
  | 'book'
  | 'lamp'
  | 'wrench'
  | 'case'
  | 'basket';

export type PersonBuildType = 'slim' | 'average' | 'broad' | 'elder';

type GarmentStyle = 'player_cloak' | 'uniform' | 'smock' | 'work_sweater' | 'closed_coat' | 'formal_coat';

export interface PersonSpec {
  coat: number;
  accent: number;
  legs: number;
  hat: PersonHatKind;
  hatColor: number;
  prop: PersonPropKind;
  female?: boolean;
  /** Płaszcz do kolan (inaczej kurtka/marynarka). */
  long?: boolean;
  /** Peleryna / poncho narzucone na ramiona (gracz, wybrane postacie fabularne). */
  cape?: boolean;
  /** Torba przewieszona przez ramię/biodro (oprócz rekwizytu w ręce). */
  satchel?: boolean;
  apron?: number;
  hair?: number;
  skin?: number;
  mustache?: boolean;
  beard?: boolean;
  stubble?: boolean;
  glasses?: boolean;
  /** Pas z koalicyjką i pagony (MO, wojsko). */
  uniform?: boolean;
  /** Gracz: prawa ręka uniesiona do przodu do trzymania latarni. */
  lanternPose?: boolean;
  /** Sylwetka i wiek dla zróżnicowania twarzy i proporcji. */
  build?: PersonBuildType;
  age?: 'young' | 'middle' | 'older';
  /** Deterministyczny seed na drobne wariacje twarzy, fałd i zabrudzeń. */
  seed?: number;
}

export interface PersonMaterials {
  /** Główny materiał z vertexColors dla odzieży, skóry, obuwia i rekwizytów. */
  npc: THREE.Material;
  /** Opcjonalny materiał świecący dla szkła latarni. */
  lantern?: THREE.Material;
}

export interface DetailedPersonRig {
  root: THREE.Group;
  body: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  kneeL: THREE.Object3D;
  kneeR: THREE.Object3D;
  footL: THREE.Object3D;
  footR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  elbowL: THREE.Object3D;
  elbowR: THREE.Object3D;
  /** Wewnętrzna kość wiszącego rekwizytu w prawej dłoni (kompensuje obrót ręki w marszu). */
  propR?: THREE.Object3D;
  /** Punkt zaczepienia zewnętrznej latarni gracza w dłoni prawej. */
  handRAnchor: THREE.Object3D;
  lodHigh: THREE.Group;
  lodLow: THREE.Mesh;
  legLength: number;
  isFar: boolean;
}

interface CachedPersonGeos {
  high: THREE.BufferGeometry;
  lantern: THREE.BufferGeometry | null;
  low: THREE.BufferGeometry;
  shoulderX: number;
  hipX: number;
  legLength: number;
  handRPos: V3;
  hangingProp: boolean;
}

const BRASS = 0xb98f45;
const LEATHER = 0x3b281b;
const STEEL = 0x898e90;
const DARK_SHOE = 0x1e1814;

/** Domyślny współdzielony materiał NPC z matową tkaniną i kolorami wierzchołków. */
export function createDefaultPersonMaterials(): PersonMaterials {
  const npc = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.87,
    metalness: 0.04,
  });
  const lantern = new THREE.MeshBasicMaterial({ color: 0xffc66e });
  lantern.toneMapped = false;
  return { npc, lantern };
}

function hashKey(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Wybiera realistyczny styl ubioru PRL bez powtarzania każdemu zestawu marynarka+krawat. */
function pickGarmentStyle(spec: PersonSpec): GarmentStyle {
  if (spec.cape || spec.lanternPose) return 'player_cloak';
  if (spec.uniform) return 'uniform';
  if (spec.hat === 'nurse' || spec.apron !== undefined) return 'smock';
  if (
    !spec.long &&
    (spec.prop === 'wiadro' ||
      spec.prop === 'wedka' ||
      spec.prop === 'klucz' ||
      spec.prop === 'wrench' ||
      spec.hat === 'helmet' ||
      spec.hat === 'cap')
  ) {
    return 'work_sweater';
  }
  if (spec.female || spec.hat === 'kerchief' || spec.hat === 'beret') return 'closed_coat';
  return 'formal_coat';
}

function isHangingProp(prop: PersonPropKind): boolean {
  return (
    prop === 'wiadro' ||
    prop === 'siatka' ||
    prop === 'basket' ||
    prop === 'teczka' ||
    prop === 'case' ||
    prop === 'latarnia' ||
    prop === 'lamp'
  );
}

// ── Funkcje wag skinningu ────────────────────────────────────────────────────

function singleBone(bone: number): SkinWeightFn {
  return (_p, idx, wgt) => {
    idx[0] = bone;
    wgt[0] = 1;
  };
}

function blendTwoBones(boneA: number, boneB: number, yA: number, yB: number): SkinWeightFn {
  const span = yB - yA;
  return (p, idx, wgt) => {
    const t = Math.max(0, Math.min(1, (p.y - yA) / span));
    const s = t * t * (3 - 2 * t);
    idx[0] = boneA;
    wgt[0] = 1 - s;
    idx[1] = boneB;
    wgt[1] = s;
  };
}

function coatSkirtSkin(waistY: number, hemY: number, isBackSplit = false): SkinWeightFn {
  return (p, idx, wgt) => {
    if (p.y >= waistY) {
      idx[0] = B_TORSO;
      wgt[0] = 1;
      return;
    }
    const down = Math.max(0, Math.min(1, (waistY - p.y) / Math.max(0.05, waistY - hemY)));
    const legFollow = Math.pow(down, 1.35) * 0.78;
    const sideBias = Math.max(-1, Math.min(1, p.x / 0.14));
    const leftShare = 0.5 + 0.5 * sideBias;
    const rightShare = 1 - leftShare;
    const kneeMix = isBackSplit ? Math.max(0, (down - 0.65) / 0.35) * 0.18 : 0;

    idx[0] = B_TORSO;
    wgt[0] = 1 - legFollow;
    idx[1] = B_LEG_L;
    wgt[1] = legFollow * leftShare * (1 - kneeMix);
    idx[2] = B_LEG_R;
    wgt[2] = legFollow * rightShare * (1 - kneeMix);
    if (kneeMix > 0.001) {
      idx[3] = p.x >= 0 ? B_KNEE_L : B_KNEE_R;
      wgt[3] = legFollow * kneeMix;
    }
  };
}

/** Płynne przejście wag od tułowia przez główkę barku (deltoid) do ramienia i łokcia — brak rozrywania barku. */
function armChainSkin(upperBone: number, lowerBone: number, side: 1 | -1, shoulderX: number, elbowY: number): SkinWeightFn {
  return (p, idx, wgt) => {
    const ax = p.x * side; // dodatnie na zewnątrz
    // Strefa barku (góra i przy tułowiu) płynnie miesza B_TORSO z B_ARM
    if (p.y > 1.35) {
      const tOut = Math.max(0, Math.min(1, (ax - (shoulderX - 0.045)) / 0.075));
      const tDown = Math.max(0, Math.min(1, (1.445 - p.y) / 0.085));
      const armW = Math.max(0.15, Math.min(1, 0.45 * tOut + 0.55 * tDown));
      idx[0] = B_TORSO;
      wgt[0] = 1 - armW;
      idx[1] = upperBone;
      wgt[1] = armW;
      return;
    }
    const t = Math.max(0, Math.min(1, (elbowY + 0.044 - p.y) / 0.088));
    const s = t * t * (3 - 2 * t);
    idx[0] = upperBone;
    wgt[0] = 1 - s;
    idx[1] = lowerBone;
    wgt[1] = s;
  };
}

function limbChainSkin(
  upperBone: number,
  lowerBone: number,
  jointY: number,
  blendHalf: number,
  endBone?: number,
  endJointY?: number,
): SkinWeightFn {
  return (p, idx, wgt) => {
    if (endBone !== undefined && endJointY !== undefined && p.y < endJointY + 0.03) {
      const t = Math.max(0, Math.min(1, (endJointY + 0.03 - p.y) / 0.055));
      idx[0] = lowerBone;
      wgt[0] = 1 - t;
      idx[1] = endBone;
      wgt[1] = t;
      return;
    }
    const t = Math.max(0, Math.min(1, (jointY + blendHalf - p.y) / (blendHalf * 2)));
    const s = t * t * (3 - 2 * t);
    idx[0] = upperBone;
    wgt[0] = 1 - s;
    idx[1] = lowerBone;
    wgt[1] = s;
  };
}

// ── Cieniowanie wierzchołków (tkaniny, skóra) ────────────────────────────────

const _mudCol = new THREE.Color(0x3a3228);
const _skinShadow = new THREE.Color(0x7c5340);
const _cheekWarm = new THREE.Color(0xc87f68);
const _stubbleCol = new THREE.Color(0x3d342e);

function makeClothTint(seed: number, hemDirty = true): VertexTintFn {
  return (p, n, base, out) => {
    const nVal = smoothNoise3(p.x, p.y, p.z, 5.5, seed);
    let shade = 0.93 + 0.09 * Math.max(-0.5, n.y) + (nVal - 0.5) * 0.065;
    if (p.y > 0.98 && p.y < 1.09) shade *= 0.96;
    out.copy(base).multiplyScalar(Math.max(0.60, Math.min(1.10, shade)));
    if (hemDirty && p.y < 0.60) {
      const mud = Math.max(0, (0.60 - p.y) / 0.60);
      const patch = mud * mud * (0.20 + 0.24 * smoothNoise3(p.x, p.y, p.z, 8.0, seed + 17));
      out.lerp(_mudCol, Math.min(0.42, patch));
    }
  };
}

function makeFaceTint(age: 'young' | 'middle' | 'older', fem: boolean, stubble: boolean, seed: number): VertexTintFn {
  const ageK = age === 'older' ? 1.0 : age === 'middle' ? 0.45 : 0.08;
  return (p, n, base, out) => {
    let k = 0.94 + 0.08 * Math.max(-0.5, n.y);
    // miękkie przyciemnienie oczodołów
    const dEyeL = Math.hypot((p.x - 0.029) / 0.022, (p.y - 1.648) / 0.015);
    const dEyeR = Math.hypot((p.x + 0.029) / 0.022, (p.y - 1.648) / 0.015);
    const eyeSocket = p.z > 0.055 ? Math.max(0, 1 - Math.min(dEyeL, dEyeR)) : 0;
    k -= eyeSocket * (0.11 + 0.06 * ageK);
    // cień pod brodą i skrzydełkami nosa
    if (p.y < 1.560 && n.y < -0.15) k -= 0.11;
    if (p.y > 1.598 && p.y < 1.614 && Math.abs(p.x) < 0.022 && p.z > 0.075) k -= 0.07;
    // zmarszczki nosowo-wargowe i cienie pod policzkami u starszych
    if (ageK > 0.4 && p.z > 0.055 && p.y > 1.580 && p.y < 1.622) {
      const nlDist = Math.abs(Math.abs(p.x) - (0.018 + (1.622 - p.y) * 0.45));
      if (nlDist < 0.010) k -= (1 - nlDist / 0.010) * 0.08 * ageK;
    }
    if (ageK > 0.6 && p.z > 0.06 && p.y > 1.682 && p.y < 1.705) {
      // delikatne bruzdy na czole
      k -= Math.abs(Math.sin((p.y - 1.682) * 280)) * 0.035 * ageK;
    }
    out.copy(base).multiplyScalar(Math.max(0.64, Math.min(1.08, k)));
    if (eyeSocket > 0.1) out.lerp(_skinShadow, eyeSocket * 0.14);
    // delikatny naturalny rumieniec na policzkach (silniejszy u młodszych / kobiet)
    if (p.z > 0.05 && p.y > 1.608 && p.y < 1.640) {
      const chD = Math.min(Math.hypot(p.x - 0.044, p.y - 1.624), Math.hypot(p.x + 0.044, p.y - 1.624));
      if (chD < 0.028) out.lerp(_cheekWarm, (1 - chD / 0.028) * (fem ? 0.16 : 0.07));
    }
    // kilkudniowy zarost (mężczyźni)
    if (stubble && !fem && p.z > 0.02 && p.y > 1.525 && p.y < 1.602) {
      const m = Math.max(0, 1 - Math.abs(p.x) / 0.068) * Math.max(0, 1 - Math.abs(p.y - 1.564) / 0.044);
      const grain = 0.72 + 0.28 * smoothNoise3(p.x, p.y, p.z, 38, seed);
      out.lerp(_stubbleCol, m * 0.26 * grain);
    }
  };
}

// ── Rzeźbiona głowa (4+ warianty płci/wieku, otwarte oczy, wyraźne wargi i nos) ─

function buildSculptedHead(
  acc: MeshAccumulator,
  spec: PersonSpec,
  skinHex: number,
  hairHex: number,
  age: 'young' | 'middle' | 'older',
  seed: number,
): void {
  const fem = !!spec.female;
  const rng = mulberry32(seed + 31);
  const faceFullness = (rng() - 0.5) * 0.12 + (spec.build === 'broad' ? 0.08 : spec.build === 'slim' ? -0.06 : 0);
  const headSkin = singleBone(B_HEAD);
  const neckSkin = blendTwoBones(B_TORSO, B_HEAD, 1.45, 1.54);
  const faceTint = makeFaceTint(age, fem, !!spec.stubble && !fem, seed);

  // Szyja (proporcjonalna, płynnie przechodząca z linii żuchwy — bez efektu „cienkiej zapałki”)
  const neckRings: V3[][] = [];
  const nSeg = 14;
  const neckProf: Array<[number, number, number, number]> = [
    [1.435, fem ? 0.056 : 0.064, fem ? 0.052 : 0.060, -0.005],
    [1.475, fem ? 0.048 : 0.057, fem ? 0.048 : 0.056, -0.002],
    [1.515, fem ? 0.047 : 0.055, fem ? 0.048 : 0.056, 0.002],
    [1.555, fem ? 0.051 : 0.059, fem ? 0.055 : 0.062, 0.008],
  ];
  for (const [y, rx, rz, zOff] of neckProf) {
    const ring: V3[] = [];
    for (let j = 0; j < nSeg; j++) {
      const a = (j / nSeg) * TWO_PI;
      ring.push([Math.sin(a) * rx, y, Math.cos(a) * rz + zOff]);
    }
    neckRings.push(ring);
  }
  acc.loftClosed(neckRings, shadeHex(skinHex, 0.94), { skin: neckSkin, tint: faceTint });

  // Rzeźbiona głowa (14 pierścieni × 24 kolumny — zaokrąglona żuchwa, miękkie policzki, 4+ warianty płci/wieku)
  const hSeg = 24;
  const wK = (fem ? 0.96 : 1.01) * (1 + faceFullness);
  const jawK = fem ? 0.94 : age === 'older' ? 1.00 : 1.05;
  const cheekK = fem ? 1.00 : 1.0 + faceFullness * 0.30;
  const browProm = fem ? 0.002 : age === 'older' ? 0.007 : 0.005;
  // [y, halfW, depthFront, depthBack, zCenter]
  const headProf: Array<[number, number, number, number, number]> = [
    [1.536, 0.032 * jawK, 0.046, 0.026, 0.024], // zaokrąglony spód podbródka
    [1.549, 0.048 * jawK, 0.074, 0.050, 0.015], // podbródek (miękki, bez szpica!)
    [1.566, 0.060 * jawK, 0.086, 0.068, 0.009], // linia żuchwy
    [1.584, 0.067 * wK, 0.090, 0.080, 0.005], // dolna warga / kąty żuchwy
    [1.596, 0.070 * wK, 0.091, 0.085, 0.003], // szpara ust / górna warga
    [1.610, 0.072 * cheekK, 0.091, 0.089, 0.002], // podstawa nosa / policzki
    [1.628, 0.074 * cheekK, 0.091, 0.093, 0.001], // kości policzkowe
    [1.644, 0.075 * wK, 0.088, 0.095, 0.000], // dolny brzeg oczodołów
    [1.654, 0.075 * wK, 0.086, 0.096, -0.002], // środek oczu (oczodoły lekko wklęsłe)
    [1.674, 0.076 * wK, 0.092, 0.097, -0.003], // łuki brwiowe
    [1.702, 0.075 * wK, 0.089, 0.096, -0.005], // czoło
    [1.730, 0.066 * wK, 0.078, 0.086, -0.006], // góra czaszki
    [1.752, 0.044 * wK, 0.052, 0.058, -0.007], // sklepienie
    [1.764, 0.008, 0.010, 0.010, -0.007], // czubek
  ];

  const headRings: V3[][] = [];
  for (let i = 0; i < headProf.length; i++) {
    const [y, hw, df, db, zc] = headProf[i];
    const ring: V3[] = [];
    for (let j = 0; j < hSeg; j++) {
      const a = (j / hSeg) * TWO_PI; // a=0 to +Z
      const sa = Math.sin(a);
      const ca = Math.cos(a);
      let x = sa * hw;
      let z = zc + (ca >= 0 ? ca * df : ca * db);

      // delikatne zaokrąglenie podbródka (bez ostrego zwężania!)
      if (i <= 1 && ca > 0.5) {
        x *= fem ? 0.94 : 0.98;
        z += 0.003;
      }
      // kąty żuchwy (mocniejsze u mężczyzn, miękkie u kobiet)
      if (i === 2 && Math.abs(sa) > 0.45 && ca > -0.35 && ca < 0.55) {
        x *= fem ? 0.96 : 1.05;
      }
      // delikatne uwypuklenie policzków (miękkie, nie kanciaste)
      if (i === 6 && ca > 0.35 && Math.abs(sa) > 0.36 && Math.abs(sa) < 0.80) {
        x *= fem ? 1.02 : 1.015;
        z += fem ? 0.004 : 0.0025;
      }
      // oczodoły: subtelne wklęśnięcia pod łukiem brwiowym
      if ((i === 7 || i === 8) && ca > 0.72) {
        const eyeBell = Math.exp(-Math.pow((Math.abs(sa) - 0.36) / 0.21, 2));
        z -= eyeBell * (i === 8 ? 0.009 : 0.005);
      }
      // łuk brwiowy
      if (i === 9 && ca > 0.75) {
        z += browProm * Math.exp(-Math.pow(sa / 0.58, 2));
      }
      // miękkie wysunięcie strefy ust
      if ((i === 3 || i === 4) && ca > 0.84) {
        z += Math.exp(-Math.pow(sa / 0.26, 2)) * 0.0035;
      }
      // nasada nosa między oczami
      if ((i === 6 || i === 7 || i === 8) && ca > 0.90) {
        z += Math.exp(-Math.pow(sa / 0.14, 2)) * (i === 6 ? 0.011 : i === 7 ? 0.008 : 0.004);
      }
      ring.push([x, y, z]);
    }
    headRings.push(ring);
  }
  acc.loftClosed(headRings, skinHex, { capStart: true, capEnd: true, skin: headSkin, tint: faceTint });

  // Rzeźbiony nos (ROSNĄCE Y = zewnętrzne normalne!): podstawa, czubek, skrzydełka i grzbiet
  acc.skin = headSkin;
  acc.tint = faceTint;
  const noseW = fem ? 0.86 : 1.04 + faceFullness * 0.35;
  const noseLen = fem ? 0.94 : 1.04;
  const noseRings: V3[][] = [
    [
      [0, 1.608, 0.102 * noseLen],
      [0.0095 * noseW, 1.609, 0.096],
      [0.0125 * noseW, 1.610, 0.087],
      [0, 1.609, 0.081],
      [-0.0125 * noseW, 1.610, 0.087],
      [-0.0095 * noseW, 1.609, 0.096],
    ],
    [
      [0, 1.617, 0.109 * noseLen],
      [0.0105 * noseW, 1.617, 0.100],
      [0.0135 * noseW, 1.617, 0.089],
      [0, 1.616, 0.082],
      [-0.0135 * noseW, 1.617, 0.089],
      [-0.0105 * noseW, 1.617, 0.100],
    ],
    [
      [0, 1.636, 0.102 * noseLen],
      [0.007 * noseW, 1.636, 0.095],
      [0.0095 * noseW, 1.636, 0.087],
      [0, 1.635, 0.081],
      [-0.0095 * noseW, 1.636, 0.087],
      [-0.007 * noseW, 1.636, 0.095],
    ],
    [
      [0, 1.655, 0.093],
      [0.006 * noseW, 1.655, 0.089],
      [0.008 * noseW, 1.655, 0.084],
      [0, 1.654, 0.079],
      [-0.008 * noseW, 1.655, 0.084],
      [-0.006 * noseW, 1.655, 0.089],
    ],
  ];
  acc.loftClosed(noseRings, shadeHex(skinHex, 0.98), { capStart: true, capEnd: true, skin: headSkin, tint: faceTint });
  // Skrzydełka nosa
  for (const s of [-1, 1]) {
    acc.ball(0.0065 * noseW, shadeHex(skinHex, 0.94), s * 0.0102 * noseW, 1.614, 0.095, 1.0, 0.80, 1.12, 0, 0, 0, 7, 5);
  }

  // Gładkie, naturalne usta (jednolita górna i dolna warga — bez podwójnego wybrzuszenia imitującego wąsik!)
  const lipUpper = mixHex(skinHex, fem ? 0xa34b48 : 0x855046, fem ? 0.48 : 0.28);
  const lipLower = mixHex(skinHex, fem ? 0xb05652 : 0x915a4f, fem ? 0.44 : 0.25);
  const lipLine = mixHex(skinHex, 0x4c2824, fem ? 0.52 : 0.46);
  const lipW = fem ? 0.019 : 0.022;
  acc.tint = null;
  // Górna warga: płynny, pojedynczy łuk dopasowany do krzywizny twarzy
  acc.ball(0.015, lipUpper, 0, 1.5905, 0.0912, fem ? 1.48 : 1.58, 0.24, 0.42, -0.08, 0, 0, 10, 6);
  // Delikatna linia styku warg
  acc.ball(0.015, lipLine, 0, 1.5872, 0.0920, fem ? 1.44 : 1.54, 0.09, 0.34, 0, 0, 0, 8, 4);
  // Pełniejsza dolna warga
  acc.ball(0.014, lipLower, 0, 1.5835, 0.0910, fem ? 1.32 : 1.44, 0.30, 0.44, 0.08, 0, 0, 10, 6);

  // Spokojne, naturalne oczy: przygaszone białko, większa tęczówka, górna powieka przykrywa ~1/4 tęczówki, dolna jej dotyka
  const irisColors = [0x3b4d5c, 0x4b3b2a, 0x3b4d3c, 0x2c323a, 0x5c422c];
  const irisCol = irisColors[seed % irisColors.length];
  for (const s of [-1, 1]) {
    const ex = s * 0.0285;
    const ey = 1.648;
    // twardówka (przygaszona ciepła biel, spokojna migdałowa szpara)
    acc.ball(0.0108, 0xc2bbb0, ex, ey, 0.0795, 1.12, 0.56, 0.60, 0, s * 0.16, 0, 10, 7);
    // wyraźna, większa tęczówka (y = 1.6421..1.6539) i źrenica — zero białka nad i pod tęczówką!
    acc.ball(0.0066, irisCol, ex, ey, 0.0842, 0.96, 0.90, 0.36, 0, s * 0.16, 0, 8, 6);
    acc.ball(0.0033, 0x151311, ex, ey, 0.0858, 0.96, 0.92, 0.30, 0, s * 0.16, 0, 6, 5);
    // górna powieka (dolna krawędź na y = 1.6511 -> zasłania górne ~25% tęczówki!)
    acc.ball(0.0120, shadeHex(skinHex, 0.87), ex, ey + 0.0072, 0.0808, 1.14, 0.34, 0.58, 0.12, s * 0.16, s * -0.04, 10, 6);
    // ciemna linia rzęs dokładnie na dolnym brzegu górnej powieki
    acc.rod(
      [ex - s * 0.0102, ey + 0.0031, 0.0868],
      [ex + s * 0.0102, ey + 0.0024, 0.0836],
      0.0012,
      0.0010,
      fem ? 0x241c18 : 0x322720,
      5,
    );
    // dolna powieka (górna krawędź na y = 1.6428 -> lekko dotyka dolnego brzegu tęczówki)
    acc.ball(0.0112, shadeHex(skinHex, 0.92), ex, ey - 0.0080, 0.0804, 1.08, 0.25, 0.54, -0.10, s * 0.16, 0, 8, 5);
    // naturalna brew
    const browY = fem ? 1.664 : 1.661;
    const browH = fem ? 0.0032 : 0.0052;
    const browCol = mixHex(hairHex, skinHex, 0.18);
    acc.rod([s * 0.014, browY - 0.0005, 0.088], [s * 0.030, browY + (fem ? 0.0026 : 0.0010), 0.087], browH, browH * 0.85, browCol, 5);
    acc.rod([s * 0.030, browY + (fem ? 0.0026 : 0.0010), 0.087], [s * 0.045, browY - 0.0018, 0.078], browH * 0.85, browH * 0.45, browCol, 5);
    // ucho
    acc.tint = faceTint;
    acc.ball(0.018, shadeHex(skinHex, 0.94), s * 0.075 * wK, 1.635, -0.008, 0.36, 1.20, 0.70, -0.1, s * -0.25, 0, 8, 6);
    acc.tint = null;
  }

  // Włosy: pełniejsze kobiece fryzury (kok / miękki bob PRL), gęste włosy u mężczyzn
  const hairDark = shadeHex(hairHex, 0.82);
  const balding = !fem && age === 'older' && rng() < 0.20 && spec.hat === 'none';

  if (spec.hat !== 'kerchief') {
    if (!balding) {
      const hairSeg = 20;
      const hairProf: Array<[number, number, number, number, number]> = [
        [1.590, (fem ? 0.074 : 0.070) * wK, 0.024, 0.096, -0.008],
        [1.640, (fem ? 0.083 : 0.080) * wK, 0.044, 0.105, -0.008],
        [1.686, (fem ? 0.085 : 0.083) * wK, 0.085, 0.106, -0.006],
        [1.724, (fem ? 0.080 : 0.079) * wK, 0.089, 0.099, -0.006],
        [1.756, (fem ? 0.058 : 0.058) * wK, 0.067, 0.073, -0.006],
        [1.772, 0.012, 0.014, 0.014, -0.006],
      ];
      const hRings: V3[][] = [];
      for (let i = 0; i < hairProf.length; i++) {
        const [y, hw, df, db, zc] = hairProf[i];
        const ring: V3[] = [];
        for (let j = 0; j < hairSeg; j++) {
          const a = (j / hairSeg) * TWO_PI;
          const sa = Math.sin(a);
          const ca = Math.cos(a);
          let z = zc + (ca >= 0 ? ca * df : ca * db);
          let yMod = y;
          if (i <= 1 && ca > -0.1) z = Math.min(z, i === 0 ? -0.014 : 0.018);
          if (i === 2 && ca > 0.5) {
            yMod += Math.exp(-Math.pow((sa - (fem ? 0.28 : -0.35)) / 0.25, 2)) * 0.012;
            z = Math.min(z, 0.086);
          }
          ring.push([sa * hw, yMod, z]);
        }
        hRings.push(ring);
      }
      acc.loftClosed(hRings, hairHex, { capStart: false, capEnd: true, skin: headSkin });
    } else {
      const baldSeg = 14;
      const bRings: V3[][] = [];
      for (const [y, r] of [[1.608, 0.075 * wK], [1.646, 0.081 * wK], [1.682, 0.080 * wK]] as const) {
        const ring: V3[] = [];
        for (let j = 0; j < baldSeg; j++) {
          const a = (0.45 + (j / (baldSeg - 1)) * 1.10) * Math.PI;
          const taper = Math.sin((j / (baldSeg - 1)) * Math.PI);
          const rad = r + taper * 0.005;
          ring.push([Math.sin(a) * rad, y, Math.cos(a) * (rad * 1.15) - 0.004]);
        }
        bRings.push(ring);
      }
      acc.loftOpen(bRings, hairHex, { doubleSided: true, skin: headSkin });
    }
    if (fem) {
      // wyraźna, kobieca fryzura: pielęgniarka -> miękkie fale przy skroniach + kok; pozostałe -> falowany bob PRL
      if (spec.hat === 'nurse' || age === 'older') {
        acc.ball(0.044, hairDark, 0, 1.644, -0.106, 1.08, 0.92, 0.84, 0, 0, 0, 10, 7);
        for (const s of [-1, 1]) {
          acc.ball(0.036, hairHex, s * 0.068 * wK, 1.646, -0.008, 0.58, 1.48, 1.12, 0, s * -0.12, s * -0.12, 9, 7);
          acc.ball(0.028, hairHex, s * 0.048 * wK, 1.704, 0.044, 1.25, 0.58, 0.72, 0.12, s * 0.35, s * -0.28, 8, 6);
        }
      } else {
        // miękki, półdługi bob opadający po bokach aż pod linię żuchwy i okalający szyję z tyłu
        for (const s of [-1, 1]) {
          acc.ball(0.040, hairHex, s * 0.074 * wK, 1.618, -0.012, 0.62, 1.95, 1.18, 0.06, 0, s * 0.10, 10, 7);
          acc.ball(0.034, hairDark, s * 0.064 * wK, 1.564, -0.022, 0.78, 1.05, 1.10, 0, 0, s * -0.18, 8, 6);
        }
        acc.ball(0.074, hairDark, 0, 1.594, -0.064, 1.06, 1.30, 0.62, 0, 0, 0, 10, 7);
      }
    }
  } else {
    // włosy widoczne spod przedniej krawędzi chusty
    acc.ball(0.074 * wK, hairHex, 0, 1.700, 0.006, 0.96, 0.56, 1.02, 0.12, 0, 0, 10, 7);
  }

  // Wąsy i/lub rzeźbiona, przylegająca broda (loft dopasowany do żuchwy — zero poszarpanych naklejek!)
  if (spec.mustache && !fem) {
    for (const s of [-1, 1]) {
      acc.ball(0.015, hairDark, s * 0.014, 1.602, 0.095, 1.42, 0.42, 0.52, 0.08, s * 0.25, s * -0.20, 8, 6);
    }
  }
  if (spec.beard && !fem) {
    const bSeg = 14;
    const bProf: Array<[number, number, number, number]> = [
      [1.524, 0.028 * jawK, 0.048, 0.032], // spód brody
      [1.542, 0.046 * jawK, 0.078, 0.020], // przód podbródka
      [1.564, 0.061 * jawK, 0.091, 0.012], // linia żuchwy
      [1.582, 0.066 * wK, 0.093, 0.007], // pod dolną wargą i policzki
      [1.600, 0.068 * wK, 0.088, 0.002], // boki policzków (wygasające pod kośćmi policzkowymi)
    ];
    const bRows: V3[][] = [];
    for (let i = 0; i < bProf.length; i++) {
      const [y, hw, df, zc] = bProf[i];
      const row: V3[] = [];
      for (let j = 0; j < bSeg; j++) {
        // od -78° przez 0° (+Z przód) do +78°
        const a = (-0.43 + (j / (bSeg - 1)) * 0.86) * Math.PI;
        const sa = Math.sin(a);
        const ca = Math.cos(a);
        let yAdj = y;
        // wycięcie na usta na górnych wierszach
        if (i >= 3 && Math.abs(sa) < 0.36) {
          yAdj -= (1 - Math.abs(sa) / 0.36) * (i === 4 ? 0.024 : 0.006);
        }
        const thick = i === 0 ? 0.005 : i === 4 ? 0.002 : 0.0075;
        row.push([sa * (hw + thick), yAdj, zc + ca * (df + thick)]);
      }
      bRows.push(row);
    }
    acc.loftOpen(bRows, hairDark, { doubleSided: true, skin: headSkin });
    // krótkie przystrzyżone wąsy łączące się płynnie z brodą
    for (const s of [-1, 1]) {
      acc.ball(0.014, hairDark, s * 0.013, 1.602, 0.095, 1.38, 0.36, 0.48, 0.08, s * 0.24, s * -0.18, 7, 5);
    }
  }

  // Okulary w cienkiej oprawce
  if (spec.glasses) {
    const frameCol = 0x2c2520;
    for (const s of [-1, 1]) {
      acc.torus(0.0185, 0.0026, frameCol, s * 0.029, 1.649, 0.096, 0, s * 0.12, 0, TWO_PI, 12, 5);
      acc.rod([s * 0.047, 1.652, 0.092], [s * 0.074 * wK, 1.648, -0.002], 0.0022, 0.0020, frameCol, 4);
    }
    acc.rod([-0.011, 1.653, 0.097], [0.011, 1.653, 0.097], 0.0022, 0.0022, frameCol, 4);
  }

  // Nakrycia głowy
  const hc = spec.hatColor;
  const hcDark = shadeHex(hc, 0.68);
  acc.tint = makeClothTint(seed + 41, false);
  switch (spec.hat) {
    case 'cap': {
      acc.ball(0.096 * wK, hc, 0, 1.742, 0.004, 0.96, 0.44, 1.16, 0.14, 0, 0, 14, 9);
      acc.cyl(0.082 * wK, 0.080 * wK, 0.028, 14, hcDark, 0, 1.716, -0.005);
      const visorRows: V3[][] = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const z = 0.068 + t * 0.078;
        const y = 1.710 - t * 0.018;
        const w = 0.078 * wK * (1 - t * 0.32);
        const row: V3[] = [];
        for (let j = 0; j <= 6; j++) {
          const u = (j / 6) * 2 - 1;
          row.push([u * w, y - u * u * 0.014, z - u * u * 0.018]);
        }
        visorRows.push(row);
      }
      acc.loftOpen(visorRows, hcDark, { doubleSided: true, skin: headSkin });
      acc.ball(0.008, hcDark, 0, 1.784, -0.002, 1, 0.5, 1, 0, 0, 0, 6);
      break;
    }
    case 'beret': {
      acc.ball(0.106 * wK, hc, 0.022, 1.746, -0.010, 1.02, 0.36, 1.06, -0.04, 0, -0.22, 16, 10);
      acc.cyl(0.082 * wK, 0.080 * wK, 0.022, 14, hcDark, 0, 1.716, -0.006);
      acc.cyl(0.004, 0.005, 0.02, 5, hcDark, 0.032, 1.790, -0.012, 0, 0, -0.22);
      break;
    }
    case 'fedora': {
      const crownRings: V3[][] = [];
      const cSeg = 20;
      const cProf: Array<[number, number, number]> = [
        [1.712, 0.084 * wK, 0.102],
        [1.742, 0.081 * wK, 0.098],
        [1.782, 0.074 * wK, 0.091],
        [1.816, 0.060 * wK, 0.078],
        [1.825, 0.034 * wK, 0.050],
        [1.812, 0.006, 0.014],
      ];
      for (let i = 0; i < cProf.length; i++) {
        const [y, rx, rz] = cProf[i];
        const ring: V3[] = [];
        for (let j = 0; j < cSeg; j++) {
          const a = (j / cSeg) * TWO_PI;
          const sa = Math.sin(a);
          const ca = Math.cos(a);
          let dy = 0;
          let x = sa * rx;
          if (i >= 3) dy -= Math.exp(-Math.pow(sa / 0.32, 2)) * 0.016;
          if (i === 2 && ca > 0.35) x *= 0.88;
          ring.push([x, y + dy, ca * rz - 0.005]);
        }
        crownRings.push(ring);
      }
      acc.loftClosed(crownRings, hc, { capEnd: true, skin: headSkin });
      const brimRings: V3[][] = [];
      for (const [rScale, dyOff] of [[1.0, 0.003], [1.45, -0.002], [1.82, -0.006], [1.82, -0.012], [1.0, -0.006]] as const) {
        const ring: V3[] = [];
        for (let j = 0; j < cSeg; j++) {
          const a = (j / cSeg) * TWO_PI;
          const sa = Math.sin(a);
          const ca = Math.cos(a);
          const rimWave = (rScale - 1.0) * (0.018 * sa * sa - 0.024 * Math.max(0, ca) - 0.008 * Math.max(0, -ca));
          ring.push([sa * 0.084 * wK * rScale, 1.714 + dyOff + rimWave, ca * 0.102 * rScale - 0.002]);
        }
        brimRings.push(ring);
      }
      acc.loftClosed(brimRings, hc, { skin: headSkin });
      acc.cyl(0.085 * wK, 0.087 * wK, 0.026, 18, spec.accent, 0, 1.729, -0.005);
      break;
    }
    case 'kerchief': {
      // Miękka, gęsto rzeźbiona chusta (24 kolumny, gładkie organiczne fałdy bez kanciastych załamań)
      const kSeg = 24;
      const kRings: V3[][] = [];
      const kProf: Array<[number, number, number, number]> = [
        [1.518, 0.068 * wK, 0.074, -0.008],
        [1.548, 0.080 * wK, 0.090, -0.012],
        [1.592, 0.088 * wK, 0.100, -0.014],
        [1.646, 0.093 * wK, 0.108, -0.014],
        [1.694, 0.092 * wK, 0.108, -0.010],
        [1.732, 0.082 * wK, 0.098, -0.006],
        [1.760, 0.056 * wK, 0.068, -0.006],
        [1.776, 0.012, 0.015, -0.006],
      ];
      for (let i = 0; i < kProf.length; i++) {
        const [y, rx, rz, zc] = kProf[i];
        const ring: V3[] = [];
        for (let j = 0; j < kSeg; j++) {
          const a = (j / kSeg) * TWO_PI;
          const sa = Math.sin(a);
          const ca = Math.cos(a);
          const fold = 1 + 0.025 * Math.sin(a * 6 + i * 0.5) + 0.012 * Math.cos(a * 4);
          let z = zc + ca * rz * fold;
          // płynne, miękkie wycięcie otworu twarzowego (cosinusowe zamiast ostrego clamp)
          if (i >= 1 && i <= 4 && ca > 0.15) {
            const bell = Math.pow((ca - 0.15) / 0.85, 1.5);
            const depthPull = i === 1 ? 0.032 : i === 2 ? 0.055 : i === 3 ? 0.054 : 0.024;
            z -= bell * depthPull;
          }
          ring.push([sa * rx * fold, y, z]);
        }
        kRings.push(ring);
      }
      acc.loftClosed(kRings, hc, { capEnd: true, skin: headSkin });
      // miękki węzeł pod brodą i układające się na płaszczu końce chusty
      acc.ball(0.022, hcDark, 0, 1.518, 0.066, 1.25, 0.82, 0.78, 0, 0, 0, 9, 7);
      for (const s of [-1, 1]) {
        const tailRows: V3[][] = [];
        for (let t = 0; t <= 4; t++) {
          const f = t / 4;
          const ty = 1.515 - f * 0.088;
          const tz = 0.068 + f * 0.038;
          const tx = s * (0.010 + f * 0.036);
          const tw = 0.016 * (1 - f * 0.35);
          tailRows.push([
            [tx - tw, ty, tz],
            [tx, ty, tz + 0.008],
            [tx + tw, ty, tz],
          ]);
        }
        acc.loftOpen(tailRows, hcDark, { doubleSided: true, skin: neckSkin });
      }
      // opadający trójkąt chusty na plecach (przylegający do kołnierza)
      acc.loftOpen(
        [
          [
            [-0.088, 1.56, -0.095],
            [0, 1.56, -0.112],
            [0.088, 1.56, -0.095],
          ],
          [
            [-0.052, 1.48, -0.106],
            [0, 1.48, -0.118],
            [0.052, 1.48, -0.106],
          ],
          [
            [-0.008, 1.38, -0.118],
            [0, 1.38, -0.122],
            [0.008, 1.38, -0.118],
          ],
        ],
        hc,
        { doubleSided: true, skin: neckSkin },
      );
      break;
    }
    case 'helmet': {
      acc.dome(0.104 * wK, Math.PI * 0.54, hc, 0, 1.694, -0.006, 0, 0.96, 0.96, 1.12, 16);
      acc.lathe(
        [[0.096, 0.006], [0.120, -0.010], [0.118, -0.016], [0.092, -0.002]],
        hcDark,
        0,
        1.696,
        -0.002,
        0.96 * wK,
        1.14,
        0,
        16,
      );
      acc.box(0.018, 0.012, 0.09, hcDark, 0, 1.792, -0.006);
      acc.tint = null;
      acc.box(0.022, 0.022, 0.009, BRASS, 0, 1.732, 0.108, -0.22);
      for (const s of [-1, 1]) acc.rod([s * 0.082 * wK, 1.69, 0.01], [s * 0.022, 1.532, 0.056], 0.0045, 0.0045, LEATHER, 4);
      break;
    }
    case 'mo':
    case 'army': {
      acc.cyl(0.084 * wK, 0.082 * wK, 0.042, 16, shadeHex(hc, 0.48), 0, 1.724, -0.004);
      acc.lathe(
        [[0.084, 0], [0.116, 0.030], [0.112, 0.044], [0.002, 0.050]],
        hc,
        0,
        1.744,
        -0.002,
        0.96 * wK,
        1.08,
        0,
        16,
      );
      acc.tint = null;
      acc.lathe([[0.001, 0.005], [0.072, 0.002], [0.074, -0.004], [0.001, -0.005]], 0x141517, 0, 1.702, 0.074, 1.02 * wK, 0.78, 0, 12);
      acc.ball(0.014, BRASS, 0, 1.738, 0.086, 1.0, 1.18, 0.45, 0, 0, 0, 7);
      acc.box(0.11 * wK, 0.005, 0.006, BRASS, 0, 1.712, 0.082);
      break;
    }
    case 'nurse': {
      // Czepek pielęgniarski osadzony bezpośrednio na włosach (nie lewituje!), wygięty po łuku czaszki
      const nRows: V3[][] = [];
      for (let i = 0; i <= 5; i++) {
        const u = (i / 5) * 2 - 1; // -1..+1 w poprzek głowy
        const x = u * 0.074 * wK;
        const yBase = 1.758 - u * u * 0.022;
        const zBase = 0.010 - u * u * 0.032;
        const hCap = 0.048 * (1 - u * u * 0.25);
        nRows.push([
          [x, yBase - 0.006, zBase + 0.006],
          [x, yBase + hCap, zBase - 0.018],
          [x, yBase + hCap - 0.008, zBase - 0.044],
          [x, yBase - 0.008, zBase - 0.038],
        ]);
      }
      acc.loftOpen(nRows, hc, { doubleSided: true, skin: headSkin });
      // Kolorowy pasek na przednim wywinięciu czepka
      const stripeRows: V3[][] = [];
      for (let i = 0; i <= 5; i++) {
        const u = (i / 5) * 2 - 1;
        const x = u * 0.074 * wK;
        const yBase = 1.758 - u * u * 0.022;
        const zBase = 0.010 - u * u * 0.032;
        stripeRows.push([
          [x, yBase + 0.008, zBase + 0.004],
          [x, yBase + 0.020, zBase - 0.002],
        ]);
      }
      acc.loftOpen(stripeRows, spec.accent, { doubleSided: true, skin: headSkin });
      break;
    }
    default:
      break;
  }
  acc.tint = null;
}

// ── Rzeźbiony szalik gracza z fałdami i frędzlami przylegający do peleryny ───

function buildPlayerScarf(
  acc: MeshAccumulator,
  accentHex: number,
  capeBackZ: (y: number) => number,
  capeFrontZ: (y: number) => number,
  seed: number,
): void {
  const scarfDark = shadeHex(accentHex, 0.80);
  const scarfTint = makeClothTint(seed + 77, false);
  const torsoSkin = singleBone(B_TORSO);
  acc.skin = torsoSkin;
  acc.tint = scarfTint;

  // 1. Miękki, dwuwarstwowy zwojowany szalik wokół szyi (loftowany z fałdami)
  const wSeg = 22;
  const wrapRings: V3[][] = [];
  const wrapProf: Array<[number, number, number, number]> = [
    [1.452, 0.095, 0.094, 0.002],
    [1.472, 0.104, 0.106, 0.004],
    [1.495, 0.096, 0.098, 0.004],
    [1.515, 0.086, 0.090, 0.002],
    [1.528, 0.068, 0.072, 0.000],
  ];
  for (let i = 0; i < wrapProf.length; i++) {
    const [y, rx, rz, zc] = wrapProf[i];
    const ring: V3[] = [];
    for (let j = 0; j < wSeg; j++) {
      const a = (j / wSeg) * TWO_PI;
      const rib = 1 + 0.045 * Math.sin(a * 7 + i * 1.1);
      ring.push([Math.sin(a) * rx * rib, y + 0.006 * Math.cos(a * 2), zc + Math.cos(a) * rz * rib]);
    }
    wrapRings.push(ring);
  }
  acc.loftClosed(wrapRings, accentHex, { capStart: false, capEnd: false, skin: torsoSkin, tint: scarfTint });

  // Pomocnicza funkcja: rzeźbiona taśma końca szalika z grubością, zwężeniem, fałdami i frędzlami
  const buildTail = (isBack: boolean): void => {
    const sign = isBack ? -1 : 1;
    const steps = isBack ? 9 : 7;
    const yTop = 1.468;
    const yBot = isBack ? 1.12 : 1.22;
    const xTop = isBack ? 0.048 : 0.044;
    const xDrift = isBack ? 0.038 : 0.016;
    const rings: V3[][] = [];
    // Budujemy od DOŁU (yBot) do GÓRY (yTop), by normalne wskazywały na zewnątrz!
    for (let i = 0; i <= steps; i++) {
      const f = 1 - i / steps; // f=1 u dołu, f=0 u góry przy szyi
      const y = yTop + (yBot - yTop) * f;
      const cx = xTop + xDrift * f + Math.sin(f * 3.8 + (isBack ? 0.4 : 1.2)) * 0.010;
      const halfW = 0.046 * (0.86 + 0.24 * Math.sin(f * Math.PI * 0.75)) * (1 - 0.12 * f);
      const thick = 0.013 * (1 - 0.22 * f);
      // dokładna powierzchnia peleryny pod szalikiem (zero lewitowania i zero przenikania!)
      const surfZ = isBack ? -capeBackZ(y) : capeFrontZ(y);
      const zMid = surfZ + sign * (thick * 0.5 + 0.005);
      // 8-punktowy zaokrąglony przekrój taśmy z falą wzdłuż szerokości
      const wave = 0.0045 * Math.sin(f * 7.5 + (isBack ? 0 : 1.7));
      const pRing: V3[] = [
        [cx + halfW, y, zMid],
        [cx + halfW * 0.55, y, zMid + sign * (thick * 0.52 + wave)],
        [cx, y, zMid + sign * (thick * 0.48 - wave)],
        [cx - halfW * 0.55, y, zMid + sign * (thick * 0.52 + wave)],
        [cx - halfW, y, zMid],
        [cx - halfW * 0.55, y, zMid - sign * (thick * 0.45)],
        [cx, y, zMid - sign * (thick * 0.45)],
        [cx + halfW * 0.55, y, zMid - sign * (thick * 0.45)],
      ];
      if (!isBack) pRing.reverse();
      rings.push(pRing);
    }
    acc.loftClosed(rings, isBack ? accentHex : shadeHex(accentHex, 0.95), { capStart: true, capEnd: true, skin: torsoSkin, tint: scarfTint });

    // Ozdobny ciemniejszy pasek poprzeczny tuż nad frędzlami i 7 zwisających frędzli
    const yEnd = yBot;
    const cxEnd = xTop + xDrift + Math.sin(3.8 + (isBack ? 0.4 : 1.2)) * 0.010;
    const surfEnd = (isBack ? -capeBackZ(yEnd) : capeFrontZ(yEnd)) + sign * 0.010;
    const surfFringe = (isBack ? -capeBackZ(yEnd - 0.048) : capeFrontZ(yEnd - 0.048)) + sign * 0.011;
    const hwEnd = 0.036;
    for (let k = 0; k < 7; k++) {
      const u = (k / 6) * 2 - 1;
      const fx = cxEnd + u * hwEnd;
      const flutter = Math.sin(k * 2.1 + (isBack ? 0 : 1)) * 0.004;
      acc.rod([fx, yEnd + 0.003, surfEnd], [fx + flutter, yEnd - 0.046, surfFringe], 0.0038, 0.0022, scarfDark, 4);
    }
  };

  buildTail(true);
  buildTail(false);
  acc.tint = null;
}

// ── Budowa tułowia, zróżnicowanych ubrań PRL, kołnierza i klap ───────────────

function buildTorsoAndGarment(
  acc: MeshAccumulator,
  spec: PersonSpec,
  shoulderX: number,
  seed: number,
): void {
  const fem = !!spec.female;
  const build = spec.build ?? 'average';
  const broadK = build === 'broad' ? 1.09 : build === 'slim' ? 0.91 : build === 'elder' ? 0.96 : 1.0;
  const style = pickGarmentStyle(spec);
  const clothTint = makeClothTint(seed, true);
  const coatDark = shadeHex(spec.coat, 0.68);
  const lapelCol = shadeHex(spec.coat, 0.85);
  const hemY = spec.long ? 0.50 : 0.77;
  const waistY = 1.05;
  const hasVNeck = style === 'formal_coat' || style === 'uniform' || style === 'work_sweater';

  // 1. Główna powłoka płaszcza/kurtki/fartucha (płynny naturalny spad ramion z szyi na deltoid!)
  const seg = 26;
  const upperProf: Array<[number, number, number, number, number]> = [
    [1.04, (fem ? 0.138 : 0.158) * broadK, 0.106 * broadK, 0.102 * broadK, 0.005],
    [1.15, (fem ? 0.150 : 0.172) * broadK, (fem ? 0.118 : 0.115) * broadK, 0.108 * broadK, 0.004],
    [1.27, (fem ? 0.162 : 0.188) * broadK, (fem ? 0.128 : 0.123) * broadK, 0.114 * broadK, 0.003],
    [1.365, (fem ? 0.178 : 0.206) * broadK, 0.112 * broadK, 0.110 * broadK, 0.002],
    // płynnie opadający łuk barku zlewający się bez schodka z zaokrągloną główką rękawa
    [1.410, shoulderX + 0.008, 0.096, 0.098, 0.001],
    [1.438, shoulderX * 0.80, 0.082, 0.086, 0.000],
    [1.462, fem ? 0.104 : 0.118, 0.070, 0.074, 0.000],
    [1.484, fem ? 0.060 : 0.070, 0.056, 0.062, 0.000],
  ];
  const lowerProf: Array<[number, number, number, number, number]> = spec.long
    ? [
        [0.50, (fem ? 0.230 : 0.240) * broadK, 0.182, 0.188, 0.016],
        [0.52, (fem ? 0.234 : 0.244) * broadK, 0.185, 0.190, 0.016],
        [0.64, (fem ? 0.212 : 0.220) * broadK, 0.166, 0.170, 0.013],
        [0.78, (fem ? 0.190 : 0.196) * broadK, 0.146, 0.150, 0.009],
        [0.92, (fem ? 0.174 : 0.176) * broadK, 0.126, 0.128, 0.006],
      ]
    : [
        [0.77, (fem ? 0.166 : 0.178) * broadK, 0.124, 0.126, 0.007],
        [0.80, (fem ? 0.170 : 0.180) * broadK, 0.126, 0.128, 0.007],
        [0.92, (fem ? 0.162 : 0.172) * broadK, 0.118, 0.120, 0.005],
      ];

  const coatProf = [...lowerProf, ...upperProf];
  const sampleGarment = (y: number): [number, number, number] => {
    if (y <= coatProf[0][0]) return [coatProf[0][1], coatProf[0][2], coatProf[0][3]];
    const last = coatProf[coatProf.length - 1];
    if (y >= last[0]) return [last[1], last[2], last[3]];
    let idx = 0;
    while (idx + 1 < coatProf.length - 1 && coatProf[idx + 1][0] < y) idx++;
    const a = coatProf[idx];
    const b = coatProf[idx + 1];
    const t = (y - a[0]) / Math.max(1e-5, b[0] - a[0]);
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
  };

  const coatRings: V3[][] = [];
  for (let i = 0; i < coatProf.length; i++) {
    const [y, hw, df, db, foldAmp] = coatProf[i];
    const ring: V3[] = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TWO_PI;
      const sa = Math.sin(a);
      const ca = Math.cos(a);
      const fold =
        foldAmp *
        (Math.sin(a * 6 + seed * 0.7) * 0.55 + Math.cos(a * 9 - 0.5) * 0.30 + Math.sin(a * 4 + 1.1) * 0.15);
      // delikatne pikowanie kufajki roboczej
      const quilt = style === 'work_sweater' && y > 0.84 && y < 1.38 ? 0.0035 * Math.sin(y * 75) : 0;
      let x = sa * (hw + fold + quilt);
      let z = ca >= 0 ? ca * (df + fold + quilt) : ca * (db + fold + quilt);

      if (ca > 0.85 && y < 1.26) {
        if (sa > 0.02) z += 0.008;
        else if (sa < -0.02) z -= 0.003;
      }
      // głębokie wcięcie dekoltu V tam, gdzie pod spodem jest koszula lub sweter (zero przebijania marynarki!)
      if (hasVNeck && ca > 0.68 && y >= 1.25 && y <= 1.48) {
        const vOpen = ((y - 1.25) / 0.23) * (style === 'work_sweater' ? 0.40 : 0.46);
        if (Math.abs(sa) < vOpen) {
          z -= 0.028 * (1 - Math.abs(sa) / Math.max(0.05, vOpen));
        }
      }
      if (spec.long && ca < -0.92 && y < 0.78) {
        z += 0.012 * ((0.78 - y) / 0.28);
      }
      if (fem && y > 1.20 && y < 1.33 && ca > 0.45) {
        z += 0.012 * Math.exp(-Math.pow((y - 1.27) / 0.055, 2));
      }
      ring.push([x, y, z]);
    }
    coatRings.push(ring);
  }
  const coatSkin = coatSkirtSkin(waistY, hemY, true);
  acc.loftClosed(coatRings, spec.coat, { capStart: false, capEnd: true, skin: coatSkin, tint: clothTint });
  const hemOuter = coatRings[0];
  const hemInner: V3[] = hemOuter.map(([x, y, z]) => [x * 0.88, y + 0.015, z * 0.88]);
  acc.loftClosed([hemInner, hemOuter], coatDark, { capStart: true, skin: coatSkin });

  // 2. Spódnica lub biodra spodni
  const skProf: Array<[number, number, number, number]> = [
    [0.49, 0.214 * broadK, 0.168, 0.014],
    [0.51, 0.218 * broadK, 0.170, 0.014],
    [0.66, 0.195 * broadK, 0.150, 0.010],
    [0.82, 0.170 * broadK, 0.128, 0.005],
  ];
  const sampleOuterBody = (y: number): [number, number, number] => {
    const g = sampleGarment(y);
    if (!spec.long && fem && y < 0.82) {
      let idx = 0;
      while (idx + 1 < skProf.length - 1 && skProf[idx + 1][0] < y) idx++;
      const a = skProf[idx];
      const b = skProf[idx + 1];
      const t = Math.max(0, Math.min(1, (y - a[0]) / Math.max(1e-5, b[0] - a[0])));
      const sHw = a[1] + (b[1] - a[1]) * t;
      const sHd = a[2] + (b[2] - a[2]) * t;
      return [Math.max(g[0], sHw), Math.max(g[1], sHd), Math.max(g[2], sHd)];
    }
    return g;
  };
  if (!spec.long && fem) {
    const skRings: V3[][] = [];
    const skWaveScale = spec.apron !== undefined ? 0.35 : 1.0;
    for (const [y, hw, hd, fa] of skProf) {
      const ring: V3[] = [];
      for (let j = 0; j < 20; j++) {
        const a = (j / 20) * TWO_PI;
        const f = fa * skWaveScale * (Math.sin(a * 8 + seed) * 0.6 + Math.cos(a * 5) * 0.4);
        ring.push([Math.sin(a) * (hw + f), y, Math.cos(a) * (hd + f)]);
      }
      skRings.push(ring);
    }
    const skirtCol = shadeHex(spec.accent, 0.62);
    acc.loftClosed(skRings, skirtCol, { capStart: true, skin: coatSkirtSkin(0.84, 0.49, false), tint: clothTint });
  } else if (!spec.long) {
    acc.skin = singleBone(B_TORSO);
    acc.tint = clothTint;
    acc.ball(0.132 * broadK, spec.legs, 0, 0.835, 0, 1.0, 0.60, 0.62, 0, 0, 0, 12);
  }

  // 3. Peleryna gracza / postaci w pelerynie (zaokrąglone ramiona i miękkie fałdy z tyłu!) + szalik z frędzlami
  const torsoSkin = singleBone(B_TORSO);
  if (spec.cape) {
    const capeSeg = 28;
    const capeProf: Array<[number, number, number, number, number]> = [
      [1.03, (shoulderX + 0.112) * broadK, 0.194, 0.214, 0.018],
      [1.14, (shoulderX + 0.098) * broadK, 0.176, 0.192, 0.014],
      [1.26, (shoulderX + 0.082) * broadK, 0.156, 0.168, 0.010],
      [1.36, (shoulderX + 0.062) * broadK, 0.134, 0.144, 0.006],
      [1.415, (shoulderX + 0.032) * broadK, 0.116, 0.122, 0.003],
      [1.452, shoulderX * 0.82, 0.098, 0.104, 0.001],
      [1.482, 0.094, 0.084, 0.088, 0.000],
    ];
    const sampleCapeZ = (y: number, back: boolean): number => {
      if (y <= capeProf[0][0]) return back ? capeProf[0][3] : capeProf[0][2];
      const last = capeProf[capeProf.length - 1];
      if (y >= last[0]) return back ? last[3] : last[2];
      let idx = 0;
      while (idx + 1 < capeProf.length - 1 && capeProf[idx + 1][0] < y) idx++;
      const a = capeProf[idx];
      const b = capeProf[idx + 1];
      const t = (y - a[0]) / Math.max(1e-5, b[0] - a[0]);
      return back ? a[3] + (b[3] - a[3]) * t : a[2] + (b[2] - a[2]) * t;
    };
    const capeRings: V3[][] = [];
    for (let i = 0; i < capeProf.length; i++) {
      const [y, hw, df, db, fa] = capeProf[i];
      const ring: V3[] = [];
      for (let j = 0; j < capeSeg; j++) {
        const a = (j / capeSeg) * TWO_PI;
        const sa = Math.sin(a);
        const ca = Math.cos(a);
        const wave = fa * (Math.sin(a * 7 + 0.6) * 0.65 + Math.cos(a * 4) * 0.35);
        const frontLift = ca > 0.55 && i <= 1 ? (1 - i * 0.5) * 0.065 * (ca - 0.55) : 0;
        ring.push([sa * (hw + wave), y + frontLift, ca >= 0 ? ca * (df + wave) : ca * (db + wave)]);
      }
      capeRings.push(ring);
    }
    acc.loftClosed(capeRings, shadeHex(spec.coat, 0.94), { skin: torsoSkin, tint: clothTint });
    const cHemOut = capeRings[0];
    const cHemIn: V3[] = cHemOut.map(([x, y, z]) => [x * 0.92, y + 0.012, z * 0.92]);
    acc.loftClosed([cHemIn, cHemOut], coatDark, { skin: torsoSkin });
    // zapinka peleryny na piersi
    acc.skin = torsoSkin;
    acc.tint = null;
    for (const s of [-1, 1]) acc.ball(0.013, BRASS, s * 0.036, 1.405, sampleCapeZ(1.405, false) + 0.008, 1, 1, 0.5, 0, 0, 0, 7);
    acc.rod([-0.036, 1.405, sampleCapeZ(1.405, false) + 0.011], [0.036, 1.405, sampleCapeZ(1.405, false) + 0.011], 0.0038, 0.0038, BRASS, 5);
    // Rzeźbiony szalik z fałdami i frędzlami przylegający dokładnie do krzywizny peleryny!
    buildPlayerScarf(acc, spec.accent, (y) => sampleCapeZ(y, true), (y) => sampleCapeZ(y, false), seed);
  }

  // 4. Przylegający zamknięty kołnierz 3D + zakrzywione klapy 3D (ZERO z-fightingu doubleSided!)
  acc.skin = torsoSkin;
  acc.tint = clothTint;
  const neckR = fem ? 0.054 : 0.062;

  if (!spec.cape) {
    // Zamknięta objętościowo stójka/wywinięcie kołnierza przylegające gładko do karku i szyi
    const cSeg = 20;
    const colRings: V3[][] = [];
    // przekrój zamkniętej opaski kołnierza (rosnąco w Y po zewnątrz, z powrotem po wewnątrz)
    const cLoop: Array<[number, number, number]> = [
      [1.454, neckR + 0.036, neckR + 0.032], // zewnętrzny dolny rant oparty o barki
      [1.474, neckR + 0.028, neckR + 0.025], // zagięcie kołnierza
      [1.496, neckR + 0.015, neckR + 0.015], // górny rant przy szyi
      [1.492, neckR + 0.004, neckR + 0.004], // wnętrze przy szyi
      [1.462, neckR + 0.006, neckR + 0.006], // dno przy szyi
      [1.454, neckR + 0.036, neckR + 0.032], // zamknięcie pętli kołnierza
    ];
    for (let i = 0; i < cLoop.length; i++) {
      const [y, rx, rz] = cLoop[i];
      const ring: V3[] = [];
      for (let j = 0; j < cSeg; j++) {
        const a = (j / cSeg) * TWO_PI;
        const sa = Math.sin(a);
        const ca = Math.cos(a);
        // z przodu przy dekolcie V kołnierz łagodnie opada i zawija się w klapy
        const frontDip = hasVNeck && ca > 0.25 ? (ca - 0.25) * 0.036 : ca > 0.4 ? (ca - 0.4) * 0.014 : 0;
        const frontPull = hasVNeck && ca > 0.65 ? (ca - 0.65) * 0.018 : 0;
        ring.push([sa * rx, y - frontDip, -0.004 + ca * (rz - frontPull)]);
      }
      colRings.push(ring);
    }
    acc.loftClosed(colRings, style === 'smock' ? shadeHex(spec.coat, 0.93) : lapelCol, { skin: torsoSkin, tint: clothTint });
  }

  // Zróżnicowane wykończenie dekoltu i piersi wg stylu ubioru!
  if (style === 'work_sweater') {
    // Gruby wełniany golf/sweter pod rozpiętą kufajką lub kurtką roboczą (ZERO krawata!)
    const swCol = mixHex(spec.accent, 0x5c5346, 0.45);
    const swRings: V3[][] = [];
    for (const [y, rx, rz] of [
      [1.26, 0.072, 0.114],
      [1.35, 0.076, 0.106],
      [1.43, 0.068, 0.088],
      [1.48, neckR + 0.006, neckR + 0.006],
      [1.515, neckR + 0.003, neckR + 0.003],
    ] as const) {
      const ring: V3[] = [];
      for (let j = 0; j < 14; j++) {
        const a = (j / 14) * TWO_PI;
        const rib = 1 + 0.025 * Math.sin(a * 12);
        ring.push([Math.sin(a) * rx * rib, y, Math.cos(a) * rz * rib]);
      }
      swRings.push(ring);
    }
    acc.loftClosed(swRings, swCol, { skin: torsoSkin, tint: clothTint });
    // Grube zamknięte wyłogi kołnierza kufajki leżące miękko na piersi
    for (const s of [-1, 1]) {
      const lRings: V3[][] = [];
      for (let k = 0; k <= 5; k++) {
        const f = k / 5;
        const y = 1.285 + f * 0.180;
        const [hw, df] = sampleGarment(y);
        const wLap = 0.018 + Math.sin(f * Math.PI * 0.95) * 0.026;
        const xIn = s * (0.012 + f * 0.048);
        const xOut = xIn + s * wLap;
        const zAt = (x: number): number => Math.sqrt(Math.max(0.05, 1 - (x / Math.max(0.1, hw)) ** 2)) * df + 0.010;
        const zi = zAt(xIn);
        const zo = zAt(xOut);
        const xm = (xIn + xOut) * 0.5;
        const zm = zAt(xm) + 0.004;
        const ring: V3[] = [
          [xIn, y, zi],
          [xm, y, zm],
          [xOut, y, zo],
          [xOut, y, zo - 0.008],
          [xIn, y, zi - 0.008],
        ];
        if (s < 0) ring.reverse();
        lRings.push(ring);
      }
      acc.loftClosed(lRings, coatDark, { capStart: true, capEnd: true, skin: torsoSkin, tint: clothTint });
    }
  } else if (style === 'formal_coat' || style === 'uniform') {
    // Wyraźnie rozdzielone warstwy po krzywiźnie klatki: marynarka (wcięta) < koszula (+0 mm) < krawat (+6 mm) < klapy (+12 mm)!
    acc.tint = null;
    const shirtCol = style === 'uniform' ? 0xc8c4b4 : 0xd6ceb9;
    // Warstwa 1: Koszula (gładki klin w całości schowany brzegami pod klapami)
    const shRings: V3[][] = [];
    for (let k = 0; k <= 6; k++) {
      const f = k / 6;
      const y = 1.265 + f * 0.212;
      const [hw, df] = sampleGarment(y);
      const wSh = 0.020 + f * 0.044;
      const zMid = df - 0.002;
      const zEdge = Math.sqrt(Math.max(0.05, 1 - (wSh / Math.max(0.1, hw)) ** 2)) * df - 0.004;
      const zBack = df - 0.026;
      shRings.push([
        [-wSh, y, zEdge],
        [0, y, zMid],
        [wSh, y, zEdge],
        [wSh, y, zBack],
        [-wSh, y, zBack],
      ]);
    }
    acc.loftClosed(shRings, shirtCol, { capStart: true, capEnd: true, skin: torsoSkin });

    // Warstwa 2: Wielosegmentowy zakrzywiony krawat podążający za wypukłością klatki (+6 mm przed koszulą!)
    const tieCol = style === 'uniform' ? shadeHex(spec.accent, 0.72) : spec.accent;
    const tieRings: V3[][] = [];
    for (let k = 0; k <= 6; k++) {
      const f = k / 6; // f=0 dół (1.280), f=1 góra (1.458)
      const y = 1.280 + f * 0.178;
      const [, df] = sampleGarment(y);
      const hwT = 0.0155 * (1 - f * 0.34);
      const zF = df + 0.0065;
      const zB = df + 0.0010;
      tieRings.push([
        [-hwT, y, zF],
        [hwT, y, zF],
        [hwT * 0.85, y, zB],
        [-hwT * 0.85, y, zB],
      ]);
    }
    acc.loftClosed(tieRings, tieCol, { capStart: true, capEnd: true, skin: torsoSkin });
    // Węzeł krawata u szczytu dekoltu
    acc.ball(0.0135, shadeHex(tieCol, 0.90), 0, 1.460, sampleGarment(1.460)[1] + 0.007, 1.0, 1.0, 0.62, 0, 0, 0, 7, 5);

    // Warstwa 3: Wyprofilowane zamknięte klapy 3D (+12..+16 mm — wyraźnie nad koszulą i brzegami marynarki!)
    acc.tint = clothTint;
    for (const s of [-1, 1]) {
      const lRings: V3[][] = [];
      for (let k = 0; k <= 6; k++) {
        const f = k / 6;
        const y = 1.260 + f * 0.210;
        const [hw, df] = sampleGarment(y);
        const wLap = 0.016 + Math.sin(f * Math.PI * 0.92) * 0.038;
        const xIn = s * (0.012 + f * 0.042);
        const xOut = xIn + s * wLap;
        const zSurf = (x: number): number => Math.sqrt(Math.max(0.05, 1 - (x / Math.max(0.1, hw)) ** 2)) * df + 0.013;
        const zi = zSurf(xIn);
        const zo = zSurf(xOut);
        const xm = (xIn + xOut) * 0.5;
        const zm = zSurf(xm) + 0.004;
        const ring: V3[] = [
          [xIn, y, zi],
          [xm, y, zm],
          [xOut, y, zo],
          [xOut, y, zo - 0.010],
          [xIn, y, zi - 0.010],
        ];
        if (s < 0) ring.reverse();
        lRings.push(ring);
      }
      acc.loftClosed(lRings, lapelCol, { capStart: true, capEnd: true, skin: torsoSkin, tint: clothTint });
    }
  } else if (style === 'closed_coat') {
    if (spec.hat !== 'kerchief') {
      acc.torus(neckR + 0.014, 0.018, spec.accent, 0, 1.476, 0.000, Math.PI / 2 + 0.14, 0, 0, TWO_PI, 16, 6);
    }
  } else if (style === 'smock') {
    acc.tint = null;
    acc.torus(neckR + 0.008, 0.012, shadeHex(spec.accent, 0.9), 0, 1.474, 0.000, Math.PI / 2 + 0.12, 0, 0, TWO_PI, 14, 5);
  }

  // 5. Pas / zapięcie
  const [beltW, beltDF] = sampleGarment(waistY);
  acc.tint = null;
  if (style === 'uniform' || style === 'player_cloak') {
    acc.lathe(
      [[0.98, -0.020], [1.025, -0.018], [1.025, 0.018], [0.98, 0.020]],
      LEATHER,
      0,
      waistY,
      0,
      beltW + 0.004,
      beltDF + 0.005,
      0,
      20,
    );
    acc.box(0.044, 0.036, 0.012, BRASS, 0, waistY, beltDF + 0.008);
  } else if (style === 'closed_coat' || style === 'formal_coat') {
    acc.lathe(
      [[0.985, -0.017], [1.02, -0.015], [1.02, 0.015], [0.985, 0.017]],
      coatDark,
      0,
      waistY,
      0,
      beltW + 0.003,
      beltDF + 0.004,
      0,
      20,
    );
    acc.box(0.032, 0.028, 0.009, 0x2a241e, 0, waistY, beltDF + 0.006);
  }

  // Guziki na linii zapięcia (pomijane pod białym fartuchem, by nie przebijały przez pierś!)
  if (spec.apron === undefined) {
    const btnCount = style === 'closed_coat' ? 5 : style === 'work_sweater' ? 4 : 4;
    const btnY0 = style === 'closed_coat' ? 0.96 : 1.07;
    for (let i = 0; i < btnCount; i++) {
      const by = btnY0 + i * 0.068;
      const [, bdf] = sampleGarment(by);
      acc.ball(0.0085, style === 'uniform' ? BRASS : 0x26201a, 0.016, by, bdf + 0.008, 1, 1, 0.45, 0, 0, 0, 6, 5);
    }
  }

  // Patki kieszeni jako zamknięte, grubościowe listwy 3D przylegające na styk (ZERO czarnych trójkątów w staniu i chodzie!)
  if (style !== 'smock') {
    acc.tint = clothTint;
    const pocketY = spec.long ? 0.91 : 0.92;
    const [pHW, pDF] = sampleGarment(pocketY);
    const pSkin = coatSkin;
    for (const s of [-1, 1]) {
      // 4-kolumnowa zamknięta belka podążająca po łuku elipsy płaszcza z zapasem +0.016 m nad fałdami
      const pRings: V3[][] = [];
      for (let k = 0; k <= 4; k++) {
        const ang = s * (0.46 + (k / 4) * 0.48);
        const sa = Math.sin(ang);
        const ca = Math.cos(ang);
        const drop = (k / 4) * 0.008;
        const rIn = 0.002;
        const rOut = 0.016;
        const ring: V3[] = [
          [sa * (pHW + rIn), pocketY - 0.015 - drop, ca * (pDF + rIn)],
          [sa * (pHW + rOut), pocketY - 0.015 - drop, ca * (pDF + rOut)],
          [sa * (pHW + rOut), pocketY + 0.015 - drop, ca * (pDF + rOut)],
          [sa * (pHW + rIn), pocketY + 0.015 - drop, ca * (pDF + rIn)],
        ];
        if (s > 0) ring.reverse();
        pRings.push(ring);
      }
      acc.loftClosed(pRings, coatDark, { capStart: true, capEnd: true, skin: pSkin, tint: clothTint });
    }
  }

  // Umundurowanie (koalicyjka przylegająca w 5 odcinkach po krzywiźnie tułowia, pagony, kabura)
  if (spec.uniform) {
    acc.tint = null;
    acc.skin = torsoSkin;
    for (const f of [-1, 1]) {
      const pts: V3[] = [];
      for (let k = 0; k <= 4; k++) {
        const t = k / 4;
        const y = 1.435 - t * 0.385;
        const [hw, df, db] = sampleGarment(y);
        const x = (0.145 - t * 0.310) * broadK;
        const depth = f > 0 ? df : db;
        const z = f * (Math.sqrt(Math.max(0.08, 1 - (x / Math.max(0.12, hw + 0.01)) ** 2)) * depth + 0.012);
        pts.push([x, y, z]);
      }
      for (let k = 0; k < pts.length - 1; k++) {
        acc.rod(pts[k], pts[k + 1], 0.010, 0.010, LEATHER, 5);
      }
    }
    for (const s of [-1, 1]) {
      acc.box(0.084, 0.011, 0.038, coatDark, s * (shoulderX - 0.044), 1.442, 0.0, 0, 0, s * -0.34);
    }
    acc.box(0.062, 0.086, 0.044, LEATHER, -0.175 * broadK, 0.99, 0.048, 0, -0.65);
  }

  // Zakrzywiony, zamknięty 3D fartuch z czystym równym dołem odsunięty o 10–16 mm od sukienki i przylegającymi szelkami
  if (spec.apron !== undefined) {
    const apCol = spec.apron;
    const apTint = makeClothTint(seed + 55, true);
    const apYs = [0.56, 0.66, 0.77, 0.88, 0.98, 1.05, 1.15, 1.25, 1.34];
    const apRings: V3[][] = [];
    for (const y of apYs) {
      const [hw, df] = sampleOuterBody(y);
      const halfSpan = y > 1.05 ? 0.50 - ((y - 1.05) / 0.29) * 0.14 : 0.84;
      const rIn = y < 0.84 ? 0.014 : 0.011;
      const rOut = rIn + 0.006;
      const outerPts: V3[] = [];
      const innerPts: V3[] = [];
      for (let k = 0; k <= 8; k++) {
        const u = (k / 8) * 2 - 1;
        const ang = u * halfSpan;
        // równy prosty dół bez poszarpanych fal
        const ox = Math.sin(ang) * (hw + rOut);
        const oz = Math.cos(ang) * (df + rOut + 0.002);
        const ix = Math.sin(ang) * (hw + rIn);
        const iz = Math.cos(ang) * (df + rIn + 0.002);
        outerPts.push([ox, y, oz]);
        innerPts.push([ix, y, iz]);
      }
      innerPts.reverse();
      apRings.push([...outerPts, ...innerPts]);
    }
    acc.loftClosed(apRings, apCol, { capStart: true, capEnd: true, skin: coatSkin, tint: apTint });
    // Miękka szarfa w pasie
    acc.skin = torsoSkin;
    acc.lathe(
      [[0.99, -0.016], [1.025, -0.014], [1.025, 0.014], [0.99, 0.016]],
      shadeHex(apCol, 0.93),
      0,
      waistY,
      0,
      beltW + 0.013,
      beltDF + 0.016,
      0,
      20,
    );
    // Płaskie szelki fartucha przylegające gładko po krzywiźnie klatki i barków (zero odstających „rożków”!)
    for (const s of [-1, 1]) {
      const zAt = (y: number, x: number, front: boolean): number => {
        const [hw, df, db] = sampleOuterBody(y);
        const d = front ? df : db;
        return (front ? 1 : -1) * (Math.sqrt(Math.max(0.08, 1 - (x / Math.max(0.10, hw + 0.01)) ** 2)) * d + 0.013);
      };
      const strapPts: V3[] = [
        [s * 0.064, 1.335, zAt(1.335, s * 0.064, true)],
        [s * 0.074, 1.392, zAt(1.392, s * 0.074, true)],
        [s * 0.080, 1.438, zAt(1.438, s * 0.080, true) * 0.68],
        [s * 0.082, 1.454, 0.006],
        [s * 0.080, 1.438, zAt(1.438, s * 0.080, false) * 0.68],
        [s * 0.074, 1.392, zAt(1.392, s * 0.074, false)],
        [s * 0.066, 1.330, zAt(1.330, s * 0.066, false)],
      ];
      for (let k = 0; k < strapPts.length - 1; k++) {
        acc.rod(strapPts[k], strapPts[k + 1], 0.0075, 0.0075, shadeHex(apCol, 0.95), 5);
      }
    }
  }

  // Torba na biodrze (gracz / listonosz / kierowca — pod peleryną pasek ukryty pod spodem, bez przebijania klatki!)
  if (spec.prop === 'torba' || spec.satchel) {
    acc.tint = null;
    acc.skin = torsoSkin;
    if (!spec.cape) {
      for (const f of [-1, 1]) {
        const pts: V3[] = [];
        for (let k = 0; k <= 4; k++) {
          const t = k / 4;
          const y = 1.430 - t * 0.410;
          const [hw, df, db] = sampleGarment(y);
          const x = (-0.14 + t * 0.32) * broadK;
          const depth = f > 0 ? df : db;
          const z = f * (Math.sqrt(Math.max(0.08, 1 - (x / Math.max(0.12, hw + 0.01)) ** 2)) * depth + 0.012);
          pts.push([x, y, z]);
        }
        for (let k = 0; k < pts.length - 1; k++) acc.rod(pts[k], pts[k + 1], 0.010, 0.010, LEATHER, 5);
      }
    } else {
      // krótkie mocowanie pod dolnym brzegiem peleryny (zero przebijania przez klatkę!)
      acc.rod([0.19 * broadK, 1.06, 0.01], [0.22 * broadK, 0.98, -0.02], 0.009, 0.009, LEATHER, 5);
    }
    const bx = 0.222 * broadK;
    acc.box(0.080, 0.22, 0.28, 0x5c3c24, bx, 0.89, -0.02);
    acc.box(0.086, 0.115, 0.286, 0x452b19, bx + 0.002, 0.945, -0.02);
    acc.box(0.012, 0.036, 0.044, BRASS, bx + 0.046, 0.895, -0.02);
    if (spec.prop === 'torba') {
      for (let i = 0; i < 2; i++) acc.box(0.012, 0.075, 0.095, 0xd8d0b8, bx - 0.015 + i * 0.018, 1.02, -0.05 + i * 0.05, 0.08 * i);
    }
  }

  // Karabin i pałka MO
  if (spec.prop === 'karabin') {
    acc.tint = null;
    acc.skin = torsoSkin;
    acc.rod([-0.15, 0.86, -0.165], [0.18, 1.66, -0.145], 0.012, 0.009, 0x25282c, 6);
    acc.box(0.038, 0.28, 0.032, 0x593a22, -0.16, 0.86, -0.165, 0, 0, -0.38);
    acc.box(0.034, 0.34, 0.030, 0x593a22, 0.0, 1.24, -0.155, 0, 0, -0.38);
    acc.box(0.032, 0.11, 0.062, 0x25282c, -0.06, 1.08, -0.135, 0, 0, -0.38);
  }
  if (spec.prop === 'palka') {
    acc.tint = null;
    acc.skin = torsoSkin;
    acc.rod([0.195 * broadK, 1.02, 0.02], [0.23 * broadK, 0.65, 0.04], 0.015, 0.013, 0xd8d4c8, 7);
  }
  acc.tint = null;
}

// ── Budowa nogi z udem, kolanem, łydką, kantem spodni i butem z obcasem ──────

function buildLeg(
  acc: MeshAccumulator,
  spec: PersonSpec,
  side: 1 | -1,
  hipX: number,
  seed: number,
): void {
  const fem = !!spec.female;
  const boot = !!spec.uniform || !!spec.cape || spec.prop === 'wedka' || spec.prop === 'wiadro' || spec.prop === 'oar';
  const stocking = fem && !spec.long;
  const shoeCol = boot ? 0x221c18 : 0x33241a;
  const legCol = stocking ? mixHex(spec.skin ?? 0xc49c79, 0x6b584a, 0.38) : spec.legs;
  const k = stocking ? 0.78 : fem ? 0.88 : 1.0;

  const upperBone = side > 0 ? B_LEG_L : B_LEG_R;
  const kneeBone = side > 0 ? B_KNEE_L : B_KNEE_R;
  const footBone = side > 0 ? B_FOOT_L : B_FOOT_R;
  const legSkin = limbChainSkin(upperBone, kneeBone, 0.45, 0.055, footBone, 0.085);
  const legTint = makeClothTint(seed + (side > 0 ? 7 : 13), true);

  const seg = 14;
  const hipTopK = spec.long ? 0.66 : 0.74;
  const legProf: Array<[number, number, number, number]> = [
    [0.085, 0.045 * k, 0.052 * k, -0.008],
    [0.18, 0.054 * k, 0.062 * k, -0.012],
    [0.31, 0.062 * k, 0.072 * k, -0.010],
    [0.45, 0.058 * k, 0.064 * k, 0.004],
    [0.64, 0.070 * k, 0.074 * k, 0.002],
    [0.77, 0.070 * k * hipTopK, 0.074 * k * hipTopK, 0.000],
    [0.86, 0.054 * k * hipTopK, 0.056 * k * hipTopK, 0.000],
  ];
  const crease = !stocking && !boot;
  const legRings: V3[][] = [];
  for (let i = 0; i < legProf.length; i++) {
    const [y, rx, rz, zOff] = legProf[i];
    const ring: V3[] = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TWO_PI;
      const sa = Math.sin(a);
      const ca = Math.cos(a);
      const kant = crease && i < 6 ? Math.pow(Math.abs(ca), 6) * 0.008 : 0;
      const colR = boot && y < 0.36 ? 1.05 : 1.0;
      ring.push([side * hipX + sa * rx * colR, y, zOff + ca * (rz * colR + kant)]);
    }
    legRings.push(ring);
  }
  acc.loftClosed(legRings, legCol, { capEnd: true, skin: legSkin, tint: legTint });

  acc.skin = singleBone(kneeBone);
  acc.tint = null;
  if (boot) {
    const bootRings: V3[][] = [];
    for (const [y, rx, rz] of [
      [0.082, 0.055 * k, 0.064 * k],
      [0.15, 0.062 * k, 0.073 * k],
      [0.25, 0.071 * k, 0.083 * k],
      [0.355, 0.075 * k, 0.086 * k],
      [0.375, 0.071 * k, 0.082 * k],
    ] as const) {
      const ring: V3[] = [];
      for (let j = 0; j < 14; j++) {
        const a = (j / 14) * TWO_PI;
        ring.push([side * hipX + Math.sin(a) * rx, y, -0.010 + Math.cos(a) * rz]);
      }
      bootRings.push(ring);
    }
    acc.loftClosed(bootRings, shoeCol, { capEnd: true, skin: singleBone(kneeBone) });
  } else if (!stocking) {
    acc.cyl(0.058 * k, 0.060 * k, 0.038, 12, shadeHex(legCol, 0.82), side * hipX, 0.105, -0.008);
  }

  const fSkin = singleBone(footBone);
  acc.skin = fSkin;
  const sx = side * hipX;
  const fw = 0.044 * (k + 0.08);
  const shoeRings: V3[][] = [];
  const shoeProf: Array<[number, number, number, number]> = [
    [-0.062, fw * 0.72, 0.028, 0.078],
    [-0.020, fw * 0.86, 0.024, 0.095],
    [0.040, fw * 0.96, 0.020, 0.076],
    [0.105, fw * 1.00, 0.020, 0.054],
    [0.148, fw * 0.78, 0.022, 0.044],
    [0.165, fw * 0.35, 0.026, 0.036],
  ];
  for (const [z, hw, yb, yt] of shoeProf) {
    const ym = (yb + yt) * 0.5;
    shoeRings.push([
      [sx + hw, yb, z],
      [sx + hw * 0.95, ym, z],
      [sx + hw * 0.62, yt, z],
      [sx - hw * 0.62, yt, z],
      [sx - hw * 0.95, ym, z],
      [sx - hw, yb, z],
    ]);
  }
  acc.loftClosed(shoeRings, shoeCol, { capStart: true, capEnd: true, skin: fSkin });

  acc.box(fw * 1.90, 0.020, 0.142, DARK_SHOE, sx, 0.010, 0.092);
  acc.box(fw * 1.64, 0.026, 0.066, DARK_SHOE, sx, 0.013, -0.028);
  acc.box(fw * 1.94, 0.006, 0.224, shadeHex(shoeCol, 0.65), sx, 0.023, 0.050);
}

// ── Budowa ręki (ROSNĄCE Y = poprawne normalne, płynne wyjście z barku!) ─────

function buildArm(
  acc: MeshAccumulator,
  lanternAcc: MeshAccumulator,
  spec: PersonSpec,
  side: 1 | -1,
  shoulderX: number,
  prop: PersonPropKind,
  seed: number,
): V3 {
  const fem = !!spec.female;
  const k = fem ? 0.88 : 1.0;
  const coatDark = shadeHex(spec.coat, 0.72);
  const skinHex = spec.skin ?? 0xc49c79;
  const gloveCol = spec.uniform ? 0x3b2c20 : skinHex;

  const upperBone = side > 0 ? B_ARM_L : B_ARM_R;
  const lowerBone = side > 0 ? B_ELBOW_L : B_ELBOW_R;
  const armTint = makeClothTint(seed + (side > 0 ? 23 : 29), false);

  const elbow: V3 = [side * (shoulderX + 0.018), 1.135, -0.010];
  const wrist: V3 = [side * (shoulderX + 0.024), 0.895, 0.032];
  const armSkin = armChainSkin(upperBone, lowerBone, side, shoulderX, elbow[1]);

  // Loft rękawa OD NADGARSTKA W GÓRĘ DO BARKU (rosnące Y, miękko zaokrąglona główka deltoidu zlewająca się z barkiem!)
  const seg = 14;
  const sleevePts: Array<[V3, number, number]> = [
    [wrist, 0.044 * k, 0.046 * k],
    [[wrist[0], wrist[1] + 0.026, wrist[2] - 0.004], 0.040 * k, 0.042 * k],
    [[(elbow[0] + wrist[0]) * 0.5, 1.015, 0.011], 0.045 * k, 0.047 * k],
    [elbow, 0.049 * k, 0.052 * k],
    [[side * (shoulderX + 0.005), 1.275, -0.005], 0.055 * k, 0.058 * k],
    [[side * (shoulderX - 0.012), 1.365, -0.002], 0.057 * k, 0.064 * k], // dolny deltoid
    [[side * (shoulderX - 0.026), 1.404, 0.000], 0.050 * k, 0.060 * k], // zaokrąglony bark (brak kanciastego schodka!)
    [[side * (shoulderX - 0.050), 1.432, 0.000], 0.034 * k, 0.046 * k], // płynne zejście w linię obojczyka
    [[side * (shoulderX - 0.078), 1.448, 0.000], 0.012 * k, 0.018 * k], // gładkie zamknięcie wewnątrz tułowia
  ];
  const sRings: V3[][] = [];
  for (let i = 0; i < sleevePts.length; i++) {
    const [pt, rx, rz] = sleevePts[i];
    const ring: V3[] = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TWO_PI;
      const crease = i === 3 ? 1 + 0.045 * Math.cos(a * 3) : 1;
      ring.push([pt[0] + Math.sin(a) * rx * crease, pt[1], pt[2] + Math.cos(a) * rz * crease]);
    }
    sRings.push(ring);
  }
  acc.loftClosed(sRings, spec.coat, { capStart: true, capEnd: true, skin: armSkin, tint: armTint });

  // Mankiet rękawa
  acc.skin = singleBone(lowerBone);
  acc.tint = armTint;
  acc.cyl(0.043 * k, 0.046 * k, 0.044, 12, coatDark, wrist[0], wrist[1] + 0.018, wrist[2] - 0.002, 0.16);

  // Dłoń: nadgarstek, śródręcze, palce i przeciwstawny kciuk
  acc.tint = null;
  const hx = wrist[0];
  const hy = wrist[1] - 0.046;
  const hz = wrist[2] + 0.010;
  acc.cyl(0.025 * k, 0.028 * k, 0.032, 8, gloveCol, hx, wrist[1] - 0.012, wrist[2] + 0.003, 0.14);
  acc.box(0.024 * k, 0.062 * k, 0.056 * k, gloveCol, hx, hy, hz, 0.12);
  acc.box(0.020 * k, 0.052 * k, 0.048 * k, shadeHex(gloveCol, 0.94), hx - side * 0.004, hy - 0.048 * k, hz + 0.008, 0.36);
  acc.rod(
    [hx - side * 0.008, hy + 0.012, hz + 0.024],
    [hx - side * 0.014, hy - 0.028, hz + 0.050],
    0.0095 * k,
    0.0075 * k,
    gloveCol,
    6,
  );

  // Rekwizyty w dłoni: wiszące (wiadro, siatka, teczka, latarnia) na kości B_PROP_R, by wisiały pionowo w chodu!
  const handPt: V3 = [hx, hy - 0.025, hz + 0.012];
  if (prop !== 'none' && prop !== 'torba' && prop !== 'karabin' && prop !== 'palka') {
    const propBone = side < 0 && isHangingProp(prop) ? B_PROP_R : lowerBone;
    buildHandProp(acc, lanternAcc, prop, handPt, side, propBone);
  }
  return handPt;
}

function buildHandProp(
  acc: MeshAccumulator,
  lanternAcc: MeshAccumulator,
  prop: PersonPropKind,
  [hx, hy, hz]: V3,
  side: 1 | -1,
  bone: number,
): void {
  const bSkin = singleBone(bone);
  acc.skin = bSkin;
  acc.tint = null;
  lanternAcc.skin = bSkin;

  switch (prop) {
    case 'siatka':
    case 'basket': {
      for (const s of [-1, 1]) acc.rod([hx, hy, hz], [hx + s * 0.045, hy - 0.13, hz], 0.005, 0.005, 0xb8a376, 4);
      acc.ball(0.105, 0x968050, hx, hy - 0.22, hz, 0.72, 1.04, 1.04, 0, 0, 0, 10, 7);
      for (const dy of [-0.18, -0.23, -0.28]) {
        acc.torus(0.095 - Math.abs(dy + 0.23) * 0.35, 0.0045, 0xd4c290, hx, hy + dy, hz, Math.PI / 2, 0, 0, TWO_PI, 10, 4);
      }
      acc.rod([hx + 0.016, hy - 0.20, hz + 0.04], [hx + 0.016, hy - 0.06, hz + 0.045], 0.026, 0.016, 0xdedccf, 7);
      acc.ball(0.044, 0xa8713a, hx, hy - 0.125, hz - 0.04, 0.78, 0.68, 1.45, 0.28, 0, 0, 7, 5);
      break;
    }
    case 'teczka':
    case 'case': {
      acc.torus(0.036, 0.007, 0x2c1c12, hx, hy - 0.02, hz, 0, Math.PI / 2, 0, Math.PI, 8, 4);
      acc.box(0.068, 0.23, 0.33, 0x583820, hx, hy - 0.145, hz);
      acc.box(0.074, 0.10, 0.334, 0x442916, hx, hy - 0.085, hz);
      for (const s of [-1, 1]) acc.box(0.080, 0.035, 0.022, BRASS, hx, hy - 0.135, hz + s * 0.095);
      break;
    }
    case 'latarnia':
    case 'lamp': {
      acc.torus(0.044, 0.0055, BRASS, hx, hy - 0.035, hz, 0, Math.PI / 2, 0, TWO_PI, 10, 4);
      acc.lathe([[0.018, 0.045], [0.032, 0.028], [0.062, 0], [0.056, -0.008]], BRASS, hx, hy - 0.11, hz, 1, 1, 0, 10);
      acc.cyl(0.060, 0.064, 0.040, 10, BRASS, hx, hy - 0.26, hz);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TWO_PI + 0.78;
        acc.cyl(0.0045, 0.0045, 0.135, 4, BRASS, hx + Math.sin(a) * 0.050, hy - 0.18, hz + Math.cos(a) * 0.050);
      }
      lanternAcc.cyl(0.032, 0.038, 0.11, 8, 0xffffff, hx, hy - 0.185, hz);
      break;
    }
    case 'klucz':
    case 'wrench': {
      acc.box(0.016, 0.030, 0.28, STEEL, hx, hy, hz + 0.08);
      for (const s of [-1, 1]) acc.box(0.018, 0.026, 0.062, STEEL, hx, hy + s * 0.023, hz + 0.24, s * -0.25);
      acc.torus(0.022, 0.009, STEEL, hx, hy, hz - 0.075, 0, Math.PI / 2, 0, TWO_PI, 9, 4);
      break;
    }
    case 'wiadro': {
      acc.torus(0.095, 0.005, STEEL, hx, hy - 0.09, hz, 0, Math.PI / 2, 0, Math.PI, 10, 4);
      acc.lathe(
        [[0.001, 0.01], [0.072, 0], [0.098, 0.185], [0.104, 0.195], [0.094, 0.190], [0.086, 0.14], [0.001, 0.14]],
        STEEL,
        hx,
        hy - 0.285,
        hz,
        1,
        1,
        0,
        12,
      );
      for (const s of [-1, 1]) acc.ball(0.024, 0x9fb0b4, hx + s * 0.03, hy - 0.13, hz - s * 0.018, 0.6, 1, 2.1, 0.45 * s, s, 0, 6);
      break;
    }
    case 'wedka': {
      acc.rod([hx, hy - 0.05, hz - 0.14], [hx, hy + 0.10, hz + 0.22], 0.015, 0.012, 0x5a3a22, 6);
      acc.rod([hx, hy + 0.10, hz + 0.22], [hx, hy + 1.15, hz + 1.72], 0.008, 0.003, 0xa98a4e, 5);
      acc.cyl(0.026, 0.026, 0.026, 8, BRASS, hx - side * 0.026, hy, hz - 0.02, 0, 0, Math.PI / 2);
      acc.rod([hx, hy + 1.15, hz + 1.72], [hx, hy + 0.22, hz + 1.68], 0.0025, 0.0025, 0xd0ccc0, 3);
      acc.ball(0.015, 0xb3372a, hx, hy + 0.21, hz + 1.68, 1, 1.4, 1, 0, 0, 0, 6);
      break;
    }
    case 'notes':
    case 'book': {
      acc.box(0.022, 0.24, 0.18, 0x624328, hx, hy - 0.05, hz + 0.035, 0.15);
      acc.box(0.026, 0.215, 0.158, 0xddd8c6, hx, hy - 0.054, hz + 0.035, 0.15);
      if (prop === 'notes') acc.box(0.028, 0.022, 0.064, STEEL, hx, hy + 0.058, hz + 0.018, 0.15);
      break;
    }
    case 'oar': {
      acc.rod([hx - side * 0.04, 0.02, hz + 0.03], [hx - side * 0.07, 1.98, hz + 0.03], 0.022, 0.020, 0x9b7c4e, 7);
      acc.box(0.145, 0.46, 0.026, 0x9b7c4e, hx - side * 0.072, 2.02, hz + 0.03, 0, 0, 0.02);
      break;
    }
    default:
      break;
  }
}

// ── Prosty model LOD (> 60 m, ~220 trójkątów, 1 draw call bez skinningu) ─────

function buildLowLodGeometry(spec: PersonSpec): THREE.BufferGeometry {
  const acc = new MeshAccumulator();
  const fem = !!spec.female;
  const skin = spec.skin ?? 0xc49c79;
  const w = fem ? 0.165 : 0.195;
  if (spec.long) {
    acc.cyl(w * 0.92, w * 1.24, 0.96, 7, spec.coat, 0, 0.98, 0);
  } else {
    acc.cyl(w * 0.96, w * 0.92, 0.66, 7, spec.coat, 0, 1.12, 0);
    acc.cyl(w * 0.88, fem ? w * 1.12 : w * 0.72, 0.36, 7, fem ? shadeHex(spec.accent, 0.62) : spec.legs, 0, 0.64, 0);
  }
  for (const s of [-1, 1]) {
    acc.cyl(0.058, 0.044, 0.56, 5, spec.legs, s * 0.088, 0.29, 0);
    acc.box(0.085, 0.055, 0.18, DARK_SHOE, s * 0.088, 0.028, 0.035);
    acc.cyl(0.046, 0.038, 0.54, 5, spec.coat, s * (w + 0.035), 1.14, 0);
  }
  // barki i szyja: bez nich głowa wisi nad tułowiem
  acc.cyl(0.066, w * 0.95, 0.075, 7, spec.coat, 0, 1.487, 0);
  acc.cyl(0.05, 0.056, 0.12, 5, skin, 0, 1.55, 0);
  acc.ball(0.082, skin, 0, 1.64, 0, 0.9, 1.15, 1.0, 0, 0, 0, 6, 5);
  if (spec.hat !== 'none') {
    acc.cyl(0.095, 0.105, 0.08, 7, spec.hatColor, 0, 1.74, 0);
    if (spec.hat === 'fedora') acc.cyl(0.155, 0.155, 0.014, 8, spec.hatColor, 0, 1.71, 0);
  }
  return acc.build(false);
}

// ── Główny budowniczy postaci ────────────────────────────────────────────────

function buildPersonGeometries(spec: PersonSpec, seed: number): CachedPersonGeos {
  const fem = !!spec.female;
  const build = spec.build ?? (fem ? 'slim' : 'average');
  const broadK = build === 'broad' ? 1.09 : build === 'slim' ? 0.92 : build === 'elder' ? 0.96 : 1.0;
  const shoulderX = (fem ? 0.180 : 0.212) * broadK;
  const hipX = (fem ? 0.092 : 0.096) * (build === 'broad' ? 1.05 : 1.0);
  const skinHex = spec.skin ?? 0xc49c79;
  const hairHex = spec.hair ?? 0x3b2c21;
  const age = spec.age ?? (hairHex > 0x7c7870 ? 'older' : 'middle');

  const acc = new MeshAccumulator();
  const lanternAcc = new MeshAccumulator();

  buildSculptedHead(acc, spec, skinHex, hairHex, age, seed);
  buildTorsoAndGarment(acc, spec, shoulderX, seed);
  buildLeg(acc, spec, 1, hipX, seed);
  buildLeg(acc, spec, -1, hipX, seed);
  buildArm(acc, lanternAcc, spec, 1, shoulderX, 'none', seed);
  const handRPos = buildArm(acc, lanternAcc, spec, -1, shoulderX, spec.prop, seed);

  return {
    high: acc.build(true),
    lantern: lanternAcc.isEmpty ? null : lanternAcc.build(true),
    low: buildLowLodGeometry(spec),
    shoulderX,
    hipX,
    legLength: 0.86,
    handRPos,
    hangingProp: isHangingProp(spec.prop),
  };
}

export function buildDetailedPerson(
  key: string,
  spec: PersonSpec,
  materials: PersonMaterials,
  cache?: Map<string, CachedPersonGeos>,
): DetailedPersonRig {
  const seed = spec.seed ?? hashKey(key);
  let cached = cache?.get(key);
  if (!cached) {
    cached = buildPersonGeometries(spec, seed);
    cache?.set(key, cached);
  }

  const root = new THREE.Group();
  root.userData.dynamic = true;

  const lodHigh = new THREE.Group();
  lodHigh.userData.dynamic = true;
  root.add(lodHigh);

  // Szkielet 14 kości (w tym B_PROP_R do pionowego zawieszenia wiadra/siatki/teczki/latarni!)
  const bones: THREE.Bone[] = [];
  const mkBone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    bones.push(b);
    return b;
  };

  const body = mkBone('body', lodHigh, 0, 0, 0);
  const torso = mkBone('torso', body, 0, 0.94, 0);
  const head = mkBone('head', torso, 0, 0.59, 0.005);
  const armL = mkBone('armL', torso, cached.shoulderX, 0.475, 0);
  const elbowL = mkBone('elbowL', armL, 0.018, -0.28, -0.010);
  const armR = mkBone('armR', torso, -cached.shoulderX, 0.475, 0);
  const elbowR = mkBone('elbowR', armR, -0.018, -0.28, -0.010);

  const legL = mkBone('legL', body, cached.hipX, 0.86, 0);
  const kneeL = mkBone('kneeL', legL, 0, -0.41, 0.004);
  const footL = mkBone('footL', kneeL, 0, -0.365, -0.008);

  const legR = mkBone('legR', body, -cached.hipX, 0.86, 0);
  const kneeR = mkBone('kneeR', legR, 0, -0.41, 0.004);
  const footR = mkBone('footR', kneeR, 0, -0.365, -0.008);

  // B_PROP_R (indeks 13): umieszczona dokładnie w uchwycie prawej dłoni
  const propR = mkBone(
    'propR',
    elbowR,
    cached.handRPos[0] + cached.shoulderX + 0.018,
    cached.handRPos[1] - 1.135,
    cached.handRPos[2] + 0.010,
  );

  const handRAnchor = new THREE.Group();
  handRAnchor.name = 'handRAnchor';
  handRAnchor.userData.dynamic = true;
  propR.add(handRAnchor);

  lodHigh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  const skinned = new THREE.SkinnedMesh(cached.high, materials.npc);
  skinned.name = `${key}:mesh`;
  skinned.userData.keep = true;
  skinned.userData.dynamic = true;
  skinned.castShadow = false;
  skinned.receiveShadow = false;
  skinned.frustumCulled = false;
  skinned.bind(skeleton);
  lodHigh.add(skinned);

  if (cached.lantern && materials.lantern) {
    const lMesh = new THREE.SkinnedMesh(cached.lantern, materials.lantern);
    lMesh.name = `${key}:lantern`;
    lMesh.userData.keep = true;
    lMesh.userData.dynamic = true;
    lMesh.frustumCulled = false;
    lMesh.bind(skeleton);
    lodHigh.add(lMesh);
  }

  if (spec.lanternPose) {
    armR.rotation.set(-0.56, 0.08, -0.06);
    elbowR.rotation.set(-0.62, 0, 0);
    // Wbudowana latarnia w prawej dłoni zwisa pionowo mimo uniesionej ręki
    propR.rotation.set(1.18, 0, 0.06);
  }

  const lodLow = new THREE.Mesh(cached.low, materials.npc);
  lodLow.name = `${key}:lod`;
  lodLow.userData.keep = true;
  lodLow.visible = false;
  lodLow.castShadow = false;
  lodLow.receiveShadow = false;
  root.add(lodLow);

  return {
    root,
    body,
    torso,
    head,
    legL,
    legR,
    kneeL,
    kneeR,
    footL,
    footR,
    armL,
    armR,
    elbowL,
    elbowR,
    propR,
    handRAnchor,
    lodHigh,
    lodLow,
    legLength: cached.legLength,
    isFar: false,
  };
}

export function updatePersonLod(rig: DetailedPersonRig, distSq: number): void {
  const wantFar = rig.isFar ? distSq > 56 * 56 : distSq > 64 * 64;
  if (wantFar !== rig.isFar) {
    rig.isFar = wantFar;
    rig.lodHigh.visible = !wantFar;
    rig.lodLow.visible = wantFar;
  }
}

export function walkPhaseStep(speed: number, dt: number, strideRad: number, legLength = 0.86): number {
  const maxAngle = Math.max(0.18, Math.min(0.68, strideRad));
  const fullCycleDist = 4 * legLength * Math.sin(maxAngle);
  return ((speed * dt) / fullCycleDist) * TWO_PI;
}

/**
 * Krok gracza: porusza się szybciej niż człowiek (10–18 m/s), więc krok bez poślizgu dawałby
 * 6–9 cykli nóg na sekundę. Kadencja ma górną granicę marszu i biegu, a wykrok się wydłuża.
 */
export function playerStride(speed: number): number {
  return 0.42 + 0.2 * Math.max(0, Math.min(1, (speed - 3) / 12));
}
export function playerPhaseStep(speed: number, dt: number, legLength = 0.86): number {
  return Math.min(walkPhaseStep(speed, dt, playerStride(speed), legLength), (4.6 + 0.45 * speed) * dt);
}

export function animatePersonWalk(
  rig: DetailedPersonRig,
  phase: number,
  amp: number,
  strideRad: number,
  elapsed: number,
  opts: { holdRightArm?: boolean; idleSeed?: number; stoop?: number } = {},
): void {
  const s = opts.idleSeed ?? 0;
  const a = Math.max(0, Math.min(1, amp));
  const maxHip = Math.max(0.22, Math.min(0.66, strideRad));

  const poseLeg = (leg: THREE.Object3D, knee: THREE.Object3D, foot: THREE.Object3D, p: number): number => {
    const sinP = Math.sin(p);
    const cosP = Math.cos(p);
    const hipRx = -sinP * maxHip * a;
    const swingLift = Math.max(0, cosP);
    const heelCushion = Math.max(0, sinP) * 0.14;
    const kneeRx = (swingLift * 0.62 + heelCushion) * a;
    const flatFoot = -(hipRx + kneeRx);
    const toeOff = Math.max(0, -sinP) * Math.max(0, -cosP) * 0.25 * a;
    const footRx = flatFoot * (1 - swingLift * 0.65) + toeOff;

    leg.rotation.x = hipRx;
    knee.rotation.x = kneeRx;
    foot.rotation.x = footRx;
    return hipRx;
  };

  const hipL = poseLeg(rig.legL, rig.kneeL, rig.footL, phase);
  const hipR = poseLeg(rig.legR, rig.kneeR, rig.footR, phase + Math.PI);

  const stanceAngle = Math.min(Math.abs(hipL), Math.abs(hipR));
  const geomDrop = rig.legLength * (Math.cos(stanceAngle) - 1) * 0.72;
  const breath = Math.sin(elapsed * 1.55 + s) * 0.004 * (1 - a);
  rig.body.position.y = Math.max(-0.04, geomDrop) + Math.abs(Math.cos(phase)) * 0.018 * a + breath;
  rig.body.rotation.z = Math.sin(phase) * 0.022 * a;
  rig.body.rotation.x = (opts.stoop ?? 0) + 0.038 * a;

  rig.torso.rotation.y = -Math.sin(phase) * 0.075 * a;
  rig.head.rotation.y = Math.sin(phase) * 0.055 * a + Math.sin(elapsed * 0.42 + s) * 0.09 * (1 - a);

  const armAmp = maxHip * 0.78 * a;
  const armLSwing = Math.sin(phase) * armAmp;
  rig.armL.rotation.x = armLSwing + Math.sin(elapsed * 1.5 + s) * 0.018 * (1 - a);
  rig.elbowL.rotation.x = -(0.12 + Math.max(0, -armLSwing) * 0.72) * a - 0.07 * (1 - a);

  if (opts.holdRightArm) {
    rig.armR.rotation.x = -0.56 + Math.sin(phase) * 0.04 * a;
    rig.armR.rotation.y = 0.08;
    rig.armR.rotation.z = -0.06;
    rig.elbowR.rotation.x = -0.62 - Math.cos(phase) * 0.03 * a;
  } else {
    const armRSwing = -Math.sin(phase) * armAmp;
    rig.armR.rotation.x = armRSwing - Math.sin(elapsed * 1.5 + s) * 0.018 * (1 - a);
    rig.elbowR.rotation.x = -(0.14 + Math.max(0, -armRSwing) * 0.72) * a - 0.09 * (1 - a);
  }

  // Wiszące rekwizyty (wiadro, siatka, teczka, latarnia) kompensują obrót ręki i kołyszą się delikatnie wokół pionu!
  if (rig.propR) {
    const pendulum = Math.cos(phase) * 0.09 * a;
    rig.propR.rotation.x = -(rig.body.rotation.x + rig.armR.rotation.x + rig.elbowR.rotation.x) + pendulum;
    rig.propR.rotation.z = -(rig.body.rotation.z + rig.armR.rotation.z) + Math.sin(phase) * 0.04 * a;
  }
}

export function animatePersonIdle(rig: DetailedPersonRig, elapsed: number, phaseOffset: number, stoop = 0): void {
  const sway = Math.sin(elapsed * 1.3 + phaseOffset);
  rig.body.position.y = sway * 0.004;
  rig.body.rotation.z = Math.sin(elapsed * 0.55 + phaseOffset) * 0.010;
  rig.body.rotation.x = stoop;
  rig.torso.rotation.y = Math.sin(elapsed * 0.45 + phaseOffset) * 0.03;
  rig.head.rotation.y = Math.sin(elapsed * 0.38 + phaseOffset * 1.3) * 0.11;
  rig.armL.rotation.x = sway * 0.025;
  rig.elbowL.rotation.x = -0.08 - sway * 0.015;
  rig.armR.rotation.x = -0.06 - sway * 0.02;
  rig.elbowR.rotation.x = -0.14;
  rig.legL.rotation.x = 0;
  rig.legR.rotation.x = 0;
  rig.kneeL.rotation.x = 0;
  rig.kneeR.rotation.x = 0;
  rig.footL.rotation.x = 0;
  rig.footR.rotation.x = 0;
  if (rig.propR) {
    rig.propR.rotation.x = -(rig.body.rotation.x + rig.armR.rotation.x + rig.elbowR.rotation.x);
    rig.propR.rotation.z = -(rig.body.rotation.z + rig.armR.rotation.z);
  }
}

export function setPersonShadows(rig: DetailedPersonRig, cast: boolean, receive: boolean): void {
  rig.lodHigh.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
}

export function disposePersonCache(cache: Map<string, CachedPersonGeos>): void {
  for (const c of cache.values()) {
    c.high.dispose();
    c.lantern?.dispose();
    c.low.dispose();
  }
  cache.clear();
}

export type PersonGeoCache = Map<string, CachedPersonGeos>;
