import { WILD_CACHES } from './data/wildlands';
import { storyRecap } from './data/recap';
import { STORY_TITLES, isStoryFinished } from './data/storyEndings';
import { autosaveFile, buildSaveFile, canAutosave, downloadSave, parseSaveFile, pickSaveText, restoreExtras, startAutosave, stopAutosave, writeAutosave } from './systems/saveFile';
import { MASSIF_CACHES } from './data/massif';
import './styles/fonts.css';
import './styles/main.css';
import './styles/humanCraftOverhaul.css';

import {
  ACHIEVEMENTS,
  ARTIFACTS,
  ECHOES,
  FAST_TRAVEL_STOPS,
  INTERIOR_PROPS,
  INTERIORS,
  MINIGAMES,
  POIS,
  REGIONS,
  SALVAGE_SPOTS,
  SLUICES,
} from './data/world';
import { NG_PLUS_BANNER, NPCS } from './data/narrative';
import {
  CONTEMPLATION_SPOTS,
  REGION_MONOLOGUES,
  SLUICE_MONOLOGUES,
  TESTIMONY_MONOLOGUES,
  UNDERGROUND_MONOLOGUES,
} from './data/monologues';
import { getAbsentNpcs } from './data/aftermath';
import { countValleyTestimonies, MONOLITH_REQUIRED_TESTIMONIES } from './data/objectives';
import { GUIDE_NPCS, pickAmbientBark, type AmbientRole } from './data/ambientDialogues';
import {
  CPN_SPOT,
  CRAFT_RECIPES,
  SAFEHOUSE_SPOT,
  SHOP_ITEMS,
  SUPPLY_ITEMS,
  VEHICLES,
  formatZloty,
  WEAPON_TIER_LABELS,
  WEAPONS,
  XP_REWARDS,
  computeDerivedStats,
} from './data/combat';
import { GameEngine, START_LOOK } from './engine/Engine';
import { audioEngine } from './systems/AudioEngine';
import { carRadioPlayer } from './systems/CarRadioPlayer';
import { voiceSynth } from './systems/VoiceSynth';
import { gamepadManager } from './systems/GamepadManager';
import { DEFAULT_SPAWN, gameStore } from './systems/GameStore';
import { CutscenePlayer, type CutsceneId } from './ui/CutscenePlayer';
import { ExplorationController } from './ui/ExplorationController';
import { AgriEstateController } from './ui/AgriEstateController';
import { JobsController } from './ui/JobsController';
import { JobsWorld } from './engine/JobsWorld';
import { ownedAntiques } from './data/jobs';
import { CAPITAL_SERVICE_SPOTS } from './engine/CapitalWorldBuilder';
import { applyHudScale, ExtrasController } from './ui/ExtrasController';
import { setMapFootprints } from './ui/SatelliteMap';
import { HelpCard } from './ui/HelpCard';
import { HudController } from './ui/HudController';
import { MinigamesController } from './ui/MinigamesController';
import { NarratorController } from './ui/NarratorController';
import { ObjectiveGuide } from './ui/ObjectiveGuide';
import { PrlClassicsController } from './ui/PrlClassicsController';
import { PrlFunController } from './ui/PrlFunController';
import { VillageController } from './ui/VillageController';
import { FinaleController } from './ui/FinaleController';
import { BenchmarkController } from './ui/BenchmarkController';
import { PrlBottles } from './engine/prlBottles';
import type { JobSpot } from './engine/Engine';
import { RadmorWalkieController } from './ui/RadmorWalkieController';
import { TutorialController } from './ui/TutorialController';
import { IS_MOBILE, pauseAudioInBackground } from './mobile/device';
import { TouchUi } from './mobile/TouchUi';
import { watchTouchText } from './mobile/touchText';
import {
  DAY_PHASE_LABELS,
  WATER_LABELS,
  WEATHER_LABELS,
  type GameSettings,
  type InteriorId,
  type InteractableTarget,
  type RegionId,
  type SonarSignal,
  type WeaponId,
} from './types/game';

function bootstrap(): void {
  const viewport = document.getElementById('viewport');
  if (!viewport) {
    throw new Error('Brak elementu #viewport w index.html');
  }

  const canvas = document.createElement('canvas');
  canvas.id = 'game-canvas';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  viewport.innerHTML = '';
  viewport.appendChild(canvas);

  gameStore.load();
  const initialSave = gameStore.getSaveData();

  const artifactMap = new Map(ARTIFACTS.map((a) => [a.id, a]));
  const echoMap = new Map(ECHOES.map((e) => [e.id, e]));
  const poiMap = new Map(POIS.map((p) => [p.id, p]));
  const sluiceMap = new Map(SLUICES.map((s) => [s.id, s]));
  const npcMap = new Map(NPCS.map((n) => [n.id, n]));
  const minigameMap = new Map(MINIGAMES.map((m) => [m.id, m]));
  const salvageMap = new Map(SALVAGE_SPOTS.map((s) => [s.id, s]));
  const propMap = new Map(INTERIOR_PROPS.map((p) => [p.id, p]));
  // skrzynki z solą w terenie: ta sama obsługa i trwałość co skrytki we wnętrzach
  for (const c of MASSIF_CACHES) propMap.set(c.id, { ...c, kind: 'drawer' } as (typeof INTERIOR_PROPS)[number]);
  for (const c of WILD_CACHES) propMap.set(c.id, { ...c, kind: 'drawer' } as (typeof INTERIOR_PROPS)[number]);
  const achievementMap = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
  const shopItemMap = new Map(SHOP_ITEMS.map((s) => [s.id, s]));

  let hud: HudController | undefined;
  let extras: ExtrasController | undefined;
  let cutscenes: CutscenePlayer | undefined;
  let radmor: RadmorWalkieController | undefined;
  let prlClassics: PrlClassicsController | undefined;
  let prlFun: PrlFunController | undefined;
  let villages: VillageController | undefined;
  let benchmark: BenchmarkController | undefined;
  let finale: FinaleController | undefined;
  let exploration: ExplorationController | undefined;
  let agriEstate: AgriEstateController | undefined;
  let agriTickAccum = 0;
  let jobs: JobsController | undefined;
  let jobsWorld: JobsWorld | undefined;
  let narrator: NarratorController | undefined;
  /** Sceny fabularne czekające na zamknięcie Kodeksu; za jednym razem można złożyć kilka zeznań. */
  const storyCutscenes: CutsceneId[] = [];
  const playNextStoryCutscene = (): void => {
    if (!cutscenes || cutscenes.isPlaying() || gameStore.exploration || isAnyOverlayOpen()) return;
    const next = storyCutscenes.shift();
    if (next) cutscenes.play(next);
  };
  /** komunikat startowy historii — czeka, aż skończy się jej scena otwierająca */
  let pendingStoryToast: Parameters<HudController['showToast']>[0] | null = null;
  let pendingSluiceThought: string | null = null;
  const knownSolvedTestimonies = new Set<string>(initialSave.solvedTestimonies);

  let guide: ObjectiveGuide | undefined;
  let tutorial: TutorialController | undefined;
  let touchUi: TouchUi | undefined;
  // przed HUD-em: otwarta karta pomocy przechwytuje klawisze jako pierwsza
  const help = new HelpCard(() => updateEngineInputGate());

  const isAnyOverlayOpen = (): boolean =>
    help.isOpen() ||
    (hud ? hud.getOverlay() !== 'none' : true) ||
    minigames.isOpen() ||
    (extras ? extras.isOpen() : false) ||
    (exploration ? exploration.isOpen() : false) ||
    (agriEstate ? agriEstate.isOpen() : false) ||
    (jobs ? jobs.isOpen() : false) ||
    (cutscenes ? cutscenes.isPlaying() : false) ||
    (narrator ? narrator.isContemplating() : false) ||
    (radmor ? radmor.isOpen() : false) ||
    (prlClassics ? prlClassics.isOpen() : false) ||
    (prlFun ? prlFun.isOpen() : false) ||
    (villages ? villages.isOpen() : false) ||
    (benchmark ? benchmark.isOpen() : false);

  const updateEngineInputGate = (): void => {
    engine.setInputEnabled(!isAnyOverlayOpen() && !touchUi?.isMenuOpen());
  };

  const applyAllSettings = (settings: GameSettings): void => {
    engine.applySettings(settings);
    applyHudScale(settings.hudScale ?? 1);
    audioEngine.applyVolumes(settings.ambientVolume, settings.sfxVolume, settings.radioVolume);
    audioEngine.setVoiceWhispers(settings.voiceWhispers ?? true);
    const scopeOn = settings.oscilloscope ?? true;
    audioEngine.setDroneEnabled(scopeOn);
    document.body.classList.toggle('scope-off', !scopeOn);
    carRadioPlayer.setVolume(settings.radioVolume);
    voiceSynth.setMode(settings.voiceSynthMode ?? 'auto');
    voiceSynth.setVolume(settings.voiceVolume ?? 0.85);
  };

  const syncEngineFromStore = (): void => {
    const save = gameStore.getSaveData();
    engine.syncProgress({
      collectedArtifacts: save.collectedArtifacts,
      heardEchoes: save.heardEchoes,
      activatedSluices: save.activatedSluices,
      solvedMinigames: save.progression.solvedMinigames,
      triggeredEvents: save.progression.triggeredEvents,
      salvagedSpots: save.progression.salvagedSpots,
    });
    engine.syncProgression(save.progression);
    engine.setAbsentNpcs(getAbsentNpcs(save));
  };

  const tryUnlockAchievement = (id: string): void => {
    if (!gameStore.unlockAchievement(id)) return;
    const def = achievementMap.get(id);
    if (!def) return;
    audioEngine.playAchievement();
    hud?.showToast({
      kicker: `Odznaczenie · ${def.stamp}`,
      title: def.title,
      text: def.description,
      variant: 'testimony',
      duration: 5000,
    });
  };

  const checkAchievements = (): void => {
    const snap = gameStore.getSnapshot();
    const prog = snap.progression;
    if (snap.collectedArtifacts.length + snap.heardEchoes.length >= 1) {
      tryUnlockAchievement('ach_first_clue');
    }
    if (snap.solvedTestimonies.length >= 1) {
      tryUnlockAchievement('ach_first_testimony');
    }
    if (snap.activatedSluices.length >= 1) {
      tryUnlockAchievement('ach_first_sluice');
    }
    if (snap.boat.boarded) {
      tryUnlockAchievement('ach_boat_captain');
    }
    if (snap.heardStations.length >= 3) {
      tryUnlockAchievement('ach_radio_listener');
    }
    if (prog.defeatedEnemies.length >= 1) {
      tryUnlockAchievement('ach_first_kill');
    }
    if (prog.defeatedEnemies.length >= 6) {
      tryUnlockAchievement('ach_slayer_6');
    }
    if (prog.solvedMinigames.length >= 1) {
      tryUnlockAchievement('ach_minigame');
    }
    if (Object.values(prog.weaponTiers).some((tier) => tier >= 2)) {
      tryUnlockAchievement('ach_weapon_upgrade');
    }
    if (snap.discoveredRegions.length >= Object.keys(REGIONS).length) {
      tryUnlockAchievement('ach_explorer_all');
    }
  };

  const announceLevelUp = (newLevel: number, newlyUnlocked: WeaponId[]): void => {
    audioEngine.playLevelUp();
    const derived = computeDerivedStats(gameStore.getSaveData().progression);
    syncEngineFromStore();
    engine.setPlayerHp(derived.maxHp);
    const unlockedText = newlyUnlocked.length
      ? ` Odblokowano: ${newlyUnlocked.map((w) => WEAPONS[w].name).join(', ')}.`
      : '';
    hud?.showToast({
      kicker: `Awans · Poziom ${newLevel}`,
      title: '+1 Punkt Rozwoju',
      text: `Otwórz [K] Postać i Broń, aby rozwinąć umiejętności.${unlockedText}`,
      variant: 'testimony',
      duration: 6200,
    });
  };

  const awardXp = (amount: number): void => {
    const res = gameStore.addXp(amount);
    if (res.leveledUp) {
      announceLevelUp(res.newLevel, res.newlyUnlockedWeapons);
    }
  };

  const minigames = new MinigamesController({
    onOpen: () => {
      updateEngineInputGate();
    },
    onClose: () => {
      updateEngineInputGate();
    },
    onMorseSignal: (isDash) => {
      audioEngine.playMorseTone(isDash);
    },
    onSafeClick: (nearTarget) => {
      audioEngine.playSafeClick(nearTarget);
    },
    onSafeUnlock: () => {
      audioEngine.playSafeUnlock();
    },
    onSolved: (station) => {
      const prevLevel = gameStore.getSaveData().progression.level;
      const prevWeapons = new Set(gameStore.getSaveData().progression.unlockedWeapons);
      const solved =
        station.kind === 'winch'
          ? gameStore.markSalvaged(
              station.id,
              station.rewardXp,
              station.rewardSalt,
              station.rewardAmmo,
            )
          : gameStore.markMinigameSolved(
              station.id,
              station.rewardXp,
              station.rewardSalt,
              station.rewardAmmo,
            );
      if (solved) {
        syncEngineFromStore();
        const after = gameStore.getSaveData().progression;
        if (after.level > prevLevel) {
          const newlyUnlocked = after.unlockedWeapons.filter((w) => !prevWeapons.has(w));
          announceLevelUp(after.level, newlyUnlocked);
        }
        hud?.showToast({
          kicker: station.kind === 'winch' ? 'Wyłowiono z dna' : 'Sekret otwarty',
          title: station.rewardTitle,
          text: `+${station.rewardXp} XP · +${station.rewardSalt} Pyłu Solnego · +${station.rewardAmmo} amunicji`,
          variant: 'clue',
          duration: 5600,
        });
        checkAchievements();
      }
    },
  });

  cutscenes = new CutscenePlayer({
    onStart: (id, duration) => {
      narrator?.clearQueue();
      if (finale?.isFinale(id)) finale.begin(duration);
      else engine.startCinematicCutscene(id as Parameters<typeof engine.startCinematicCutscene>[0], duration);
      updateEngineInputGate();
      document.body.dataset.cutscene = '1';
    },
    onTick: (id, elapsed, duration) => {
      engine.setCinematicTime(finale?.isFinale(id) ? finale.shotTime(elapsed, duration) : elapsed);
    },
    hold: () => engine.isWorldArriving(),
    onEnd: (id) => {
      engine.stopCinematicCutscene();
      delete document.body.dataset.cutscene;
      if (id === 'monolith') hud?.openMonolithDialogue();
      if (finale?.isFinale(id)) finale.end();
      if (pendingStoryToast) {
        hud?.showToast(pendingStoryToast);
        pendingStoryToast = null;
      }
      // samouczek startuje po intro nowej gry (nie w NG+)
      if (id === 'intro' && gameStore.getSaveData().progression.ngPlusCount === 0) tutorial?.start();
      if (pendingSluiceThought) {
        const line = pendingSluiceThought;
        pendingSluiceThought = null;
        narrator?.say(line, 'Myśli hydrologa · odpływ');
      }
      updateEngineInputGate();
      if (storyCutscenes.length) window.setTimeout(playNextStoryCutscene, 900);
    },
  });

  narrator = new NarratorController({
    onContemplationChange: (active) => {
      if (active) {
        engine.startContemplationCamera();
        document.body.dataset.contemplation = '1';
      } else {
        engine.stopContemplationCamera();
        delete document.body.dataset.contemplation;
      }
      updateEngineInputGate();
    },
    onThoughtCue: () => {
      audioEngine.playMorseTick(0.05);
    },
  });

  // ── Zapis w pliku .json ──
  const saveToFile = (): string => {
    if (gameStore.exploration) return 'Tryb Eksploracji nie ma czego zapisać.';
    gameStore.flushSave();
    return `Zapisano plik „${downloadSave(buildSaveFile(gameStore.getSaveData()))}”.`;
  };
  const loadSaveText = (text: string): { ok: boolean; text: string } => {
    if (gameStore.exploration) return { ok: false, text: 'W Trybie Eksploracji nie można wczytać zapisu.' };
    const parsed = parseSaveFile(text);
    if (!parsed.ok) return { ok: false, text: `${parsed.error} Nic nie zmieniono.` };
    const now = gameStore.getSaveData();
    if (gameStore.hasSave() && now.playTimeSec > 300 && !window.confirm(`Wczytać zapis: ${parsed.label}?\n\nZastąpi obecny postęp. Jeśli chcesz go zachować, najpierw zapisz go do pliku.`)) {
      return { ok: false, text: 'Nie wczytano pliku. Postęp bez zmian.' };
    }
    // plik autozapisu należał do poprzedniej gry
    stopAutosave();
    storyCutscenes.length = 0;
    cutscenes?.stop();
    // najpierw świat: reset stawia gracza na punkcie startowym i ta pozycja trafiłaby do wczytanego zapisu
    engine.resetWorldForNewRun(); // obejmuje exitEpilogueMode()
    if (!gameStore.importSaveJson(parsed.save)) return { ok: false, text: 'Nie udało się odczytać tego zapisu.' };
    restoreExtras(parsed.extras);
    hud?.resumeLoadedSave();
    return { ok: true, text: parsed.label };
  };
  window.setInterval(() => {
    if (!autosaveFile() || gameStore.exploration || hud?.getOverlay() === 'title') return;
    void writeAutosave(buildSaveFile(gameStore.getSaveData())).then((ok) => {
      if (!ok) hud?.showToast({ kicker: 'Autozapis', title: 'Plik jest niedostępny', text: 'Autozapis do pliku został wyłączony. Postęp dalej zapisuje się w przeglądarce.', duration: 7000 });
    });
  }, 60_000);

  const contemplationMap = new Map(CONTEMPLATION_SPOTS.map((s) => [s.id, s]));

  /** Początek Historii II albo III: scena otwierająca (raz na zapis), po niej komunikat z celem. */
  const openStory = (storyline: 'case2' | 'capital', toast: Parameters<HudController['showToast']>[0]): void => {
    const flag = `cs_${storyline}_intro`;
    if (!cutscenes || gameStore.getSaveData().flags[flag]) {
      hud?.showToast(toast);
      return;
    }
    gameStore.setFlag(flag, true);
    pendingStoryToast = toast;
    cutscenes.play(storyline === 'case2' ? 'case2_intro' : 'cap_intro');
  };

  /** Świat od zera (nowa gra / NG+) — store jest już zresetowany. */
  const startFreshRun = (): void => {
    knownSolvedTestimonies.clear();
    storyCutscenes.length = 0;
    pendingStoryToast = null;
    pendingSluiceThought = null;
    engine.resetWorldForNewRun();
    gameStore.discoverRegion('stary_przyplaw');
    syncEngineFromStore();
    engine.setWaterLevel(3, true);
    if (engine.interiorId) {
      engine.exitInterior(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z);
    } else {
      engine.teleportExterior(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z);
    }
    engine.faceTowards(START_LOOK.x, START_LOOK.z);
    const save = gameStore.getSaveData();
    engine.setPlayerHp(computeDerivedStats(save.progression).maxHp);
    applyAllSettings(save.settings);
    jobs?.reload();
    prlFun?.reload();
    villages?.reload();
    finale?.reload();
  };

  const handleUseHeal = (): void => {
    const res = gameStore.useHeal();
    if (res.healed) {
      audioEngine.playHeal();
      engine.setPlayerHp(res.newHp);
      syncEngineFromStore();
    } else {
      const snap = gameStore.getSnapshot();
      hud?.showToast({
        kicker: 'Zioła Aptekarki',
        text:
          snap.progression.heals <= 0
            ? 'Brak ziół leczniczych. Wytwórz je w Warsztacie [K] za Pył Solny lub zdobądź poziom.'
            : 'Jesteś w pełni sił.',
        variant: 'info',
        duration: 2800,
      });
    }
  };

  const handleSelectWeapon = (weaponId: WeaponId): void => {
    if (gameStore.selectWeapon(weaponId)) {
      audioEngine.playUiClick();
      syncEngineFromStore();
    }
  };

  const handleRespawn = (): void => {
    gameStore.respawnAtCamp();
    const save = gameStore.getSaveData();
    const derived = computeDerivedStats(save.progression);
    // budzimy się tam, gdzie toczy się aktywna historia
    const camp =
      save.activeStoryline === 'capital'
        ? { x: 6500, z: -2510, region: 'solnogrod' as const, title: 'Powrót na Plac Wyborczy', text: 'Pogotowie zostawiło Cię na ławce pod Ratuszem.' }
        : save.activeStoryline === 'case2'
          ? { x: 14, z: -2445, region: 'osada_szyb_7' as const, title: 'Powrót do Osady Szyb-7', text: 'Ratownicy z kopalni wynieśli Cię na rondo.' }
          : { x: DEFAULT_SPAWN.x, z: DEFAULT_SPAWN.z, region: 'stary_przyplaw' as const, title: 'Powrót na groblę w Starym Przypławiu', text: 'Józef wyciągnął Cię z mgły.' };
    if (engine.interiorId) {
      engine.exitInterior(camp.x, camp.z);
    } else {
      engine.teleportExterior(camp.x, camp.z);
    }
    gameStore.fastTravel(camp.x, camp.z, camp.region);
    engine.setPlayerHp(derived.maxHp);
    syncEngineFromStore();
    hud?.showToast({
      kicker: 'Odzyskana przytomność',
      title: camp.title,
      text: `${camp.text} Wszystkie odkrycia, poziomy i zeznania pozostały w Kodeksie.`,
      variant: 'warning',
      duration: 6000,
    });
  };

  const handleInteract = (target: InteractableTarget): void => {
    if (target.kind === 'npc' || target.kind === 'guide_npc') tutorial?.notify('talk');
    if (target.kind === 'taxi_board') tutorial?.notify('car');
    switch (target.kind) {
      case 'door_enter': {
        const id = target.id as InteriorId;
        const def = INTERIORS[id];
        if (!def) return;
        carRadioPlayer.stop();
        const firstVisit = !gameStore.getSaveData().visitedInteriors.includes(id);
        gameStore.enterInterior(id);
        audioEngine.playUiClick();
        if (firstVisit) {
          awardXp(XP_REWARDS.interior);
          if (id === 'archiwum_obiektu_04' && !gameStore.exploration) {
            gameStore.setFlag('cs_obiekt04', true);
            cutscenes?.play('obiekt04');
          } else if (id === 'podziemne_miasto' && !gameStore.exploration && !gameStore.getSaveData().flags['cs_podziemne_miasto']) {
            gameStore.setFlag('cs_podziemne_miasto', true);
            cutscenes?.play('podziemne_miasto');
          }
          const ugLine = UNDERGROUND_MONOLOGUES[id];
          if (ugLine && id !== 'archiwum_obiektu_04' && id !== 'podziemne_miasto') {
            narrator?.say(ugLine, `Myśli hydrologa · ${def.name}`);
          }
        }
        hud?.showToast({
          kicker: 'Wnętrze budynku · [F2] zmiana widoku',
          title: def.name,
          text: def.ambientNote,
          variant: 'info',
          duration: 5200,
        });
        return;
      }

      case 'door_exit': {
        const id = target.id as InteriorId;
        const def = INTERIORS[id];
        if (!def) return;
        gameStore.exitInterior(def.returnX, def.returnZ);
        audioEngine.playUiClick();
        return;
      }

      case 'artifact': {
        const art = artifactMap.get(target.id);
        if (!art) return;
        const added = gameStore.collectArtifact(art.id);
        if (added) {
          audioEngine.playClueFound();
          gameStore.addAmmo(1);
          gameStore.addSaltDust(8);
          awardXp(XP_REWARDS.artifact);
          syncEngineFromStore();
          checkAchievements();
        }
        hud?.notifyArtifact(art);
        return;
      }

      case 'echo': {
        const echo = echoMap.get(target.id);
        if (!echo) return;
        const added = gameStore.hearEcho(echo.id);
        if (added) {
          audioEngine.playClueFound();
          gameStore.addSaltDust(6);
          awardXp(XP_REWARDS.echo);
          syncEngineFromStore();
          checkAchievements();
        }
        hud?.notifyEcho(echo);
        return;
      }

      case 'poi': {
        if (target.id === 'metro_cinematic_ride') {
          audioEngine.playUiClick();
          const curInt = engine.interiorId;
          // Pętla Metra M-47: Nowy Brzeg ↔ Kopalnia S-47 ↔ Stolica Solnogród
          engine.playCinematicMetroRide(() => {
            if (curInt === 'podziemne_miasto') {
              engine.enterInterior('kopalnia_s47'); gameStore.enterInterior('kopalnia_s47');
              hud?.showToast({
                kicker: 'Metro M-47 · Linia Północna',
                title: 'Stacja Kopalnia Soli S-47',
                text: 'Dojechałeś podziemnym metrem prosto do Zajezdni Kopalni S-47. Przed Tobą czekają wagoniki [E]!',
                variant: 'testimony',
                duration: 6000,
              });
            } else if (curInt === 'kopalnia_s47') {
              engine.exitInterior(6460, -2490);
              gameStore.fastTravel(6460, -2490, 'solnogrod');
              hud?.showToast({
                kicker: 'Metro M-47 · Linia Stołeczna',
                title: 'Stacja Solnogród-Centrum',
                text: 'Wysiadłeś w sercu 10-kilometrowej Stolicy Solnogród, obok Ratusza Wojewódzkiego i Kantoru Soli „Salina”.',
                variant: 'testimony',
                duration: 6500,
              });
            } else {
              engine.enterInterior('podziemne_miasto'); gameStore.enterInterior('podziemne_miasto');
              hud?.showToast({
                kicker: 'Metro M-47 · Linia Dolinna',
                title: 'Stacja Nowy Brzeg (Podziemne Miasto)',
                text: 'Wróciłeś linią M-47 pod Dolinę Starego Przypławu.',
                variant: 'testimony',
                duration: 5500,
              });
            }
          });
          return;
        }
        const poi = poiMap.get(target.id);
        if (!poi) return;
        const added = gameStore.inspectPoi(poi.id);
        audioEngine.playUiClick();
        if (added) {
          awardXp(XP_REWARDS.poi);
        }
        hud?.notifyPoi(poi);
        return;
      }

      case 'npc': {
        const npc = npcMap.get(target.id as (typeof NPCS)[number]['id']);
        if (!npc) return;
        gameStore.markNpcTalked(npc.id);
        hud?.openDialogue(npc);
        return;
      }

      case 'ambient_npc': {
        engine.engageAmbientNpc(target.id);
        const bark = pickAmbientBark(target.id, target.role as AmbientRole);
        audioEngine.playUiClick();
        voiceSynth.speak(bark.text, 'npc_male');
        hud?.showToast({
          kicker: `Przechodzień · ${bark.roleLabel}`,
          text: `„${bark.text}”`,
          variant: 'info',
          duration: 5200,
        });
        return;
      }

      case 'guide_npc': {
        const guide = GUIDE_NPCS.find((g) => g.id === target.id);
        if (!guide) return;
        engine.engageGuideNpc(guide.id);
        hud?.openGuideDialogue(guide, () => extras?.openShop());
        return;
      }

      case 'resort': {
        const action = engine.resortAct(target.id);
        if (!action) return;
        if (action.cost && !gameStore.spendCash(action.cost)) {
          audioEngine.playMorseTick(0.12);
          hud?.showToast({
            kicker: action.kicker,
            title: 'Za mało złotówek',
            text: `Potrzeba ${formatZloty(action.cost)}. Zarób kursami TAXI lub kurierem [Y]!`,
            variant: 'info',
            duration: 3600,
          });
          return;
        }
        if (action.cost) audioEngine.playCashRegister();
        else audioEngine.playUiClick();
        engine.resortApply(action);
        syncEngineFromStore();
        if (action.contemplation) narrator?.say(action.text, 'Myśli hydrologa · Słone Piaski');
        hud?.showToast({
          kicker: action.cost ? `${action.kicker} · -${formatZloty(action.cost)}` : action.kicker,
          title: action.title,
          text: action.text,
          variant: action.cost ? 'testimony' : 'info',
          duration: 5200,
        });
        return;
      }

      case 'capital_service': {
        if (target.id.startsWith('job:')) {
          audioEngine.playUiClick();
          jobs?.interact(target.id);
          return;
        }
        if (target.id.startsWith('prl:')) {
          audioEngine.playUiClick();
          prlFun?.interact(target.id);
          return;
        }
        if (target.id === 'final:maszt') {
          finale?.interact();
          return;
        }
        if (target.id.startsWith('wies:')) {
          villages?.interact(target.id);
          return;
        }
        const sp = CAPITAL_SERVICE_SPOTS.find((s) => s.id === target.id);
        if (!sp) return;
        audioEngine.playUiClick();
        if (sp.kind === 'farm_hq') {
          agriEstate?.open('firm');
        } else if (sp.kind === 'salt_exchange') {
          agriEstate?.open('salt');
        } else if (sp.kind === 'cpn') {
          engine.activateFuelBoost(CPN_SPOT.boostSec);
          hud?.showToast({
            kicker: 'CPN · Solnogród',
            title: sp.name,
            text: 'Zatankowano paliwo wysokooktanowe — prędkość maksymalna i przyspieszenie podniesione!',
            variant: 'info',
            duration: 4500,
          });
        } else if (sp.kind === 'shop') {
          extras?.openShop();
        } else if (sp.kind === 'workshop') {
          engine.enterInterior('capital_warsztat'); gameStore.enterInterior('capital_warsztat');
        } else if (sp.kind === 'press_office') {
          engine.enterInterior('capital_redakcja'); gameStore.enterInterior('capital_redakcja');
        } else if (sp.kind === 'cargo_depot') {
          jobs?.openCargo();
        } else if (sp.kind === 'garage_find' && sp.carId) {
          jobs?.collectWreck(sp.carId);
        }
        return;
      }

      case 'sluice': {
        const sluice = sluiceMap.get(target.id);
        if (!sluice) return;
        const activated = hud?.tryActivateSluice(sluice) ?? false;
        if (activated) {
          syncEngineFromStore();
          checkAchievements();
        }
        return;
      }

      case 'contemplation': {
        const spot = contemplationMap.get(target.id);
        if (!spot) return;
        audioEngine.playUiClick();
        narrator?.openContemplation(spot, gameStore.getSnapshot());
        return;
      }

      case 'monolith': {
        const solvedCount = countValleyTestimonies(gameStore.getSaveData().solvedTestimonies);
        if (!gameStore.exploration && solvedCount < MONOLITH_REQUIRED_TESTIMONIES) {
          audioEngine.playMorseTick(0.12);
          const msg = `Monolit milczy. Masz ${solvedCount} z ${MONOLITH_REQUIRED_TESTIMONIES} zeznań — zbadaj Zatopiony Kościół, Pustynię Solną i głębokie podziemia, zanim staniesz przed sądem 1947 roku.`;
          hud?.showToast({
            kicker: 'MONOLIT PAKTU · ZA WCZEŚNIE',
            title: `Zeznania: ${solvedCount} z ${MONOLITH_REQUIRED_TESTIMONIES}`,
            text: msg,
            variant: 'warning',
          });
          narrator?.say(
            'Kamień jest zimny jak lód. Jeszcze nie wiem wszystkiego — bez reszty zeznań nie będę wiedział, co naprawdę podpisuję.',
            'Myśli hydrologa · Słone Źródło',
          );
          return;
        }
        if (!gameStore.exploration && !gameStore.getSaveData().flags['seen_monolith_cutscene']) {
          gameStore.setFlag('seen_monolith_cutscene', true);
          if (cutscenes) {
            // dialog otworzy się w onEnd, żeby nie wisiał pod scenką
            cutscenes.play('monolith');
            return;
          }
        }
        hud?.openMonolithDialogue();
        return;
      }

      case 'minigame': {
        const station = minigameMap.get(target.id);
        if (!station) return;
        audioEngine.playUiClick();
        minigames.open(station);
        return;
      }

      case 'salvage_spot': {
        const spot = salvageMap.get(target.id);
        if (!spot) return;
        audioEngine.playUiClick();
        minigames.open({
          id: spot.id,
          kind: 'winch',
          title: spot.title,
          subtitle: 'Wciągarka Łodzi Józefa',
          region: spot.region,
          x: spot.x,
          z: spot.z,
          accessibleAtWater: spot.minWaterLevel,
          clueText: 'Wciśnij [SPACJĘ] lub kliknij, gdy wskazówka znajdzie się w bursztynowej strefie napięcia liny.',
          rewardXp: spot.rewardXp,
          rewardSalt: spot.rewardSalt,
          rewardAmmo: spot.rewardAmmo,
          rewardTitle: spot.title,
          rewardLore: spot.loreText,
        });
        return;
      }

      case 'interior_prop': {
        const prop = propMap.get(target.id);
        if (!prop) return;
        if (prop.kind === 'gramophone') {
          audioEngine.playGramophoneNote();
          hud?.showToast({
            kicker: 'Gramofon Bambino · 1969',
            title: prop.label,
            text: prop.noteText,
            variant: 'echo',
            duration: 5400,
          });
          return;
        }
        const looted = gameStore.markPropLooted(prop.id, prop.rewardSalt, prop.rewardAmmo);
        if (looted) {
          audioEngine.playCraft();
          syncEngineFromStore();
          const bonus: string[] = [];
          if (prop.rewardSalt) bonus.push(`+${prop.rewardSalt} Pyłu Solnego`);
          if (prop.rewardAmmo) bonus.push(`+${prop.rewardAmmo} amunicji`);
          hud?.showToast({
            kicker: prop.kind === 'switch' ? 'Zwrotnica kolejowa' : 'Przeszukano skrytkę',
            title: prop.label,
            text: `${prop.noteText}${bonus.length ? ` (${bonus.join(', ')})` : ''}`,
            variant: 'clue',
            duration: 5000,
          });
        } else {
          audioEngine.playUiClick();
          hud?.showToast({
            kicker: prop.label,
            text: 'Ta skrytka jest już pusta.',
            variant: 'info',
            duration: 2400,
          });
        }
        return;
      }

      case 'shop_open': {
        audioEngine.playUiClick();
        extras?.openShop();
        return;
      }

      case 'boat_board': {
        audioEngine.playUiClick();
        hud?.showToast({
          kicker: 'Łódź Przewoźnika Józefa',
          title: 'Na pokładzie',
          text: 'W/S — wiosło i silnik, A/D — ster, Shift — szybszy bieg. Podpłyń do brzegu i wciśnij [E], by wysiąść.',
          variant: 'info',
          duration: 4800,
        });
        tryUnlockAchievement('ach_boat_captain');
        return;
      }

      case 'boat_disembark': {
        audioEngine.playUiClick();
        return;
      }

      case 'handcar_board': {
        audioEngine.playUiClick();
        hud?.showToast({
          kicker: 'Drezyna PKP · Tor północny',
          title: 'Na drezynie',
          text: 'W/S — pompuj wzdłuż torowiska do Tunelu Kolejowego. [E] — zsiądź obok torów.',
          variant: 'info',
          duration: 4800,
        });
        return;
      }

      case 'handcar_disembark': {
        audioEngine.playUiClick();
        return;
      }

      case 'taxi_board': {
        const activeId = gameStore.getSaveData().progression.activeVehicle ?? 'maluch';
        const vDef = VEHICLES[activeId];
        audioEngine.playUiClick();
        hud?.showToast({
          kicker: vDef.name,
          title: 'Za kierownicą',
          text: vDef.canDoTaxi
            ? 'W/S gaz, A/D skręt, Spacja hamulec. [G] kurs TAXI, [Y] kurier, [H] klakson, [L] długie światła, [E] wysiądź.'
            : 'W/S gaz, A/D skręt, Spacja hamulec. [Y] zlecenie kurierskie, [H] klakson, [L] długie światła, [E] zsiądź.',
          variant: 'info',
          duration: 6000,
        });
        return;
      }

      case 'taxi_disembark': {
        audioEngine.playUiClick();
        return;
      }

      case 'cpn_fuel': {
        if (gameStore.spendCash(CPN_SPOT.fuelCostZloty)) {
          engine.activateFuelBoost(CPN_SPOT.boostSec);
          audioEngine.playCashRegister();
          syncEngineFromStore();
          hud?.showToast({
            kicker: `Stacja CPN · -${formatZloty(CPN_SPOT.fuelCostZloty)}`,
            title: 'Zatankowano Etylinę 94!',
            text: '+15% prędkości pojazdu przez 3 minuty. Sprawdź też Odcinki Specjalne Rajdu PRL w Garażu [U]!',
            variant: 'testimony',
            duration: 5000,
          });
        } else {
          audioEngine.playMorseTick(0.12);
          hud?.showToast({
            kicker: 'Stacja CPN',
            title: 'Za mało złotówek',
            text: `Pełny bak Etyliny 94 kosztuje ${formatZloty(CPN_SPOT.fuelCostZloty)}. Zarób kursami TAXI lub kurierem [Y]!`,
            variant: 'info',
            duration: 3800,
          });
        }
        return;
      }

      case 'safehouse_garage': {
        const prog = gameStore.getSaveData().progression;
        if (!prog.ownsSafehouse) {
          if (gameStore.buySafehouse(SAFEHOUSE_SPOT.priceZloty)) {
            audioEngine.playCashRegister();
            syncEngineFromStore();
            hud?.showToast({
              kicker: `Nieruchomość · -${formatZloty(SAFEHOUSE_SPOT.priceZloty)}`,
              title: 'Garaż nr 4 jest Twój!',
              text: 'Masz własną kryjówkę w Nowym Brzegu: darmowy odpoczynek (pełne HP, +6 h) i dostęp do Garażu PRL.',
              variant: 'testimony',
              duration: 5500,
            });
            extras?.openGarage();
          } else {
            audioEngine.playMorseTick(0.12);
            hud?.showToast({
              kicker: 'Garaż nr 4 · Kryjówka',
              title: `Cena: ${formatZloty(SAFEHOUSE_SPOT.priceZloty)}`,
              text: 'Brakuje środków. Zarób na kursach TAXI, zleceniach kurierskich [Y] lub Rajdzie PRL.',
              variant: 'info',
              duration: 4200,
            });
          }
        } else {
          const maxHp = computeDerivedStats(prog).maxHp;
          engine.setPlayerHp(maxHp);
          engine.advanceTimeHours(6);
          audioEngine.playUiClick();
          hud?.showToast({
            kicker: 'Garaż nr 4 · Kryjówka',
            title: 'Odpoczynek zakończony',
            text: 'Zdrowie w pełni odnowione, zegar przesunięty o +6 godz. Otwarto Garaż PRL.',
            variant: 'info',
            duration: 4200,
          });
          extras?.openGarage();
        }
        return;
      }
    }
  };

  const handleSonarPulse = (signal: SonarSignal): void => {
    tutorial?.notify('sonar');
    audioEngine.playSonarPing(Math.max(0.25, signal.strength));
    gamepadManager.rumbleSonar();
    if (signal.nearestDist < 55) {
      audioEngine.playMorseTick();
    }
  };

  const handleRegionChange = (region: RegionId): void => {
    if (hud?.getOverlay() === 'title' || hud?.getOverlay() === 'ending') return;
    const isNew = gameStore.discoverRegion(region);
    gameStore.setCurrentRegion(region);
    if (isNew && hud?.getOverlay() === 'none') {
      awardXp(XP_REWARDS.region);
      checkAchievements();
      const meta = REGIONS[region];
      if (meta) {
        hud?.showToast({
          kicker: 'Odkryto region',
          title: meta.name,
          text: meta.subtitle,
          variant: 'info',
          duration: 5200,
        });
        const regThought = REGION_MONOLOGUES[region];
        if (regThought) {
          narrator?.say(regThought, `Myśli hydrologa · ${meta.name}`);
        }
      }
    }
  };

  const engine = new GameEngine(
    canvas,
    {
      artifacts: ARTIFACTS,
      echoes: ECHOES,
      pois: POIS,
      sluices: SLUICES,
      npcs: NPCS,
      interiors: INTERIORS,
      fastTravelStops: FAST_TRAVEL_STOPS,
      minigames: MINIGAMES,
      interiorProps: INTERIOR_PROPS,
      salvageSpots: SALVAGE_SPOTS,
    },
    {
      onInteract: handleInteract,
      onSonarPulse: handleSonarPulse,
      onRegionChange: handleRegionChange,
      onStep: (surface) => audioEngine.playFootstep(surface),
      onSaltStormCleared: () => {
        gameStore.addSaltDust(20);
        syncEngineFromStore();
        hud?.showToast({
          kicker: 'Sztorm Solny ustąpił',
          title: 'Świeże złoża na brzegu',
          text: 'Wiatr opadł. Zbierz oddech — +20 Pyłu Solnego osiadło na brzegach doliny.',
          variant: 'info',
          duration: 5000,
        });
      },
      onTaxiFareComplete: (fare, earnedZloty, gotTip) => {
        const res = gameStore.completeTaxiFare(earnedZloty);
        audioEngine.playCashRegister();
        gamepadManager.rumbleHeavy();
        syncEngineFromStore();
        hud?.showToast({
          kicker: `Kurs zakończony · ${fare.destinationName}`,
          title: `+${formatZloty(earnedZloty)}`,
          text: `${fare.passenger} płaci ${formatZloty(fare.rewardZloty)}${gotTip ? ` i dorzuca ${formatZloty(earnedZloty - fare.rewardZloty)} napiwku` : ''}. +45 XP`,
          variant: 'testimony',
          duration: 4800,
        });
        if (res.leveledUp) announceLevelUp(res.newLevel, res.newlyUnlockedWeapons);
      },
      onTaxiDeniedWsk: () => {
        audioEngine.playMorseTick(0.12);
        hud?.showToast({
          kicker: 'WSK-125 „Czarna Strzała”',
          title: 'Brak kursu TAXI',
          text: 'Na WSK-125 nie weźmiesz kursu TAXI — wciśnij [Y] po zlecenie kurierskie lub zmień auto w Garażu [U].',
          variant: 'info',
          duration: 4800,
        });
      },
      onCourierJobStart: (job) => {
        audioEngine.playUiClick();
        hud?.showToast({
          kicker: 'Zlecenie Kurierskie',
          title: `Cel: ${job.destinationName}`,
          text: `${job.packageName} · wypłata ${formatZloty(job.rewardZloty)} + 400 zł napiwku za czas!`,
          variant: 'info',
          duration: 4800,
        });
      },
      onCourierJobComplete: (job, earnedZloty, gotTip) => {
        const res = gameStore.completeCourierJob(earnedZloty);
        audioEngine.playCashRegister();
        gamepadManager.rumbleHeavy();
        syncEngineFromStore();
        hud?.showToast({
          kicker: `Przesyłka dostarczona · ${job.destinationName}`,
          title: `+${formatZloty(earnedZloty)}`,
          text: `${job.packageName}${gotTip ? ' (ekspresowy napiwek +400 zł!)' : ''}. +35 XP`,
          variant: 'testimony',
          duration: 4600,
        });
        if (res.leveledUp) announceLevelUp(res.newLevel, res.newlyUnlockedWeapons);
      },
      onRallyGate: (stage, gateIndex, totalGates) => {
        audioEngine.playSonarPing(0.5);
        hud?.showToast({
          kicker: stage.name,
          title: `Bramka ${gateIndex}/${totalGates}`,
          text: 'Jedź dalej wzdłuż świetlistych strzałek na drodze!',
          variant: 'info',
          duration: 1800,
        });
      },
      onRallyFinish: (stage, timeSec) => {
        const { isRecord, xpResult } = gameStore.recordRallyFinish(stage.id, timeSec, stage.rewardZloty);
        audioEngine.playCashRegister();
        audioEngine.playAchievement();
        gamepadManager.rumbleHeavy();
        syncEngineFromStore();
        hud?.showToast({
          kicker: isRecord ? `NOWY REKORD · ${stage.name}` : `META · ${stage.name}`,
          title: `${timeSec.toFixed(1)} s · +${formatZloty(stage.rewardZloty)}`,
          text: isRecord ? 'Najlepszy czas zapisany w Garażu PRL! +60 XP' : 'Odcinek ukończony! +60 XP',
          variant: 'testimony',
          duration: 5400,
        });
        if (xpResult.leveledUp) announceLevelUp(xpResult.newLevel, xpResult.newlyUnlockedWeapons);
      },
      onGpsArrived: () => {
        audioEngine.playUiClick();
        hud?.showToast({
          kicker: 'Znacznik trasy',
          title: 'Jesteś u celu',
          text: 'Punkt nawigacji został osiągnięty i usunięty.',
          variant: 'info',
          duration: 2800,
        });
      },
      onHorn: (_vId, scaredCount) => {
        if (scaredCount > 0) {
          hud?.showToast({
            kicker: 'Klakson',
            title: `Spłoszono zagrożenie (${scaredCount})`,
            text: 'Przeciwnicy ogłuszeni na 2 s!',
            variant: 'info',
            duration: 2000,
          });
        }
      },
      onWorldEvent: (ev) => {
        if (ev.once) {
          gameStore.markEventTriggered(ev.id);
          syncEngineFromStore();
        }
        gamepadManager.rumbleHeavy();
        switch (ev.sound) {
          case 'train':
            audioEngine.playGhostTrainWhistle();
            break;
          case 'bell':
            audioEngine.playCathedralBell();
            break;
          case 'thunder':
            audioEngine.playThunder();
            break;
          case 'twist':
            audioEngine.playPlotTwistStinger();
            break;
          case 'eclipse':
          case 'mirror':
            audioEngine.playMirrorChime();
            break;
        }
        if (ev.text) {
          hud?.showToast({
            kicker: ev.kicker,
            title: ev.title,
            text: ev.text,
            variant: ev.sound === 'twist' ? 'warning' : 'testimony',
            duration: ev.sound === 'twist' ? 8500 : 6500,
          });
        }
      },
      onWeaponAttack: (weaponId, hit) => {
        audioEngine.playWeaponAttack(weaponId);
        gamepadManager.rumbleHit();
        if (WEAPONS[weaponId].usesAmmo) {
          gameStore.consumeAmmo(1);
          syncEngineFromStore();
        }
        if (hit) {
          audioEngine.playEnemyHit(weaponId === 'harpun' || weaponId === 'rakietnica');
        }
      },
      onProjectileHit: () => audioEngine.playEnemyHit(true),
      onSelectWeapon: handleSelectWeapon,
      onUseHeal: handleUseHeal,
      onDodge: () => audioEngine.playDodge(),
      onPlayerDamaged: (amount) => {
        audioEngine.playPlayerHurt();
        gamepadManager.rumbleDamage();
        const res = gameStore.applyPlayerDamage(amount);
        engine.setPlayerHp(res.newHp);
        if (res.dead) {
          handleRespawn();
        }
      },
      onEnemyKilled: ({ id, kind, name, xpReward, ammoDrop }) => {
        audioEngine.playEnemyDefeated();
        const isBoss = kind === 'boss_dzwonnik' || kind === 'boss_naczelnik';
        const saltDrop = isBoss ? 75 : kind === 'stroz_wyrobisk' ? 32 : 18;
        const prevLevel = gameStore.getSaveData().progression.level;
        const prevWeapons = new Set(gameStore.getSaveData().progression.unlockedWeapons);
        gameStore.markEnemyDefeated(id, xpReward, ammoDrop);
        gameStore.addSaltDust(saltDrop);
        const after = gameStore.getSaveData().progression;
        syncEngineFromStore();
        hud?.showToast({
          kicker: isBoss ? 'Boss pokonany!' : 'Zjawa rozproszona',
          title: name,
          text: `+${xpReward} XP · +${saltDrop} Pyłu Solnego · +${ammoDrop} amunicji`,
          variant: isBoss ? 'testimony' : 'clue',
          duration: isBoss ? 5600 : 3800,
        });
        if (after.level > prevLevel) {
          const newlyUnlocked = after.unlockedWeapons.filter((w) => !prevWeapons.has(w));
          announceLevelUp(after.level, newlyUnlocked);
        }
        checkAchievements();
      },
      onTick: ({
        playerX,
        playerZ,
        playerYaw,
        currentRegion,
        currentInterior,
        activeTarget,
        sonar,
        boat,
        handcar,
        minecart,
        weather,
        timeOfDay,
        combat,
        taxi,
        dt,
      }) => {
        const onTitleOrEnding = hud?.getOverlay() === 'title' || hud?.getOverlay() === 'ending';
        if (!onTitleOrEnding) finale?.tick(dt);
        if (!isAnyOverlayOpen()) {
          gameStore.addPlayTime(dt);
          if (!onTitleOrEnding) {
            agriTickAccum += dt;
            if (agriTickAccum >= 1) {
              const whole = Math.floor(agriTickAccum);
              agriTickAccum -= whole;
              gameStore.accrueAgriSeconds(whole);
            }
          }
        } else if (agriEstate?.isOpen()) {
          agriTickAccum += dt;
          if (agriTickAccum >= 1) {
            const whole = Math.floor(agriTickAccum);
            agriTickAccum -= whole;
            gameStore.accrueAgriSeconds(whole);
            agriEstate.refresh();
          }
        }
        audioEngine.updateListener3D(playerX, playerZ, playerYaw, currentInterior !== null);
        jobsWorld?.update(playerX, playerZ);
        jobs?.tick(dt, !onTitleOrEnding && !isAnyOverlayOpen());
        hud?.setViewYaw(engine.cameraYaw);
        if (!onTitleOrEnding) {
          gameStore.frame(() => {
            gameStore.setPlayerPose(playerX, playerZ, playerYaw);
            gameStore.setCurrentRegion(currentRegion);
            gameStore.setActiveTarget(activeTarget);
            gameStore.setSonar(sonar);
            gameStore.setBoatState(boat);
            gameStore.setHandcarState(handcar);
            gameStore.setMinecartState(minecart);
            gameStore.setWeather(weather);
            gameStore.setTimeOfDay(timeOfDay);
            gameStore.setCombatRuntime(combat);
            gameStore.setTaxiState(taxi);
          });
        }
        radmor?.updatePosition(playerX, playerZ, engine.interiorId);
        const snapshot = gameStore.getSnapshot();
        extras?.update(snapshot);
        guide?.update(snapshot);
        tutorial?.update(snapshot, engine.cameraYaw, dt);
        touchUi?.update(snapshot);
      },
    },
    {
      // we wnętrzu zapis trzyma współrzędne pokoju — świat startuje wtedy przy obozie
      x: initialSave.currentInterior ? DEFAULT_SPAWN.x : initialSave.playerX,
      z: initialSave.currentInterior ? DEFAULT_SPAWN.z : initialSave.playerZ,
      waterLevel: initialSave.waterLevel,
      inputEnabled: false,
      settings: initialSave.settings,
    },
  );

  hud = new HudController({
    callbacks: {
      onNewExpedition: (storyline = 'main') => {
        void audioEngine.init();
        if (minigames.isOpen()) minigames.close();
        if (extras?.isOpen()) extras.closeAll();
        exploration?.close();
        radmor?.close();
        prlClassics?.close();
        prlFun?.close();
        villages?.close();
        radmor?.reloadFromStorage();
        prlClassics?.reloadFromStorage();
        engine.setExplorationMode(false);
        startFreshRun();
        gameStore.setActiveStoryline(storyline);
        guide?.reset();
        if (storyline === 'capital') {
          engine.teleportExterior(6500, -2510);
          engine.faceTowards(6500, -2560);
          gameStore.fastTravel(6500, -2510, 'solnogrod');
          tutorial?.resume();
          updateEngineInputGate();
          openStory('capital', {
            kicker: 'Historia III · Solnogród: Wybory w Cieniu',
            title: 'Stolica Województwa · 10 × 10 km',
            text: 'Stoisz przed Ratuszem Wojewódzkim. Wejdź do środka porozmawiać z burmistrzem Kowalem. [F4] otwiera Firmę Rolniczą, Domy i Kantor Soli.',
            variant: 'testimony',
            duration: 9500,
          });
        } else if (storyline === 'case2') {
          engine.teleportExterior(14, -2445);
          engine.faceTowards(14, -2465);
          gameStore.fastTravel(14, -2445, 'osada_szyb_7');
          tutorial?.resume();
          updateEngineInputGate();
          openStory('case2', {
            kicker: 'Historia II · Sprawa Szybu Siódmego',
            title: 'Osada Szyb-7 · Kopalnia Soli S-47',
            text: 'W kopalni zginął mierniczy Wiktor Krawczyk. Porozmawiaj z Jadwigą przy rondzie, zjedź wagonikiem 350 m pod ziemię (61 km chodników i wielkie groty) i wejdź na Górę Solną (1015 m).',
            variant: 'testimony',
            duration: 9000,
          });
        } else {
          // flaga już teraz: przeładowanie w trakcie intro nie gubi samouczka
          gameStore.setFlag('tutorial_active', true);
          tutorial?.resume();
          updateEngineInputGate();
          cutscenes?.play('intro');
        }
      },
      onSwitchStoryline: (storyline) => {
        engine.exitEpilogueMode();
        gameStore.setActiveStoryline(storyline);
        if (storyline === 'capital') {
          if (engine.interiorId) engine.exitInterior(6500, -2510);
          else engine.teleportExterior(6500, -2510);
          engine.faceTowards(6500, -2560);
          gameStore.fastTravel(6500, -2510, 'solnogrod');
          openStory('capital', {
            kicker: 'Kontynuacja · zachowano ekwipunek',
            title: 'Historia III: Solnogród — Wybory w Cieniu',
            text: 'Wjechałeś Obwodnicą do Stolicy Solnogród! Wejdź do Ratusza Wojewódzkiego i użyj [F4] dla Firmy Rolniczej i Nieruchomości.',
            variant: 'testimony',
            duration: 9000,
          });
        } else if (storyline === 'case2') {
          if (engine.interiorId) engine.exitInterior(14, -2445);
          else engine.teleportExterior(14, -2445);
          engine.faceTowards(14, -2465);
          gameStore.fastTravel(14, -2445, 'osada_szyb_7');
          openStory('case2', {
            kicker: 'Kontynuacja · zachowano ekwipunek',
            title: 'Historia II: Sprawa Szybu Siódmego',
            text: 'Dotarłeś Autostradą A-47 do Osady Szyb-7. Porozmawiaj z Jadwigą i zjedź do Kopalni S-47.',
            variant: 'testimony',
            duration: 8500,
          });
        } else {
          if (engine.interiorId) engine.exitInterior(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z);
          else engine.teleportExterior(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z);
          engine.faceTowards(START_LOOK.x, START_LOOK.z);
          gameStore.fastTravel(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z);
          hud?.showToast({
            kicker: 'Kontynuacja · zachowano ekwipunek',
            title: 'Historia I: Kronika Zalanych',
            text: 'Wróciłeś do Doliny Starego Przypławu. Twój ekwipunek, pojazdy i pieniądze zostały zachowane.',
            variant: 'testimony',
            duration: 8500,
          });
        }
        guide?.reset();
        updateEngineInputGate();
      },
      onExplorationMode: () => {
        void audioEngine.init();
        if (minigames.isOpen()) minigames.close();
        if (extras?.isOpen()) extras.closeAll();
        exploration?.close();
        radmor?.close();
        prlClassics?.close();
        prlFun?.close();
        villages?.close();
        radmor?.reloadFromStorage();
        prlClassics?.reloadFromStorage();
        engine.resetWorldForNewRun();
        engine.setExplorationMode(true);
        syncEngineFromStore();
        jobs?.reload();
        prlFun?.reload();
        villages?.reload();
        finale?.reload();
        engine.setWaterLevel(3, true);
        if (engine.interiorId) {
          engine.exitInterior(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z);
        } else {
          engine.teleportExterior(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z);
        }
        engine.faceTowards(START_LOOK.x, START_LOOK.z);
        const save = gameStore.getSaveData();
        engine.setPlayerHp(computeDerivedStats(save.progression).maxHp);
        applyAllSettings(save.settings);
        guide?.reset();
        tutorial?.resume();
        updateEngineInputGate();
        hud?.showToast({
          kicker: 'Tryb Eksploracji · bez zapisu',
          title: 'Wszystko odblokowane',
          text: 'Wciśnij [I], aby otworzyć Panel Eksploracji (woda, pora dnia, pogoda, 5 pojazdów, łódź, lot, regiony i wnętrza). Klik na mapie [M] przenosi w dowolne miejsce.',
          variant: 'testimony',
          duration: 7500,
        });
      },
      onMineChamberTeleport: (x, z, label) => {
        engine.teleportInterior(x, z);
        hud?.showToast({
          kicker: 'Kopalnia Soli S-47 · Teleport',
          title: label,
          text: 'Przeniesiono do komory. Wciśnij [V], aby przywołać wagonik na najbliższy tor.',
          variant: 'info',
          duration: 4200,
        });
      },
      onExplorationTeleport: (x, z) => {
        if (!gameStore.exploration) return;
        if (engine.interiorId) {
          engine.exitInterior(x, z);
        } else {
          engine.teleportExterior(x, z);
        }
        const snap = gameStore.getSnapshot();
        gameStore.fastTravel(x, z, snap.currentRegion);
        hud?.showToast({
          kicker: 'Eksploracja · przeniesienie',
          title: REGIONS[gameStore.getSnapshot().currentRegion]?.name ?? 'Dolina',
          text: `Przeniesiono w punkt (${Math.round(x)}, ${Math.round(z)}).`,
          variant: 'info',
          duration: 2800,
        });
      },
      onSaveToFile: () => saveToFile(),
      onLoadFromFile: async () => {
        const text = await pickSaveText();
        return text === null ? null : loadSaveText(text);
      },
      getAutosave: () => ({ available: canAutosave(), file: autosaveFile() }),
      onToggleAutosave: async () => {
        if (autosaveFile()) {
          stopAutosave();
          return 'Autozapis do pliku wyłączony.';
        }
        const name = await startAutosave(buildSaveFile(gameStore.getSaveData()));
        return name ? `Gra zapisuje się teraz sama do pliku „${name}”.` : null;
      },
      onContinue: () => {
        void audioEngine.init();
        if (minigames.isOpen()) minigames.close();
        if (extras?.isOpen()) extras.closeAll();
        exploration?.close();
        radmor?.close();
        prlClassics?.close();
        prlFun?.close();
        villages?.close();
        radmor?.reloadFromStorage();
        prlClassics?.reloadFromStorage();
        engine.setExplorationMode(false);
        engine.exitEpilogueMode();
        const save = gameStore.getSaveData();
        syncEngineFromStore();
        engine.setWaterLevel(save.waterLevel, true);
        if (save.currentInterior && INTERIORS[save.currentInterior]) {
          engine.enterInterior(save.currentInterior);
          // kopalnia ma dziesięć kilometrów chodników: gracz wraca tam, gdzie zapisał, a nie pod szyb
          if (save.currentInterior === 'kopalnia_s47') engine.teleportInterior(save.playerX, save.playerZ);
        } else if (engine.interiorId) {
          engine.exitInterior(save.playerX, save.playerZ);
        } else {
          engine.teleportExterior(save.playerX, save.playerZ);
        }
        const derived = computeDerivedStats(save.progression);
        engine.setPlayerHp(derived.maxHp);
        applyAllSettings(save.settings);
        jobs?.reload();
        prlFun?.reload();
        villages?.reload();
        finale?.reload();
        guide?.reset();
        tutorial?.resume();
        updateEngineInputGate();
        // powrót po przerwie: na czym stanęło śledztwo
        if (save.solvedTestimonies.length > 0) {
          const story = save.activeStoryline ?? 'main';
          hud?.showToast({
            kicker: 'Notatnik śledztwa · całość w Kronice [J]',
            title: STORY_TITLES[story],
            text: storyRecap(story, save, isStoryFinished(story, save)).closing,
            variant: 'testimony',
            duration: 9000,
          });
        }
      },
      onOpenHelp: () => help.open(),
    onOpenBenchmark: () => benchmark?.open(),
      onReturnToMenu: () => {
        if (minigames.isOpen()) minigames.close();
        if (extras?.isOpen()) extras.closeAll();
        exploration?.close();
        narrator?.closeContemplation();
        narrator?.clearQueue();
        voiceSynth.stop();
        carRadioPlayer.stop();
        radmor?.close();
        prlClassics?.close();
        prlFun?.close();
        villages?.close();
        engine.setInputEnabled(false);
        if (gameStore.exploration) {
          if (engine.interiorId) {
            engine.exitInterior(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z);
          }
          engine.setExplorationMode(false);
          radmor?.reloadFromStorage();
          prlClassics?.reloadFromStorage();
        } else {
          engine.setExplorationMode(false);
          gameStore.flushSave();
        }
        jobs?.reload();
        prlFun?.reload();
        villages?.reload();
        finale?.reload();
      },
      onFastTravel: (stop) => {
        const snap = gameStore.getSnapshot();
        const dist = Math.hypot(stop.x - snap.playerX, stop.z - snap.playerZ);
        if (!gameStore.exploration && !engine.interiorId && dist > 80) {
          audioEngine.playUiClick();
          engine.playCinematicBusRide(snap.playerX, snap.playerZ, stop.x, stop.z, stop.name, () => {
            gameStore.setCurrentRegion(stop.region);
            audioEngine.playUiClick();
          });
          return;
        }
        if (engine.interiorId) {
          engine.exitInterior(stop.x, stop.z);
        } else {
          engine.teleportExterior(stop.x, stop.z);
        }
        gameStore.setCurrentRegion(stop.region);
        audioEngine.playUiClick();
      },
      onSetGpsWaypoint: (x, z) => {
        engine.setGpsWaypoint(x, z, 'Cel');
      },
      onClearGpsWaypoint: () => {
        engine.clearGpsWaypoint();
      },
      onSluiceActivated: (sluice, newLevel) => {
        engine.setWaterLevel(newLevel, false);
        audioEngine.playWaterRecede();
        gamepadManager.rumbleHeavy();
        syncEngineFromStore();
        checkAchievements();
        const thought = SLUICE_MONOLOGUES[sluice.id] ?? null;
        if (!gameStore.exploration) {
          pendingSluiceThought = thought;
          if (newLevel === 2) cutscenes?.play('sluice');
          else if (newLevel === 1) cutscenes?.play('sluice_2');
          else if (newLevel === 0) cutscenes?.play('sluice_3');
          else if (thought) {
            pendingSluiceThought = null;
            narrator?.say(thought, 'Myśli hydrologa · odpływ');
          }
        }
      },
      onCycleWeather: () => {
        const nextWeather = engine.cycleWeather();
        gameStore.setWeather(nextWeather);
        audioEngine.playUiClick();
      },
      onSelectWeapon: handleSelectWeapon,
      onUseHeal: handleUseHeal,
      onUpgradeSkill: (skillId) => {
        if (!gameStore.upgradeSkill(skillId)) {
          audioEngine.playUiClick();
          return;
        }
        audioEngine.playClueFound();
        const hp = gameStore.getSnapshot().combat.hp;
        syncEngineFromStore();
        engine.setPlayerHp(hp + 25);
      },
      onCraftAmmo: () => {
        if (!gameStore.craftAmmo()) {
          audioEngine.playUiClick();
          return;
        }
        audioEngine.playCraft();
        syncEngineFromStore();
        hud?.showToast({
          kicker: 'WARSZTAT POLOWY',
          text: `Wytworzono +${CRAFT_RECIPES.ammo.amount} flar/bełtów.`,
          variant: 'clue',
          duration: 2400,
        });
      },
      onCraftHeal: () => {
        if (!gameStore.craftHeal()) {
          audioEngine.playUiClick();
          return;
        }
        audioEngine.playCraft();
        syncEngineFromStore();
        hud?.showToast({
          kicker: 'WARSZTAT POLOWY',
          text: `Przygotowano +${CRAFT_RECIPES.heal.amount} ziołowych okładów.`,
          variant: 'clue',
          duration: 2400,
        });
      },
      onUpgradeWeapon: (weaponId) => {
        const res = gameStore.upgradeWeapon(weaponId);
        if (!res.upgraded) {
          audioEngine.playUiClick();
          return;
        }
        audioEngine.playCraft();
        syncEngineFromStore();
        hud?.showToast({
          kicker: 'ULEPSZENIE BRONI',
          title: WEAPONS[weaponId].name,
          text: `Modyfikacja: ${WEAPON_TIER_LABELS[weaponId]?.[res.newTier - 1] ?? `Poziom ${res.newTier}`}.`,
          variant: 'testimony',
          duration: 3000,
        });
        checkAchievements();
      },
      onRespawn: handleRespawn,
      onEnding: () => {
        syncEngineFromStore();
        engine.setInputEnabled(false);
        audioEngine.playWaterRecede();
      },
      onStoryEnding: () => {
        engine.setInputEnabled(false);
        audioEngine.playWaterRecede();
      },
      onStoryEndingClosed: () => updateEngineInputGate(),
      onEnterEpilogue: (endingId) => {
        engine.enterEpilogueMode(endingId);
        gameStore.setWaterLevel(engine.waterLevel);
        updateEngineInputGate();
        hud?.showToast({
          kicker: 'Epilog grywalny',
          title: 'Odmieniony Stary Przypław',
          text: 'Przejdź się spokojnie po dolinie po podjęciu decyzji. W każdej chwili możesz wrócić do menu lub rozpocząć Nową Grę+.',
          variant: 'testimony',
          duration: 6000,
        });
      },
      onStartNewGamePlus: () => {
        if (minigames.isOpen()) minigames.close();
        if (extras?.isOpen()) extras.closeAll();
        radmor?.close();
        prlClassics?.close();
        prlFun?.close();
        villages?.close();
        gameStore.startNewGamePlus();
        startFreshRun();
        guide?.reset();
        tutorial?.resume();
        updateEngineInputGate();
        hud?.showToast({
          kicker: `Archiwum 1988 · Pętla #${gameStore.getSaveData().progression.ngPlusCount}`,
          title: NG_PLUS_BANNER.title,
          text: NG_PLUS_BANNER.text,
          variant: 'testimony',
          duration: 7000,
        });
      },
      onOverlayChange: (overlay) => {
        updateEngineInputGate();
        if (overlay === 'map') tutorial?.notify('map');
        if (overlay === 'codex') {
          tutorial?.notify('codex');
          checkAchievements();
        }
        if (overlay === 'none') playNextStoryCutscene();
      },
    },
  });

  guide = new ObjectiveGuide(engine, hud, isAnyOverlayOpen);
  tutorial = new TutorialController(isAnyOverlayOpen);

  radmor = new RadmorWalkieController({
    onOverlayChange: () => updateEngineInputGate(),
    onSetGpsWaypoint: (x, z, label) => {
      engine.setGpsWaypoint(x, z, label);
      hud?.showToast({
        kicker: 'Znacznik trasy',
        title: label,
        text: 'Ustawiono naziemną linię dojazdu.',
        variant: 'info',
        duration: 3500,
      });
    },
    onReward: (cash, xp, title, text) => {
      gameStore.addCash(cash);
      awardXp(xp);
      audioEngine.playCashRegister();
      hud?.showToast({
        kicker: 'Łączność · RADMOR 3121',
        title,
        text: `${text} (+${cash} zł, +${xp} XP)`,
        variant: 'testimony',
        duration: 5500,
      });
    },
  });

  prlClassics = new PrlClassicsController({
    onOverlayChange: () => updateEngineInputGate(),
    onSetGpsWaypoint: (x, z, label) => {
      engine.setGpsWaypoint(x, z, label);
      hud?.showToast({
        kicker: 'Znacznik trasy',
        title: label,
        text: 'Ustawiono naziemną linię dojazdu.',
        variant: 'info',
        duration: 3500,
      });
    },
    onSpendCash: (amt) => gameStore.spendCash(amt),
    onAddCash: (amt, reason) => {
      gameStore.addCash(amt);
      audioEngine.playCashRegister();
      hud?.showToast({
        kicker: 'PRL 1987',
        title: `+${amt} zł`,
        text: reason,
        variant: 'clue',
        duration: 4200,
      });
    },
    onHealPlayer: (amt) => {
      const snap = gameStore.getSnapshot();
      engine.setPlayerHp(Math.min(snap.combat.maxHp, snap.combat.hp + amt));
      hud?.showToast({
        kicker: 'Saturator · 20 zł',
        title: 'Woda z sokiem malinowym',
        text: `Odzyskano +${amt} HP.`,
        variant: 'info',
        duration: 3200,
      });
    },
  });

  setMapFootprints(engine.mapFootprints());
  extras = new ExtrasController({
    getMapView: () => ({
      drive: engine.driveView,
      flying: engine.isFlying || engine.plane.flying,
      camYaw: engine.cameraYaw,
      altitude: engine.plane.flying ? engine.plane.y : undefined,
    }),
    onOpenHelp: () => help.open(),
    onReplayTutorial: () => tutorial?.start(),
    onSkipTutorial: () => tutorial?.skip(),
    isTutorialActive: () => tutorial?.isActive() ?? false,
    getHdrStatus: () => engine.hdrStatus,
    onOverlayChange: () => {
      updateEngineInputGate();
    },
    onOpenRadmor: () => {
      radmor?.toggle();
    },
    onOpenExploration: () => {
      exploration?.toggle();
    },
    onOpenNewspaper: () => {
      prlClassics?.openNewspaper();
    },
    onOpenWilkIZajac: () => {
      prlClassics?.openWilkIZajac();
    },
    onTriggerPhoneBooth: () => {
      prlClassics?.triggerPhoneBooth('kiosk_tp');
    },
    onUseSaturator: () => {
      prlClassics?.useSaturator();
    },
    onTakePhoto: () => {
      audioEngine.playCameraShutter();
      gamepadManager.rumbleShutter();
      return engine.captureZenitPhoto();
    },
    onSavePhoto: (photo) => {
      gameStore.savePhoto(photo);
      jobs?.onPhoto();
      if (photo.revealedGhostId) {
        awardXp(45);
        hud?.showToast({
          kicker: 'Klisza ORWO · Zjawisko 1947',
          title: 'Utrwalono solną sylwetkę!',
          text: `${photo.caption} (+45 XP)`,
          variant: 'echo',
          duration: 5000,
        });
      }
    },
    onSolveBoardLink: (link) => {
      const prevLevel = gameStore.getSaveData().progression.level;
      const prevWeapons = new Set(gameStore.getSaveData().progression.unlockedWeapons);
      const ok = gameStore.solveBoardLink(link);
      if (ok) {
        audioEngine.playAchievement();
        syncEngineFromStore();
        const after = gameStore.getSaveData().progression;
        if (after.level > prevLevel) {
          const newlyUnlocked = after.unlockedWeapons.filter((w) => !prevWeapons.has(w));
          announceLevelUp(after.level, newlyUnlocked);
        }
        hud?.showToast({
          kicker: 'Tablica Śledcza · Powiązanie',
          title: link.title,
          text: `+${link.rewardXp} XP · +${link.rewardSalt} Pyłu Solnego`,
          variant: 'testimony',
          duration: 5000,
        });
      }
      return ok;
    },
    onBuyShopItem: (itemId) => {
      const ok = gameStore.buyShopItem(itemId);
      if (ok) {
        audioEngine.playCraft();
        syncEngineFromStore();
        const def = shopItemMap.get(itemId);
        if (def) {
          hud?.showToast({
            kicker: 'Ekwipunek polowy',
            title: def.name,
            text: def.shortEffect,
            variant: 'clue',
            duration: 4200,
          });
        }
      }
      return ok;
    },
    onBuySupplyItem: (itemId) => {
      const hp = gameStore.getSnapshot().combat.hp;
      const ok = gameStore.buySupplyItem(itemId);
      if (ok) {
        audioEngine.playCashRegister();
        syncEngineFromStore();
        if (itemId === 'supply_vest') engine.setPlayerHp(hp + 40);
        const def = SUPPLY_ITEMS.find((i) => i.id === itemId);
        if (def) {
          hud?.showToast({
            kicker: `Zakup · ${formatZloty(def.priceZloty)}`,
            title: def.name,
            text: def.shortEffect,
            variant: 'clue',
            duration: 4200,
          });
        }
      }
      return ok;
    },
    onBuyVehicle: (id) => {
      const ok = gameStore.buyVehicle(id);
      if (ok) {
        audioEngine.playCashRegister();
        syncEngineFromStore();
        const v = VEHICLES[id];
        hud?.showToast({
          kicker: `Garaż PRL · -${formatZloty(v.priceZloty)}`,
          title: `Kupiono: ${v.name}`,
          text: `${v.shortEffect}. Pojazd stoi już na szosie!`,
          variant: 'testimony',
          duration: 4600,
        });
      }
      return ok;
    },
    onSelectVehicle: (id) => {
      const ok = gameStore.selectVehicle(id);
      if (ok) {
        audioEngine.playUiClick();
        syncEngineFromStore();
        const v = VEHICLES[id];
        hud?.showToast({
          kicker: 'Garaż PRL',
          title: `Wybrano: ${v.name}`,
          text: v.shortEffect,
          variant: 'info',
          duration: 3200,
        });
      }
      return ok;
    },
    onStartRallyStage: (stageId) => {
      if (engine.startRallyStage(stageId)) {
        audioEngine.playSonarPing(0.6);
        hud?.showToast({
          kicker: 'Rajd PRL · OES',
          title: 'Start Odcinka Specjalnego!',
          text: 'Wsiądź do pojazdu (polecamy WSK-125 lub Wołgę!) i przejedź przez 5 świetlistych bramek, prowadzą do nich strzałki na drodze.',
          variant: 'info',
          duration: 5000,
        });
      }
    },
    onUpdateSettings: (patch) => {
      gameStore.updateSettings(patch);
      applyAllSettings(gameStore.getSaveData().settings);
    },
    onExportSave: () => buildSaveFile(gameStore.getSaveData()),
    onSaveToFile: () => saveToFile(),
    onImportSave: (json) => loadSaveText(json),
    onAdvanceTime: () => {
      const next = engine.advanceTimeOfDay(3);
      gameStore.setTimeOfDay(next);
      audioEngine.playUiClick();
    },
  });

  agriEstate = new AgriEstateController({
    getState: () => gameStore.getAgriState(),
    getMoney: () => (gameStore.exploration ? 9999999 : gameStore.getSnapshot().progression.cashZloty),
    getSaltCrystals: () => {
      const snap = gameStore.getSnapshot();
      const st = gameStore.getAgriState();
      const j = gameStore.getJobs();
      const base = 6 + snap.collectedArtifacts.length * 2 + snap.solvedTestimonies.length * 3 + j.saltEarned - j.saltSpent;
      return gameStore.exploration ? 99 : Math.max(0, base - st.saltSold);
    },
    onSpendMoney: (amount) => gameStore.spendCash(amount),
    onAddMoney: (amount) => gameStore.addCash(amount),
    getAntiques: () => ownedAntiques(gameStore.getJobs()),
    onSellAntique: (id) => {
      const j = gameStore.getJobs();
      const item = ownedAntiques(j).find((a) => a.id === id);
      if (!item) return 0;
      j.soldAntiques.push(id);
      gameStore.setJobs(j);
      gameStore.addCash(item.price);
      audioEngine.playCashRegister();
      return item.price;
    },
    onSellSalt: (_count, totalZl) => {
      gameStore.addCash(totalZl);
      return true;
    },
    onStateChange: (next) => gameStore.setAgriState(next),
    onFastTravelHome: (prop) => {
      agriEstate?.close();
      if (engine.interiorId) engine.exitInterior(prop.x, prop.z);
      else engine.teleportExterior(prop.x, prop.z);
      gameStore.fastTravel(prop.x, prop.z);
      hud?.showToast({
        kicker: 'Własna nieruchomość',
        title: prop.name,
        text: `Przeniesiono do Twojego domu (${prop.district}).`,
        variant: 'info',
        duration: 4200,
      });
    },
    getTimeOfDay: () => gameStore.getSnapshot().timeOfDay.hour,
    onOpen: () => updateEngineInputGate(),
    onClose: () => updateEngineInputGate(),
  });

  // zarobki w Solnogrodzie: klasyki, chatki, zdjęcia, przewozy
  let jobSpots: ReadonlyArray<JobSpot> = [];
  let prlSpots: ReadonlyArray<JobSpot> = [];
  let villageJobs: ReadonlyArray<JobSpot> = [];
  let finaleJobs: ReadonlyArray<JobSpot> = [];
  jobs = new JobsController({
    getJobs: () => gameStore.getJobs(),
    setJobs: (next) => gameStore.setJobs(next),
    getCash: () => (gameStore.exploration ? 9999999 : gameStore.getSaveData().progression.cashZloty),
    spendCash: (amount) => gameStore.spendCash(amount),
    addCash: (amount) => {
      gameStore.addCash(amount);
    },
    getSalt: () => {
      if (gameStore.exploration) return 999;
      const save = gameStore.getSaveData();
      const j = gameStore.getJobs();
      return Math.max(0, 6 + save.collectedArtifacts.length * 2 + save.solvedTestimonies.length * 3 + j.saltEarned - j.saltSpent - gameStore.getAgriState().saltSold);
    },
    setFlag: (key) => gameStore.setFlag(key, true),
    grantVehicle: (id) => {
      gameStore.grantVehicle(id);
      syncEngineFromStore();
    },
    driveOut: (id) => {
      gameStore.selectVehicle(id);
      syncEngineFromStore();
      // wyjście z warsztatu musi trafić też do zapisu, nie tylko do silnika
      const inside = engine.interiorId;
      if (inside) {
        const def = INTERIORS[inside];
        const rx = def ? def.returnX : DEFAULT_SPAWN.x;
        const rz = def ? def.returnZ : DEFAULT_SPAWN.z;
        engine.exitInterior(rx, rz);
        gameStore.exitInterior(rx, rz);
      }
      engine.spawnVehicleNearPlayer(id);
    },
    driving: () => engine.driving,
    cameraAim: () => engine.cameraAim(),
    getHour: () => engine.timeOfDay.hour,
    setMarker: (target) => engine.setJobMarker(target),
    setGps: (x, z, label) => engine.setGpsWaypoint(x, z, label),
    setSpots: (spots) => {
      jobSpots = spots;
      engine.setJobSpots([...jobSpots, ...prlSpots, ...villageJobs, ...finaleJobs]);
    },
    onState: (state) => jobsWorld?.setState(state),
    toast: (kicker, title, text) => hud?.showToast({ kicker, title, text, variant: 'testimony', duration: 7000 }),
    sound: (kind) => (kind === 'cash' ? audioEngine.playCashRegister() : audioEngine.playUiClick()),
    onOpen: () => updateEngineInputGate(),
    onClose: () => updateEngineInputGate(),
  });
  const decorate = (id: InteriorId, root: Parameters<JobsWorld['decorateInterior']>[1]): void => jobsWorld?.decorateInterior(id, root);
  jobsWorld = new JobsWorld(engine.setJobScenery(decorate), (boxes) => engine.setJobBoxes(boxes));
  // ponownie, dla wnętrza zbudowanego jeszcze przed powstaniem rekwizytów
  engine.setJobScenery(decorate);
  jobs.reload();

  const bottles = new PrlBottles(engine.setJobScenery(decorate));
  const funSound = (kind: 'click' | 'cash' | 'hit' | 'win' | 'tick'): void => {
    if (kind === 'cash') audioEngine.playCashRegister();
    else if (kind === 'hit') audioEngine.playCollision(0.25);
    else if (kind === 'win') audioEngine.playAchievement();
    else if (kind === 'tick') audioEngine.playHeadlightClick();
    else audioEngine.playUiClick();
  };
  prlFun = new PrlFunController({
    getState: () => gameStore.getPrl(),
    setState: (next) => gameStore.setPrl(next),
    getCash: () => (gameStore.exploration ? 9999999 : gameStore.getSaveData().progression.cashZloty),
    spendCash: (amount) => gameStore.spendCash(amount),
    addCash: (amount, reason) => {
      gameStore.addCash(amount);
      audioEngine.playCashRegister();
      hud?.showToast({ kicker: 'PRL 1987', title: `+${amount} zł`, text: reason, variant: 'clue', duration: 4200 });
    },
    heal: (amount) => {
      const snap = gameStore.getSnapshot();
      engine.setPlayerHp(Math.min(snap.combat.maxHp, snap.combat.hp + amount));
      audioEngine.playHeal();
      hud?.showToast({ kicker: 'Kwas chlebowy', title: 'Zimny, z pianką', text: `Odzyskano +${amount} HP.`, variant: 'info', duration: 3200 });
    },
    useSaturator: () => prlClassics?.useSaturator(),
    setSpots: (spots) => {
      prlSpots = spots;
      engine.setJobSpots([...jobSpots, ...prlSpots, ...villageJobs, ...finaleJobs]);
    },
    onBottles: (taken) => bottles.set(taken),
    toast: (kicker, title, text) => hud?.showToast({ kicker, title, text, variant: 'info', duration: 4200 }),
    sound: funSound,
    onOverlayChange: () => updateEngineInputGate(),
  });
  prlFun.sync();

  benchmark = new BenchmarkController({
    engine,
    getSettings: () => gameStore.getSaveData().settings,
    preview: (patch) => engine.applySettings({ ...gameStore.getSaveData().settings, ...patch }),
    keep: (patch) => {
      gameStore.updateSettings(patch);
      applyAllSettings(gameStore.getSaveData().settings);
    },
    onOverlayChange: () => updateEngineInputGate(),
  });

  villages = new VillageController({
    flags: () => gameStore.getSnapshot().flags,
    setFlag: (key) => gameStore.setFlag(key, true),
    spendCash: (amount) => gameStore.spendCash(amount),
    setSpots: (spots) => {
      villageJobs = spots;
      engine.setJobSpots([...jobSpots, ...prlSpots, ...villageJobs, ...finaleJobs]);
    },
    talk: (who) => hud?.openCustomDialogue(who),
    toast: (kicker, title, text) => hud?.showToast({ kicker, title, text, variant: 'clue', duration: 6000 }),
    sound: funSound,
    note: (freq, seconds, voice) => audioEngine.playNote(freq, seconds, voice),
    onOverlayChange: () => updateEngineInputGate(),
  });
  villages.sync();

  finale = new FinaleController({
    snapshot: () => gameStore.getSnapshot(),
    setFlag: (key) => gameStore.setFlag(key, true),
    talk: (who) => hud?.openCustomDialogue(who),
    free: () => !isAnyOverlayOpen() && !touchUi?.isMenuOpen() && engine.interiorId === null && !engine.isWorldArriving() && !engine.driving.boarded,
    ring: () => audioEngine.playPhoneRing(),
    setSpots: (spots) => {
      finaleJobs = spots;
      engine.setJobSpots([...jobSpots, ...prlSpots, ...villageJobs, ...finaleJobs]);
    },
    play: (id) => cutscenes?.play(id),
    fly: (path, seconds) => engine.startCinematicCutscene('intro', seconds, path),
    showEnding: () => hud?.showFinale(),
  });
  finale.sync();

  const toggleScope = (): void => {
    const on = gameStore.getSaveData().settings.oscilloscope ?? true;
    gameStore.updateSettings({ oscilloscope: !on });
    applyAllSettings(gameStore.getSaveData().settings);
  };
  window.addEventListener('sol:toggle-scope', toggleScope);
  window.addEventListener('keydown', (ev) => {
    if (ev.code === 'F8' && !ev.repeat) {
      ev.preventDefault();
      toggleScope();
    }
    if (ev.code === 'F4' && !ev.repeat) {
      ev.preventDefault();
      if (hud?.getOverlay() !== 'title' && hud?.getOverlay() !== 'ending') {
        agriEstate?.toggle();
      }
    }
  });

  const stopByRegion = new Map(FAST_TRAVEL_STOPS.map((s) => [s.region, s]));
  exploration = new ExplorationController({
    getState: () => {
      const snap = gameStore.getSnapshot();
      const tod = engine.timeOfDay;
      return {
        waterLevel: snap.waterLevel,
        hour: tod.hour,
        phase: tod.phase,
        phaseLabel: DAY_PHASE_LABELS[tod.phase],
        weather: snap.weather,
        flying: engine.isFlying,
        enemiesDisabled: engine.enemiesDisabled,
        activeVehicle: snap.progression.activeVehicle ?? 'maluch',
        currentRegion: snap.currentRegion,
        currentInterior: snap.currentInterior,
      };
    },
    canOpen: () => gameStore.exploration && !isAnyOverlayOpen(),
    onOverlayChange: () => updateEngineInputGate(),
    onSetWaterLevel: (level) => {
      engine.setWaterLevel(level, true);
      gameStore.setWaterLevel(level);
      audioEngine.playUiClick();
      hud?.showToast({
        kicker: 'Poziom rzeki',
        title: `${WATER_LABELS[level].meter} · ${WATER_LABELS[level].title}`,
        text: 'Zmieniono poziom wody w dolinie.',
        variant: 'info',
        duration: 2400,
      });
    },
    onSetTimeHour: (hour) => {
      const next = engine.setTimeOfDayHour(hour);
      gameStore.setTimeOfDay(next);
      audioEngine.playUiClick();
    },
    onAdvanceTime: () => {
      const next = engine.advanceTimeOfDay(3);
      gameStore.setTimeOfDay(next);
      audioEngine.playUiClick();
    },
    onSetWeather: (weather) => {
      engine.setWeather(weather);
      gameStore.setWeather(weather);
      audioEngine.playUiClick();
      hud?.showToast({
        kicker: 'Pogoda',
        text: WEATHER_LABELS[weather],
        variant: 'info',
        duration: 2000,
      });
    },
    onSpawnVehicle: (id) => {
      gameStore.selectVehicle(id);
      syncEngineFromStore();
      engine.spawnVehicleNearPlayer(id);
      audioEngine.playUiClick();
      hud?.showToast({
        kicker: 'Pojazd przy Tobie',
        title: VEHICLES[id].name,
        text: 'Podejdź i wciśnij [E], aby wsiąść.',
        variant: 'info',
        duration: 3000,
      });
    },
    onSpawnBoat: () => {
      engine.spawnBoatNearPlayer();
      audioEngine.playUiClick();
      hud?.showToast({
        kicker: 'Łódź Józefa',
        title: 'Postawiono w pobliżu',
        text:
          gameStore.getSnapshot().waterLevel === 0
            ? 'Na suchym dnie (-2,4 m) nie ma wody — podnieś poziom rzeki, aby popłynąć.'
            : 'Podejdź i wciśnij [E], aby wejść na pokład.',
        variant: 'info',
        duration: 3400,
      });
    },
    onTeleportRegion: (regionId) => {
      const stop = stopByRegion.get(regionId);
      const reg = REGIONS[regionId];
      const tx = stop ? stop.x : reg.center.x;
      const tz = stop ? stop.z : reg.center.z;
      if (engine.interiorId) {
        engine.exitInterior(tx, tz);
      } else {
        engine.teleportExterior(tx, tz);
      }
      gameStore.fastTravel(tx, tz, regionId);
      audioEngine.playUiClick();
      hud?.showToast({
        kicker: 'Przeniesienie',
        title: reg.name,
        text: reg.subtitle,
        variant: 'info',
        duration: 2800,
      });
    },
    onEnterInterior: (interiorId) => {
      const def = INTERIORS[interiorId];
      if (!def) return;
      engine.enterInterior(interiorId);
      gameStore.enterInterior(interiorId);
      audioEngine.playUiClick();
      hud?.showToast({
        kicker: 'Wnętrze budynku',
        title: def.name,
        text: def.ambientNote,
        variant: 'info',
        duration: 3400,
      });
    },
    onExitInterior: () => {
      const cur = engine.interiorId;
      if (!cur) return;
      const def = INTERIORS[cur];
      const rx = def ? def.returnX : DEFAULT_SPAWN.x;
      const rz = def ? def.returnZ : DEFAULT_SPAWN.z;
      engine.exitInterior(rx, rz);
      gameStore.exitInterior(rx, rz);
      audioEngine.playUiClick();
    },
    onToggleFly: () => {
      const on = engine.setFlyMode(!engine.isFlying);
      audioEngine.playUiClick();
      hud?.showToast({
        kicker: 'Swobodny lot',
        title: on ? 'Lot włączony' : 'Wylądowano na gruncie',
        text: on
          ? 'W/S/A/D ruch · Spacja w górę · C w dół · Shift szybciej.'
          : 'Kolizje przywrócone w wolnym miejscu.',
        variant: 'info',
        duration: 3200,
      });
    },
    onToggleEnemies: () => {
      const disabled = !engine.enemiesDisabled;
      engine.setEnemiesDisabled(disabled);
      audioEngine.playUiClick();
      hud?.showToast({
        kicker: 'Przeciwnicy',
        text: disabled ? 'Przeciwnicy wyłączeni.' : 'Przeciwnicy włączeni.',
        variant: 'info',
        duration: 2200,
      });
    },
  });

  const handleCycleWeapon = (): void => {
    const prog = gameStore.getSaveData().progression;
    const list = prog.unlockedWeapons.length > 0 ? prog.unlockedWeapons : [prog.activeWeapon];
    const idx = list.indexOf(prog.activeWeapon);
    const next = list[(idx + 1) % list.length];
    if (next && next !== prog.activeWeapon) {
      handleSelectWeapon(next);
    }
  };

  const handleOpenShopOrBoard = (): void => {
    const target = gameStore.getSnapshot().activeTarget;
    if (target?.kind === 'shop_open') extras?.openShop();
    else extras?.openBoard();
  };

  if (IS_MOBILE) {
    touchUi = new TouchUi({
      engine,
      isOverlayOpen: isAnyOverlayOpen,
      onMenuChange: updateEngineInputGate,
      getObjective: () => guide?.current ?? null,
      describeTarget: (target) => hud?.formatPromptLabel(target) ?? target.label,
      onHeal: handleUseHeal,
      onCycleWeapon: handleCycleWeapon,
      onExitToTitle: () => hud?.returnToMenu(),
    });
    watchTouchText();
  }

  gamepadManager.configure({
    isOverlayOpen: isAnyOverlayOpen,
    onConnect: () => {
      hud?.showToast({
        kicker: 'Aparatura · Kontroler',
        title: 'Podłączono gamepad',
        text: 'Lewa gałka ruch · Prawa kamera · A interakcja · X/RT atak · Y sonar · B unik · RB broń · D-Pad ↑ leczenie · ↓ radio · ← kodeks · Select mapa · Start opcje',
        variant: 'info',
        duration: 6800,
      });
    },
    onDisconnect: () => {
      hud?.showToast({
        kicker: 'Aparatura · Kontroler',
        title: 'Gamepad odłączony',
        text: 'Sterowanie klawiaturą i myszą pozostaje aktywne.',
        variant: 'info',
        duration: 3200,
      });
    },
    onCycleWeapon: handleCycleWeapon,
    onUseHeal: handleUseHeal,
    onOpenShopOrBoard: handleOpenShopOrBoard,
  });

  const onPrlKeyDown = (ev: KeyboardEvent): void => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
    const target = ev.target as HTMLElement | null;
    if (
      target &&
      (target.isContentEditable ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT')
    ) {
      return;
    }
    if (isAnyOverlayOpen()) return;
    if (ev.code === 'KeyN') {
      ev.preventDefault();
      radmor?.toggle();
    } else if (ev.code === 'KeyZ') {
      ev.preventDefault();
      prlClassics?.openNewspaper();
    }
  };
  window.addEventListener('keydown', onPrlKeyDown);

  gameStore.subscribe((snap) => {
    villages?.sync();
    finale?.sync();
    if (snap.exploration) return;
    for (const tid of snap.solvedTestimonies) {
      if (knownSolvedTestimonies.has(tid)) continue;
      knownSolvedTestimonies.add(tid);
      const reflection = TESTIMONY_MONOLOGUES[tid];
      if (reflection) {
        narrator?.say(reflection, 'Myśli hydrologa · po zeznaniu');
      }
      const flags = snap.flags ?? {};
      if (tid === 'test_2' && !flags['cs_dom_matki']) {
        gameStore.setFlag('cs_dom_matki', true);
        storyCutscenes.push('dom_matki');
      } else if ((tid === 'test_16' || tid === 'test_17') && !flags['cs_sanatorium_1979']) {
        gameStore.setFlag('cs_sanatorium_1979', true);
        storyCutscenes.push('sanatorium_1979');
      } else if ((tid === 'test_13' || tid === 'test_14') && !flags['cs_obiekt04']) {
        gameStore.setFlag('cs_obiekt04', true);
        storyCutscenes.push('obiekt04');
      } else if (tid === 'test_15' && !flags['cs_krypta_imion']) {
        gameStore.setFlag('cs_krypta_imion', true);
        storyCutscenes.push('krypta_imion');
      } else if (tid === 'mine_test_4' && !flags['cs_case2_1962']) {
        gameStore.setFlag('cs_case2_1962', true);
        storyCutscenes.push('case2_1962');
      } else if (
        // scena łączy taśmę z Hali Pomp i widok ze szczytu, więc czeka na oba zeznania
        (tid === 'mine_test_6' || tid === 'mine_test_7') &&
        snap.solvedTestimonies.includes('mine_test_6') &&
        snap.solvedTestimonies.includes('mine_test_7') &&
        !flags['cs_case2_0312']
      ) {
        gameStore.setFlag('cs_case2_0312', true);
        storyCutscenes.push('case2_0312');
      } else if (tid === 'cap_test_4' && !flags['cs_cap_nina']) {
        gameStore.setFlag('cs_cap_nina', true);
        storyCutscenes.push('cap_nina');
      } else if (tid === 'cap_test_7' && !flags['cs_cap_klarowka']) {
        gameStore.setFlag('cs_cap_klarowka', true);
        storyCutscenes.push('cap_klarowka');
      } else if (tid === 'cap_test_10' && !flags['cs_cap_noc']) {
        gameStore.setFlag('cs_cap_noc', true);
        storyCutscenes.push('cap_noc');
      }
    }
  });

  applyAllSettings(initialSave.settings);
  syncEngineFromStore();
  extras.update(gameStore.getSnapshot());
  engine.start();

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('keydown', onPrlKeyDown);
    exploration?.dispose();
    narrator?.dispose();
    voiceSynth.stop();
    radmor?.dispose();
    prlClassics?.dispose();
    prlFun?.dispose();
    villages?.dispose();
    benchmark?.dispose();
    carRadioPlayer.dispose();
    gamepadManager.dispose();
    gameStore.flushSave();
  });
}

/** Budowa świata zajmuje wątek na kilka sekund, więc najpierw przeglądarka musi pokazać planszę wczytywania. */
function launch(): void {
  if (IS_MOBILE) pauseAudioInBackground();
  const splash = document.getElementById('boot');
  const run = (): void => {
    try {
      bootstrap();
      splash?.remove();
    } catch (err) {
      const line = splash?.querySelector('p');
      if (line) line.textContent = `Nie udało się uruchomić gry: ${err instanceof Error ? err.message : String(err)}`;
      throw err;
    }
  };
  // w karcie w tle klatki stoją, więc nie wolno na nie czekać bez końca
  let started = false;
  const once = (): void => {
    if (started) return;
    started = true;
    run();
  };
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(once, 0)));
  setTimeout(once, 400);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', launch, { once: true });
} else {
  launch();
}
