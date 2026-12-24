/**
 * Prowadzenie do celu: JEDEN konkretny krok naraz, wyliczany z zapisu i danych świata.
 * Obsługuje 5-aktową kampanię fabularną (20 zeznań przez całą dolinę i labirynty podziemi)
 * ORAZ aktywnie śledzone zadania poboczne (`trackedQuestId`).
 * Korzystają z niego karta „CEL” w HUD-zie, znacznik na ekranie, linia w świecie i Radmor K4.
 */

import { WADE_DEPTH, getTerrainHeight } from '../engine/Terrain';
import { WATER_HEIGHTS, type GameSnapshot, type InteriorId, type TestimonyDef, type WaterLevel } from '../types/game';
import { FINALE_START, MAST, TAPES, allStoriesFinished, finaleEnd, tapeFlag, voiceCount } from './finale';
import { NPCS, SIDE_QUESTS, TESTIMONIES } from './narrative';
import { ARTIFACTS, ECHOES, INTERIORS, REGIONS, SLUICES } from './world';

/** Liczba zeznań wymagana do otwarcia ostatecznej rozmowy z Monolitem Paktu. */
export const MONOLITH_REQUIRED_TESTIMONIES = 18;

/** Zeznania Historii I. Tylko one otwierają śluzy i Monolit; sprawy z kopalni i Solnogrodu mają własne liczniki. */
export const isValleyTestimony = (id: string): boolean => !/^(mine|cap)_test_/.test(id);
export const countValleyTestimonies = (solved: readonly string[]): number => solved.filter(isValleyTestimony).length;

export type ObjectiveSnapshot = Pick<
  GameSnapshot,
  | 'activeStoryline'
  | 'playerX'
  | 'playerZ'
  | 'currentInterior'
  | 'waterLevel'
  | 'collectedArtifacts'
  | 'heardEchoes'
  | 'solvedTestimonies'
  | 'activatedSluices'
  | 'completedQuests'
  | 'talkedNpcs'
  | 'flags'
  | 'endingReached'
  | 'trackedQuestId'
>;

export interface ObjectiveTarget {
  /** Współrzędne w przestrzeni, w której stoi gracz (dolina albo wnętrze). */
  x: number;
  z: number;
  label: string;
  /** Ustawione, gdy x/z są współrzędnymi wnętrza. */
  interiorId?: InteriorId;
  /** Miejsce celu w dolinie (dla GPS). */
  world: { x: number; z: number };
}

export interface Objective {
  /** Stały identyfikator kroku fabularnego (drzwi po drodze go nie zmieniają). */
  id: string;
  title: string;
  detail: string;
  note?: string;
  key?: string;
  target?: ObjectiveTarget;
  progress?: { done: number; total: number; label: string };
  testimonyId?: string;
  /** Etykieta bieżącego Aktu fabularnego albo nazwa śledzonego zadania pobocznego. */
  actLabel?: string;
  /** True, gdy cel dotyczy przypiętego zadania pobocznego. */
  isSideQuest?: boolean;
  /** ID śledzonego zadania pobocznego (jeśli isSideQuest === true). */
  sideQuestId?: string;
}

/** Ostatnio wybrana sprawa — żeby cel nie przeskakiwał podczas marszu. */
export const objectiveMemory: { testimonyId?: string } = {};

export const BOAT_DOCK = { x: 22, z: -264 };

/**
 * Kuratorska kolejność zeznań w 5-aktowej kampanii — prowadzi gracza przez
 * całą dolinę, wszystkie kluczowe budynki, 4 wielkie podziemia i zwroty akcji.
 */
const CAMPAIGN_ORDER: readonly string[] = [
  // Akt I (woda +4,8 m -> Śluza 1 przy 5 zeznaniach): Stary Przypław, Archipelag, Nowy Brzeg, Sanatorium
  'test_2',  // Dom matki — Kubek w sieni
  'test_1',  // Archipelag Kapliczek — Zakrystia 1947
  'test_3',  // Nowy Brzeg — Kino „Bałtyk”
  'test_10', // Nowy Brzeg — Posterunek MO
  'test_16', // Sanatorium „Brzezina” — Sala 1979 (pierwszy trop roku 1979!)
  // Akt II (woda +2,3 m -> Śluza 2 przy 10 zeznaniach): Stacja, ZK Solnik, Zapora 47, Obiekt 04 & Lustrzane Miasto
  'test_4',  // Zatopiona Stacja — Bilet dyżurnego
  'test_6',  // ZK „Solnik” — Cela czternasta
  'test_17', // Elektrownia „Zapora 47” — Rozkaz z godziny 02:14
  'test_13', // Bunkier Obiektu 04 + Lustrzane Miasto — Makieta 1:1 (zwrot akcji!)
  'test_14', // Bunkier Obiektu 04 — Rok 1979: Echo Tomasza (zwrot akcji!)
  // Akt III (woda +0,2 m -> Śluza 3 przy 15 zeznaniach): Szkoła, Baza R-47, Wyrobiska, Latarnia, Podziemne Miasto, Krypta
  'test_7',  // Solne Wyrobiska — Klucz do śluzy i górnicy
  'test_8',  // Cmentarzysko Barek — Latarnia Leona
  'test_18', // Wyspa Radarowa R-47 — Strefa Ciszy
  'test_20', // Podziemne Miasto „Solnik-Bis” — Głęboki Krąg M-47 (labirynt tuneli!)
  'test_15', // Zatopiona Katedra / Krypta — Prawdziwe Imię Dziecka z 1947 (zwrot akcji!)
  // Akt IV (woda -2,4 m -> Finał przy 18 zeznaniach): Zatopiony Kościół, Pustynia Solna, Pakt nad wodą
  'test_12', // Zatopiony Kościół — Księga z Zatopionej Nawy
  'test_19', // Biała Pustynia Solna — Pusta skrzynka dziecka z 1947
  'test_9',  // Dno Rzeki — Metryka Zofii i Pakt nad wodą
  // Dodatkowe opcjonalne / dopełniające (do 20/20 pełnej prawdy)
  'test_5',  // Szkoła — Dzwonek po lekcji
  'test_11', // Zatopiona Stacja — Pociąg numer 47
];

const CASE2_ORDER: readonly string[] = [
  'mine_test_1',
  'mine_test_2',
  'mine_test_7',
  'mine_test_3',
  'mine_test_4',
  'mine_test_5',
  'mine_test_6',
];

const CAPITAL_ORDER: readonly string[] = [
  'cap_test_1',
  'cap_test_2',
  'cap_test_3',
  'cap_test_4',
  'cap_test_5',
  'cap_test_6',
  'cap_test_7',
  'cap_test_8',
  'cap_test_9',
  'cap_test_10',
];

export function isCapitalFinished(flags: Record<string, boolean> | undefined): boolean {
  if (!flags) return false;
  return !!(
    flags.capital_ending_lista ||
    flags.capital_ending_wstyd ||
    flags.capital_ending_kasztany ||
    flags.capital_ending_mozaika
  );
}

export function isCase2Finished(flags: Record<string, boolean> | undefined): boolean {
  if (!flags) return false;
  return !!(flags.case2_ending_arrest || flags.case2_ending_mercy || flags.case2_ending_press);
}

export function getActInfo(s: Pick<ObjectiveSnapshot, 'activeStoryline' | 'waterLevel' | 'solvedTestimonies' | 'endingReached' | 'flags'>): {
  actNumber: number;
  label: string;
  shortLabel: string;
} {
  if (s.activeStoryline === 'capital') {
    if (isCapitalFinished(s.flags)) {
      return { actNumber: 5, label: 'Historia III · Wybory rozstrzygnięte', shortLabel: 'Solnogród' };
    }
    const capSolved = s.solvedTestimonies.filter((id) => id.startsWith('cap_test_')).length;
    if (capSolved < 3) return { actNumber: 1, label: 'Historia III · Podsłuch w Ratuszu', shortLabel: 'Solnogród I' };
    if (capSolved < 6) return { actNumber: 2, label: 'Historia III · Spółka Halit i Wodociągi', shortLabel: 'Solnogród II' };
    if (capSolved < 10) return { actNumber: 3, label: 'Historia III · Noc Czarnej Soli', shortLabel: 'Solnogród III' };
    return { actNumber: 4, label: 'Historia III · Finał Wyborczy', shortLabel: 'Finał III' };
  }
  if (s.activeStoryline === 'case2') {
    if (isCase2Finished(s.flags)) {
      return { actNumber: 5, label: 'Historia II · Sprawa zamknięta', shortLabel: 'Sprawa II' };
    }
    const mineSolved = s.solvedTestimonies.filter((id) => id.startsWith('mine_test_')).length;
    if (mineSolved < 2) return { actNumber: 1, label: 'Historia II · Śmierć w Szybie nr 4', shortLabel: 'Historia II' };
    if (mineSolved < 4) return { actNumber: 2, label: 'Historia II · Góra 1015 m i Zawał 1962', shortLabel: 'Historia II' };
    if (mineSolved < 7) return { actNumber: 3, label: 'Historia II · Rurociąg 04 i Skarbiec 5,3 km', shortLabel: 'Historia II' };
    return { actNumber: 4, label: 'Historia II · Finałowa Konfrontacja', shortLabel: 'Finał II' };
  }
  if (s.endingReached) {
    return { actNumber: 5, label: 'Epilog · Kronika domknięta', shortLabel: 'Epilog' };
  }
  if (s.waterLevel === 3) {
    return { actNumber: 1, label: 'Akt I · Stary Przypław i Nowy Brzeg', shortLabel: 'Akt I' };
  }
  if (s.waterLevel === 2) {
    return { actNumber: 2, label: 'Akt II · Pierwszy Odpływ i Obiekt 04', shortLabel: 'Akt II' };
  }
  if (s.waterLevel === 1) {
    return { actNumber: 3, label: 'Akt III · Labirynty Soli i Krypta', shortLabel: 'Akt III' };
  }
  if (countValleyTestimonies(s.solvedTestimonies) < MONOLITH_REQUIRED_TESTIMONIES) {
    return { actNumber: 4, label: 'Akt IV · Suche Dno i Pustynia Solna', shortLabel: 'Akt IV' };
  }
  return { actNumber: 5, label: 'Akt V · Słone Źródło i Sąd 1947', shortLabel: 'Akt V · Finał' };
}

interface Goal {
  id: string;
  title: string;
  detail: string;
  key?: string;
  label: string;
  x: number;
  z: number;
  interiorId?: InteriorId;
}

const exteriorOf = (g: { x: number; z: number; interiorId?: InteriorId }): { x: number; z: number } => {
  if (!g.interiorId) return { x: g.x, z: g.z };
  const def = INTERIORS[g.interiorId];
  return { x: def.exteriorX, z: def.exteriorZ };
};

const shortTitle = (text: string): string => {
  const words = text.split(/\s+/);
  return words.length <= 6 ? text : `${words.slice(0, 6).join(' ').replace(/[,—–:-]+$/, '')}…`;
};

export function findClue(id: string) {
  const art = ARTIFACTS.find((a) => a.id === id);
  if (art) return { def: art, echo: false as const, name: art.title };
  const echo = ECHOES.find((e) => e.id === id);
  if (echo) return { def: echo, echo: true as const, name: echo.title };
  return null;
}

function clueAvailable(id: string, water: WaterLevel): boolean {
  const clue = findClue(id);
  if (!clue || clue.def.accessibleAtWater < water) return false;
  return !clue.def.interiorId || INTERIORS[clue.def.interiorId].accessibleAtWater >= water;
}

function clueGoal(id: string, suffix?: string): Goal {
  const clue = findClue(id)!;
  const { def, echo, name } = clue;
  const where = def.interiorId ? INTERIORS[def.interiorId].name : REGIONS[def.region].name;
  const sonar = echo || ('hiddenUntilSonar' in def && def.hiddenUntilSonar);
  return {
    id: `clue:${id}`,
    title: shortTitle(echo ? `Odsłuchaj echo: ${name}` : `Zabierz: ${name}`),
    detail: sonar
      ? `${where}: podejdź, użyj sonaru [Spacja] i wciśnij [E].${suffix ? ` ${suffix}` : ''}`
      : `${where}: podejdź i wciśnij [E].${suffix ? ` ${suffix}` : ''}`,
    key: sonar ? 'Spacja' : 'E',
    label: name,
    x: def.x,
    z: def.z,
    interiorId: def.interiorId,
  };
}

function npcGoal(id: string, title: string, detail: string): Goal {
  const npc = NPCS.find((n) => n.id === id)!;
  return { id: `talk:${id}`, title, detail, key: 'E', label: npc.name, x: npc.x, z: npc.z, interiorId: npc.interiorId };
}

/** Zamienia cel w konkretny krok zależnie od tego, czy gracz jest na zewnątrz, czy w budynku. */
function route(goal: Goal, s: ObjectiveSnapshot): Pick<Objective, 'title' | 'detail' | 'key' | 'target'> {
  const world = exteriorOf(goal);
  const inside = s.currentInterior;
  if (inside && inside !== goal.interiorId) {
    const room = INTERIORS[inside];
    return {
      title: 'Wyjdź na zewnątrz',
      detail: `Następny krok czeka gdzie indziej: ${goal.label}.`,
      key: 'E',
      target: { x: room.exitX, z: room.exitZ, label: 'Wyjście', interiorId: inside, world },
    };
  }
  if (!inside && goal.interiorId) {
    const def = INTERIORS[goal.interiorId];
    return {
      title: shortTitle(`Wejdź do: ${def.name}`),
      detail: `W środku czeka: ${goal.label}.`,
      key: 'E',
      target: { x: def.exteriorX, z: def.exteriorZ, label: def.name, world },
    };
  }
  return {
    title: goal.title,
    detail: goal.detail,
    key: goal.key,
    target: { x: goal.x, z: goal.z, label: goal.label, interiorId: goal.interiorId, world },
  };
}

/** Czy na prostej do celu leży woda zbyt głęboka, by przejść w bród. */
function waterInTheWay(ax: number, az: number, bx: number, bz: number, water: WaterLevel): boolean {
  // rzeka i łódź Józefa są tylko w dolinie
  if (water === 0 || Math.max(Math.abs(ax), Math.abs(az), Math.abs(bx), Math.abs(bz)) > 1400) return false;
  const level = WATER_HEIGHTS[water];
  const length = Math.hypot(bx - ax, bz - az);
  let run = 0;
  for (let d = 6; d < length - 6; d += 6) {
    const t = d / length;
    run = level - getTerrainHeight(ax + (bx - ax) * t, az + (bz - az) * t) > WADE_DEPTH ? run + 6 : 0;
    if (run >= 24) return true;
  }
  return false;
}

export function getCurrentObjective(s: ObjectiveSnapshot, keepTestimonyId?: string): Objective {
  const have = new Set([...s.collectedArtifacts, ...s.heardEchoes]);
  const water = s.waterLevel;
  const from = s.currentInterior
    ? { x: INTERIORS[s.currentInterior].exteriorX, z: INTERIORS[s.currentInterior].exteriorZ }
    : { x: s.playerX, z: s.playerZ };

  const act = getActInfo(s);

  const build = (
    goal: Goal,
    extra?: {
      testimonyId?: string;
      progress?: Objective['progress'];
      actLabel?: string;
      isSideQuest?: boolean;
      sideQuestId?: string;
    },
  ): Objective => {
    const step = route(goal, s);
    const world = step.target!.world;
    let note: string | undefined;
    if (waterInTheWay(from.x, from.z, world.x, world.z, water)) {
      note = `Na wprost woda: obejdź brzegiem lub weź łódź Józefa (${BOAT_DOCK.x}, −${-BOAT_DOCK.z}).`;
    } else if (Math.hypot(world.x - from.x, world.z - from.z) > 420) {
      note = 'Daleko: pojedź autem albo użyj mapy [M] (szybka podróż).';
    }
    return {
      ...step,
      id: goal.id,
      note,
      progress: extra?.progress,
      testimonyId: extra?.testimonyId,
      actLabel: extra?.actLabel ?? act.label,
      isSideQuest: extra?.isSideQuest,
      sideQuestId: extra?.sideQuestId,
    };
  };

  // ── 0. Śledzone zadanie poboczne (jeśli gracz je przypiął w Kodeksie) ───────
  if (s.trackedQuestId && !s.completedQuests.includes(s.trackedQuestId)) {
    const quest = SIDE_QUESTS.find((q) => q.id === s.trackedQuestId);
    if (quest) {
      const doneCount = quest.requiredClues.filter((c) => have.has(c)).length;
      const qProgress = { done: doneCount, total: quest.requiredClues.length, label: 'Zadanie poboczne' };
      const giver = NPCS.find((n) => n.id === quest.giverNpc);
      if (giver && !s.talkedNpcs.includes(giver.id)) {
        const giverWater = giver.interiorId ? INTERIORS[giver.interiorId].accessibleAtWater : 3;
        if (giverWater >= water) {
          return build(
            npcGoal(giver.id, `Porozmawiaj: ${giver.name}`, `${quest.title} — wysłuchaj zlecenia.`),
            { progress: qProgress, actLabel: `Zadanie · ${quest.title}`, isSideQuest: true, sideQuestId: quest.id },
          );
        }
      }
      const missingAvailable = quest.requiredClues.find((c) => !have.has(c) && clueAvailable(c, water));
      if (missingAvailable) {
        return build(clueGoal(missingAvailable, `(${quest.title})`), {
          progress: qProgress,
          actLabel: `Zadanie · ${quest.title}`,
          isSideQuest: true,
          sideQuestId: quest.id,
        });
      }
      const missingBlocked = quest.requiredClues.find((c) => !have.has(c));
      if (missingBlocked) {
        return {
          id: `quest-wait:${quest.id}`,
          title: 'Zbyt wysoka woda na ten krok',
          detail: `„${quest.title}” wymaga niższego poziomu wody — wróć do głównej sprawy, by otworzyć kolejną śluzę.`,
          key: 'J',
          progress: qProgress,
          actLabel: `Zadanie · ${quest.title}`,
          isSideQuest: true,
          sideQuestId: quest.id,
        };
      }
    }
  }

  // ── 0. Noc Obecności: po trzech historiach zostaje jeden telefon ──
  if (allStoriesFinished(s) && !finaleEnd(s.flags)) {
    const label = 'Noc Obecności';
    if (!s.flags[FINALE_START]) {
      return { id: 'final-call', title: 'W całym województwie dzwonią telefony', detail: 'Zaraz któryś zadzwoni do ciebie. Wyjdź na zewnątrz i odbierz.', actLabel: label };
    }
    const done = TAPES.filter((t) => s.flags[tapeFlag(t.id)]).length;
    const progress = { done, total: TAPES.length, label: 'Taśmy' };
    const next = TAPES.find((t) => !s.flags[tapeFlag(t.id)]);
    const voices = `Głosy ze wsi: ${voiceCount(s.flags)}/8.`;
    if (next) return build({ ...npcGoal(next.npc, next.label, `${next.where} ${voices}`), id: `final:${next.id}` }, { progress, actLabel: label });
    return build(
      { id: 'final:maszt', title: 'Wejdź na antenę', detail: `Maszt RTCN na północ od Solnogrodu. Dyżurna emisji stoi przed drzwiami budynku nadajnika. ${voices}`, key: 'E', label: 'Maszt RTCN', x: MAST.x, z: MAST.z },
      { progress, actLabel: label },
    );
  }

  // ── 0a. Historia III: Solnogród — Wybory w Cieniu (10×10 km stolica + 203 km² pól) ──
  if (s.activeStoryline === 'capital') {
    const capSolved = new Set(s.solvedTestimonies.filter((id) => id.startsWith('cap_test_')));
    const totalCap = CAPITAL_ORDER.length;
    const capProgress = { done: capSolved.size, total: totalCap, label: 'Solnogród' };

    if (isCapitalFinished(s.flags)) {
      return {
        id: 'capital-done',
        title: 'Wybory w Solnogrodzie rozstrzygnięte',
        detail: 'Ukończyłeś Historię III! Rozwijaj Firmę Rolniczą „Złoty Kłos” [F4], kupuj domy, odrestauruj 5 klasyków albo wróć do Historii I i II.',
        key: 'F4',
        actLabel: act.label,
      };
    }

    if (!s.talkedNpcs.includes('kowal')) {
      return build(
        npcGoal('kowal', 'Porozmawiaj z burmistrzem Andrzejem Kowalem', 'Ratusz Wojewódzki w centrum Solnogrodu (6500, -2560). Ktoś go szpieguje przed wyborami.'),
        { progress: capProgress },
      );
    }

    if (capSolved.size >= totalCap) {
      return build(
        npcGoal('helena', 'Noc wyborcza na tarasie Ratusza', 'Znasz całą prawdę. Porozmawiaj z Heleną Morawską i wybierz „[NOC WYBORCZA]”. Finał zależy od Ciebie i od tego, komu dałeś się poznać.'),
        { progress: capProgress },
      );
    }

    const capOpen = TESTIMONIES.filter((t) => t.id.startsWith('cap_test_') && !capSolved.has(t.id));
    const capReady = capOpen.find((t) => t.cluePair.every((c) => have.has(c)));
    if (capReady) {
      const [a, b] = capReady.cluePair.map((c) => findClue(c)?.name ?? c);
      return {
        id: `codex:${capReady.id}`,
        title: 'Złóż zeznanie w Kodeksie [J]',
        detail: `Zakładka „Zeznania”: „${a}” + „${b}”, potem „Złóż zeznanie”.`,
        key: 'J',
        progress: capProgress,
        testimonyId: capReady.id,
        actLabel: act.label,
      };
    }

    const nextCap = [...capOpen].sort(
      (a, b) =>
        (CAPITAL_ORDER.indexOf(a.id) === -1 ? 99 : CAPITAL_ORDER.indexOf(a.id)) -
        (CAPITAL_ORDER.indexOf(b.id) === -1 ? 99 : CAPITAL_ORDER.indexOf(b.id)),
    )[0];
    if (nextCap) {
      const missing = nextCap.cluePair.find((c) => !have.has(c))!;
      return build(clueGoal(missing), { progress: capProgress, testimonyId: nextCap.id });
    }

    return {
      id: 'capital-explore',
      title: 'Śledztwo w Solnogrodzie',
      detail: 'Odwiedź Ratusz, Kawiarnię „Mozaika”, Redakcję Kuriera, Tajną Podsłuchownię i Warsztat Bogdana. Łącz tropy w Kodeksie [J].',
      key: 'J',
      progress: capProgress,
      actLabel: act.label,
    };
  }

  // ── 0b. Historia II: Sprawa Szybu Siódmego (Osada Szyb-7, Góra 1015 m, Kopalnia S-47) ──
  if (s.activeStoryline === 'case2') {
    const mineSolved = new Set(s.solvedTestimonies.filter((id) => id.startsWith('mine_test_')));
    const totalMine = CASE2_ORDER.length;
    const c2Progress = { done: mineSolved.size, total: totalMine, label: 'Sprawa Szybu 7' };

    if (isCase2Finished(s.flags)) {
      return {
        id: 'case2-done',
        title: 'Sprawa Szybu Siódmego zamknięta',
        detail: s.endingReached
          ? 'Obie historie ukończone! Zwiedzaj dolinę, Górę 1015 m i Kopalnię S-47.'
          : 'Możesz teraz przełączyć w Kodeksie [J] na Historię I: Kronika Zalanych!',
        key: 'J',
        actLabel: act.label,
      };
    }

    if (!s.talkedNpcs.includes('jadwiga')) {
      return build(
        npcGoal('jadwiga', 'Porozmawiaj z Jadwigą Krawczyk', 'Wdowa po mierniczym czeka w Osadzie Szyb-7 na końcu Autostrady A-47.'),
        { progress: c2Progress },
      );
    }

    if (mineSolved.size >= totalMine) {
      return build(
        npcGoal('borowski', 'Konfrontacja z Dyrektorem Borowskim', 'Masz wszystkie 7 dowodów zbrodni. Wróć do Dyrekcji w Osadzie Szyb-7 i zdecyduj, jak dolina pozna prawdę.'),
        { progress: c2Progress },
      );
    }

    const mineOpen = TESTIMONIES.filter((t) => t.id.startsWith('mine_test_') && !mineSolved.has(t.id));
    const mineReady = mineOpen.find((t) => t.cluePair.every((c) => have.has(c)));
    if (mineReady) {
      const [a, b] = mineReady.cluePair.map((c) => findClue(c)!.name);
      return {
        id: `codex:${mineReady.id}`,
        title: 'Złóż zeznanie w Kodeksie [J]',
        detail: `Zakładka „Zeznania”: „${a}” + „${b}”, potem „Złóż zeznanie”.`,
        key: 'J',
        progress: c2Progress,
        testimonyId: mineReady.id,
        actLabel: act.label,
      };
    }

    const nextMine = [...mineOpen].sort(
      (a, b) => (CASE2_ORDER.indexOf(a.id) === -1 ? 99 : CASE2_ORDER.indexOf(a.id)) - (CASE2_ORDER.indexOf(b.id) === -1 ? 99 : CASE2_ORDER.indexOf(b.id)),
    )[0];
    if (nextMine) {
      const missing = nextMine.cluePair.find((c) => !have.has(c))!;
      return build(clueGoal(missing), { progress: c2Progress, testimonyId: nextMine.id });
    }
  }

  if (s.endingReached) {
    return {
      id: 'epilogue',
      title: 'Historia I domknięta',
      detail: isCase2Finished(s.flags)
        ? 'Zwiedzaj dolinę albo zacznij Nową Grę+ z menu.'
        : 'Przełącz w Kodeksie [J] na Historię II (Osada Szyb-7 i Kopalnia S-47)!',
      key: 'J',
      actLabel: act.label,
    };
  }

  const solved = new Set(s.solvedTestimonies.filter(isValleyTestimony));
  const sluice = SLUICES.filter((x) => !s.activatedSluices.includes(x.id) && x.targetWaterLevel < water).sort(
    (a, b) => b.targetWaterLevel - a.targetWaterLevel,
  )[0];
  const progress = sluice
    ? { done: Math.min(solved.size, sluice.requiredTestimonies), total: sluice.requiredTestimonies, label: 'Zeznania' }
    : { done: Math.min(solved.size, MONOLITH_REQUIRED_TESTIMONIES), total: MONOLITH_REQUIRED_TESTIMONIES, label: 'Prawda doliny' };

  // ── 1. Finał na Suchym Dnie (po zebraniu >= 18 zeznań) ──────────────────────
  if (water === 0 && solved.size >= MONOLITH_REQUIRED_TESTIMONIES) {
    const goal: Goal = {
      id: 'monolith',
      title: 'Idź do Monolitu Paktu',
      detail: 'Znasz już całą prawdę doliny — dotknij kamienia przy Słonym Źródle [E] i zdecyduj.',
      key: 'E',
      label: 'Monolit Paktu',
      x: 20,
      z: 130,
    };
    return build(goal, { progress: undefined });
  }

  // ── 2. Prolog: rozmowa z Józefem przy grobli ────────────────────────────────
  if (solved.size === 0 && !s.talkedNpcs.includes('jozef') && water === 3) {
    return build(
      npcGoal('jozef', 'Porozmawiaj z Józefem', 'Przewoźnik stoi przy grobli i powie, od czego zacząć.'),
      { progress },
    );
  }

  // ── 3. Śluza gotowa do otwarcia ─────────────────────────────────────────────
  if (sluice && solved.size >= sluice.requiredTestimonies) {
    return build(
      {
        id: `sluice:${sluice.id}`,
        title: shortTitle(`Uruchom: ${sluice.title}`),
        detail: `${REGIONS[sluice.region].name}: zakręć korbą [E], a woda opadnie do kolejnego progu.`,
        key: 'E',
        label: sluice.title,
        x: sluice.x,
        z: sluice.z,
      },
      { progress },
    );
  }

  // ── 4. Masz już oba tropy -> złóż zeznanie w Kodeksie ───────────────────────
  const open = TESTIMONIES.filter((t) => isValleyTestimony(t.id) && !solved.has(t.id));
  const ready = open.find((t) => t.cluePair.every((c) => have.has(c)));
  if (ready) {
    const [a, b] = ready.cluePair.map((c) => findClue(c)!.name);
    return {
      id: `codex:${ready.id}`,
      title: 'Połącz tropy w Kodeksie [J]',
      detail: `Zakładka „Zeznania”: „${a}” + „${b}”, potem „Złóż zeznanie”.`,
      key: 'J',
      progress,
      testimonyId: ready.id,
      actLabel: act.label,
    };
  }

  const available = open.filter((t) => t.cluePair.every((c) => have.has(c) || clueAvailable(c, water)));

  // ── 5. Pierwsza sprawa: dom matki i Tomasz ──────────────────────────────────
  const first = available.find((t) => t.id === 'test_2');
  if (solved.size === 0 && first) {
    if (!s.talkedNpcs.includes('tomasz') && water === 3) {
      return build(
        npcGoal('tomasz', 'Porozmawiaj z Tomaszem', 'Brat czeka w domu matki i wie, co tu się dzieje.'),
        { progress, testimonyId: first.id },
      );
    }
    const missing = first.cluePair.find((c) => !have.has(c))!;
    return build(clueGoal(missing), { progress, testimonyId: first.id });
  }

  // ── 6. Kuratorski wybór kolejnej sprawy z 5-aktowej kampanii ────────────────
  const distanceTo = (id: string): number => {
    const def = findClue(id)!.def;
    const p = exteriorOf(def);
    return Math.hypot(p.x - from.x, p.z - from.z);
  };
  const orderIndex = (t: TestimonyDef): number => {
    const idx = CAMPAIGN_ORDER.indexOf(t.id);
    return idx >= 0 ? idx : 999;
  };

  // Jeśli gracz już zaczął jakąś dostępną sprawę (zebrał 1 z 2 tropów), dokończ ją
  const started = available.filter((t) => t.cluePair.some((c) => have.has(c)));
  const pool = started.length > 0 ? started : available;
  const pick =
    pool.find((t) => t.id === keepTestimonyId) ??
    [...pool].sort((a, b) => orderIndex(a) - orderIndex(b))[0];

  if (pick) {
    const missing = pick.cluePair.filter((c) => !have.has(c)).sort((a, b) => distanceTo(a) - distanceTo(b))[0];
    return build(clueGoal(missing), { progress, testimonyId: pick.id });
  }

  return {
    id: 'explore',
    title: 'Zbadaj dolinę',
    detail: 'Sonar [Spacja] pokaże echa w pobliżu.',
    key: 'Spacja',
    progress,
    actLabel: act.label,
  };
}
