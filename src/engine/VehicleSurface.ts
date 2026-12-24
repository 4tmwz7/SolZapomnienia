/**
 * Po czym jedzie auto gracza. Tanie zapytanie z danych dróg — silnik woła je ok. 10 razy na sekundę.
 */
import { CITY_SQUARES, cityAreaAt, inCity, nearestStreet } from '../data/cityStreets';
import { CAPITAL_LINK_ROADS } from '../data/linkRoads';
import { HIGHWAY_X, HIGHWAY_Z_END, HIGHWAY_Z_START } from './HighwayZoneBuilder';
import { isInsideMountainBounds, MOUNTAIN_ROAD } from './MountainZoneBuilder';
import { PROMENADE, townStreetEdge } from './SeasidePlan';
import { pierDeck, SEA_ZONE_X, seaDepth, seaRoadDistance } from './SeaBuilder';
import { sampleTerrain } from './Terrain';
import { roadEdge } from './landTerrain';
import { inMassif, lineHit, massifHeight, queryRoadLine, ROAD_HALF, snowCover } from './massifTerrain';
import { nearRoadDistance } from './wildTerrain';
import { ROAD_X } from '../data/airport';
import type { SurfaceId } from './VehiclePhysics';

/** dojazd na lotnisko i pas startowy */
function onAirfield(x: number, z: number): boolean {
  if (Math.abs(x - ROAD_X) < 6 && z > -9330 && z < -7300) return true;
  return x > 3290 && x < 5520 && Math.abs(z + 9600) < 24;
}

function onLinkRoad(x: number, z: number): boolean {
  if (x < 0 || x > 1720 || z > -1380 || z < -2520) return false;
  for (const road of CAPITAL_LINK_ROADS) {
    for (let i = 1; i < road.length; i++) {
      const ax = road[i - 1][0], az = road[i - 1][1];
      const dx = road[i][0] - ax, dz = road[i][1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < 6.6) return true;
    }
  }
  return false;
}

/** Serpentyna na szczyt: szuter. */
function onMountainRoad(x: number, z: number): boolean {
  for (let i = 0; i < MOUNTAIN_ROAD.length; i++) {
    const p = MOUNTAIN_ROAD[i];
    if (Math.abs(p.x - x) < 5 && Math.abs(p.z - z) < 5) return true;
  }
  return false;
}

export function surfaceAt(x: number, z: number, groundY: number): SurfaceId {
  if (x < SEA_ZONE_X) {
    if (pierDeck(x, z) !== null) return 'cobble';
    if (seaRoadDistance(x, z) < 5.6) return 'asphalt';
    if (townStreetEdge(x, z) < 0.3) return 'asphalt';
    if (Math.abs(x - PROMENADE.x) < PROMENADE.half && z > PROMENADE.z0 && z < PROMENADE.z1) return 'cobble';
    const d = seaDepth(x, z);
    if (d > 0) return 'mud';
    if (d > -3.2) return 'sand';
  }
  if (seaRoadDistance(x, z) < 5.6 || onLinkRoad(x, z) || onAirfield(x, z)) return 'asphalt';
  if (z <= HIGHWAY_Z_START && z >= HIGHWAY_Z_END) {
    const dx = Math.abs(x - HIGHWAY_X);
    if (dx <= 7.2) return 'asphalt';
    if (dx <= 9.8) return 'gravel';
  }
  if (isInsideMountainBounds(x, z)) {
    if (onMountainRoad(x, z)) return 'gravel';
    return groundY > 320 ? 'rock' : 'grass';
  }
  if (inMassif(x, z)) {
    if (queryRoadLine(x, z) && lineHit.d <= ROAD_HALF + 0.6) return 'asphalt';
    if (groundY > 1490) {
      const gx = (massifHeight(x + 3, z) - groundY) / 3, gz = (massifHeight(x, z + 3) - groundY) / 3, slope = Math.hypot(gx, gz);
      if (snowCover(x, z, groundY, slope, gz / Math.hypot(slope, 1)) > 0.4) return 'snow';
    }
    return groundY > 1450 ? 'rock' : 'grass';
  }
  if (inCity(x, z)) {
    const s = nearestStreet(x, z, 30);
    if (s && s.dist <= s.street.width / 2 + 0.6) {
      return s.street.kind === 'uliczka' && cityAreaAt(x, z)?.style === 'oldtown' ? 'cobble' : 'asphalt';
    }
    for (const q of CITY_SQUARES) if (Math.hypot(x - q.x, z - q.z) < q.r) return q.kind === 'rondo' ? 'asphalt' : 'cobble';
    const style = cityAreaAt(x, z)?.style;
    return style === 'park' || style === 'green' || style === 'allotments' || style === 'suburb' ? 'grass' : 'cobble';
  }
  const wild = nearRoadDistance(x, z);
  if (wild.d <= wild.half + 0.3) return wild.half > 3 ? 'asphalt' : 'gravel';
  if (roadEdge(x, z) <= 0.4) return 'gravel';
  // stara dolina: trakty i groble z próbki terenu
  if (x > -900 && x < 900 && z > -900 && z < 700) {
    const t = sampleTerrain(x, z);
    if (t.roadBlend > 0.6 || t.causewayBlend > 0.6) return 'cobble';
    if (t.dykeBlend > 0.5 || t.trailBlend > 0.5 || t.railBlend > 0.5) return 'gravel';
  }
  return 'grass';
}
