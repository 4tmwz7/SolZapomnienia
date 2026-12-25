/**
 * Minimapa plenerowa. Teren, drogi i budynki składają się rzadko w większy arkusz (`sheet`), a co
 * klatkę tylko przesuwa się go, obraca i skaluje; na wierzch idą trasa, znaczniki i strzałka gracza.
 * Pieszo: północ u góry. Za kierownicą: kierunek jazdy u góry, auto niżej, a kadr rośnie z prędkością.
 */
import { cityAreaAt, inCity, nearestStreet } from '../data/cityStreets';
import { AIRPORT_NAME, inAirport } from '../data/airport';
import { MASSIF_AREA, MASSIF_PEAKS, MASSIF_PLACES } from '../data/massif';
import { WILD_FORESTS, WILD_PLACES } from '../data/wildlands';
import { ARTIFACTS, ECHOES, FAST_TRAVEL_STOPS, INTERIORS, REGIONS } from '../data/world';
import { CAPITAL_FARM_FIELDS, CAPITAL_SERVICE_SPOTS, PROVINCE_VILLAGES } from '../engine/CapitalWorldBuilder';
import { cityFootprints, CITY_CELLS, BLOCK } from '../engine/CityPlan';
import { MOUNTAIN_SUMMIT } from '../engine/MountainZoneBuilder';
import { navRoute, type NavTurn } from '../engine/NavRoute';
import { gameStore } from '../systems/GameStore';
import { WORLD_HALF_SIZE, type GameSnapshot } from '../types/game';
import { coastX, seaTownGap } from '../engine/SeaBuilder';
import { BANDSHELL, FUNFAIR, MARKET, PORT, PROMENADE, SPA, TOWN_STREETS } from '../engine/SeasidePlan';
import { drawProvince } from './ProvinceMap';
import { drawRelief, reliefReady, reliefVersion, stepRelief, type ReliefLayer } from './ReliefTiles';
import { drawSatelliteTiles, getSatelliteMap, satelliteVersion } from './SatelliteMap';

/** To, czego nie ma w stanie gry: liczniki auta i kamera. */
export interface DriveView {
  /** m/s */
  speed: number;
  rpm: number;
  gear: number;
  reversing: boolean;
  handbrake: boolean;
}
export interface MapView {
  drive: DriveView | null;
  flying: boolean;
  /** Wysokość awionetki; bez niej podpis podaje wysokość gruntu. */
  altitude?: number;
  /** kierunek od celu do kamery */
  camYaw: number;
}

/** jednostki rysowania; rozmiar na ekranie zależy od wysokości okna (minimapCssSize) */
export const MINIMAP_SIZE = 230;
const HALF = MINIMAP_SIZE / 2;
const SATELLITE_SIZE = 256;
/** zasięg od środka do krawędzi [m] */
const RANGE_WALK = 130;
const RANGE_DRIVE = 165;
const RANGE_FAST = 430;
const RANGE_FLY = 1700;
/** o ile auto stoi poniżej środka */
const AHEAD = HALF * 0.42;
const INK = '#2b2620';
const PAPER = 'rgba(236,229,210,0.94)';
const ROUTE = '#d6452c';

/** Bok minimapy w pikselach CSS — ta sama reguła co `--ms` w stylach. */
export function minimapCssSize(): number {
  return Math.min(440, Math.max(210, window.innerHeight * 0.25));
}

export const formatDistance = (m: number): string => (m < 995 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0).replace('.', ',')} km`);

interface Building { pts: Array<readonly [number, number]> }

export class Minimap {
  private range = RANGE_WALK;
  /** obrót mapy: 0 = północ u góry */
  private turn = 0;
  private ahead = 0;
  private last = 0;
  private readonly sheet = document.createElement('canvas');
  /** środek arkusza, jego skala i to, z czego powstał */
  private sx = NaN;
  private sz = NaN;
  private sk = 1;
  private sheetKey = '';
  private sheetAt = 0;
  private readonly buildings = new Map<string, Building[]>();
  private missingBlocks = false;

  /** Rysuje mapę w `canvas`; wołać co kilkadziesiąt milisekund. */
  draw(canvas: HTMLCanvasElement, s: GameSnapshot, view: MapView, rotate: boolean): void {
    const css = minimapCssSize();
    const backing = Math.round(css * Math.min(2, window.devicePixelRatio || 1));
    if (canvas.width !== backing || canvas.height !== backing) canvas.width = canvas.height = backing;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const now = performance.now();
    const dt = Math.min(0.25, (now - this.last) / 1000);
    const jumped = dt >= 0.25 || Math.hypot(s.playerX - this.sx, s.playerZ - this.sz) > 4000;
    this.last = now;

    // ── kadr ──
    const drive = view.drive;
    const speed = drive?.speed ?? 0;
    const pace = Math.min(1, Math.max(0, (speed - 6) / 30));
    const rangeTo = view.flying ? RANGE_FLY : drive ? RANGE_DRIVE + (RANGE_FAST - RANGE_DRIVE) * pace : RANGE_WALK;
    const heading = gameStore.getPlayerHeading();
    const follow = rotate && (!!drive || view.flying);
    // (sin h, cos h) ma pokazywać w górę ekranu
    const turnTo = follow ? heading - Math.PI : 0;
    const ease = (rate: number): number => (jumped ? 1 : 1 - Math.exp(-rate * dt));
    this.range *= Math.exp(Math.log(rangeTo / this.range) * ease(1.3));
    this.ahead += ((follow ? AHEAD : 0) - this.ahead) * ease(3);
    const diff = Math.atan2(Math.sin(turnTo - this.turn), Math.cos(turnTo - this.turn));
    this.turn += diff * ease(7);

    const k = HALF / this.range;
    const cy = HALF + this.ahead;
    const cos = Math.cos(this.turn), sin = Math.sin(this.turn);
    /** świat → arkusz minimapy (już obrócony) */
    const X = (x: number, z: number): number => HALF + ((x - s.playerX) * cos - (z - s.playerZ) * sin) * k;
    const Y = (x: number, z: number): number => cy + ((x - s.playerX) * sin + (z - s.playerZ) * cos) * k;

    // ── podkład ──
    const dpr = backing / MINIMAP_SIZE;
    this.compose(s, dpr, now, view.flying);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1c261c';
    ctx.fillRect(0, 0, backing, backing);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(HALF, cy);
    ctx.rotate(this.turn);
    const m = k / this.sk;
    ctx.scale(m, m);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    const side = this.sheet.width / dpr;
    ctx.drawImage(this.sheet, (this.sx - s.playerX) * this.sk - side / 2, (this.sz - s.playerZ) * this.sk - side / 2, side, side);
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.route(ctx, X, Y, k);
    this.icons(ctx, s, X, Y, view.flying ? 0.4 : Math.min(1, 0.55 + k * 0.5));
    this.targets(ctx, s, X, Y, cy);
    this.player(ctx, cy, heading + this.turn, view, k);
    this.frame(ctx, k);
  }

  /** Składa arkusz na nowo, gdy gracz odjechał od jego środka, zmieniła się skala albo doszły kafle. */
  private compose(s: GameSnapshot, dpr: number, now: number, flying: boolean): void {
    const k = HALF / this.range;
    // obrócony kwadrat z autem przesuniętym w dół sięga tak daleko od gracza
    const reach = Math.hypot(HALF, HALF + this.ahead) / k;
    const valley = Math.max(Math.abs(s.playerX), Math.abs(s.playerZ)) - reach * 1.3 < WORLD_HALF_SIZE;
    const province = Math.max(Math.abs(s.playerX), Math.abs(s.playerZ)) + reach * 1.3 > 780;
    const R = reach * 1.28;
    const box = [s.playerX - R, s.playerZ - R, s.playerX + R, s.playerZ + R] as const;
    const wanted: ReliefLayer[] = this.range > 620 ? ['far'] : ['far', 'near'];
    if (province) stepRelief(wanted, box, s.playerX, s.playerZ, 3);
    if (valley) {
      drawSatelliteTiles(null, 'near', s.waterLevel, (x) => x, (z) => z, 1, box, [s.playerX, s.playerZ], 3);
    }

    const zoom = k / this.sk;
    const away = Math.hypot(s.playerX - this.sx, s.playerZ - this.sz);
    const key = `${s.waterLevel}|${dpr.toFixed(2)}`;
    const stale = key !== this.sheetKey || !(away < reach * 0.24) || zoom > 1.22 || zoom < 0.86;
    const version = `${reliefVersion}|${satelliteVersion}`;
    const fresh = version !== this.version || this.missingBlocks;
    if (!stale && !(fresh && now - this.sheetAt > 320)) return;

    this.version = version;
    this.sheetKey = key;
    this.sheetAt = now;
    this.sx = s.playerX;
    this.sz = s.playerZ;
    this.sk = k;
    const half = R * k;
    const px = Math.ceil(half * 2 * dpr);
    if (Math.abs(this.sheet.width - px) > 2) this.sheet.width = this.sheet.height = px;
    const ctx = this.sheet.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mid = this.sheet.width / dpr / 2;
    const X = (x: number): number => mid + (x - this.sx) * k;
    const Z = (z: number): number => mid + (z - this.sz) * k;
    ctx.fillStyle = '#93a56c';
    ctx.fillRect(0, 0, mid * 2, mid * 2);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (province) {
      const fine = wanted.includes('near');
      const full = fine && reliefReady('near', box);
      if (!full) drawRelief(ctx, 'far', 'color', X, Z, box);
      if (fine) drawRelief(ctx, 'near', 'color', X, Z, box);
      drawProvince(ctx, X, Z, k, box, false);
      if (!fine || full) drawRelief(ctx, fine ? 'near' : 'far', 'shade', X, Z, box);
      else {
        // gruby cień tylko tam, gdzie nie ma jeszcze dokładnego
        drawRelief(ctx, 'near', 'shade', X, Z, box);
      }
    }
    if (valley) {
      const w = WORLD_HALF_SIZE;
      ctx.drawImage(getSatelliteMap(s.waterLevel, SATELLITE_SIZE), X(-w), Z(-w), w * 2 * k, w * 2 * k);
      drawSatelliteTiles(ctx, 'near', s.waterLevel, X, Z, k, box, [s.playerX, s.playerZ], 0);
    }
    this.missingBlocks = false;
    if (!flying && k > 0.2) this.city(ctx, X, Z, k, box, now + 5);
  }
  private version = '';

  /** Obrysy budynków Solnogrodu. Bloki planują się leniwie, więc brakujące dochodzą w kolejnych arkuszach. */
  private city(ctx: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number, k: number, box: readonly [number, number, number, number], until: number): void {
    const i0 = Math.max(CITY_CELLS.i0, Math.floor(box[0] / BLOCK)), i1 = Math.min(CITY_CELLS.i1, Math.floor(box[2] / BLOCK));
    const j0 = Math.max(CITY_CELLS.j0, Math.floor(box[1] / BLOCK)), j1 = Math.min(CITY_CELLS.j1, Math.floor(box[3] / BLOCK));
    const cells: Array<[number, number, number]> = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells.push([Math.hypot((i + 0.5) * BLOCK - this.sx, (j + 0.5) * BLOCK - this.sz), i, j]);
    cells.sort((a, b) => a[0] - b[0]);
    const path = new Path2D();
    for (const [, i, j] of cells) {
      const id = `${i}:${j}`;
      let list = this.buildings.get(id);
      if (!list) {
        if (performance.now() > until) {
          this.missingBlocks = true;
          continue;
        }
        list = [];
        for (const r of cityFootprints(i, j)) {
          const x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2;
          // bryła z sąsiedniej komórki narysuje się u siebie
          if (Math.floor(x / BLOCK) !== i || Math.floor(z / BLOCK) !== j) continue;
          const ux = r.ux ?? 1, uz = r.uz ?? 0;
          const hx = r.hx ?? (r.x1 - r.x0) / 2, hz = r.hz ?? (r.z1 - r.z0) / 2;
          if (hx * hz < 6) continue;
          list.push({ pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + ux * hx * a - uz * hz * b, z + uz * hx * a + ux * hz * b] as const) });
        }
        this.buildings.set(id, list);
      }
      for (const b of list) {
        b.pts.forEach(([x, z], n) => (n ? path.lineTo(X(x), Z(z)) : path.moveTo(X(x), Z(z))));
        path.closePath();
      }
    }
    // cień od strony południowo-wschodniej daje bryłom odrobinę wysokości
    ctx.save();
    ctx.translate(Math.min(1.4, 3 * k), Math.min(1.4, 3 * k));
    ctx.fillStyle = 'rgba(38,30,24,0.35)';
    ctx.fill(path);
    ctx.restore();
    ctx.fillStyle = '#8a7667';
    ctx.fill(path);
    ctx.strokeStyle = '#54453b';
    ctx.lineWidth = Math.min(1, 0.4 + k * 0.5);
    ctx.stroke(path);
  }

  private route(ctx: CanvasRenderingContext2D, X: (x: number, z: number) => number, Y: (x: number, z: number) => number, k: number): void {
    if (!navRoute.active) return;
    const { xs, zs, cum } = navRoute;
    const end = navRoute.at + (MINIMAP_SIZE * 1.6) / k;
    const p = { x: 0, z: 0, tx: 0, tz: 0 };
    ctx.beginPath();
    if (navRoute.ahead(0, p)) ctx.moveTo(X(p.x, p.z), Y(p.x, p.z));
    for (let i = navRoute.seg; i < xs.length; i++) {
      ctx.lineTo(X(xs[i], zs[i]), Y(xs[i], zs[i]));
      if (cum[i] > end) break;
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    const w = Math.max(3.4, Math.min(6.5, 11 * k));
    ctx.strokeStyle = 'rgba(255,246,222,0.95)';
    ctx.lineWidth = w + 2.4;
    ctx.stroke();
    ctx.strokeStyle = ROUTE;
    ctx.lineWidth = w;
    ctx.stroke();
  }

  private readonly label = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void => {
    ctx.lineJoin = 'round';
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 3;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = INK;
    ctx.fillText(text, x, y);
  };

  private icons(ctx: CanvasRenderingContext2D, s: GameSnapshot, X: (x: number, z: number) => number, Y: (x: number, z: number) => number, size: number): void {
    const S = MINIMAP_SIZE;
    const spot = (x: number, z: number, pad = 6): [number, number] | null => {
      const a = X(x, z), b = Y(x, z);
      return a < -pad || a > S + pad || b < -pad || b > S + pad ? null : [a, b];
    };
    const dot = (x: number, z: number, r: number, fill: string, ring: string, w = 1): void => {
      const p = spot(x, z);
      if (!p) return;
      ctx.fillStyle = fill;
      ctx.strokeStyle = ring;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(p[0], p[1], r * size, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    /** kwadracik z literą, czytelniejszy niż sam kolor */
    const badge = (x: number, z: number, r: number, fill: string, text: string, ink = '#f7efdc'): void => {
      const p = spot(x, z);
      if (!p) return;
      const h = r * size;
      ctx.fillStyle = fill;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1;
      ctx.fillRect(p[0] - h, p[1] - h, h * 2, h * 2);
      ctx.strokeRect(p[0] - h, p[1] - h, h * 2, h * 2);
      if (!text || h < 3.6) return;
      ctx.font = `700 ${(h * 1.5).toFixed(1)}px 'IBM Plex Mono', monospace`;
      ctx.fillStyle = ink;
      ctx.fillText(text, p[0], p[1] + 0.6);
    };

    dot(MOUNTAIN_SUMMIT.x, MOUNTAIN_SUMMIT.z, 4, '#f2e8cf', INK);
    const kinds: Record<string, [string, string, string?]> = {
      cpn: ['#d9781f', 'P'], farm_hq: ['#5f8f3a', 'G'], salt_exchange: ['#d8e6f2', 'S', '#24354a'], garage_find: ['#c23d2e', 'W'],
    };
    for (const sp of CAPITAL_SERVICE_SPOTS) {
      const [fill, text, ink] = kinds[sp.kind] ?? ['#e8bd55', 'Z', '#3a2a10'];
      badge(sp.x, sp.z, 5, fill, text, ink);
    }
    // wejścia do budynków i metra („M”)
    for (const def of Object.values(INTERIORS)) {
      if (!s.exploration && def.accessibleAtWater < s.waterLevel) continue;
      const metro = def.theme === 'underground_city';
      badge(def.exteriorX, def.exteriorZ, metro ? 6 : 3.2, metro ? '#b83624' : '#e6dec8', metro ? 'M' : '');
    }
    for (const stop of FAST_TRAVEL_STOPS) {
      if (s.exploration || stop.accessibleAtWater >= s.waterLevel) dot(stop.x, stop.z, 3.6, '#e6dec8', '#9c4e2e', 2);
    }
    for (const a of ARTIFACTS) {
      if (a.interiorId || a.hiddenUntilSonar || (!s.exploration && a.accessibleAtWater < s.waterLevel) || s.collectedArtifacts.includes(a.id)) continue;
      dot(a.x, a.z, 2.8, '#9c4e2e', '#e6dec8');
    }
    for (const e of ECHOES) {
      if (e.interiorId || (!s.exploration && e.accessibleAtWater < s.waterLevel) || s.heardEchoes.includes(e.id)) continue;
      dot(e.x, e.z, 2.8, '#6e8f63', '#e6dec8');
    }

    // ── nazwy: najpierw bliższe, kolejne ustępują miejsca ──
    ctx.textBaseline = 'alphabetic';
    ctx.font = "600 9px 'IBM Plex Mono', monospace";
    const names: Array<[string, number, number]> = [
      ...Object.values(REGIONS).map((r) => [r.name, r.center.x, r.center.z] as [string, number, number]),
      ...PROVINCE_VILLAGES.map((v) => [v.name, v.x, v.z] as [string, number, number]),
      ...WILD_PLACES.map((v) => [v.name.split(/[(,]/)[0].trim(), v.x, v.z] as [string, number, number]),
      ...MASSIF_PLACES.map((v) => [v.name, v.x, v.z] as [string, number, number]),
    ];
    const taken: Array<[number, number, number, number]> = [[HALF - 11, HALF + this.ahead - 12, HALF + 11, HALF + this.ahead + 12], [0, S - 16, 74, S], [HALF + Math.sin(this.turn) * (HALF - 11) - 12, HALF - Math.cos(this.turn) * (HALF - 11) - 12, HALF + Math.sin(this.turn) * (HALF - 11) + 12, HALF - Math.cos(this.turn) * (HALF - 11) + 12]];
    const near: Array<[number, string, number, number]> = [];
    for (const [text, x, z] of names) {
      const p = spot(x, z, 0);
      if (p) near.push([Math.hypot(p[0] - HALF, p[1] - HALF), text, p[0], p[1]]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (const [, text, x, y] of near.slice(0, 7)) {
      const lines: string[] = [];
      for (const word of text.split(' ')) {
        const last = lines[lines.length - 1];
        if (last !== undefined && last.length + word.length < 18) lines[lines.length - 1] = `${last} ${word}`;
        else lines.push(word);
      }
      const w = Math.max(...lines.map((t) => ctx.measureText(t).width)) / 2 + 3;
      const cx = Math.min(S - w, Math.max(w, x));
      const h = lines.length * 10;
      const top = [y - 8 - h + 10, y + 16].find((t) => {
        const b = [cx - w, t - 9, cx + w, t - 9 + h] as const;
        return b[1] > 2 && b[3] < S - 2 && !taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
      });
      if (top === undefined) continue;
      taken.push([cx - w, top - 9, cx + w, top - 9 + h]);
      lines.forEach((t, i) => this.label(ctx, t, cx, top + i * 10));
    }
  }

  /** Cele i łódź: poza kadrem siadają na krawędzi i mówią, jak daleko. */
  private targets(ctx: CanvasRenderingContext2D, s: GameSnapshot, X: (x: number, z: number) => number, Y: (x: number, z: number) => number, cy: number): void {
    const S = MINIMAP_SIZE;
    if (s.activeTarget) {
      ctx.strokeStyle = '#f4ecd6';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(X(s.activeTarget.x, s.activeTarget.z) - 4, Y(s.activeTarget.x, s.activeTarget.z) - 4, 8, 8);
    }
    /** przycina do ramki wzdłuż linii od gracza */
    const clip = (x: number, z: number, pad: number): [number, number, boolean] => {
      const dx = X(x, z) - HALF, dy = Y(x, z) - cy;
      const f = Math.min(1, (HALF - pad) / Math.max(1e-6, Math.abs(dx)), (dy < 0 ? cy - pad : S - pad - cy) / Math.max(1e-6, Math.abs(dy)));
      return [HALF + dx * f, cy + dy * f, f < 1];
    };
    if (s.boat && !s.boat.boarded && Math.hypot(s.boat.x - s.playerX, s.boat.z - s.playerZ) < 1500) {
      const [x, y] = clip(s.boat.x, s.boat.z, 8);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.turn - s.boat.yaw);
      ctx.fillStyle = '#9c4e2e';
      ctx.strokeStyle = '#e6dec8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 2.8, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    const pins: Array<[number, number, string]> = [];
    const taxi = s.taxi;
    if (taxi?.gpsWaypoint) pins.push([taxi.gpsWaypoint.x, taxi.gpsWaypoint.z, '#ffb830']);
    if (taxi?.activeFare) pins.push([taxi.activeFare.destX, taxi.activeFare.destZ, '#f2bd1f']);
    if (taxi?.courier) pins.push([taxi.courier.destX, taxi.courier.destZ, '#4ad6ff']);
    ctx.font = "700 9px 'IBM Plex Mono', monospace";
    ctx.textAlign = 'center';
    for (const [wx, wz, color] of pins) {
      const [x, y, out] = clip(wx, wz, 10);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#141311';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (out) {
        // grot na krawędzi pokazuje kierunek
        const a = Math.atan2(y - cy, x - HALF);
        ctx.moveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8);
        ctx.lineTo(x + Math.cos(a + 2.4) * 8, y + Math.sin(a + 2.4) * 8);
        ctx.lineTo(x + Math.cos(a - 2.4) * 8, y + Math.sin(a - 2.4) * 8);
        ctx.closePath();
      } else ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
      if (out) this.label(ctx, formatDistance(Math.hypot(wx - s.playerX, wz - s.playerZ)), Math.min(S - 24, Math.max(24, x)), y < HALF ? y + 19 : y - 12);
    }
  }

  private player(ctx: CanvasRenderingContext2D, cy: number, heading: number, view: MapView, k: number): void {
    ctx.save();
    ctx.translate(HALF, cy);
    // stożek widzenia kamery
    if (!view.flying) {
      const a = Math.PI - (view.camYaw + Math.PI + this.turn);
      ctx.save();
      ctx.rotate(a);
      const r = Math.min(58, Math.max(34, 60 * k));
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
      g.addColorStop(0, 'rgba(255,244,205,0.6)');
      g.addColorStop(1, 'rgba(255,244,205,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, -Math.PI / 2 - 0.52, -Math.PI / 2 + 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // kierunek = (sin h, cos h) w płaszczyźnie XZ, północ (−Z) u góry
    ctx.rotate(Math.PI - heading);
    ctx.scale(1.2, 1.2);
    ctx.fillStyle = '#b83624';
    ctx.strokeStyle = '#fbf4e0';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -7.5);
    ctx.lineTo(5.4, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.4, 6);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  /** Północ na krawędzi i podziałka. */
  private frame(ctx: CanvasRenderingContext2D, k: number): void {
    const S = MINIMAP_SIZE;
    // kierunek na północ w układzie ekranu: (sin turn, −cos turn)
    const nx = Math.sin(this.turn), ny = -Math.cos(this.turn);
    const f = (HALF - 11) / Math.max(Math.abs(nx), Math.abs(ny));
    const x = HALF + nx * f, y = HALF + ny * f;
    ctx.fillStyle = '#24354a';
    ctx.strokeStyle = '#efe6d2';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, 7.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = "700 9.5px 'IBM Plex Mono', monospace";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f7efdc';
    ctx.fillText('N', x, y + 0.6);
    ctx.textBaseline = 'alphabetic';

    const step = [25, 50, 100, 200, 500, 1000].find((m) => m * k >= 26) ?? 1000;
    const w = step * k;
    const by = S - 7;
    for (const [color, lw] of [[PAPER, 4], [INK, 1.4]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(7, by - 3.5);
      ctx.lineTo(7, by);
      ctx.lineTo(7 + w, by);
      ctx.lineTo(7 + w, by - 3.5);
      ctx.stroke();
    }
    ctx.font = "600 8px 'IBM Plex Mono', monospace";
    this.label(ctx, step >= 1000 ? `${step / 1000} km` : `${step} m`, 7 + w / 2, by - 4.5);
  }
}

// ── Podpis pod mapą ───────────────────────────────────────────────────────────

const insidePoly = (x: number, z: number, poly: ReadonlyArray<readonly [number, number]>): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
};

/** Miasteczko nad morzem: ulica, plac, plaża. */
function townPlace(x: number, z: number): string {
  const inside = (p: { x0: number; x1: number; z0: number; z1: number }): boolean => x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1;
  if (inside(PORT)) return 'Port rybacki';
  if (Math.abs(x - PROMENADE.x) < PROMENADE.half) return 'Deptak';
  if (x < PROMENADE.x) return x < -10700 ? 'Morze Słone' : 'Plaża „Słone Piaski”';
  let name = '', near = 7;
  for (const s of TOWN_STREETS) {
    const d = Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1));
    if (d < near) [name, near] = [s.name, d];
  }
  if (name) return name;
  if (inside(FUNFAIR)) return 'Wesołe miasteczko';
  if (inside(SPA)) return 'Dom zdrojowy';
  if (inside(BANDSHELL)) return 'Muszla koncertowa';
  if (inside(MARKET)) return 'Rynek';
  return 'Kurort „Słone Piaski”';
}

let areaKey = '';
let areaHit: { name: string; subtitle: string } | null = null;
/**
 * Okolica dla karty miejsca, gdy gracz jest poza doliną i poza miastem. Dla fabuły całe otwarte województwo to
 * jeden region `solnogrod`, więc karta pokazywała stolicę nawet na środku morza. `null` = zostaje nazwa regionu.
 */
export function areaName(x: number, z: number): typeof areaHit {
  const key = `${Math.round(x / 40)}:${Math.round(z / 40)}`;
  if (key === areaKey) return areaHit;
  areaKey = key;
  const at = (name: string, subtitle: string): typeof areaHit => (areaHit = { name, subtitle });
  if (x < -9500 && seaTownGap(x, z) < 10 && x > coastX(z) - 60) return at('Kurort „Słone Piaski”', 'Plaża · molo · deptak · wesołe miasteczko');
  if (x < coastX(z) - 5) return at('Morze Słone', 'Otwarta woda na zachód od województwa');
  if (insidePoly(x, z, MASSIF_AREA)) {
    const top = MASSIF_PEAKS.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    return at('Masyw Śpiącego Górnika', `Najbliższy szczyt: ${top.name}, ${top.h} m n.p.m.`);
  }
  if (inAirport(x, z, 40)) return at(AIRPORT_NAME, 'Pas startowy · terminal · hangary');
  if (inCity(x, z)) return (areaHit = null);
  for (const v of PROVINCE_VILLAGES) if (Math.hypot(v.x - x, v.z - z) < 320) return at(v.name, 'Wieś w województwie solnogrodzkim');
  for (const f of WILD_FORESTS) if (insidePoly(x, z, f.poly)) return at(f.name, 'Las w województwie solnogrodzkim');
  const f = CAPITAL_FARM_FIELDS;
  if (x > f.minX && x < f.maxX && z > f.minZ && z < f.maxZ) return at('Pola „Złotego Kłosa”', '203 km² ziemi gospodarstwa rolnego');
  let near = '', d = 2600;
  for (const v of PROVINCE_VILLAGES) if (Math.hypot(v.x - x, v.z - z) < d) [near, d] = [v.name, Math.hypot(v.x - x, v.z - z)];
  return at('Ziemia Solnogrodzka', near ? `Okolice: ${near}` : 'Pola, łąki i lasy województwa');
}

/** Gdzie jest gracz: ulica, miejsce, wieś, las albo region. */
export function placeName(s: GameSnapshot): string {
  const { playerX: x, playerZ: z } = s;
  if (Math.max(Math.abs(x), Math.abs(z)) < WORLD_HALF_SIZE - 300) return REGIONS[s.currentRegion]?.name ?? 'Dolina';
  const street = nearestStreet(x, z, 24);
  if (street?.street.name) return street.street.name;
  if (x < -9500 && seaTownGap(x, z) < 10) return townPlace(x, z);
  if (x < coastX(z) - 5) return 'Morze Słone';
  let best = '', near = Infinity;
  for (const [name, px, pz, r] of [
    ...WILD_PLACES.map((p) => [p.name.split(/[(,]/)[0].trim(), p.x, p.z, p.r + 60] as const),
    ...MASSIF_PLACES.map((p) => [p.name, p.x, p.z, 160] as const),
    ...PROVINCE_VILLAGES.map((v) => [v.name, v.x, v.z, 280] as const),
  ]) {
    const d = Math.hypot(px - x, pz - z);
    if (d < r && d < near) [best, near] = [name, d];
  }
  if (best) return best;
  if (inAirport(x, z, 40)) return AIRPORT_NAME;
  if (inCity(x, z)) return cityAreaAt(x, z)?.name || 'Solnogród';
  for (const f of WILD_FORESTS) if (insidePoly(x, z, f.poly)) return f.name;
  let village = '', vd = 2600;
  for (const v of PROVINCE_VILLAGES) {
    const d = Math.hypot(v.x - x, v.z - z);
    if (d < vd) [village, vd] = [v.name, d];
  }
  if (insidePoly(x, z, MASSIF_AREA)) return 'Masyw Śpiącego Górnika';
  return village ? `okolice: ${village}` : 'Ziemia Solnogrodzka';
}

const TURN_TEXT: Record<NavTurn['kind'], string> = { left: 'w lewo', right: 'w prawo', rondo: 'rondo', back: 'zawróć', goal: 'cel' };
/** strzałki manewrów, 24×24 */
export const TURN_PATH: Record<NavTurn['kind'], string> = {
  left: 'M17 21v-8a3 3 0 0 0-3-3H7M11 5 6 10l5 5',
  right: 'M7 21v-8a3 3 0 0 1 3-3h7M13 5l5 5-5 5',
  rondo: 'M12 22v-5M12 17a5 5 0 1 1 5-5M14 10l3 3 3-3',
  back: 'M17 21V9a5 5 0 0 0-10 0v7M3 12l4 4 4-4',
  goal: 'M6 22V3M6 4h12l-3 4 3 4H6',
};
export function turnText(t: NavTurn, left: number): string {
  const d = formatDistance(left);
  return t.kind === 'goal' ? `${d} do celu` : `${d} · ${TURN_TEXT[t.kind]}${t.name ? ` · ${t.name}` : ''}`;
}
