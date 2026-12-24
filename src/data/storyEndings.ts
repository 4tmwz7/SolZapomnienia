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
  case2_ending_arrest: {
    title: 'Nieobecny usprawiedliwiony',
    subtitle: 'Sprawa wraca na wokandę po dwudziestu pięciu latach',
    quote: '„Proszę wpisać: ciąg dalszy.”',
    epilogue: [
      'Proces trwał cztery dni, przy drzwiach otwartych, bo zamek się zaciął i nikt nie chciał go naprawić. Borowski odpowiadał pełnymi zdaniami. O jedenastu mówił „załoga”, dopóki sędzia nie poprosił, żeby wymieniał po nazwisku.',
      'Kazimierz zeznawał w okularach przeciwsłonecznych z bazaru. Zapytany, dlaczego nie zgłosił się wcześniej, odpowiedział, że nikt nie wzywał. Na korytarzu czekała starsza pani z dorosłym synem. Nie podeszli. Zostawili na ławce termos.',
      'Wyrok: piętnaście lat. O Obiekcie 04 sąd nie orzekał, bo w aktach brakowało strony z numerem telefonu. Krzesło dla świadka z Instytutu stało puste przez wszystkie cztery dni i nikt go nie odstawił pod ścianę.',
      'Doktor Lis przyznała się do jednej kratki w grafiku. Nie było na to paragrafu. Dalej zjeżdża codziennie na dół, ale poprosiła o okno. Zięba wymalował jej jedno na ścianie, z widokiem na Planty.',
      'Jadwiga była na ogłoszeniu wyroku i nie płakała. Wieczorem spakowała walizkę i kupiła do Kołobrzegu dwie miejscówki, obok siebie. Konduktor pytał, czy drugi pasażer jeszcze dojdzie. „Jest” – powiedziała i położyła na siedzeniu zegarek.',
    ],
  },
  case2_ending_press: {
    title: 'Trzecia dwanaście',
    subtitle: 'Cała dolina podnosi słuchawki',
    quote: '„Nikt nie odłożył.”',
    epilogue: [
      'Rano w osadzie nikt nikomu nic nie powiedział, bo nie było takiej potrzeby. Na pierwszą zmianę przyszli wszyscy i nikt nie zjechał. Stali pod wieżą z rękami w kieszeniach, aż koło przestało się kręcić.',
      'Borowski wyszedł na ganek o siódmej, jak zwykle, i zapalił papierosa. Kiedy schodził ze schodków, ludzie rozstąpili się przed nim szeroko, o wiele szerzej, niż trzeba. Doszedł tak do ławki przed remizą, usiadł i wyjął z portfela kartkę. Czytał ją na głos, sam sobie, do wieczora. Nikt go nie słuchał i nikt mu nie przerwał.',
      'Cenzura zakazała wzmianek o awarii centrali telefonicznej. Zakaz wydrukowano w gazecie, na pierwszej stronie, i tak dowiedziało się o niej całe województwo.',
      'Pod numerem 0-4-4-7 też ktoś podniósł słuchawkę. Słuchał do końca i nie odłożył. Jadwiga zostawiła tę jedną klapkę otwartą, na wszelki wypadek. Nazajutrz numer nie istniał, a na drodze z bunkra przez całą noc jechały ciężarówki.',
      'Kazimierz wyszedł sam, przez kanał, i poczekał przed kopalnią, aż zrobi się jasno. Kret przyniósł mu kromkę ze smalcem. „Nareszcie na talerzu” – powiedział jeden z nich i do dziś się sprzeczają, który.',
    ],
  },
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
