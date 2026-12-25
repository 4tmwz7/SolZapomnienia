import { IS_MOBILE, MOBILE_SETTINGS } from '../mobile/device';
import type {
  EnemyArchetypeDef,
  EnemyKind,
  EnemySpawnDef,
  GameSettings,
  PlayerProgression,
  RallyStageDef,
  ShopItemDef,
  SupplyItemDef,
  SupplyItemId,
  SkillDef,
  SkillKey,
  VehicleDef,
  VehicleId,
  WeaponDef,
  WeaponId,
} from '../types/game';

/**
 * Walka i progresja „Sól Zapomnienia: Kronika Zalanych" (1987).
 * Dane czyste (bez Three.js) — balans: łom to tani DPS pod nogami, lampa ogłusza,
 * rakietnica pali obszar, harpun przebija pancerz Stróża Wyrobisk.
 */

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  lom: {
    id: 'lom',
    slot: 1,
    name: 'Mosiężny Łom Hydrologa',
    shortName: 'Łom',
    kind: 'melee',
    damage: 24,
    range: 3.6,
    cooldownSec: 0.48,
    knockback: 5.5,
    stunSec: 0.25,
    unlockLevel: 1,
    description:
      'Ciężki mosiężny łom do wyciągania pali z wody. Krótki zasięg, szybkie wymachy i mocne odpchnięcie przeciwnika od nóg.',
  },
  lampa_blysk: {
    id: 'lampa_blysk',
    slot: 2,
    name: 'Rozbłysk Latarni Solnej',
    shortName: 'Lampa błysk',
    kind: 'flash',
    damage: 18,
    range: 9.5,
    cooldownSec: 1.4,
    knockback: 4.0,
    stunSec: 2.3,
    energyCost: 34,
    unlockLevel: 1,
    description:
      'Krótki, ostry rozbłysk latarni solnej. Słabo rani, ale ogłusza przeciwników na ponad dwa sekundy — czas na ucieczkę albo unik.',
  },
  rakietnica: {
    id: 'rakietnica',
    slot: 3,
    name: 'Rakietnica Rzeczna wz. 1974',
    shortName: 'Rakietnica',
    kind: 'projectile',
    damage: 46,
    burnDamage: 14,
    range: 40,
    cooldownSec: 1.15,
    knockback: 4.5,
    stunSec: 0.35,
    usesAmmo: true,
    unlockLevel: 2,
    description:
      'Sygnatowa rakietnica z magazynu portowego. Bursztynowa flara przypala przeciwnika solą i zostawia krótkie podpalenie.',
  },
  harpun: {
    id: 'harpun',
    slot: 4,
    name: 'Karabin Harpunowy Szyperka',
    shortName: 'Harpun',
    kind: 'projectile',
    damage: 74,
    range: 48,
    cooldownSec: 1.55,
    knockback: 9.5,
    stunSec: 0.65,
    usesAmmo: true,
    unlockLevel: 4,
    description:
      'Wielorybniczy karabin harpunowy z barki szyperka. Długi zasięg i ogromna siła przebicia — przebija pancerz Stróża Wyrobisk.',
  },
};

export const WEAPON_ORDER: readonly WeaponId[] = ['lom', 'lampa_blysk', 'rakietnica', 'harpun'];

export const WEAPON_UPGRADE_COSTS: readonly [number, number, number] = [0, 40, 75];

export const WEAPON_TIER_LABELS: Record<WeaponId, [string, string, string]> = {
  lom: [
    'Standardowy (Instytut)',
    'Kuty brzegiem z „Solnika”',
    'Hartowany wz. 1987',
  ],
  lampa_blysk: [
    'Standardowa (Naftowa)',
    'Soczewka Fresnela',
    'Palnik solny dużej mocy',
  ],
  rakietnica: [
    'Standardowa wz. 1974',
    'Lufa mosiężna z portu',
    'Ładunek fosforowo-solny',
  ],
  harpun: [
    'Standardowy (Szyperka)',
    'Grot zębaty kotwiczny',
    'Naciąg przemysłowy z barki',
  ],
};

export const CRAFT_RECIPES = {
  ammo: { cost: 25, amount: 4, label: 'Flary i bełty (+4)' },
  heal: { cost: 20, amount: 2, label: 'Zioła Aptekarki (+2)' },
} as const;

export const SKILLS: Record<SkillKey, SkillDef> = {
  wytrzymalosc: {
    key: 'wytrzymalosc',
    name: 'Wytrzymałość',
    maxRank: 3,
    shortBonus: '+25 maks. HP / poz.',
    description:
      'Każdy poziom daje +25 maksymalnego zdrowia i szybszą regenerację poza walką. Trzy poziomy to zaplata na blachę i zimną wodę.',
  },
  sila: {
    key: 'sila',
    name: 'Siła',
    maxRank: 3,
    shortBonus: '+18% obrażeń / poz.',
    description:
      'Każdy poziom zwiększa obrażenia wszystkich broni o 18%. Łom, lampa, rakietnica i harpun wygrywają na tym tyle samo.',
  },
  latarnia: {
    key: 'latarnia',
    name: 'Latarnia',
    maxRank: 3,
    shortBonus: '+20% regen. energii, +0,4 s ogłuszenia / poz.',
    description:
      'Każdy poziom daje +20% regeneracji energii lampy, +0,4 s ogłuszenia rozbłysku i szerszy zasięg sonaru przy pulsie.',
  },
  kondycja: {
    key: 'kondycja',
    name: 'Kondycja',
    maxRank: 3,
    shortBonus: '+9% prędkości, +3 amunicji / poz.',
    description:
      'Każdy poziom daje +9% prędkości ruchu, o 0,25 s krótszy czas odnowienia uniku [C] i +3 maksymalnej amunicji.',
  },
};

export const SKILL_ORDER: readonly SkillKey[] = ['wytrzymalosc', 'sila', 'latarnia', 'kondycja'];

export const ENEMY_ARCHETYPES: Record<EnemyKind, EnemyArchetypeDef> = {
  topielec: {
    kind: 'topielec',
    name: 'Topielec Solny',
    maxHp: 78,
    damage: 15,
    speed: 4.4,
    aggroRadius: 21,
    leashRadius: 46,
    attackRange: 2.6,
    attackWindupSec: 0.65,
    attackCooldownSec: 1.55,
    xpReward: 65,
    ammoDrop: 2,
    description:
      'Postać w mokrej jesionce, oblepiona solą i wodorostami. Idzie powoli po dnie, ale przy wodzie ciągnie mocno za nogi.',
  },
  bezimie: {
    kind: 'bezimie',
    name: 'Bezimię z Ewidencji',
    maxHp: 62,
    damage: 19,
    speed: 6.4,
    aggroRadius: 25,
    leashRadius: 50,
    attackRange: 2.5,
    attackWindupSec: 0.5,
    attackCooldownSec: 1.35,
    xpReward: 80,
    ammoDrop: 2,
    description:
      'Urzędowa sylwetka z wyciętym nazwiskiem na piersi, w płaszczu z dokumentami. Porusza się szybkim, równym krokiem z kartoteki.',
  },
  stroz_wyrobisk: {
    kind: 'stroz_wyrobisk',
    name: 'Stróż Wyrobisk',
    maxHp: 165,
    damage: 28,
    speed: 3.9,
    aggroRadius: 23,
    leashRadius: 48,
    attackRange: 3.3,
    attackWindupSec: 0.85,
    attackCooldownSec: 1.95,
    xpReward: 145,
    ammoDrop: 4,
    description:
      'Elitarny strażnik w skorupie solnej i blaszanym pancerzu wartownika. Zwykła broń ślizga się po jego napierśniku — przebija ją harpun.',
  },
  boss_dzwonnik: {
    kind: 'boss_dzwonnik',
    name: 'Dzwonnik Zatopionej Wieży',
    maxHp: 1050,
    damage: 32,
    speed: 4.1,
    aggroRadius: 28,
    leashRadius: 62,
    attackRange: 3.8,
    attackWindupSec: 0.9,
    attackCooldownSec: 2.0,
    xpReward: 320,
    ammoDrop: 6,
    isBoss: true,
    description:
      'Olbrzymi strażnik dna w habicie z wodorostów i mosiądzu. Ciągnie za sobą pęknięte serce dzwonu z 1947 roku — uderzenie fali soli zmiata wszystko przed nim.',
  },
  boss_naczelnik: {
    kind: 'boss_naczelnik',
    name: 'Naczelnik Bez Twarzy',
    maxHp: 960,
    damage: 28,
    speed: 4.7,
    aggroRadius: 28,
    leashRadius: 60,
    attackRange: 3.4,
    attackWindupSec: 0.78,
    attackCooldownSec: 1.75,
    xpReward: 300,
    ammoDrop: 6,
    isBoss: true,
    description:
      'Widmowy zwierzchnik ZK „Solnik” w nieprzemakalnym płaszczu i pustej czapce służbowej. Pilnuje bramy bloku cel i rejestru nazwisk z 1947 roku.',
  },
};

/**
 * 22 ręczne spawny (12 z bazowej doliny + 2 bossów + 4 w regionach Fazy 5 + 4 w Drugim Brzegu, Faza 6).
 * Brak spawnów w bezpiecznym centrum Starego Przypławia.
 */
export const ENEMY_SPAWNS: EnemySpawnDef[] = [
  { id: 'spawn_arch_topielec', kind: 'topielec', region: 'archipelag_kapliczek', x: -228, z: -42, patrolRadius: 12, accessibleAtWater: 3 },
  { id: 'spawn_arch_bezimie', kind: 'bezimie', region: 'archipelag_kapliczek', x: -290, z: -110, patrolRadius: 10, accessibleAtWater: 2 },
  { id: 'spawn_nb_bezimie', kind: 'bezimie', region: 'nowy_brzeg', x: 315, z: -205, patrolRadius: 12, accessibleAtWater: 3 },
  { id: 'spawn_nb_topielec', kind: 'topielec', region: 'nowy_brzeg', x: 195, z: -210, patrolRadius: 12, accessibleAtWater: 3 },
  { id: 'spawn_stacja_bezimie', kind: 'bezimie', region: 'zatopiona_stacja', x: 277, z: 35, patrolRadius: 14, accessibleAtWater: 2 },
  { id: 'spawn_stacja_topielec', kind: 'topielec', region: 'zatopiona_stacja', x: 229, z: -32, patrolRadius: 14, accessibleAtWater: 2 },
  { id: 'spawn_wiezienie_bezimie', kind: 'bezimie', region: 'wiezienie_solne', x: -265, z: 145, patrolRadius: 10, accessibleAtWater: 2 },
  { id: 'spawn_wiezienie_stroz', kind: 'stroz_wyrobisk', region: 'wiezienie_solne', x: -340, z: 210, patrolRadius: 12, accessibleAtWater: 2 },
  { id: 'spawn_solne_topielec', kind: 'topielec', region: 'solne_wyrobiska', x: -185, z: 275, patrolRadius: 10, accessibleAtWater: 1 },
  { id: 'spawn_solne_stroz', kind: 'stroz_wyrobisk', region: 'solne_wyrobiska', x: -75, z: 255, patrolRadius: 10, accessibleAtWater: 1 },
  { id: 'spawn_barki_topielec', kind: 'topielec', region: 'cmentarzysko_barek', x: 225, z: 285, patrolRadius: 12, accessibleAtWater: 1 },
  { id: 'spawn_dno_stroz', kind: 'stroz_wyrobisk', region: 'dno_rzeki', x: -10, z: 95, patrolRadius: 14, accessibleAtWater: 0 },
  { id: 'spawn_boss_dzwonnik', kind: 'boss_dzwonnik', region: 'dno_rzeki', x: 8, z: 86, patrolRadius: 14, accessibleAtWater: 0 },
  { id: 'spawn_boss_naczelnik', kind: 'boss_naczelnik', region: 'wiezienie_solne', x: -275, z: 225, patrolRadius: 12, accessibleAtWater: 2 },
  { id: 'spawn_sanatorium_bezimie', kind: 'bezimie', region: 'sanatorium_brzezina', x: -340, z: -440, patrolRadius: 14, accessibleAtWater: 3 },
  { id: 'spawn_las_topielec', kind: 'topielec', region: 'las_utopionych', x: -560, z: -208, patrolRadius: 15, accessibleAtWater: 3 },
  { id: 'spawn_cmentarz_bezimie', kind: 'bezimie', region: 'cmentarz_parafialny', x: -470, z: 415, patrolRadius: 13, accessibleAtWater: 2 },
  { id: 'spawn_radar_stroz', kind: 'stroz_wyrobisk', region: 'wyspa_radarowa', x: 552, z: -468, patrolRadius: 14, accessibleAtWater: 3 },
  { id: 'spawn_katedra_topielec', kind: 'topielec', region: 'zatopiona_katedra', x: -110, z: 1085, patrolRadius: 16, accessibleAtWater: 1 },
  { id: 'spawn_widmo_bezimie', kind: 'bezimie', region: 'miasteczko_widmo', x: 920, z: -760, patrolRadius: 16, accessibleAtWater: 3 },
  { id: 'spawn_most_stroz', kind: 'stroz_wyrobisk', region: 'wielki_most', x: 1140, z: 225, patrolRadius: 16, accessibleAtWater: 2 },
  { id: 'spawn_pustynia_bezimie', kind: 'bezimie', region: 'solna_pustynia', x: -1090, z: 985, patrolRadius: 16, accessibleAtWater: 0 },
];

export const SHOP_ITEMS: ShopItemDef[] = [
  {
    id: 'wodery',
    name: 'Wodery gumowe z GS',
    seller: 'jozef',
    costSalt: 45,
    shortEffect: 'Szybszy krok w wodzie i +25% odporności na zimno dna',
    description:
      'Wysokie czarne wodery z zapasów rybackich Józefa. Pozwalają pewniej brodzić po rozlewisku bez zwalniania na płyciznach.',
  },
  {
    id: 'wzmacniacz_sonaru',
    name: 'Wzmacniacz sonaru',
    seller: 'jozef',
    costSalt: 55,
    shortEffect: '+35% zasięgu impulsu sonaru i wyraźniejszy namiar',
    description:
      'Lutowana przystawka do przenośnego odbiornika hydrologicznego. Wyłapuje słabe echa i ukryte artefakty spod warstwy mułu.',
  },
  {
    id: 'flary_magnezowe',
    name: 'Flary magnezowe (zestaw)',
    seller: 'stanislawa',
    costSalt: 65,
    shortEffect: '+4 amunicji startowej i mocniejsze oślepienie lampą',
    description:
      'Kasetka jasnych flar sygnałowych z aptecznego zaplecza Stanisławy. Oślepiają nawet ciężkich przeciwników i bossów na dłużej.',
  },
  {
    id: 'mapa_skrytek',
    name: 'Mapa skrytek z 1947 r.',
    seller: 'stanislawa',
    costSalt: 40,
    shortEffect: 'Ujawnia położenie nieodkrytych artefaktów na mapie',
    description:
      'Kalka geodezyjna z ołówkowymi krzyżykami wzdłuż całej doliny 1400×1400 — od sanatorium po bazę nasłuchową R-47.',
  },
];

export const SUPPLY_ITEMS: readonly SupplyItemDef[] = [
  {
    id: 'supply_medkit',
    name: 'Apteczka Polowa (PCK)',
    priceZloty: 1000,
    repeatable: true,
    shortEffect: '+2 użycia leczenia (zioła/bandaże)',
    description: 'Blaszane pudełko z czerwonym krzyżem: bandaże, jodyna i zioła od aptekarki.',
  },
  {
    id: 'supply_ammo',
    name: 'Paczka Amunicji Sygnałowej',
    priceZloty: 1200,
    repeatable: true,
    shortEffect: '+6 nabojów do rakietnicy / harpuna',
    description: 'Zawinięta w szary papier paczka flar i bełtów prosto z magazynu GS.',
  },
  {
    id: 'supply_flashlight',
    name: 'Latarka Halogenowa „Czuwaj-87”',
    priceZloty: 4000,
    shortEffect: '2× mocniejszy i szerszy snop latarni w ciemności i w metrze',
    description: 'Ciężka harcerska latarka z halogenem. Przebija mgłę i mrok pod ziemią.',
  },
  {
    id: 'supply_taxi_tune',
    name: 'Remont Gaźnika i Opon (Fiat 125p TAXI)',
    priceZloty: 8000,
    shortEffect: '+25% prędkości i przyczepności taksówki',
    description: 'Wyregulowany gaźnik i komplet opon „Stomil” spod lady.',
  },
  {
    id: 'supply_flaregun',
    name: 'Rakietnica Sygnałowa „Wz. 78”',
    priceZloty: 14000,
    shortEffect: 'Natychmiast odblokowuje Rakietnicę (lub +25% obrażeń, jeśli już ją masz)',
    description: 'Wojskowa rakietnica z demobilu, z nową iglicą i kaburą.',
  },
  {
    id: 'supply_vest',
    name: 'Kamizelka Kuloodporna MO',
    priceZloty: 18000,
    shortEffect: '-30% otrzymywanych obrażeń oraz +40 maks. HP',
    description: 'Stalowe płytki w brezencie. Wypożyczona z posterunku — bez pokwitowania.',
  },
  {
    id: 'supply_harpoon',
    name: 'Harpun Rzeczny „Bałtyk”',
    priceZloty: 24000,
    shortEffect: 'Natychmiast odblokowuje Harpun (lub +25% obrażeń, jeśli już go masz)',
    description: 'Kłusowniczy harpun na linie, najcięższy argument na całej rzece.',
  },
];

/** Broń przyznawana przez zakup w Sklepie z Zaopatrzeniem. */
export const SUPPLY_WEAPONS: Partial<Record<SupplyItemId, WeaponId>> = {
  supply_flaregun: 'rakietnica',
  supply_harpoon: 'harpun',
};

export const SUPPLY_WEAPON_DAMAGE_MULT = 1.25;

export const VEHICLES: Record<VehicleId, VehicleDef> = {
  maluch: {
    id: 'maluch',
    name: 'Fiat 126p „Maluch” TAXI',
    priceZloty: 0,
    maxSpeed: 21,
    fareMult: 1.0,
    canDoTaxi: true,
    shortEffect: 'Vmax 21 · Kursy TAXI ×1.0',
    description: 'Poczciwy, mały Fiat z silnikiem z tyłu. Startowy wóz ekspedycji — wjedzie w każdą wąską alejkę.',
  },
  fiat125p: {
    id: 'fiat125p',
    name: 'Fiat 125p „Duży Fiat” TAXI',
    priceZloty: 9000,
    maxSpeed: 26,
    fareMult: 1.35,
    canDoTaxi: true,
    shortEffect: 'Vmax 26 · Kursy TAXI ×1.35',
    description: 'Klasyczny kanciasty sedan w żółto-kremowych barwach MPT. Solidna prędkość i wyższa stawka za kilometr.',
  },
  polonez: {
    id: 'polonez',
    name: 'FSO Polonez 1500 TAXI',
    priceZloty: 22000,
    maxSpeed: 31,
    fareMult: 1.75,
    canDoTaxi: true,
    shortEffect: 'Vmax 31 · Kursy TAXI ×1.75',
    description: 'Klinowy fastback z Żerania. Dynamiczne prowadzenie i prestiżowe kursy po całym brzegu.',
  },
  wolga: {
    id: 'wolga',
    name: 'Wołga GAZ-24 „Dygnitarska” VIP TAXI',
    priceZloty: 42000,
    maxSpeed: 35,
    fareMult: 2.25,
    canDoTaxi: true,
    shortEffect: 'Vmax 35 · Kursy TAXI ×2.25',
    description: 'Długa czarna limuzyna z chromowanym grillem. Najwyższe stawki za kursy VIP po dolinie.',
  },
  wsk125: {
    id: 'wsk125',
    name: 'Motocykl WSK-125 „Czarna Strzała”',
    priceZloty: 16000,
    maxSpeed: 44,
    fareMult: 0,
    canDoTaxi: false,
    shortEffect: 'Vmax 44 · Brak TAXI (Kurier + Rajd)',
    description: 'Najszybszy środek transportu w dolinie. Nie zabierzesz pasażera, ale deklasujesz czasówki kurierskie i Rajd PRL.',
  },
  syrena_sport: {
    id: 'syrena_sport',
    name: 'FSO Syrena Sport 1960',
    priceZloty: 0,
    maxSpeed: 36,
    fareMult: 0,
    canDoTaxi: false,
    grip: 1.3,
    accel: 1.0,
    shortEffect: 'Vmax 36 · zwinna, dwa miejsca',
    description: 'Jedyny ocalały prototyp. Lekka i skrętna, pasażera na taryfę nie weźmie.',
  },
  stratopolonez: {
    id: 'stratopolonez',
    name: 'Stratopolonez 2.4 V6',
    priceZloty: 0,
    maxSpeed: 48,
    fareMult: 0,
    canDoTaxi: false,
    grip: 1.4,
    accel: 1.7,
    shortEffect: 'Vmax 48 · rajdowe przyspieszenie',
    description: 'Polonez na podzespołach włoskiej rajdówki. Rusza jak z procy i trzyma się zakrętów.',
  },
  warszawa_210: {
    id: 'warszawa_210',
    name: 'FSO Warszawa 210 Ghia TAXI',
    priceZloty: 0,
    maxSpeed: 34,
    fareMult: 2.5,
    canDoTaxi: true,
    grip: 0.95,
    accel: 0.85,
    shortEffect: 'Vmax 34 · Kursy TAXI ×2.5',
    description: 'Sześć miejsc i dużo szkła. Płynie po drodze, pasażerowie płacą najlepiej.',
  },
  mercedes_w123: {
    id: 'mercedes_w123',
    name: 'Mercedes W123 280E TAXI',
    priceZloty: 0,
    maxSpeed: 41,
    fareMult: 2.4,
    canDoTaxi: true,
    grip: 1.15,
    accel: 1.1,
    shortEffect: 'Vmax 41 · Kursy TAXI ×2.4',
    description: 'Dyplomatyczna „Beczka”. Pewna, szybka i nie do zdarcia.',
  },
  porsche_911_pewex: {
    id: 'porsche_911_pewex',
    name: 'Porsche 911 Carrera „Pewex”',
    priceZloty: 0,
    maxSpeed: 47,
    fareMult: 0,
    canDoTaxi: false,
    grip: 1.35,
    accel: 1.5,
    shortEffect: 'Vmax 47 · sportowe',
    description: 'Wygrana z loterii Pewexu. Silnik z tyłu, radość z przodu.',
  },
};

export const VEHICLE_ORDER: readonly VehicleId[] = ['maluch', 'fiat125p', 'polonez', 'wolga', 'wsk125'];

/** Odrestaurowane klasyki: nie do kupienia, tylko z Warsztatu Bogdana. */
export const CLASSIC_ORDER: readonly VehicleId[] = ['syrena_sport', 'stratopolonez', 'warszawa_210', 'mercedes_w123', 'porsche_911_pewex'];

export const CPN_SPOT = { x: 224.5, z: -277.8, fuelCostZloty: 600, boostSec: 180, speedMult: 1.15 } as const;
export const SAFEHOUSE_SPOT = { x: 220.2, z: -214, priceZloty: 15000 } as const;

export const COURIER_STOPS: ReadonlyArray<{ name: string; x: number; z: number }> = [
  { name: 'Apteka (Nowy Brzeg)', x: 262, z: -268 },
  { name: 'Sanatorium Brzezina', x: -328, z: -432 },
  { name: 'Baza Radarowa R-47', x: 528, z: -446 },
  { name: 'Zapora 47', x: 22, z: -540 },
  { name: 'Wejście do Metra', x: 298, z: -182 },
];

export const COURIER_PACKAGES: readonly string[] = [
  'Insulina z przydziału',
  'Plomba i meldunek R-47',
  'Zapas antybiotyków PCK',
  'Taśma pomiarowa z Zapory',
  'Przesyłka polecona (pilna)',
];

/** Bramki stoją na osi szos doliny: wyścig nie może prowadzić przez rzekę ani przez podwórza. */
export const RALLY_STAGES: readonly RallyStageDef[] = [
  {
    id: 'odcinek_1',
    name: 'Odcinek I: Grobla — Nowy Brzeg',
    subtitle: 'Szybki przejazd brzegiem przez mostek do stacji CPN',
    rewardZloty: 1500,
    gates: [
      { x: 35, z: -307 },
      { x: 96, z: -292 },
      { x: 156, z: -280.5 },
      { x: 204, z: -273.5 },
      { x: 250, z: -261 },
    ],
  },
  {
    id: 'odcinek_2',
    name: 'Odcinek II: Szosa Północna — Zapora',
    subtitle: 'Techniczny sprint od CPN pod betonową ścianę Zapory 47',
    rewardZloty: 2200,
    gates: [
      { x: 136, z: -284 },
      { x: 33, z: -326 },
      { x: 24, z: -417 },
      { x: 37, z: -468 },
      { x: 60, z: -514 },
      { x: 30, z: -552 },
    ],
  },
  {
    id: 'odcinek_3',
    name: 'Odcinek III: Wielka Pętla PRL',
    subtitle: 'Długi oes od Starego Przypławia pod Radar R-47 i z powrotem',
    rewardZloty: 3000,
    gates: [
      { x: 118, z: -287 },
      { x: 240, z: -265.5 },
      { x: 306, z: -284 },
      { x: 405, z: -348 },
      { x: 491, z: -415 },
      { x: 341, z: -298 },
      { x: 222, z: -271 },
    ],
  },
];

export function getSupplyWeaponDamageMult(weaponId: WeaponId, ownedSupplies: Iterable<SupplyItemId>): number {
  for (const id of ownedSupplies) if (SUPPLY_WEAPONS[id] === weaponId) return SUPPLY_WEAPON_DAMAGE_MULT;
  return 1;
}

/** „2 500 zł” — spacja nierozdzielająca także przy czterech cyfrach. */
export function formatZloty(amount: number): string {
  return `${String(Math.floor(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0zł`;
}

export const XP_THRESHOLDS: readonly number[] = [0, 220, 520, 920, 1450, 2150, 3050, 4200];

export const XP_REWARDS = {
  artifact: 35,
  echo: 30,
  poi: 15,
  radio: 20,
  region: 50,
  interior: 40,
  testimony: 120,
  quest: 110,
} as const;

/** Bazowe staty postaci (poziom 1, bez skilli). */
const BASE_MAX_HP = 100;
const BASE_MAX_LAMP_ENERGY = 100;
const BASE_LAMP_REGEN_PER_SEC = 12;
const BASE_DODGE_COOLDOWN_SEC = 2.2;
const BASE_MAX_AMMO = 6;
const BASE_MAX_HEALS = 3;
const BASE_HP_REGEN_PER_SEC = 1.2;

export function createDefaultProgression(): PlayerProgression {
  return {
    level: 1,
    xp: 0,
    skillPoints: 0,
    skills: {
      wytrzymalosc: 0,
      sila: 0,
      latarnia: 0,
      kondycja: 0,
    },
    unlockedWeapons: ['lom', 'lampa_blysk'],
    weaponTiers: {
      lom: 1,
      lampa_blysk: 1,
      rakietnica: 1,
      harpun: 1,
    },
    activeWeapon: 'lom',
    ammo: 6,
    heals: 3,
    saltDust: 20,
    ownedGear: [],
    defeatedEnemies: [],
    solvedMinigames: [],
    unlockedAchievements: [],
    solvedBoardLinks: [],
    lootedProps: [],
    triggeredEvents: [],
    salvagedSpots: [],
    ngPlusCount: 0,
    photos: [],
    cashZloty: 2500,
    ownedSupplies: [],
    taxiFaresCompleted: 0,
    ownedVehicles: ['maluch'],
    activeVehicle: 'maluch',
    ownsSafehouse: false,
    rallyRecords: {},
  };
}

export function createDefaultSettings(): GameSettings {
  return {
    postProcessing: true,
    bloomEnabled: true,
    filmGrainEnabled: true,
    vignetteEnabled: true,
    shadowQuality: 'medium',
    rayTracing: 'off',
    resolutionMode: 'native',
    fsrSharpness: 0.55,
    fov: 60,
    invertY: false,
    reduceCameraShake: false,
    touchpadMode: false,
    oscilloscope: true,
    difficulty: 'balanced',
    hudScale: 1.0,
    crowdDensity: 'high',
    fpsLimit: 0,
    voiceWhispers: true,
    voiceSynthMode: 'auto',
    voiceVolume: 0.85,
    interiorFpp: true,
    ambientVolume: 0.7,
    sfxVolume: 0.8,
    radioVolume: 0.65,
    mouseSensitivity: 1.0,
    showMinimap: true,
    minimapRotate: true,
    objectiveGuide: true,
    ...(IS_MOBILE ? MOBILE_SETTINGS : {}),
  };
}

export function getEffectiveWeaponStats(
  weaponId: WeaponId,
  prog: PlayerProgression
): { damage: number; cooldownSec: number; tier: number } {
  const def = WEAPONS[weaponId];
  const rawTier = prog.weaponTiers?.[weaponId] ?? 1;
  const tier = Math.max(1, Math.min(3, Math.floor(rawTier)));
  const bonusSteps = tier - 1;
  const { damageMult } = computeDerivedStats(prog);
  const tierDamageMult = 1 + 0.2 * bonusSteps;
  const tierCooldownMult = 1 - 0.1 * bonusSteps;

  return {
    damage: Math.round(def.damage * tierDamageMult * damageMult * getSupplyWeaponDamageMult(weaponId, prog.ownedSupplies ?? [])),
    cooldownSec: Number((def.cooldownSec * tierCooldownMult).toFixed(2)),
    tier,
  };
}

/** XP potrzebne na WEJŚCIE na następny poziom (sumaryczny próg), null na maksymalnym / spoza zakresu. */
export function getXpForNextLevel(level: number): number | null {
  if (!Number.isInteger(level) || level < 1 || level >= XP_THRESHOLDS.length) return null;
  return XP_THRESHOLDS[level];
}

export function computeDerivedStats(prog: PlayerProgression): {
  maxHp: number;
  damageMult: number;
  maxLampEnergy: number;
  lampRegenPerSec: number;
  stunBonusSec: number;
  speedMult: number;
  dodgeCooldownSec: number;
  maxAmmo: number;
  maxHeals: number;
  hpRegenPerSec: number;
} {
  const wytrzymalosc = prog.skills.wytrzymalosc;
  const sila = prog.skills.sila;
  const latarnia = prog.skills.latarnia;
  const kondycja = prog.skills.kondycja;

  return {
    maxHp: BASE_MAX_HP + 25 * wytrzymalosc + (prog.ownedSupplies?.includes('supply_vest') ? 40 : 0),
    damageMult: 1 + 0.18 * sila,
    maxLampEnergy: BASE_MAX_LAMP_ENERGY,
    lampRegenPerSec: BASE_LAMP_REGEN_PER_SEC * (1 + 0.2 * latarnia),
    stunBonusSec: 0.4 * latarnia,
    speedMult: 1 + 0.09 * kondycja,
    dodgeCooldownSec: Math.max(0.5, BASE_DODGE_COOLDOWN_SEC - 0.25 * kondycja),
    maxAmmo: BASE_MAX_AMMO + 3 * kondycja,
    maxHeals: BASE_MAX_HEALS,
    hpRegenPerSec: BASE_HP_REGEN_PER_SEC + 0.8 * wytrzymalosc,
  };
}
