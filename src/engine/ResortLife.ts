/**
 * ResortLife.ts — życie kurortu „Słone Piaski”: plażowicze, spacerowicze, pływacy, dzieci,
 * ratownicy i sprzedawcy, pływający gracz i wypożyczony sprzęt oraz interakcje [E].
 *
 * W nocy i w deszczu plaża pustoszeje; po promenadzie chodzi jeszcze kilka osób.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createCrowd,
  summerLook,
  swimLook,
  CROWD_LIE,
  CROWD_PADDLE,
  CROWD_PLAY,
  CROWD_RUN,
  CROWD_SIT,
  CROWD_SIT_GROUND,
  CROWD_STAND,
  CROWD_SWIM,
  CROWD_WALK,
  CROWD_WAVE,
  type CrowdLook,
} from './models/CrowdKit';
import { coastX, PIER, RESORT_CENTER, RESORT_Y, SEA_Y, seaDepth } from './SeaBuilder';
import { PROMENADE, TOWN_STREETS } from './SeasidePlan';
import {
  BEACH_SPOTS,
  CAFE_TABLES,
  DECKCHAIRS,
  kayakGeometry,
  LIGHTHOUSE,
  pedaloGeometry,
  sandY,
  STALLS,
  TOWERS,
  VOLLEY,
} from './ResortBuilder';
import { applyAtmosphere } from './Shaders';
import { updateSeaAudio } from '../systems/SeaAudio';

export type SeaCraft = 'kajak' | 'rower';

export interface ResortCandidate {
  id: string;
  label: string;
  sublabel: string;
  x: number;
  z: number;
  dist: number;
}

/** Skutek interakcji — pieniądze i zdrowie rozlicza main.ts. */
export interface ResortAction {
  kicker: string;
  title: string;
  text: string;
  cost?: number;
  heal?: number;
  /** Zmiana sprzętu pływającego: nazwa = wsiadamy, null = oddajemy. */
  craft?: SeaCraft | null;
  contemplation?: boolean;
}

export interface ResortPlayer {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  swimming: boolean;
  /** Wysokość lustra, w którym pływa gracz. */
  surface: number;
  craft: SeaCraft | null;
}

interface Person {
  x: number;
  y: number;
  z: number;
  ry: number;
  scale: number;
  /** true = zostaje także wieczorem i w lekkim deszczu */
  late: boolean;
  move?: (t: number, p: Person) => void;
}

interface Spot { id: string; label: string; sublabel: string; x: number; z: number; r: number }

const TOURISTS: Array<{ name: string; x: number; z: number; ry: number; lines: string[] }> = [
  {
    name: 'Pan w słomkowym kapeluszu', x: -10611, z: 2378, ry: -1.6,
    lines: [
      '„Dwa tygodnie czekałem na skierowanie z zakładu. I co? Trzynaście dni deszczu. Dziś czternasty.”',
      '„Parawan stawiam o szóstej rano. Kto późno wstaje, ten leży przy śmietniku.”',
      '„Żona mówi, że w Bułgarii cieplej. W Bułgarii nie ma takich gofrów.”',
    ],
  },
  {
    name: 'Pani z siatką', x: -10603, z: 2420, ry: -1.9,
    lines: [
      '„Woda dziś jak zupa. Mleczna, z baru dworcowego. Zimna.”',
      '„Krem? Skarbie, ja mam maślankę. Babcia się smarowała i żyła dziewięćdziesiąt lat.”',
      '„Wczoraj widziałam fokę. Mąż twierdzi, że to był szwagier.”',
    ],
  },
  {
    name: 'Chłopiec z wiaderkiem', x: -10690, z: 2384, ry: 1.2,
    lines: [
      '„Buduję Solnogród. To ratusz. Fala już dwa razy zabrała urząd skarbowy i nikt nie płacze.”',
      '„Jak się poliże kamień, to jest słony. Sprawdziłem dziewięć kamieni.”',
    ],
  },
  {
    name: 'Wczasowicz z radiem', x: -10662, z: 2428, ry: -1.4,
    lines: [
      '„Ciii. Lecą wyniki toto-lotka. A nie, to prognoza dla rybaków. Sztorm od wtorku, czyli pewnie dzisiaj.”',
      '„Fale Radia Wolnego łapię najlepiej z leżaka. Proszę tego nigdzie nie zapisywać.”',
    ],
  },
  {
    name: 'Rybak na molu', x: -10841, z: 2402, ry: 2.9,
    lines: [
      '„Trzy godziny i jeden but. Ale lewy. Wczoraj miałem prawy, więc jutro idę na potańcówkę.”',
      '„Morze nic nie zapomina. Wszystko oddaje, tylko nie zawsze temu, kto zgubił.”',
    ],
  },
];

const STALL_MENU: Record<string, { title: string; label: string; cost: number; heal: number; text: string }> = {
  gofry: { label: 'Gofr z bitą śmietaną', title: 'Gofr z bitą śmietaną i jagodami', cost: 80, heal: 25, text: 'Śmietana na nosie, jagody na koszuli. Warto.' },
  lody: { label: 'Lody Bambino', title: 'Lody Bambino na patyku', cost: 50, heal: 15, text: 'Topnieją szybciej, niż da się je zjeść.' },
  zapiekanki: { label: 'Zapiekanka z pieczarkami', title: 'Pół metra zapiekanki', cost: 120, heal: 35, text: 'Keczup po brzegi. Pieczarek prawie dwie.' },
  ryba: { label: 'Dorsz z frytkami', title: 'Dorsz z frytkami i surówką', cost: 250, heal: 60, text: 'Na tekturowej tacce, z widokiem na to, skąd przypłynął.' },
};

const REST_LINES = [
  'Fala przychodzi, fala odchodzi. Przez kwadrans nie musisz niczego mierzyć.',
  'Sól na ustach. Tu przynajmniej wiadomo, skąd się wzięła.',
  'Ktoś woła dziecko po imieniu, ktoś trzepie koc. Zwykły dzień, jakich w Przypławiu już nie ma.',
];

export interface ResortLife {
  group: THREE.Group;
  update(t: number, dt: number, player: ResortPlayer, hour: number, rain: number): void;
  candidate(px: number, pz: number, craft: SeaCraft | null): ResortCandidate | null;
  act(id: string): ResortAction | null;
}

export function buildResortLife(): ResortLife {
  const group = new THREE.Group();
  group.name = 'resort-life';

  let seed = 1987;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const people: Person[] = [];
  const setups: Array<{ look: CrowdLook; mode: number; phase: number; speed?: number }> = [];
  const add = (look: CrowdLook, mode: number, x: number, y: number, z: number, ry: number, o: Partial<Person> & { speed?: number; phase?: number } = {}): Person => {
    const p: Person = { x, y, z, ry, scale: o.scale ?? 0.96 + rnd() * 0.08, late: o.late ?? false, move: o.move };
    people.push(p);
    setups.push({ look, mode, phase: o.phase ?? rnd() * 6.283, speed: o.speed });
    return p;
  };
  const W = -Math.PI / 2;

  // opalający się i siedzący pod parasolami
  BEACH_SPOTS.forEach(([x, z], i) => {
    for (const [k, dz] of [[0, -0.85], [1, 0.85]] as const) {
      if ((i * 3 + k * 5) % 7 < 3) continue;
      const sitting = (i + k) % 4 === 0;
      add(swimLook(rnd), sitting ? CROWD_SIT_GROUND : CROWD_LIE, x - (sitting ? 0.7 : 0.4), sandY(x, z + dz) + 0.02, z + dz, sitting ? W : W + (rnd() - 0.5) * 0.16);
    }
  });
  DECKCHAIRS.forEach(([x, z], i) => {
    if (i % 2 === 1) add(swimLook(rnd), CROWD_SIT, x, sandY(x, z) - 0.1, z, W);
  });

  // promenada i molo
  const stroll = (x: number, z0: number, z1: number, late: boolean): void => {
    const speed = 0.7 + rnd() * 0.5;
    const offset = rnd();
    const len = z1 - z0;
    add(summerLook(rnd), CROWD_WALK, x, RESORT_Y + 0.05, z0, 0, {
      late,
      speed: speed * 4.5,
      move: (t, p) => {
        const c = ((t * speed) / (len * 2) + offset) % 1;
        p.z = z0 + len * (c < 0.5 ? c * 2 : 2 - c * 2);
        p.ry = c < 0.5 ? 0 : Math.PI;
      },
    });
  };
  for (let i = 0; i < 30; i++) stroll(-10615.8 + (i % 5) * 1.4 + rnd() * 0.4, 2135 + rnd() * 60, 2660 - rnd() * 60, i % 3 === 0);
  for (let i = 0; i < 44; i++) {
    const z0 = PROMENADE.z0 + 10 + rnd() * 1300;
    stroll(-10615.8 + (i % 5) * 1.4 + rnd() * 0.4, z0, Math.min(PROMENADE.z1 - 8, z0 + 180 + rnd() * 160), i % 3 === 0);
  }
  // chodniki w mieście
  TOWN_STREETS.forEach((q, k) => {
    if (q.x0 !== q.x1) return;
    for (let i = 0; i < 26; i++) {
      const z0 = q.z0 + 8 + ((i + rnd()) / 26) * 1480;
      stroll(q.x0 + (i % 2 ? 1 : -1) * (q.width / 2 + 0.8 + rnd() * 0.9), z0, Math.min(q.z1 - 6, z0 + 90 + rnd() * 140), (i + k) % 3 === 0);
    }
  });
  for (let i = 0; i < 8; i++) {
    const speed = 0.55 + rnd() * 0.45;
    const offset = rnd();
    const x1 = -10644 - rnd() * 20;
    const x0 = -10856 + rnd() * 30;
    add(summerLook(rnd), CROWD_WALK, x1, PIER.deckY, PIER.z + (i % 2 ? 1 : -1) * (0.5 + rnd() * 1.6), 0, {
      late: i < 3,
      speed: speed * 4.5,
      move: (t, p) => {
        const c = ((t * speed) / ((x1 - x0) * 2) + offset) % 1;
        p.x = x1 - (x1 - x0) * (c < 0.5 ? c * 2 : 2 - c * 2);
        p.ry = c < 0.5 ? -Math.PI / 2 : Math.PI / 2;
      },
    });
  }
  // kawiarenka
  CAFE_TABLES.forEach(([x, z], i) => {
    add(summerLook(rnd), CROWD_SIT, x - 0.78, PIER.deckY - 0.02, z, Math.PI / 2, { late: true });
    if (i % 2 === 0) add(summerLook(rnd), CROWD_SIT, x + 0.78, PIER.deckY - 0.02, z, -Math.PI / 2);
  });

  // pływacy
  for (let i = 0; i < 44; i++) {
    let z = i < 24 ? 2170 + rnd() * 460 : 1740 + rnd() * 1380;
    if (Math.abs(z - PIER.z) < 14) z += z < PIER.z ? -16 : 16;
    const cx = -10700 - 30 - rnd() * 24;
    const rx = 3 + rnd() * 9;
    const rz = 4 + rnd() * 12;
    const w = (i % 2 ? 1 : -1) * (0.55 + rnd() * 0.3) / ((rx + rz) / 2);
    const a0 = rnd() * 6.283;
    add(swimLook(rnd), CROWD_SWIM, cx, SEA_Y, z, 0, {
      speed: 2.4 + rnd() * 1.4,
      move: (t, p) => {
        const a = a0 + t * w;
        p.x = cx + Math.cos(a) * rx;
        p.z = z + Math.sin(a) * rz;
        p.ry = Math.atan2(-Math.sin(a) * rx * w, Math.cos(a) * rz * w);
      },
    });
  }
  // chlapiący się po pas
  for (let i = 0; i < 20; i++) {
    let z = 2175 + rnd() * 450;
    if (Math.abs(z - PIER.z) < 8) z += 16;
    const x = -10700 - 7 - rnd() * 17;
    const kid = i % 4 === 0;
    const depth = seaDepth(x, z);
    add(swimLook(rnd), [CROWD_PLAY, CROWD_STAND, CROWD_WAVE, CROWD_STAND][i % 4], x, SEA_Y - Math.min(depth, kid ? 0.45 : 0.95), z, rnd() * 6.283, {
      scale: kid ? 0.66 : 1,
      speed: 4 + rnd() * 2,
    });
  }

  // siatkówka
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const x = VOLLEY.x + ((i % 3) - 1) * 3;
    const z = VOLLEY.z + side * (2.6 + ((i % 3) === 1 ? 2.4 : 0));
    add(swimLook(rnd), CROWD_PLAY, x, sandY(x, z), z, side > 0 ? Math.PI : 0, { speed: 3.2, phase: i * 1.9 });
  }

  // dzieci z zamkami z piasku
  const castles: Array<[number, number]> = [[-10689, 2386], [-10687, 2284], [-10690, 2532], [-10688, 2204], [-10686, 2452]];
  for (const [x, z] of castles) {
    for (const s of [-1, 1]) add(swimLook(rnd), CROWD_SIT_GROUND, x, sandY(x, z + s * 0.75), z + s * 0.75, s > 0 ? Math.PI : 0, { scale: 0.62 });
  }
  // biegające po mokrym piasku
  for (let i = 0; i < 6; i++) {
    const z0 = 2190 + i * 75 + rnd() * 20;
    const speed = 2.1 + rnd();
    const a0 = rnd() * 6.283;
    add(swimLook(rnd), CROWD_RUN, -10695, SEA_Y, z0, 0, {
      scale: 0.62 + rnd() * 0.08,
      speed: 11,
      move: (t, p) => {
        const a = a0 + (t * speed) / 9;
        p.x = -10694 + Math.cos(a) * 4;
        p.z = z0 + Math.sin(a) * 12;
        p.y = sandY(p.x, p.z);
        p.ry = Math.atan2(-Math.sin(a) * 4, Math.cos(a) * 12);
      },
    });
  }
  // spacer brzegiem
  for (let i = 0; i < 9; i++) {
    const speed = 0.6 + rnd() * 0.4;
    const offset = rnd();
    add(swimLook(rnd), CROWD_WALK, -10697 + (i % 3) * 1.6, SEA_Y, 2150, 0, {
      speed: speed * 4.5,
      move: (t, p) => {
        const c = ((t * speed) / 1000 + offset) % 1;
        p.z = 2150 + 500 * (c < 0.5 ? c * 2 : 2 - c * 2);
        p.ry = c < 0.5 ? 0 : Math.PI;
        p.y = Math.abs(p.z - PIER.z) < 6 ? sandY(p.x, p.z) : sandY(p.x, p.z);
      },
    });
  }
  // huśtawki i piaskownica
  for (const [i, s] of [-5.2, -2.9].entries()) {
    add(summerLook(rnd), CROWD_SIT, -10590 - 4 + s + 4, RESORT_Y + 0.2, 2293, 0, {
      scale: 0.6,
      move: (t, p) => {
        const a = Math.sin(t * 2 + i * 2.1) * 0.5;
        p.x = -10594 + s;
        p.z = 2293 + Math.sin(a) * 1.9;
        p.y = RESORT_Y + 0.24 + (1 - Math.cos(a)) * 1.9;
      },
    });
  }
  add(summerLook(rnd), CROWD_SIT_GROUND, -10593.4, RESORT_Y + 0.1, 2300, 1.2, { scale: 0.6 });

  // ratownicy na wieżach
  for (const [x, z] of TOWERS) {
    add(
      { female: false, skin: 0xb98260, top: 0xf0ead8, bottom: 0xc0392b, hair: 0x2a1d15, hat: 0xc0392b, sleeves: 1, legs: 1, hasHat: true, barefoot: true },
      CROWD_STAND, x - 0.45, sandY(x, z) + 2.51, z, W, { late: false },
    );
  }
  // sprzedawcy nawołują obok okienka
  for (const s of STALLS) {
    const y = s.id === 'wypozyczalnia' ? sandY(s.x - 2, s.z + 2.6) : RESORT_Y + 0.05;
    add(
      { female: s.id === 'gofry' || s.id === 'lody', skin: 0xd8a888, top: 0xf2efe6, bottom: 0x3b3f4a, hair: 0x4a3220, hat: 0xf2efe6, sleeves: 1, legs: 2, hasHat: true, barefoot: false },
      CROWD_WAVE, s.x - 1.9, y, s.z + 2.8, W,
    );
  }
  for (const [i, q] of TOURISTS.entries()) {
    const look = i === 2 ? swimLook(rnd) : summerLook(rnd);
    if (i === 0) Object.assign(look, { female: false, hasHat: true, hat: 0xd9b75a, legs: 1 });
    if (i === 1) Object.assign(look, { female: true, legs: 3 });
    const y = q.x < PIER.x1 && Math.abs(q.z - PIER.z) < 4 ? PIER.deckY : sandY(q.x, q.z) + (q.x > -10625 ? 0.05 : 0);
    add(look, CROWD_STAND, q.x, y, q.z, q.ry, { scale: i === 2 ? 0.66 : 1, late: i === 4 });
  }

  const crowd = createCrowd(people.length);
  setups.forEach((s, i) => crowd.dress(i, s.look, s.mode, s.phase, s.speed));
  crowd.setBounds(RESORT_CENTER.x + 100, RESORT_Y, RESORT_CENTER.z, 960);
  group.add(crowd.group);

  // zamki z piasku i piłki
  const sandMat = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xcaa868, roughness: 1 }));
  {
    const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.34, 0.42, 0.14, 12).translate(0, 0.07, 0)];
    for (const [x, z, h] of [[0.2, 0.2, 0.3], [-0.2, 0.2, 0.24], [0.2, -0.2, 0.24], [-0.2, -0.2, 0.3], [0, 0, 0.44]] as const) {
      parts.push(new THREE.CylinderGeometry(0.075, 0.095, h, 10).translate(x, 0.1 + h / 2, z), new THREE.ConeGeometry(0.095, 0.13, 10).translate(x, 0.16 + h, z));
    }
    const geo = mergeGeometries(parts, false)!;
    for (const p of parts) p.dispose();
    const im = new THREE.InstancedMesh(geo, sandMat, castles.length);
    const m = new THREE.Matrix4();
    castles.forEach(([x, z], i) => im.setMatrixAt(i, m.makeTranslation(x, sandY(x, z), z)));
    im.computeBoundingSphere();
    group.add(im);
  }
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 14, 10),
    applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.6 })),
  );
  group.add(ball);

  // ── gracz w wodzie i na sprzęcie ──
  const me = createCrowd(1);
  me.dress(0, { female: false, skin: 0xcf9d7c, top: 0xcf9d7c, bottom: 0x2d4a6e, hair: 0x2a1d15, hat: 0, sleeves: 0, legs: 0, hasHat: false, barefoot: true }, CROWD_SWIM, 0, 3);
  me.hide(0);
  group.add(me.group);
  const craftMat = applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
  const kayak = new THREE.Mesh(kayakGeometry(0xd9a83b), craftMat);
  const pedalo = new THREE.Mesh(pedaloGeometry(), craftMat);
  const paddle = new THREE.Group();
  {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2, 8).rotateZ(Math.PI / 2), sandMat);
    paddle.add(stick);
    for (const s of [-1, 1]) {
      const blade = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8).scale(1.5, 0.75, 0.16), sandMat);
      blade.position.x = s * 1.05;
      paddle.add(blade);
    }
  }
  for (const o of [kayak, pedalo, paddle]) {
    o.visible = false;
    group.add(o);
  }
  let shown = 0; // 0 = nic, 1 = pływak, 2 = sprzęt

  const updatePlayer = (t: number, p: ResortPlayer): void => {
    const mode = p.craft ? 2 : p.swimming ? 1 : 0;
    kayak.visible = p.craft === 'kajak';
    pedalo.visible = p.craft === 'rower';
    paddle.visible = p.craft === 'kajak';
    if (mode === 0) {
      if (shown !== 0) me.hide(0);
      shown = 0;
      me.commit();
      return;
    }
    shown = mode;
    me.tick(t);
    const bob = Math.sin(t * 1.6) * 0.04;
    if (p.craft) {
      me.setMode(0, CROWD_PADDLE, 3.4);
      const hull = p.craft === 'kajak' ? kayak : pedalo;
      const base = SEA_Y - (p.craft === 'kajak' ? 0.08 : 0) + bob;
      hull.position.set(p.x, base, p.z);
      hull.rotation.set(0, p.heading - Math.PI / 2, 0);
      const back = p.craft === 'rower' ? 0.4 : 0.15;
      me.place(0, p.x - Math.sin(p.heading) * back, base + (p.craft === 'rower' ? 0.38 : 0.12), p.z - Math.cos(p.heading) * back, p.heading);
      paddle.position.set(p.x + Math.sin(p.heading) * 0.2, base + 0.85, p.z + Math.cos(p.heading) * 0.2);
      paddle.rotation.set(0, p.heading, p.speed > 0.3 ? Math.sin(t * 3.4) * 0.55 : 0.05, 'YXZ');
    } else {
      const moving = p.speed > 0.4;
      me.setMode(0, moving ? CROWD_SWIM : CROWD_STAND, moving ? 3.2 : 1);
      // w miejscu: tylko głowa i ramiona nad wodą
      me.place(0, p.x, p.surface + (moving ? 0 : -1.38 + bob), p.z, p.heading);
    }
    me.commit();
  };

  // ── interakcje ──
  const spots: Spot[] = [
    ...STALLS.filter((s) => s.id in STALL_MENU).map((s) => ({ id: s.id, label: STALL_MENU[s.id].label, sublabel: `${STALL_MENU[s.id].cost} zł · trochę zdrowia`, x: s.x - 2.2, z: s.z, r: 2.6 })),
    { id: 'kajak', label: 'Wypożycz kajak', sublabel: '150 zł', x: -10650, z: 2312.6, r: 3.6 },
    { id: 'rower', label: 'Wypożycz rower wodny', sublabel: '200 zł', x: -10650.5, z: 2322.5, r: 3.6 },
    ...DECKCHAIRS.filter((_, i) => i % 2 === 0).map(([x, z]) => ({ id: 'lezak', label: 'Odpocznij na leżaku', sublabel: 'Chwila zadumy', x, z, r: 2 })),
    ...TOURISTS.map((q, i) => ({ id: `turysta_${i}`, label: q.name, sublabel: 'Zagadaj', x: q.x, z: q.z, r: 2.4 })),
    { id: 'latarnia', label: 'Latarnia morska', sublabel: 'Tabliczka przy drzwiach', x: LIGHTHOUSE.x + 5, z: LIGHTHOUSE.z, r: 3 },
  ];
  const talkCount = TOURISTS.map(() => 0);
  let restCount = 0;

  let beachOpen = 1;
  let stateKey = -1;
  let visible: boolean[] = [];

  return {
    group,
    update(t, _dt, player, hour, rain) {
      const near = Math.hypot(player.x - RESORT_CENTER.x, player.z - RESORT_CENTER.z) < 1300;
      updatePlayer(t, player);
      // szum morza słychać na całym wybrzeżu, gwar tylko w kurorcie
      const toShore = Math.abs(player.x - coastX(player.z));
      const waves = toShore < 260 ? 1 - Math.max(0, toShore - 20) / 240 : 0;
      const resortDist = Math.hypot(player.x - (RESORT_CENTER.x - 60), player.z - RESORT_CENTER.z);
      const day = hour >= 7 && hour < 20.5 && rain < 0.3;
      const chatter = day ? Math.max(0, 1 - resortDist / 260) : 0;
      updateSeaAudio(waves, chatter, day ? waves : 0);
      if (!near) return;

      // 2 = pełnia dnia, 1 = wieczór/noc: tylko promenada, 0 = ulewa: pusto
      const state = rain > 0.55 ? 0 : day ? 2 : 1;
      if (state !== stateKey) {
        stateKey = state;
        beachOpen = state === 2 ? 1 : 0;
        visible = people.map((p, i) => state === 2 || (state === 1 && p.late && (hour >= 5 && hour < 23.5 ? true : i % 2 === 0)));
        people.forEach((p, i) => {
          if (visible[i]) crowd.place(i, p.x, p.y, p.z, p.ry, p.scale);
          else crowd.hide(i);
        });
      }
      crowd.tick(t);
      for (let i = 0; i < people.length; i++) {
        const p = people[i];
        if (!p.move || !visible[i]) continue;
        p.move(t, p);
        crowd.place(i, p.x, p.y, p.z, p.ry, p.scale);
      }
      crowd.commit();
      ball.visible = beachOpen > 0;
      if (ball.visible) {
        const c = (t * 0.55) % 2;
        const f = c < 1 ? c : 2 - c;
        ball.position.set(VOLLEY.x + Math.sin(Math.floor(t * 0.55) * 2.1) * 2.6, sandY(VOLLEY.x, VOLLEY.z) + 1.9 + Math.sin(f * Math.PI) * 2.2, VOLLEY.z - 3.2 + f * 6.4);
      }
    },
    candidate(px, pz, craft) {
      if (craft) {
        const depth = seaDepth(px, pz);
        if (depth > 1.4) return null;
        return { id: 'oddaj', label: craft === 'kajak' ? 'Oddaj kajak' : 'Oddaj rower wodny', sublabel: 'Płycizna — można wysiąść', x: px, z: pz, dist: 0 };
      }
      let best: ResortCandidate | null = null;
      for (const s of spots) {
        const d = Math.hypot(s.x - px, s.z - pz);
        if (d > s.r || (best && d >= best.dist)) continue;
        if (!beachOpen && s.id !== 'latarnia' && s.id !== 'turysta_4') continue;
        best = { id: s.id, label: s.label, sublabel: s.sublabel, x: s.x, z: s.z, dist: d };
      }
      return best;
    },
    act(id) {
      const menu = STALL_MENU[id];
      if (menu) return { kicker: 'Budka na promenadzie', title: menu.title, text: menu.text, cost: menu.cost, heal: menu.heal };
      if (id === 'kajak' || id === 'rower') {
        return {
          kicker: 'Wypożyczalnia',
          title: id === 'kajak' ? 'Kajak na wodzie' : 'Rower wodny na wodzie',
          text: 'W/S i A/D — płyniesz. Żeby oddać sprzęt, wróć na płyciznę i naciśnij E.',
          cost: id === 'kajak' ? 150 : 200,
          craft: id,
        };
      }
      if (id === 'oddaj') return { kicker: 'Wypożyczalnia', title: 'Sprzęt oddany', text: 'Bosman kiwa głową i nie pyta o kamizelkę.', craft: null };
      if (id === 'lezak') {
        const text = REST_LINES[restCount++ % REST_LINES.length];
        return { kicker: 'Chwila zadumy', title: 'Leżak w pasy', text, heal: 30, contemplation: true };
      }
      if (id === 'latarnia') {
        return { kicker: 'Latarnia morska', title: '„Słone Piaski”, rok budowy 1893', text: '„Świeci co jedenaście sekund. Kto naliczy dwanaście, niech zgłosi się do bosmana i nie wchodzi do wody.”' };
      }
      const i = Number(id.slice('turysta_'.length));
      const q = TOURISTS[i];
      if (!q) return null;
      return { kicker: 'Wczasowicze', title: q.name, text: q.lines[talkCount[i]++ % q.lines.length] };
    },
  };
}

