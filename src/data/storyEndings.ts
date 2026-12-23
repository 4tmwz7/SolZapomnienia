/** Karty końcowe Historii II i III oraz wspólne „czy ta historia jest skończona”. */
import type { GameSnapshot, StorylineId } from '../types/game';
import { CAPITAL_ENDINGS, resolveCapitalEpilogue, type CapitalEndingId } from './capitalStory';
import { isCapitalFinished, isCase2Finished } from './objectives';

export const STORY_TITLES: Record<StorylineId, string> = {
  main: 'Historia I · Kronika Zalanych',
  case2: 'Historia II · Sprawa Szybu Siódmego',
  capital: 'Historia III · Wybory w Cieniu',
};

export interface StoryEnding {
  kicker: string;
  place: string;
  series: string;
  testimonyPrefix: string;
  title: string;
  subtitle: string;
  quote: string;
  epilogue: string[];
}

const CAPITAL_FLAGS: Record<string, CapitalEndingId> = {
  capital_ending_lista: 'cap_end_lista',
  capital_ending_wstyd: 'cap_end_zywy_wstyd',
  capital_ending_kasztany: 'cap_end_kasztany',
  capital_ending_mozaika: 'cap_end_mozaika',
};

const MINE: Record<string, Pick<StoryEnding, 'title' | 'subtitle' | 'quote' | 'epilogue'>> = {
  case2_ending_mercy: {
    title: 'Jedenastu obecnych',
    subtitle: 'Borowski czyta nazwiska przed grodzią',
    quote: '„Obecny.”',
    epilogue: [
      'Nikt nie poszedł sprawdzić, kto odpowiedział. Nikt też nie chciał wyjść pierwszy. Stali tak do końca szychty, a potem Kret powiedział, że lampy zostają, i nikt nie zapytał, kto będzie dolewał nafty.',
      'Borowski sam poszedł na posterunek, piechotą, od szybu do ronda. Trwało to długo i nikt go nie poganiał. Poprosił tylko, żeby w protokole nie używać słowa „wypadek”.',
      'Cenzura zdjęła artykuł, więc odbito go na powielaczu, a taśmę puścił w eter ktoś, kto znał częstotliwość. Przez trzy noce cała dolina siedziała przy odbiornikach. Na bramie kopalni pojawił się napis kredą: „Zawał nie kaszle”. Deszcz go zmywał, a rano był znowu.',
      'Gródź rozebrano w marcu, ręcznie, cegła po cegle. Za nią nie znaleziono nikogo. Tylko jedenaście par butów, ustawionych równo pod ścianą, jak przed wejściem do czystego domu.',
      'Jadwiga oddała Ci zegarek Wiktora. Spóźnia się o tyle, ile trwa zjazd na dół. Nie kazała naprawiać.',
    ],
  },
};

export function resolveStoryEnding(flag: string, flags: Record<string, boolean>): StoryEnding | null {
  const cap = CAPITAL_FLAGS[flag];
  if (cap) {
    const e = CAPITAL_ENDINGS[cap];
    return {
      kicker: 'Historia III · noc wyborcza',
      place: 'Solnogród',
      series: 'Wybory w Cieniu',
      testimonyPrefix: 'cap_test_',
      title: e.title,
      subtitle: e.subtitle,
      quote: e.quote,
      epilogue: resolveCapitalEpilogue(cap, flags),
    };
  }
  const mine = MINE[flag];
  if (!mine) return null;
  return { kicker: 'Historia II · sprawa zamknięta', place: 'Osada Szyb-7', series: 'Sprawa Szybu Siódmego', testimonyPrefix: 'mine_test_', ...mine };
}

export function isStoryFinished(id: StorylineId, s: Pick<GameSnapshot, 'flags' | 'endingReached'>): boolean {
  if (id === 'capital') return isCapitalFinished(s.flags);
  if (id === 'case2') return isCase2Finished(s.flags);
  return s.endingReached !== null;
}
