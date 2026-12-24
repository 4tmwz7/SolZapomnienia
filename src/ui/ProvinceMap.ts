/**
 * Mapa województwa poza doliną: wspólny rysunek dla arkusza [M] i minimapy.
 * Podkład (rzeźba, lasy, pola, jeziora) liczy się raz z prawdziwego terenu gry,
 * a drogi, ulice i dzielnice są rysowane wektorowo, więc zostają ostre w każdej skali.
 */
import { villageLots, villageStreets } from '../data/villages';
import { CAPITAL_LINK_ROADS } from '../data/linkRoads';
import {
  CAPITAL_WORLD_HALF,
  PROVINCE_VILLAGES,
} from '../engine/CapitalWorldBuilder';
import { AIRPORT_MAP } from '../data/airport';
import { CITY_AREAS, CITY_OUTLINE, CITY_RAIL, CITY_RING, CITY_RIVER, CITY_SQUARES, CITY_STREETS } from '../data/cityStreets';
import { CROP_COLORS, CROP_KINDS, cropAt, LAND_PONDS, LAND_RIVER, LAND_STREAMS, LAND_WOODS } from '../data/landscape';
import { MASSIF_LAKES, MASSIF_PEAKS, MASSIF_PLACES, MASSIF_ROADS, MASSIF_TRAILS } from '../data/massif';
import { WILD_FORESTS, WILD_LAKES, WILD_PLACES, WILD_RIVERS, WILD_ROADS } from '../data/wildlands';
import { SEA_MAP } from '../engine/SeaBuilder';
import { TOWN_STREETS, townLots } from '../engine/SeasidePlan';
import { MOUNTAIN_ROAD } from '../engine/MountainZoneBuilder';
import { getTerrainHeight } from '../engine/Terrain';

type Ctx = CanvasRenderingContext2D;
type Proj = (v: number) => number;

const N = 420;
let base: HTMLCanvasElement | null = null;

const STYLE_COLOR: Record<string, string> = {
  center: '#c9a98a',
  blocks: '#c3bba9',
  industry: '#a79f95',
  commerce: '#c7b48c',
  suburb: '#bdb99f',
  park: '#7f9b62',
  oldtown: '#c98f6e',
  green: '#93a56c',
  allotments: '#a3ad74',
};

const TRAIL_COLOR: Record<string, string> = { czerwony: '#c43b2b', niebieski: '#2f63a8', zielony: '#2f7a3c', zolty: '#d9a514' };

function getBase(): HTMLCanvasElement {
  if (base) return base;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d')!;
  const img = c.createImageData(N, N);
  const cell = (CAPITAL_WORLD_HALF * 2) / N;
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) h[j * N + i] = getTerrainHeight((i + 0.5) * cell - CAPITAL_WORLD_HALF, (j + 0.5) * cell - CAPITAL_WORLD_HALF);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const q = j * N + i;
      const x = (i + 0.5) * cell - CAPITAL_WORLD_HALF;
      const z = (j + 0.5) * cell - CAPITAL_WORLD_HALF;
      let rgb: number[];
      const crop = cropAt(x, z);
      if (crop) {
        // z 30 km pojedyncze łany to szum, więc tylko lekko barwią wspólny ton pól
        const c0 = CROP_COLORS[CROP_KINDS.indexOf(crop)];
        rgb = [176 + (((c0 >> 16) & 255) - 150) * 0.3, 164 + (((c0 >> 8) & 255) - 135) * 0.24, 108 + ((c0 & 255) - 65) * 0.24];
      } else {
        const t = Math.min(1, Math.max(0, h[q] / 700));
        const rock = Math.min(1, Math.max(0, (h[q] - 700) / 900));
        rgb = [122 + 88 * t + 14 * rock, 134 + 56 * t + 32 * rock, 94 + 84 * t + 44 * rock];
      }
      // barwy wysokości: doliny zielone i ciemniejsze, wyżyny jaśniejsze i cieplejsze
      const up = Math.min(1, Math.max(0, h[q] / 130));
      rgb = [rgb[0] * (0.84 + 0.25 * up), rgb[1] * (0.95 + 0.1 * up), rgb[2] * (0.88 + 0.12 * up)];
      // cień zboczy: na wzgórzach podbity, w wysokich górach łagodny
      const soft = 110 + 310 * Math.min(1, Math.max(0, (h[q] - 140) / 200));
      const l = h[j * N + Math.max(0, i - 1)] - h[j * N + Math.min(N - 1, i + 1)];
      const u = h[Math.max(0, j - 1) * N + i] - h[Math.min(N - 1, j + 1) * N + i];
      const s = 1 + Math.max(-0.34, Math.min(0.26, -(l + u) / soft));
      for (let k = 0; k < 3; k++) img.data[q * 4 + k] = Math.min(255, rgb[k] * s);
      img.data[q * 4 + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return (base = cv);
}

export function drawProvince(
  ctx: Ctx,
  px: Proj,
  pz: Proj,
  k: number,
  view: readonly [number, number, number, number],
  /** false: podkład (barwy i rzeźbę) narysował już wołający */
  ground = true,
): void {
  const H = CAPITAL_WORLD_HALF;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if (ground) ctx.drawImage(getBase(), px(-H), pz(-H), H * 2 * k, H * 2 * k);

  const seen = (x0: number, z0: number, x1: number, z1: number): boolean => x1 >= view[0] && x0 <= view[2] && z1 >= view[1] && z0 <= view[3];
  const box = (x0: number, z0: number, x1: number, z1: number, color: string): void => {
    if (!seen(x0, z0, x1, z1)) return;
    ctx.fillStyle = color;
    ctx.fillRect(px(x0), pz(z0), (x1 - x0) * k, (z1 - z0) * k);
  };

  ctx.lineCap = 'butt';
  ctx.fillStyle = '#4f7f99';
  ctx.strokeStyle = '#3a5f75';
  ctx.lineWidth = 1;
  const path = (pts: ReadonlyArray<readonly [number, number]>, close = false): void => {
    ctx.beginPath();
    pts.forEach(([x, z], n) => (n === 0 ? ctx.moveTo(px(x), pz(z)) : ctx.lineTo(px(x), pz(z))));
    if (close) ctx.closePath();
  };
  // ── lasy, jeziora i rzeki ──
  ctx.fillStyle = 'rgba(62,92,52,.62)';
  for (const f of [...WILD_FORESTS, ...LAND_WOODS]) { path(f.poly, true); ctx.fill(); }
  ctx.fillStyle = '#4f7f99';
  for (const l of [...WILD_LAKES, ...LAND_PONDS]) {
    if (!seen(l.x - l.r, l.z - l.r, l.x + l.r, l.z + l.r)) continue;
    path(l.poly, true);
    ctx.fill();
    ctx.stroke();
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = '#4f7f99';
  for (const v of [...WILD_RIVERS, { ...LAND_RIVER, width: 22 }, ...LAND_STREAMS.map((q) => ({ ...q, width: 7 }))]) {
    path(v.pts);
    ctx.lineWidth = Math.max(v.width > 10 ? 2 : 1, v.width * k);
    ctx.stroke();
  }
  // ── drogi leśne, polne i kolejka ──
  for (const v of WILD_ROADS) {
    path(v.pts);
    ctx.setLineDash(v.kind === 'kolejka' ? [5, 3] : []);
    ctx.strokeStyle = v.kind === 'szosa' ? '#7a5a34' : v.kind === 'kolejka' ? '#4a4038' : '#c4ad7c';
    ctx.lineWidth = Math.max(v.kind === 'szosa' ? 2.6 : 1.3, (v.kind === 'szosa' ? 13 : 6) * k);
    ctx.stroke();
    if (v.kind === 'szosa') { ctx.strokeStyle = '#efe0b6'; ctx.lineWidth = Math.max(1.2, 9 * k); ctx.stroke(); }
  }
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  for (const p of WILD_PLACES) {
    if (!seen(p.x, p.z, p.x, p.z)) continue;
    ctx.fillStyle = '#efe6d2';
    ctx.strokeStyle = '#7a3b22';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px(p.x), pz(p.z) - 5.5);
    ctx.lineTo(px(p.x) + 5, pz(p.z) + 3.5);
    ctx.lineTo(px(p.x) - 5, pz(p.z) + 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // ── morze, plaża i kurort ──
  const coast = SEA_MAP.coast;
  if (view[0] < -10300) {
    ctx.beginPath();
    ctx.moveTo(px(-H), pz(-H));
    for (const [x, z] of coast) ctx.lineTo(px(x), pz(z));
    ctx.lineTo(px(-H), pz(H));
    ctx.closePath();
    ctx.fillStyle = '#4f7f99';
    ctx.fill();
    ctx.beginPath();
    coast.forEach(([x, z], i) => (i === 0 ? ctx.moveTo(px(x + 38), pz(z)) : ctx.lineTo(px(x + 38), pz(z))));
    ctx.strokeStyle = '#e8d6a0';
    ctx.lineWidth = Math.max(1.6, 76 * k);
    ctx.stroke();
    for (const [line, width, color] of [[SEA_MAP.promenade, 10, '#b98f6c'], [SEA_MAP.pier, 7, '#7a5a3c']] as const) {
      ctx.beginPath();
      ctx.moveTo(px(line[0][0]), pz(line[0][1]));
      ctx.lineTo(px(line[1][0]), pz(line[1][1]));
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.4, width * k);
      ctx.stroke();
    }
  }

  // ── miasteczko nad morzem: ulice i domy ──
  if (view[0] < -10100) {
    ctx.lineCap = 'round';
    for (const s of TOWN_STREETS) {
      ctx.beginPath();
      ctx.moveTo(px(s.x0), pz(s.z0));
      ctx.lineTo(px(s.x1), pz(s.z1));
      ctx.strokeStyle = '#f4ead0';
      ctx.lineWidth = Math.max(0.8, s.width * k);
      ctx.stroke();
    }
    if (k > 0.08) for (const l of townLots()) box(l.x - l.d / 2, l.z - l.w / 2, l.x + l.d / 2, l.z + l.w / 2, '#b0785a');
  }

  // ── lotnisko ──
  const { runway: rw, apron: ap } = AIRPORT_MAP;
  box(rw.x0 - 60, rw.z0 - 90, rw.x1 + 60, ap.z1 + 60, '#a9b27c');
  box(ap.x0, ap.z0, ap.x1, ap.z1, '#c9c4b6');
  const half = Math.max(rw.width / 2, 1.5 / k);
  box(rw.x0, rw.z0 - half, rw.x1, rw.z0 + half, '#55534e');

  for (const v of PROVINCE_VILLAGES) {
    ctx.fillStyle = ground ? '#b98f6c' : 'rgba(185,143,108,.38)';
    ctx.beginPath();
    ctx.arc(px(v.x), pz(v.z), Math.max(1.5, 118 * k), 0, Math.PI * 2);
    ctx.fill();
    if (k < 0.03) continue;
    ctx.strokeStyle = '#e8d9b0';
    ctx.lineWidth = Math.max(0.8, 6.4 * k);
    for (const s of villageStreets(v)) {
      path(s.map(([x, z]) => [v.x + x, v.z + z] as [number, number]));
      ctx.stroke();
    }
    if (k > 0.08) for (const l of villageLots(v)) box(v.x + l.x - 4.6, v.z + l.z - 4, v.x + l.x + 4.6, v.z + l.z + 4, '#8a4a38');
  }

  // ── Solnogród: prawdziwy obrys, dzielnice, rzeka i ulice ──
  const near = k > 0.15;
  path(CITY_OUTLINE, true);
  ctx.fillStyle = STYLE_COLOR.suburb;
  ctx.fill();
  // pierwszeństwo ma początek listy, więc malujemy od końca
  for (const a of [...CITY_AREAS].reverse()) {
    path(a.poly, true);
    ctx.fillStyle = STYLE_COLOR[a.style] ?? STYLE_COLOR.suburb;
    ctx.fill();
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  path(CITY_RIVER.pts);
  ctx.strokeStyle = '#4f7f99';
  ctx.lineWidth = Math.max(2, CITY_RIVER.width * k);
  ctx.stroke();
  path(CITY_RIVER.island, true);
  ctx.fillStyle = STYLE_COLOR.oldtown;
  ctx.fill();
  for (const major of [false, true]) {
    ctx.strokeStyle = major ? '#f3ead2' : near ? '#ddd2b8' : 'rgba(239,229,204,.6)';
    for (const v of CITY_STREETS) {
      if ((v.kind === 'aleja' || v.kind === 'bulwar') !== major) continue;
      if (v.kind === 'uliczka' && k < 0.06) continue;
      path(v.pts);
      ctx.lineWidth = Math.max(near ? 1.4 : major ? 1.1 : 0.45, v.width * k);
      ctx.stroke();
    }
  }
  for (const q of CITY_SQUARES) {
    ctx.beginPath();
    ctx.arc(px(q.x), pz(q.z), Math.max(1.6, q.r * k), 0, Math.PI * 2);
    ctx.fillStyle = '#e6d9b6';
    ctx.fill();
  }
  path(CITY_RAIL);
  ctx.strokeStyle = '#4a4038';
  ctx.lineWidth = Math.max(1, 5 * k);
  ctx.setLineDash([5, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  // ── masyw: jeziora, drogi, szlaki, szczyty ──
  for (const l of MASSIF_LAKES) {
    path(l.poly, true);
    ctx.fillStyle = l.id === 'czarne' ? '#27485c' : '#3f7f80';
    ctx.strokeStyle = '#1f3c4c';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
  }
  for (const v of MASSIF_ROADS) {
    path(v.pts);
    ctx.strokeStyle = '#7a5a34';
    ctx.lineWidth = Math.max(2.2, 12 * k);
    ctx.stroke();
    ctx.strokeStyle = '#efe0b6';
    ctx.lineWidth = Math.max(1, 8 * k);
    ctx.stroke();
  }
  ctx.setLineDash([4, 3]);
  for (const v of MASSIF_TRAILS) {
    path(v.pts);
    ctx.strokeStyle = TRAIL_COLOR[v.color];
    ctx.lineWidth = Math.max(1.3, 4 * k);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const mark = (x: number, z: number, r: number, fill: string): void => {
    ctx.beginPath();
    ctx.moveTo(px(x), pz(z) - r);
    ctx.lineTo(px(x) + r * 0.95, pz(z) + r * 0.7);
    ctx.lineTo(px(x) - r * 0.95, pz(z) + r * 0.7);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#efe6d2';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
  };
  for (const p of MASSIF_PEAKS) mark(p.x, p.z, p.h >= 2000 ? 7 : 4.5, '#3a2c22');
  if (k > 0.06) for (const p of MASSIF_PLACES) mark(p.x, p.z, 4, '#9c4e2e');

  // ── obwodnica, łączniki, A-47 i serpentyny ──
  const roads = (width: number, color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    path(CITY_RING, true);
    ctx.moveTo(px(10), pz(-555));
    ctx.lineTo(px(10), pz(-2485));
    for (const road of [...CAPITAL_LINK_ROADS, SEA_MAP.road, AIRPORT_MAP.road]) road.forEach(([x, z], i) => (i === 0 ? ctx.moveTo(px(x), pz(z)) : ctx.lineTo(px(x), pz(z))));
    ctx.stroke();
  };
  const w = Math.max(2, 24 * k);
  roads(w + 1.8, '#5b3d22');
  roads(w, '#e2ae55');
  ctx.strokeStyle = '#f0e2c0';
  ctx.lineWidth = Math.max(1.1, 7 * k);
  ctx.beginPath();
  for (let i = 0; i < MOUNTAIN_ROAD.length; i += 4) {
    const p = MOUNTAIN_ROAD[i];
    if (i === 0) ctx.moveTo(px(p.x), pz(p.z));
    else ctx.lineTo(px(p.x), pz(p.z));
  }
  ctx.stroke();
  ctx.restore();
}
