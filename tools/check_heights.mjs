// src/engine/Terrain.ts
var REGION_DEFS = {
  stary_przyplaw: {
    id: "stary_przyplaw",
    name: "Stary Przyp\u0142aw",
    center: { x: -20, z: -320 },
    radius: 135,
    requiredWaterLevel: 3
  },
  nowy_brzeg: {
    id: "nowy_brzeg",
    name: "Nowy Brzeg",
    center: { x: 260, z: -250 },
    radius: 155,
    requiredWaterLevel: 3
  },
  archipelag_kapliczek: {
    id: "archipelag_kapliczek",
    name: "Archipelag Kapliczek",
    center: { x: -260, z: -80 },
    radius: 145,
    requiredWaterLevel: 3
  },
  wiezienie_solne: {
    id: "wiezienie_solne",
    name: "Zak\u0142ad Karny \u201ESolnik\u201D",
    center: { x: -310, z: 175 },
    radius: 140,
    requiredWaterLevel: 2
  },
  zatopiona_stacja: {
    id: "zatopiona_stacja",
    name: "Zatopiona Stacja",
    center: { x: 250, z: 20 },
    radius: 145,
    requiredWaterLevel: 2
  },
  solne_wyrobiska: {
    id: "solne_wyrobiska",
    name: "Solne Wyrobiska",
    center: { x: -115, z: 290 },
    radius: 150,
    requiredWaterLevel: 1
  },
  cmentarzysko_barek: {
    id: "cmentarzysko_barek",
    name: "Cmentarzysko Barek",
    center: { x: 255, z: 255 },
    radius: 145,
    requiredWaterLevel: 1
  },
  dno_rzeki: {
    id: "dno_rzeki",
    name: "Dno Rzeki",
    center: { x: 20, z: 120 },
    radius: 135,
    requiredWaterLevel: 0
  },
  tunel_kolejowy: {
    id: "tunel_kolejowy",
    name: "Tunel Kolejowy",
    center: { x: 490, z: -40 },
    radius: 135,
    requiredWaterLevel: 2
  },
  sanatorium_brzezina: {
    id: "sanatorium_brzezina",
    name: "Sanatorium \u201EBrzezina\u201D",
    center: { x: -300, z: -470 },
    radius: 145,
    requiredWaterLevel: 3
  },
  elektrownia_wodna: {
    id: "elektrownia_wodna",
    name: "Elektrownia Wodna \u201EZapora 47\u201D",
    center: { x: 10, z: -560 },
    radius: 140,
    requiredWaterLevel: 3
  },
  las_utopionych: {
    id: "las_utopionych",
    name: "Odwr\xF3cony Las",
    center: { x: -520, z: -180 },
    radius: 150,
    requiredWaterLevel: 3
  },
  cmentarz_parafialny: {
    id: "cmentarz_parafialny",
    name: "Stary Cmentarz",
    center: { x: -510, z: 390 },
    radius: 140,
    requiredWaterLevel: 2
  },
  osada_rybacka: {
    id: "osada_rybacka",
    name: "Osada Rybacka \u201EMielizna\u201D",
    center: { x: 510, z: 380 },
    radius: 145,
    requiredWaterLevel: 1
  },
  wyspa_radarowa: {
    id: "wyspa_radarowa",
    name: "Wojskowa Baza R-47",
    center: { x: 520, z: -440 },
    radius: 145,
    requiredWaterLevel: 3
  },
  zatopiona_katedra: {
    id: "zatopiona_katedra",
    name: "Zatopiona Katedra Solna",
    center: { x: -40, z: 1020 },
    radius: 240,
    requiredWaterLevel: 1
  },
  miasteczko_widmo: {
    id: "miasteczko_widmo",
    name: "Lustrzane Miasto \u201EStary Brzeg\u201D",
    center: { x: 980, z: -820 },
    radius: 250,
    requiredWaterLevel: 3
  },
  bunkier_hydrologii: {
    id: "bunkier_hydrologii",
    name: "Tajny Bunkier \u201EOBIEKT 04\u201D",
    center: { x: -960, z: -860 },
    radius: 240,
    requiredWaterLevel: 3
  },
  wielki_most: {
    id: "wielki_most",
    name: "Zawalony Most \u201EKrakus\u201D",
    center: { x: 1080, z: 160 },
    radius: 240,
    requiredWaterLevel: 2
  },
  solna_pustynia: {
    id: "solna_pustynia",
    name: "Bia\u0142a Pustynia Solna",
    center: { x: -1020, z: 920 },
    radius: 250,
    requiredWaterLevel: 0
  }
};
var REGION_ORDER = [
  "stary_przyplaw",
  "nowy_brzeg",
  "archipelag_kapliczek",
  "wiezienie_solne",
  "zatopiona_stacja",
  "solne_wyrobiska",
  "cmentarzysko_barek",
  "dno_rzeki",
  // pierścień zewnętrzny — musi pozostać za ośmioma regionami doliny (INNER_REGION_COUNT)
  "tunel_kolejowy",
  "sanatorium_brzezina",
  "elektrownia_wodna",
  "las_utopionych",
  "cmentarz_parafialny",
  "osada_rybacka",
  "wyspa_radarowa",
  // drugi brzeg — w całości poza dawną granicą ±700
  "zatopiona_katedra",
  "miasteczko_widmo",
  "bunkier_hydrologii",
  "wielki_most",
  "solna_pustynia"
];
var INNER_REGION_COUNT = 8;
var FAR_REGION_START = 15;
var ARCHIPELAGO_ISLANDS = [
  // wysokie wyspy (dostępne przy wodzie 3 groblami ~5.05; szczyty 5.35..7.5)
  { id: "brama_polnocna", x: -200, z: -165, r: 24, top: 5.6, high: true },
  { id: "kosciol", x: -248, z: -80, r: 34, top: 6.5, high: true },
  { id: "kosciol_poludnie", x: -240, z: -46, r: 20, top: 5.8, high: true },
  { id: "kosciol_krzyz", x: -250, z: -32, r: 15, top: 5.6, high: true },
  { id: "dzwonnica", x: -300, z: -104, r: 26, top: 6.85, high: true },
  { id: "dzwonnica_poludnie", x: -288, z: -138, r: 20, top: 6.3, high: true },
  { id: "kapliczki_noc", x: -281, z: -58, r: 15, top: 5.8, high: true },
  { id: "prom", x: -320, z: -62, r: 18, top: 6.2, high: true },
  { id: "wyspa_poludniowa", x: -262, z: 22, r: 28, top: 5.35, high: true },
  // niskie wyspy (dostępne przy wodzie 2; szczyty < 4.0, więc przy wodzie 3 są pod wodą)
  { id: "kepa_kluczyka", x: -294, z: -28, r: 16, top: 3.75, high: false },
  { id: "kepa_barku", x: -226, z: -18, r: 16, top: 3.75, high: false },
  { id: "wyspa_rybacka", x: -230, z: -114, r: 16, top: 3.8, high: false },
  { id: "kepa_kladki", x: -214, z: -134, r: 16, top: 3.75, high: false },
  { id: "kepa_zachodnia", x: -340, z: -124, r: 18, top: 3.75, high: false },
  { id: "kepa_rzeczna", x: -352, z: -4, r: 20, top: 3.8, high: false },
  { id: "kepa_wschodnia", x: -196, z: 6, r: 18, top: 3.75, high: false },
  { id: "kepa_trzciny", x: -150, z: -56, r: 18, top: 3.7, high: false },
  { id: "kepa_promu", x: -312, z: 24, r: 20, top: 3.7, high: false },
  // dekoracyjne kępy (półzatopione przy wodzie 3, izolowane)
  { id: "keja_1", x: -272, z: -130, r: 8, top: 4.5, high: false },
  { id: "keja_2", x: -262, z: -56, r: 8, top: 4.55, high: false },
  { id: "keja_3", x: -196, z: -104, r: 9, top: 4.5, high: false },
  { id: "keja_4", x: -332, z: -90, r: 8, top: 4.6, high: false },
  { id: "keja_5", x: -344, z: -40, r: 9, top: 4.5, high: false },
  { id: "keja_6", x: -246, z: -156, r: 8, top: 4.55, high: false },
  { id: "keja_7", x: -202, z: -44, r: 8, top: 4.5, high: false },
  { id: "keja_8", x: -274, z: 0, r: 7, top: 4.55, high: false }
];
var MONOLITH_POS = { x: 20, z: 130 };
var PORT_SPIT = { x: 258, z: 246 };
var TUNNEL_PORTAL = { x: 524, z: -42.4 };
var SANATORIUM_YARD = { x: -300, z: -474 };
var DAM_FACE = { x0: -92, x1: 44, z: -535.5, crest: 11.2 };
var RADAR_YARD = { x: 519, z: -442 };
var FISHING_MOUND = { x: 506, z: 380 };
var CEMETERY_GATE = { x: -498, z: 378 };
var CATHEDRAL_POS = { x: -40, z: 1048 };
var MIRROR_SQUARE = { x: 980, z: -820 };
var TIME_TOWER = { x: -1022, z: 894 };
function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
function smoothstep(a, b, x) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function hash2(ix, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ h >>> 13, 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function valueNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function fbm(x, z, octaves, seed = 0) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq + i * 17.13, z * freq - i * 9.71, seed + i * 101);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}
function fieldWild(x, z) {
  const h = clamp(
    0.46 + fbm(x * 0.014 + 9.1, z * 0.014 - 3.3, 3, 1) * 0.4 + (fbm(x * 0.055 - 2.7, z * 0.055 + 5.1, 2, 2) - 0.5) * 0.08,
    0.4,
    0.86
  );
  const m = Math.max(Math.abs(x), Math.abs(z));
  if (m < 740) return h;
  const isle = smoothstep(0.57, 0.8, fbm(x * 72e-4 + 4.4, z * 72e-4 - 7.9, 3, 201)) * smoothstep(740, 830, m);
  if (isle <= 0) return h;
  return h + isle * (6.4 + fbm(x * 0.03, z * 0.03, 3, 202) * 4.6);
}
function mountainRim(x, z) {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const m = Math.max(ax, az);
  if (m < 1140) return 0;
  const q = Math.min(ax, az) / m;
  const r = m * Math.pow(1 + Math.pow(q, 8), 0.125);
  const foot = 1285 + (fbm(x * 65e-4 + 2.2, z * 65e-4 + 8.1, 2, 211) - 0.5) * 60;
  const k = smoothstep(foot, foot + 260, r);
  if (k <= 0) return 0;
  const broad = fbm(x * 62e-4 - 3.4, z * 62e-4 + 1.8, 4, 212);
  const ridge = 1 - Math.abs(fbm(x * 0.013 + 6.6, z * 0.013 - 4.1, 4, 213) * 2 - 1);
  return k * (26 + broad * 84 + ridge * ridge * 42 * k);
}
function fieldStary(x, z) {
  const h = 5.95 + fbm(x * 0.0105 + 3.1, z * 0.0105 - 8.4, 4, 11) * 3.2 + fbm(x * 0.036 - 1.7, z * 0.036 + 4.2, 3, 12) * 0.85;
  return clamp(h, 5.55, 10.5);
}
function fieldNowyBrzeg(x, z) {
  const h = 6.35 + fbm(x * 0.011 + 7.7, z * 0.011 + 2.2, 4, 21) * 2.4 + fbm(x * 0.04 - 5.3, z * 0.04 + 1.1, 3, 22) * 0.62;
  return clamp(h, 5.55, 9);
}
function fieldArchipelag(x, z) {
  const bed = -1.3 + fbm(x * 0.03 + 3.3, z * 0.03 - 8.8, 3, 31) * 0.45;
  let h = bed;
  const rock = (fbm(x * 0.11 + 1.9, z * 0.11 - 2.4, 3, 32) - 0.5) * 0.42;
  for (let i = 0; i < ARCHIPELAGO_ISLANDS.length; i++) {
    const isl = ARCHIPELAGO_ISLANDS[i];
    const dx = x - isl.x;
    const dz = z - isl.z;
    const rr = isl.r;
    if (Math.abs(dx) >= rr || Math.abs(dz) >= rr) continue;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) continue;
    const t = Math.sqrt(d2) / rr;
    const s = 1 - smoothstep(0.55, 1, t);
    const cand = bed + (isl.top - bed) * s + rock * s;
    if (cand > h) h = cand;
  }
  return h > 3 ? Math.min(h, 7.5) : h;
}
function fieldWiezenie(x, z, t) {
  const core = 1 - smoothstep(0.16, 0.9, t);
  const rough = (fbm(x * 0.045 + 2.4, z * 0.045 - 6.1, 3, 41) - 0.5) * 1.7;
  const h = 2.85 + core * 4.35 + rough * (0.35 + 0.65 * core);
  return clamp(h, 2.8, 7.8);
}
function fieldStation(x, z) {
  const h = 1.02 + fbm(x * 0.03 + 1.2, z * 0.03 - 5.5, 3, 51) * 0.42 + fbm(x * 0.09 - 4.4, z * 0.09 + 2.8, 2, 52) * 0.08;
  return clamp(h, 1, 1.52);
}
function fieldSolne(x, z) {
  const n2 = fbm(x * 0.017 + 5.5, z * 0.017 + 1.7, 4, 61);
  const lv = n2 * 4;
  const i = Math.floor(lv);
  const f = lv - i;
  const stepped = (Math.min(i, 3) + smoothstep(0.5, 0.9, f)) / 4;
  let h = 0.64 + stepped * 0.8;
  const cap = smoothstep(0.76, 0.9, n2);
  h += cap * 0.74;
  h += (fbm(x * 0.1 + 8.8, z * 0.1 - 3.3, 2, 62) - 0.5) * 0.12;
  return clamp(h, 0.56, 2.2);
}
function fieldCmentarzysko(x, z) {
  const base = 0.66 + fbm(x * 0.028 + 4.4, z * 0.028 - 9.2, 3, 71) * 0.58 + fbm(x * 0.09 - 1.9, z * 0.09 + 7.7, 2, 72) * 0.1;
  let h = base;
  const dx = x - PORT_SPIT.x;
  const dz = z - PORT_SPIT.z;
  if (Math.abs(dx) < 40 && Math.abs(dz) < 40) {
    const ds = Math.sqrt(dx * dx + dz * dz);
    if (ds < 40) {
      const spit = 1 - smoothstep(13, 40, ds);
      const tree = (fbm(x * 0.07 + 2.1, z * 0.07 + 6.3, 2, 73) - 0.5) * 0.35;
      const cand = base + spit * (3.35 + tree * spit);
      if (cand > h) h = cand;
    }
  }
  return clamp(h, 0.56, 4.5);
}
function fieldDnoRzeki(x, z) {
  const bed = -1.62 + fbm(x * 0.024 - 2.2, z * 0.024 + 6.6, 4, 81) * 0.5;
  const zc = 120 + 26 * Math.sin(x * 0.026 + 0.6) + 10 * Math.sin(x * 0.055 - 1.1);
  const dc = Math.abs(z - zc);
  const channel = (1 - smoothstep(2, 18, dc)) * 0.36;
  let h = bed - channel + (fbm(x * 0.09 + 3.6, z * 0.09 - 8.1, 2, 82) - 0.5) * 0.1;
  const mx = x - MONOLITH_POS.x;
  const mz = z - MONOLITH_POS.z;
  if (Math.abs(mx) < 30 && Math.abs(mz) < 30) {
    const dm = Math.sqrt(mx * mx + mz * mz);
    if (dm < 28) {
      const mound = -1.3 + 0.76 * (1 - smoothstep(5, 28, dm));
      if (mound > h) h = mound;
    }
  }
  return clamp(h, -2, -0.5);
}
function fieldTunel(x, z) {
  const valley = clamp(3 + fbm(x * 0.022 + 6.1, z * 0.022 - 4.7, 3, 91) * 1 + (fbm(x * 0.08, z * 0.08, 2, 92) - 0.5) * 0.2, 2.8, 4.2);
  const off = Math.abs(z - TUNNEL_PORTAL.z);
  const edge = 524 + off * 0.1;
  const hill = smoothstep(edge, edge + 13 + smoothstep(12, 60, off) * 27, x);
  if (hill <= 0) return valley;
  return valley + hill * (8.2 + fbm(x * 0.03 - 1.4, z * 0.03 + 8.2, 4, 93) * 5.4);
}
function fieldSanatorium(x, z, t) {
  const core = 1 - smoothstep(0.12, 0.86, t);
  const h = 6.05 + core * 2.6 + fbm(x * 0.014 - 3.7, z * 0.014 + 5.9, 4, 101) * 2.2 - 0.5;
  return clamp(h, 6, 11);
}
function fieldElektrownia(x, z) {
  const base = clamp(6.3 + fbm(x * 0.018 + 2.8, z * 0.018 - 7.3, 4, 111) * 1.9, 6.5, 8.2);
  const ramp = Math.max(smoothstep(DAM_FACE.x1, DAM_FACE.x1 + 18, x), smoothstep(-DAM_FACE.x0, -DAM_FACE.x0 + 18, -x));
  const start = -DAM_FACE.z + 1.3 - ramp * 24;
  const rise = smoothstep(start, start + 3.4 + ramp * 28.6, -z) * (1 - smoothstep(590, 622, -z));
  let h = base + (DAM_FACE.crest - base) * rise;
  const bx = (x + 26) / 52;
  const bz = (z + 524) / 15;
  const bd = Math.sqrt(bx * bx + bz * bz);
  if (bd < 1.25 && z > DAM_FACE.z - 1.2) h += (2.4 - h) * (1 - smoothstep(0.72, 1.25, bd));
  return clamp(h, 2.4, 12);
}
function fieldLas(x, z, t) {
  const n1 = fbm(x * 0.034 + 4.9, z * 0.034 - 2.6, 3, 121);
  const n2 = fbm(x * 0.013 - 8.3, z * 0.013 + 3.8, 3, 122);
  const core = 1 - smoothstep(0.12, 0.4, t);
  const h = 4.35 + smoothstep(0.34, 0.5, n1 + core * 0.16) * 0.72 + smoothstep(0.5, 0.78, n2) * 1.7 + smoothstep(0.55, 0.8, n1) * 0.7;
  return clamp(h, 4.35, 7.2);
}
function fieldCmentarz(x, z, t) {
  const core = 1 - smoothstep(0.1, 0.9, t);
  const h = 2.7 + core * 3.5 + fbm(x * 0.017 + 9.4, z * 0.017 + 1.9, 4, 131) * 1.9;
  return clamp(h, 3, 8.5);
}
function fieldOsada(x, z) {
  const base = 0.72 + fbm(x * 0.026 - 5.8, z * 0.026 + 7.1, 3, 141) * 0.85 + (fbm(x * 0.09, z * 0.09, 2, 142) - 0.5) * 0.12;
  const d = Math.hypot(x - FISHING_MOUND.x, (z - FISHING_MOUND.z) * 1.15);
  const mound = (1 - smoothstep(16, 52, d)) * (1.75 + fbm(x * 0.04 + 3.3, z * 0.04, 2, 143) * 0.7);
  return clamp(base + mound, 0.8, 4);
}
function fieldRadar(x, z, t) {
  const core = 1 - smoothstep(0.14, 0.88, t);
  const h = 5.7 + core * 3.9 + fbm(x * 0.016 + 1.6, z * 0.016 - 9.8, 4, 151) * 1.9;
  return clamp(h, 6, 11.5);
}
function fieldKatedra(x, z, t) {
  const core = 1 - smoothstep(0.16, 0.8, t);
  const h = 0.75 + core * 2.3 + (fbm(x * 0.016 + 5.2, z * 0.016 - 2.9, 4, 161) - 0.32) * 3.4 * (0.3 + 0.7 * core);
  return clamp(h, 0.8, 5.5);
}
function fieldWidmo(x, z, t) {
  const rim = smoothstep(0.24, 0.62, t);
  const h = 5.9 + rim * 1.5 + fbm(x * 0.0125 - 6.3, z * 0.0125 + 4.4, 4, 171) * 3.6 * (0.35 + 0.65 * rim);
  return clamp(h, 5.6, 10.5);
}
function fieldBunkier(x, z, t) {
  const core = 1 - smoothstep(0.2, 0.86, t);
  const h = 5.9 + core * 2 + fbm(x * 0.0135 + 3.9, z * 0.0135 + 6.8, 4, 181) * 4.2;
  return clamp(h, 6.2, 12);
}
function gorgeChannelX(z) {
  return 1066 + smoothstep(92, 158, z) * 44 + Math.sin(z * 0.021 + 1.3) * 3.5 - smoothstep(250, 400, z) * 26;
}
function fieldMost(x, z) {
  const off = Math.abs(x - 1082) + (fbm(z * 0.02 + 1.1, x * 0.012, 3, 191) - 0.5) * 34;
  const bank = smoothstep(72, 106, off);
  const floor = 2.86 + fbm(x * 0.03 + 2.7, z * 0.03 - 5.1, 3, 192) * 0.8;
  const top = 6.1 + fbm(x * 0.017 - 1.8, z * 0.017 + 7.4, 4, 193) * 2.6;
  const h = clamp(floor + (top - floor) * bank, 2.8, 8.5);
  const dc = Math.abs(x - gorgeChannelX(z));
  return dc < 17 ? h + (-1.6 - h) * (1 - smoothstep(9, 17, dc)) : h;
}
function fieldPustynia(x, z, t) {
  const inner = 1 - smoothstep(0.52, 0.72, t);
  const flat = -0.45 + fbm(x * 85e-4 + 7.7, z * 85e-4 - 3.6, 3, 196) * 1.15 + (fbm(x * 0.06, z * 0.06, 2, 197) - 0.5) * 0.16;
  return clamp(-1.35 + (flat + 1.35) * inner, -1.6, 1.2);
}
var REGION_FIELDS = [
  (x, z) => fieldStary(x, z),
  (x, z) => fieldNowyBrzeg(x, z),
  (x, z) => fieldArchipelag(x, z),
  (x, z, t) => fieldWiezenie(x, z, t),
  (x, z) => fieldStation(x, z),
  (x, z) => fieldSolne(x, z),
  (x, z) => fieldCmentarzysko(x, z),
  (x, z) => fieldDnoRzeki(x, z),
  (x, z) => fieldTunel(x, z),
  (x, z, t) => fieldSanatorium(x, z, t),
  (x, z) => fieldElektrownia(x, z),
  (x, z, t) => fieldLas(x, z, t),
  (x, z, t) => fieldCmentarz(x, z, t),
  (x, z) => fieldOsada(x, z),
  (x, z, t) => fieldRadar(x, z, t),
  (x, z, t) => fieldKatedra(x, z, t),
  (x, z, t) => fieldWidmo(x, z, t),
  (x, z, t) => fieldBunkier(x, z, t),
  (x, z) => fieldMost(x, z),
  (x, z, t) => fieldPustynia(x, z, t)
];
function n(x, z, h) {
  return { x, z, h };
}
var RAW_CORRIDORS = [
  // ── SZLAKI (dirt / packed gravel) ──────────────────────────────────────────
  {
    // Stary Przypław → Śluza 1 (5.3)
    id: "trail_stary_sluice1",
    kind: "trail",
    halfWidth: 3.4,
    shoulder: 8,
    nodes: [
      n(-10, -324, 6.2),
      n(-11, -312, 6.2),
      n(-13, -300, 6.2),
      n(-21, -285, 5.9),
      n(-35, -268, 5.64),
      n(-53, -252, 5.47),
      n(-75, -240, 5.37),
      n(-99, -232, 5.32),
      n(-122, -228, 5.3),
      n(-145, -225, 5.3)
    ]
  },
  {
    // Wyspa Rybacka → dziedziniec więzienia (północne wejście, 3.0..3.4; dostępne przy wodzie 2)
    id: "trail_prison_approach",
    kind: "trail",
    halfWidth: 3,
    shoulder: 6,
    nodes: [
      n(-312, 36, 3.3),
      n(-313, 46, 3.04),
      n(-315, 58, 3),
      n(-317, 72, 3),
      n(-316, 88, 3),
      n(-314, 104, 3),
      n(-312, 122, 3.02),
      n(-312, 138, 3.1),
      n(-318, 148, 3.2),
      n(-325, 160, 3.28),
      n(-325, 172, 3.34),
      n(-318, 176, 3.4),
      n(-304, 173, 3.4)
    ]
  },
  {
    // Stacja: wschodnie obejście placu dworcowego (3.7..4.0; suche przy wodzie 2)
    id: "trail_station_east_loop",
    kind: "trail",
    halfWidth: 3.4,
    shoulder: 6.5,
    nodes: [
      n(252, 10, 4),
      n(256, 1, 3.94),
      n(259, -8, 3.9),
      n(265, -15, 3.86),
      n(273, -16, 3.84),
      n(280, -10, 3.82),
      n(286, -12, 3.82),
      n(288, -19, 3.82),
      n(292, -12, 3.84),
      n(294, -2, 3.86),
      n(295, 8, 3.88),
      n(296, 16, 3.92),
      n(295, 25, 3.94),
      n(290, 31, 3.9),
      n(282, 31, 3.82),
      n(273, 27, 3.72),
      n(264, 21, 3.74)
    ]
  },
  {
    // Stacja: zachodni peron → Śluza 2 (2.7..4.0; suche przy wodzie 2)
    id: "trail_station_west",
    kind: "trail",
    halfWidth: 3.4,
    shoulder: 6.5,
    nodes: [
      n(234, 17, 3.76),
      n(231, 23, 3.62),
      n(231, 29, 3.55),
      n(232, 34, 3.52),
      n(232, 38, 3.5),
      n(226, 44, 3.4),
      n(218, 47, 3.35),
      n(210, 55, 3.2),
      n(204, 66, 3.05),
      n(198, 80, 2.9),
      n(192, 96, 2.78),
      n(185, 112, 2.7),
      n(185, 115, 2.7)
    ]
  },
  {
    // Śluza 2 → południowy trakt → Śluza 3 → hub solny (blokowane przy wodzie 2 na wys. ~1.65)
    id: "trail_sluice2_salt",
    kind: "trail",
    halfWidth: 3.4,
    shoulder: 8,
    nodes: [
      n(185, 115, 2.7),
      n(173, 126, 2.28),
      n(161, 134, 1.98),
      n(152, 146, 1.74),
      n(149, 162, 1.56),
      n(151, 180, 1.44),
      n(152, 200, 1.36),
      n(150, 222, 1.3),
      n(147, 244, 1.27),
      n(143, 262, 1.26),
      n(132, 278, 1.25),
      n(112, 290, 1.24),
      n(88, 296, 1.22),
      n(62, 297, 1.2),
      n(36, 296, 1.17),
      n(10, 294, 1.13),
      n(-16, 291, 1.08),
      n(-42, 287, 1.02),
      n(-68, 281, 0.96),
      n(-90, 270, 0.9),
      n(-100, 262, 0.82),
      n(-100, 260, 0.8),
      n(-106, 272, 0.86),
      n(-112, 282, 0.94),
      n(-115, 290, 1)
    ]
  },
  // ── SZOSA (Nowy Brzeg ↔ Stary Przypław, y ≈ 5.6..6.35; sucha przy wodzie 3) ─
  {
    id: "road_stary_nowy_brzeg",
    kind: "road",
    halfWidth: 6.2,
    shoulder: 11,
    nodes: [
      n(-10, -324, 6.2),
      n(4, -318, 6.04),
      n(26, -310, 5.92),
      n(52, -303, 5.8),
      n(80, -296, 5.72),
      n(108, -289, 5.64),
      n(136, -284, 5.6),
      n(164, -279, 5.6),
      n(192, -274, 5.62),
      n(218, -268, 5.9),
      n(240, -262, 6.2),
      n(258, -256, 6.35),
      n(274, -250, 6.35)
    ]
  },
  // ── KOLEJ (zjazd z Nowego Brzegu do stacji; 2.7? nie — 3.32..6.35) ─────────
  {
    id: "rail_nowy_brzeg_stacja",
    kind: "rail",
    halfWidth: 3.6,
    shoulder: 6.5,
    nodes: [
      n(262, -212, 6.35),
      n(263, -192, 6),
      n(262, -170, 5.5),
      n(258, -150, 4.9),
      n(250, -130, 4.38),
      n(240, -110, 3.98),
      n(232, -92, 3.74),
      n(227, -74, 3.56),
      n(228, -56, 3.45),
      n(232, -42, 3.44),
      n(236, -30, 3.5),
      n(240, -18, 3.68),
      n(244, -8, 3.9),
      n(248, 0, 4),
      n(252, 8, 4),
      n(255, 13, 4)
    ]
  },
  // ── GROBLE WYSOKIE (causeway, y ≈ 5.05..6.3; dostępne przy wodzie 3) ───────
  {
    // Śluza 1 → Brama Północna
    id: "causeway_sluice1_brama",
    kind: "causeway",
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-145, -225, 5.3),
      n(-161, -214, 5.14),
      n(-178, -200, 5.07),
      n(-192, -184, 5.05),
      n(-197, -176, 5.2),
      n(-200, -165, 5.5)
    ]
  },
  {
    // Brama Północna → wyspa Kościoła (Zakrystia) — grobla od północy (y ≈ 5.2)
    id: "causeway_brama_kosciol",
    kind: "causeway",
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-208, -157, 5.3),
      n(-215, -161, 5.08),
      n(-226, -157, 5.06),
      n(-236, -148, 5.05),
      n(-243, -137, 5.05),
      n(-248, -125, 5.06),
      n(-250, -113, 5.15),
      n(-250, -101, 5.55),
      n(-250, -90, 6.1),
      n(-250, -84, 6.3),
      n(-250, -76, 6.3)
    ]
  },
  {
    // Kościół → Wyspa Dzwonnicy
    id: "causeway_kosciol_dzwonnica",
    kind: "causeway",
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-260, -85, 6),
      n(-267, -88, 5.25),
      n(-274, -92, 5.07),
      n(-281, -95, 5.07),
      n(-287, -98, 5.3),
      n(-291, -100, 5.7),
      n(-294, -101, 6.2)
    ]
  },
  {
    // Dzwonnica → grzbiet południowy (Dzwonnik / zegarek)
    id: "causeway_dzwonnica_poludnie",
    kind: "causeway",
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-300, -112, 6.3),
      n(-296, -118, 5.6),
      n(-294, -123, 5.06),
      n(-293, -127, 5.06),
      n(-291, -133, 5.3),
      n(-288, -138, 6)
    ]
  },
  {
    // Dzwonnica → Kapliczki Nocą (zachodni grzbiet)
    id: "causeway_dzwonnica_kapliczki",
    kind: "causeway",
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-294, -89, 5.45),
      n(-291, -81, 5.1),
      n(-288, -73, 5.05),
      n(-285, -65, 5.2),
      n(-282, -58, 5.6)
    ]
  },
  {
    // Kapliczki Nocą → Wyspa Promu (zachodni cypel)
    id: "causeway_kapliczki_prom",
    kind: "causeway",
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-287, -57.5, 5.55),
      n(-294, -59, 5.12),
      n(-301, -60, 5.05),
      n(-308, -61, 5.1),
      n(-314, -61, 5.45)
    ]
  },
  {
    // Kościół (krzyż) → Wyspa Południowa
    id: "causeway_kosciol_poludniowa",
    kind: "causeway",
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-251, -24, 5.3),
      n(-253, -13, 5.08),
      n(-255, -2, 5.05),
      n(-257, 7, 5.08),
      n(-259, 15, 5.2),
      n(-261, 21, 5.38)
    ]
  },
  // ── NISKIE PRZEJŚCIA (dyke, y ≈ 2.84..3.6; dostępne dopiero przy wodzie 2) ─
  {
    // grzbiet Dzwonnicy → Kępa Kluczyka
    id: "dyke_dzwonnica_kluczyk",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-285, -49, 3.55),
      n(-287, -44, 3.3),
      n(-289, -38, 2.9),
      n(-291, -33, 2.84),
      n(-293, -29, 3.55)
    ]
  },
  {
    // Kościół (południe) → Kępa Barku
    id: "dyke_kosciol_barku",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-234, -35, 3.6),
      n(-232, -30, 3.3),
      n(-230, -25, 2.9),
      n(-227, -20, 2.84),
      n(-226, -18, 3.55)
    ]
  },
  {
    // Kępa Barku → Kępa Wschodnia
    id: "dyke_barku_wschodnia",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-220, -13, 3.35),
      n(-214, -8, 2.9),
      n(-208, -3, 2.85),
      n(-202, 2, 2.9),
      n(-197, 5, 3.55)
    ]
  },
  {
    // Kępa Wschodnia → Kępa Trzciny (długa kładka na palach)
    id: "dyke_wschodnia_trzciny",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-187, -5, 3.5),
      n(-181, -13, 2.95),
      n(-175, -21, 2.87),
      n(-169, -29, 2.85),
      n(-164, -36, 2.85),
      n(-159, -43, 2.9),
      n(-155, -48, 3.05),
      n(-151, -54, 3.55)
    ]
  },
  {
    // Wyspa Południowa → Kępa Promu
    id: "dyke_poludniowa_promu",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-280, 22.6, 3.4),
      n(-285, 23, 3.1),
      n(-290, 23.2, 2.9),
      n(-296, 23.6, 2.86),
      n(-302, 23.9, 2.88),
      n(-307, 24, 3.1),
      n(-310, 24, 3.5)
    ]
  },
  {
    // Kępa Promu → Kępa Kluczyka
    id: "dyke_promu_kluczyk",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-307.5, 12.8, 3.35),
      n(-304, 4, 2.92),
      n(-301, -4, 2.86),
      n(-299, -11, 2.85),
      n(-297, -17, 2.87),
      n(-295, -22, 3.05),
      n(-294, -27, 3.55)
    ]
  },
  {
    // Kępa Promu → Kępa Rzeczna
    id: "dyke_promu_rzeczna",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-322, 17, 3.3),
      n(-327, 13.5, 2.92),
      n(-332, 10, 2.86),
      n(-337, 6.5, 2.88),
      n(-341, 3.8, 3.05),
      n(-344, 1.5, 3.45)
    ]
  },
  {
    // grzbiet Dzwonnicy → Kępa Zachodnia
    id: "dyke_dzwonnica_rybacka",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-303, -133.6, 3.55),
      n(-308, -132.4, 3.05),
      n(-314, -131, 2.9),
      n(-321, -129.4, 2.86),
      n(-327, -127.8, 2.86),
      n(-332, -126.4, 3.05),
      n(-336, -125, 3.5)
    ]
  },
  {
    // Kościół → Wyspa Rybacka
    id: "dyke_kosciol_rybacy",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-237, -102, 3.6),
      n(-235, -105, 3.2),
      n(-232, -109, 2.92),
      n(-229, -112, 2.88),
      n(-228, -115, 3.35),
      n(-227, -117, 3.55)
    ]
  },
  {
    // Wyspa Rybacka → Kępa Kładki
    id: "dyke_rybacy_kladki",
    kind: "dyke",
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-224, -121, 3.4),
      n(-221, -124, 2.9),
      n(-217, -129, 2.86),
      n(-215, -132, 3.1),
      n(-214, -134, 3.55)
    ]
  },
  // ── PIERŚCIEŃ ZEWNĘTRZNY: dojazdy do siedmiu nowych regionów ───────────────
  {
    // Stary Przypław → podjazd Sanatorium (sucha przy wodzie 3)
    id: "road_stary_sanatorium",
    kind: "road",
    halfWidth: 3.6,
    shoulder: 9,
    nodes: [
      n(-13, -300, 6.2),
      n(-24, -297, 6.9),
      n(-40, -298, 7.8),
      n(-62, -306, 8.2),
      n(-82, -322, 7.95),
      n(-100, -344, 7.8),
      n(-120, -367, 6.9),
      n(-142, -388, 6),
      n(-168, -408, 5.75),
      n(-196, -425, 6),
      n(-222, -438, 6.9),
      n(-248, -448, 8.1),
      n(-272, -455, 9.1),
      n(-292, -459, 9.4)
    ]
  },
  {
    // Stary Przypław → pochylnia na koronę Zapory 47 (sucha przy wodzie 3)
    id: "road_stary_elektrownia",
    kind: "road",
    halfWidth: 3.6,
    shoulder: 9,
    nodes: [
      n(26, -310, 5.93),
      n(31, -322, 7.2),
      n(33, -338, 7.8),
      n(32, -356, 7.7),
      n(28, -378, 7.65),
      n(24, -405, 7.4),
      n(24, -430, 6.7),
      n(30, -455, 6.4),
      n(42, -478, 6.6),
      n(55, -500, 7.4),
      n(62, -520, 9),
      n(56, -538, 10.6),
      n(42, -549, 11.2),
      n(20, -554, 11.2),
      n(-6, -556, 11.2)
    ]
  },
  {
    // Nowy Brzeg → brama Bazy R-47 (sucha przy wodzie 3)
    id: "road_nowy_brzeg_radar",
    kind: "road",
    halfWidth: 4,
    shoulder: 9.5,
    nodes: [
      n(284, -278, 6.35),
      n(306, -284, 6.35),
      n(330, -292, 6.9),
      n(352, -304, 7.2),
      n(374, -321, 6.6),
      n(396, -340, 6),
      n(418, -358, 5.9),
      n(440, -376, 6.6),
      n(462, -394, 8),
      n(484, -410, 9.6),
      n(500, -421, 10.4),
      n(512, -430, 10.6)
    ]
  },
  {
    // Nasyp od zwrotnicy przy stacji do portalu tunelu (3.5..4.5; suchy przy wodzie 2)
    id: "rail_stacja_tunel",
    kind: "rail",
    halfWidth: 3.4,
    shoulder: 6.5,
    nodes: [
      n(248, 0, 4),
      n(252, -8, 3.95),
      n(260, -15, 3.9),
      n(271, -19, 3.86),
      n(284, -22, 3.84),
      n(300, -25, 3.76),
      n(320, -28, 3.62),
      n(344, -31, 3.52),
      n(370, -34, 3.5),
      n(398, -37, 3.55),
      n(424, -39.5, 3.75),
      n(448, -41.4, 4.1),
      n(470, -42.3, 4.45),
      n(490, -42.4, 4.5),
      n(521, -42.4, 4.5)
    ]
  },
  {
    // Wyspa Promu → Odwrócony Las (kładka 5.1; sucha przy wodzie 3)
    id: "causeway_prom_las",
    kind: "causeway",
    halfWidth: 2.4,
    shoulder: 4.6,
    nodes: [
      n(-327, -64, 5.9),
      n(-334, -67, 5.35),
      n(-343, -72, 5.12),
      n(-356, -81, 5.1),
      n(-372, -93, 5.1),
      n(-390, -106, 5.1),
      n(-408, -118, 5.12),
      n(-428, -130, 5.2),
      n(-448, -141, 5.25),
      n(-468, -152, 5.3),
      n(-488, -164, 5.35),
      n(-506, -174, 5.4)
    ]
  },
  {
    // Odwrócony Las: pętla kładek w głąb bagna
    id: "causeway_las_petla",
    kind: "causeway",
    halfWidth: 1.9,
    shoulder: 4.2,
    nodes: [
      n(-506, -174, 5.4),
      n(-520, -177, 5.35),
      n(-533, -184, 5.3),
      n(-545, -196, 5.25),
      n(-560, -208, 5.2),
      n(-578, -214, 5.2),
      n(-596, -206, 5.2),
      n(-604, -190, 5.2),
      n(-596, -172, 5.2),
      n(-578, -160, 5.2),
      n(-558, -153, 5.25),
      n(-538, -152, 5.3),
      n(-520, -158, 5.35),
      n(-506, -174, 5.4)
    ]
  },
  {
    // Brama ZK „Solnik” → brama cmentarna (3.1+; dostępna przy wodzie 2)
    id: "trail_wiezienie_cmentarz",
    kind: "trail",
    halfWidth: 3,
    shoulder: 7.5,
    nodes: [
      n(-304, 197, 6.6),
      n(-318, 208, 6.4),
      n(-345, 225, 6.1),
      n(-368, 243, 4.3),
      n(-388, 262, 3.3),
      n(-408, 282, 3.1),
      n(-430, 303, 3.1),
      n(-450, 324, 3.4),
      n(-468, 344, 4.3),
      n(-484, 361, 5.4),
      n(-498, 374, 6.1),
      n(-502, 386, 6.3),
      n(-512, 402, 6.5),
      n(-526, 418, 6.6)
    ]
  },
  {
    // Cmentarzysko Barek → Osada „Mielizna” (dostępna przy wodzie 1)
    id: "trail_barki_osada",
    kind: "trail",
    halfWidth: 3,
    shoulder: 7.5,
    nodes: [
      n(300, 281, 0.9),
      n(318, 294, 0.95),
      n(345, 306, 1.05),
      n(372, 319, 1.05),
      n(398, 331, 1.05),
      n(424, 343, 1.1),
      n(448, 354, 1.25),
      n(470, 363, 1.8),
      n(488, 370, 2.6),
      n(502, 376, 2.9)
    ]
  },
  // ── DRUGI BRZEG: dojazdy do pięciu regionów za dawną granicą świata ────────
  {
    // Wyrobiska → Katedra: grobla pielgrzymów (1.0..1.3; zalana przy wodzie 2, sucha przy 1)
    id: "causeway_wyrobiska_katedra",
    kind: "causeway",
    halfWidth: 3.2,
    shoulder: 7,
    nodes: [
      n(-115, 290, 1),
      n(-110, 330, 1),
      n(-98, 400, 1),
      n(-82, 500, 1),
      n(-66, 600, 1.05),
      n(-52, 700, 1.1),
      n(-43, 800, 1.15),
      n(-40, 880, 1.3),
      n(-40, 930, 1.9),
      n(-40, 962, 2.8),
      n(-40, 990, 3.2)
    ]
  },
  {
    // Szosa do Bazy R-47 → Lustrzane Miasto (sucha przy wodzie 3)
    id: "road_radar_widmo",
    kind: "road",
    halfWidth: 4,
    shoulder: 9.5,
    nodes: [
      n(440, -376, 6.6),
      n(468, -368, 6.7),
      n(505, -360, 6.6),
      n(548, -362, 6.4),
      n(592, -380, 6.2),
      n(632, -412, 6),
      n(668, -454, 5.9),
      n(702, -502, 5.85),
      n(740, -552, 5.85),
      n(782, -604, 5.9),
      n(826, -660, 6.1),
      n(868, -712, 6.3),
      n(906, -752, 6.4),
      n(938, -786, 6.4),
      n(962, -808, 6.4)
    ]
  },
  {
    // Sanatorium → Obiekt 04 (sucha przy wodzie 3)
    id: "road_sanatorium_bunkier",
    kind: "road",
    halfWidth: 3.8,
    shoulder: 9,
    nodes: [
      n(-304, -466, 9.4),
      n(-344, -462, 9.3),
      n(-386, -470, 8.4),
      n(-432, -492, 7.2),
      n(-482, -522, 6.4),
      n(-536, -558, 6),
      n(-596, -600, 5.9),
      n(-660, -648, 5.9),
      n(-724, -694, 6.1),
      n(-790, -740, 6.8),
      n(-850, -778, 7.7),
      n(-900, -806, 8.3),
      n(-936, -826, 8.6),
      n(-952, -838, 8.6)
    ]
  },
  {
    // Korona Zapory 47 → rozstaj na drodze do Obiektu 04 (sucha przy wodzie 3)
    id: "road_zapora_bunkier",
    kind: "road",
    halfWidth: 3.4,
    shoulder: 9,
    nodes: [
      n(-6, -556, 11.2),
      n(-60, -558, 11.2),
      n(-96, -566, 10.4),
      n(-132, -586, 8.6),
      n(-176, -606, 7),
      n(-232, -622, 6.2),
      n(-300, -632, 5.9),
      n(-376, -634, 5.8),
      n(-452, -626, 5.8),
      n(-528, -610, 5.85),
      n(-596, -600, 5.9)
    ]
  },
  {
    // Plac przy tunelu → zachodni przyczółek mostu (2.95+; dostępna przy wodzie 2)
    id: "trail_tunel_most",
    kind: "trail",
    halfWidth: 3.4,
    shoulder: 8,
    nodes: [
      n(498, -30, 4.5),
      n(508, -10, 4.2),
      n(528, 14, 3.6),
      n(556, 40, 3.2),
      n(596, 62, 3),
      n(650, 78, 2.95),
      n(716, 88, 2.95),
      n(782, 98, 2.95),
      n(846, 112, 3),
      n(900, 130, 3.6),
      n(938, 146, 5.2),
      n(966, 160, 7)
    ]
  },
  {
    // Zejście z przyczółka na dno wąwozu, rumowisko w poprzek koryta i podejście na wschodni brzeg
    id: "trail_most_wawoz",
    kind: "trail",
    halfWidth: 3,
    shoulder: 6,
    nodes: [
      n(966, 160, 7),
      n(970, 142, 6.4),
      n(984, 126, 5),
      n(1004, 118, 3.7),
      n(1026, 124, 3.1),
      n(1048, 134, 2.9),
      n(1072, 138, 2.8),
      n(1094, 134, 2.75),
      n(1114, 128, 2.8),
      n(1136, 128, 3.1),
      n(1158, 134, 4.2),
      n(1178, 146, 6),
      n(1194, 160, 7)
    ]
  },
  {
    // Lustrzane Miasto → most (3.1 w dolinie: przejezdna przy wodzie 2)
    id: "trail_widmo_most",
    kind: "trail",
    halfWidth: 3.4,
    shoulder: 8,
    nodes: [
      n(988, -806, 6.4),
      n(1002, -764, 6.5),
      n(1020, -712, 6.4),
      n(1038, -652, 5.6),
      n(1052, -590, 4),
      n(1060, -520, 3.2),
      n(1058, -430, 3.05),
      n(1044, -330, 3.05),
      n(1022, -230, 3.05),
      n(998, -130, 3.05),
      n(978, -40, 3.1),
      n(962, 40, 3.6),
      n(954, 100, 5.4),
      n(966, 160, 7)
    ]
  },
  {
    // Cmentarz → Solna Pustynia (fosa na -1.25: przejście dopiero przy wodzie 0)
    id: "trail_cmentarz_pustynia",
    kind: "trail",
    halfWidth: 3,
    shoulder: 8,
    nodes: [
      n(-526, 418, 6.6),
      n(-546, 436, 6),
      n(-572, 462, 4.3),
      n(-606, 500, 2.1),
      n(-650, 552, 0.95),
      n(-706, 612, 0.75),
      n(-762, 670, 0.6),
      n(-812, 726, -0.3),
      n(-856, 776, -1.25),
      n(-900, 822, -1.2),
      n(-944, 862, -0.5),
      n(-986, 894, 0.3),
      n(-1008, 908, 0.7)
    ]
  },
  {
    // Wyrobiska → rozstaj na trakcie do Pustyni
    id: "trail_wyrobiska_pustynia",
    kind: "trail",
    halfWidth: 3,
    shoulder: 8,
    nodes: [
      n(-110, 330, 1),
      n(-146, 372, 0.95),
      n(-204, 424, 0.85),
      n(-286, 486, 0.8),
      n(-384, 548, 0.75),
      n(-490, 602, 0.7),
      n(-600, 646, 0.65),
      n(-694, 668, 0.6),
      n(-762, 670, 0.6)
    ]
  }
];
var FLAT_SPOTS = [
  { id: "village", x: -10, z: -324, radius: 26, shoulder: 14, height: 6.2 },
  { id: "nowy_brzeg", x: 262, z: -248, radius: 52, shoulder: 30, height: 6.35 },
  { id: "station_yard", x: 252, z: 12, radius: 14, shoulder: 10, height: 4 },
  { id: "prison_court", x: -304, z: 170, radius: 18, shoulder: 12, height: 3.4 },
  { id: "peron_zachodni", x: 232, z: 7, radius: 8, shoulder: 6, height: 3.6 },
  { id: "monolith", x: 20, z: 130, radius: 5, shoulder: 9, height: -0.56 },
  { id: "salt_hub", x: -115, z: 290, radius: 14, shoulder: 10, height: 1 },
  { id: "port_spit", x: 258, z: 246, radius: 9, shoulder: 6, height: 4.2 },
  { id: "arch_church", x: -250, z: -76, radius: 8, shoulder: 8, height: 6.25 },
  { id: "sluice_1", x: -145, z: -225, radius: 5.5, shoulder: 6, height: 5.3 },
  { id: "sluice_2", x: 185, z: 115, radius: 5.5, shoulder: 6, height: 2.7 },
  { id: "sluice_3", x: -100, z: 260, radius: 5.5, shoulder: 6, height: 0.8 },
  { id: "tunnel_yard", x: 495, z: -37, radius: 21, shoulder: 14, height: 4.5 },
  { id: "sanatorium_yard", x: SANATORIUM_YARD.x, z: SANATORIUM_YARD.z - 6, radius: 42, shoulder: 26, height: 9.4 },
  { id: "radar_yard", x: RADAR_YARD.x, z: RADAR_YARD.z, radius: 40, shoulder: 26, height: 10.6 },
  { id: "cemetery_gate", x: CEMETERY_GATE.x, z: CEMETERY_GATE.z, radius: 7, shoulder: 9, height: 6.15 },
  { id: "fishing_mound", x: FISHING_MOUND.x, z: FISHING_MOUND.z, radius: 9, shoulder: 12, height: 2.9 },
  { id: "katedra_nawa", x: CATHEDRAL_POS.x, z: CATHEDRAL_POS.z, radius: 48, shoulder: 26, height: 3.2 },
  { id: "katedra_dziedziniec", x: -40, z: 996, radius: 18, shoulder: 16, height: 3.2 },
  { id: "widmo_rynek", x: MIRROR_SQUARE.x, z: MIRROR_SQUARE.z, radius: 50, shoulder: 34, height: 6.4 },
  { id: "bunkier_plac", x: -952, z: -862, radius: 44, shoulder: 30, height: 8.6 },
  { id: "most_zachod", x: 968, z: 160, radius: 9, shoulder: 10, height: 7 },
  { id: "most_wschod", x: 1196, z: 160, radius: 9, shoulder: 10, height: 7 },
  { id: "wieza_czasu", x: TIME_TOWER.x, z: TIME_TOWER.z, radius: 22, shoulder: 26, height: 0.8 }
];
var CORRIDORS = RAW_CORRIDORS.map((c) => {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const nd of c.nodes) {
    if (nd.x < minX) minX = nd.x;
    if (nd.z < minZ) minZ = nd.z;
    if (nd.x > maxX) maxX = nd.x;
    if (nd.z > maxZ) maxZ = nd.z;
  }
  const outer = c.halfWidth + c.shoulder;
  return { ...c, outer, bbMinX: minX - outer, bbMinZ: minZ - outer, bbMaxX: maxX + outer, bbMaxZ: maxZ + outer };
});
var REGION_COUNT = REGION_ORDER.length;
function makeInternal() {
  return {
    height: 0,
    baseHeight: 0,
    bestRegion: 0,
    bestT: Infinity,
    weights: new Array(REGION_COUNT).fill(0),
    wild: 0,
    trail: 0,
    road: 0,
    rail: 0,
    causeway: 0,
    dyke: 0,
    path: 0,
    flat: 0
  };
}
var scratch = makeInternal();
function evalCorridor(c, x, z) {
  const nodes = c.nodes;
  let bestD2 = Infinity;
  let bestH = 0;
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    let t = len2 > 0 ? ((x - a.x) * abx + (z - a.z) * abz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestH = a.h + (b.h - a.h) * t;
    }
  }
  const outer2 = c.outer * c.outer;
  if (bestD2 >= outer2) return NaN;
  const d = Math.sqrt(bestD2);
  const blend = 1 - smoothstep(c.halfWidth, c.outer, d);
  if (blend <= 0) return NaN;
  corridorBlendTmp = blend;
  return bestH;
}
var corridorBlendTmp = 0;
function sampleInternal(x, z, out) {
  out.bestRegion = 0;
  out.bestT = Infinity;
  out.wild = 0;
  out.trail = 0;
  out.road = 0;
  out.rail = 0;
  out.causeway = 0;
  out.dyke = 0;
  out.path = 0;
  out.flat = 0;
  let wsum = 0;
  let hsum = 0;
  let outerGuard = 1;
  for (let i = 0; i < REGION_COUNT; i++) {
    if (i === INNER_REGION_COUNT) outerGuard = smoothstep(1, 1.2, out.bestT);
    const def = REGION_DEFS[REGION_ORDER[i]];
    const dx = x - def.center.x;
    const dz = z - def.center.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    let t = dist / def.radius;
    let far = 1;
    if (i >= FAR_REGION_START) {
      if (t > 1.5) {
        out.weights[i] = 0;
        continue;
      }
      if (t > 0.62) t *= 1 + (fbm(x * 95e-4 + i * 3.7, z * 95e-4 - i * 5.3, 3, 205) - 0.5) * 0.5 * smoothstep(0.62, 0.8, t);
      far = smoothstep(702, 740, Math.max(Math.abs(x), Math.abs(z)));
    }
    if (t < out.bestT) {
      out.bestT = t;
      out.bestRegion = i;
    }
    let w = 0;
    if (t < 1.1) {
      w = 1 - smoothstep(0.74, 1.1, t);
      if (i >= INNER_REGION_COUNT) w *= outerGuard * far;
    }
    out.weights[i] = w;
    if (w > 0) {
      wsum += w;
      hsum += w * REGION_FIELDS[i](x, z, t);
    }
  }
  if (wsum < 1) {
    const ww = 1 - wsum;
    wsum += ww;
    hsum += ww * fieldWild(x, z);
    out.wild = ww;
  }
  let h = hsum / wsum;
  for (let i = 0; i < CORRIDORS.length; i++) {
    const c = CORRIDORS[i];
    if (x < c.bbMinX || x > c.bbMaxX || z < c.bbMinZ || z > c.bbMaxZ) continue;
    corridorBlendTmp = 0;
    const ch = evalCorridor(c, x, z);
    if (Number.isNaN(ch)) continue;
    const b = corridorBlendTmp;
    h += (ch - h) * b;
    switch (c.kind) {
      case "trail":
        if (b > out.trail) out.trail = b;
        break;
      case "road":
        if (b > out.road) out.road = b;
        break;
      case "rail":
        if (b > out.rail) out.rail = b;
        break;
      case "causeway":
        if (b > out.causeway) out.causeway = b;
        break;
      case "dyke":
        if (b > out.dyke) out.dyke = b;
        break;
    }
  }
  for (let i = 0; i < FLAT_SPOTS.length; i++) {
    const f = FLAT_SPOTS[i];
    const dx = x - f.x;
    const dz = z - f.z;
    const outer = f.radius + f.shoulder;
    if (Math.abs(dx) >= outer || Math.abs(dz) >= outer) continue;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= outer) continue;
    const b = 1 - smoothstep(f.radius, outer, d);
    if (b > 0) {
      h += (f.height - h) * b;
      if (b > out.flat) out.flat = b;
    }
  }
  h += mountainRim(x, z);
  out.baseHeight = h;
  out.path = Math.max(out.trail, out.road, out.rail, out.causeway, out.dyke);
  const microAmp = 1 - 0.86 * Math.max(out.path, out.flat * 0.4);
  const micro = (fbm(x * 0.17 + 31.7, z * 0.17 - 17.3, 2, 7) - 0.5) * 0.14 * microAmp;
  out.height = h + micro;
}
function getTerrainHeight(x, z) {
  sampleInternal(x, z, scratch);
  return scratch.height;
}

// ../../.local/temporary/check_heights.ts
var pts = [
  ["b1a", -160, -150],
  ["b1b", -140, -110],
  ["b1c", -120, -70],
  ["b1d", -130, -20],
  ["b1e", -160, 20],
  ["b1f", -190, 40],
  ["b1g", -150, 60],
  ["b1h", -110, 40],
  ["b1i", -90, 0],
  ["b1j", -100, -50],
  ["b1k", -125, -110],
  ["b2a", 60, -160],
  ["b2b", 100, -140],
  ["b2c", 130, -100],
  ["b2d", 140, -50],
  ["b2e", 110, 0],
  ["b2f", 70, 20],
  ["b2g", 30, 0],
  ["b2h", 20, -60],
  ["b2i", 30, -120],
  ["b3a", -80, -140],
  ["b3b", -40, -100],
  ["b3c", -20, -40],
  ["b3d", -40, 10],
  ["b3e", -80, 20],
  ["b3f", -110, -20],
  ["b3g", -100, -80],
  ["v1", -16, -330],
  ["v2", 8, -332],
  ["v3", 12, -322],
  ["v4", -22, -316],
  ["v5", 34, -300],
  ["v6", 24, -290],
  ["v7", 70, -300],
  ["t1", 140, -282],
  ["t2", 238, -261],
  ["t3", 288, -248],
  ["t4", 300, -252],
  ["t5", 310, -256],
  ["t6", 276, -214],
  ["t7", 248, -230],
  ["s1", -328, -482],
  ["s2", -270, -474],
  ["s3", -334, -468],
  ["z1", 56, -536],
  ["z2", -6, -554],
  ["z3", -6, -546],
  ["r1", 492, -452],
  ["r2", 540, -442],
  ["r3", 462, -394],
  ["o1", -980, -872],
  ["o2", -926, -858],
  ["o3", -880, -794],
  ["m1", 950, -820],
  ["m2", 1010, -820],
  ["m3", 930, -840],
  ["m4", 990, -790],
  ["tr1", -432, -492],
  ["tr2", -444, -500]
];
for (const [n2, x, z] of pts) console.log(n2, x, z, getTerrainHeight(x, z).toFixed(2));
