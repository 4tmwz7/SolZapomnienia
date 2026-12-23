/**
 * Teksty gry mówią o klawiszach („wciśnij [E]”). Na telefonie podmieniamy je na nazwy przycisków,
 * w jednym miejscu, zamiast trzymać drugą wersję setek zdań.
 */

const NAMES: Record<string, string> = {
  E: 'Akcja',
  Spacja: 'Latarnia',
  SPACJA: 'Latarnia',
  'SPACJĘ': 'Latarnia',
  R: 'Zawróć',
  G: 'Taxi',
  Y: 'Kurier',
  H: 'Klakson',
  L: 'Światła',
  C: 'Unik',
  V: 'Pogoda',
  T: 'Pora dnia',
  J: 'Kodeks',
  M: 'Mapa',
  K: 'Postać',
  F: 'Radio',
  N: 'Radmor',
  X: 'Aparat',
  B: 'Tablica',
  U: 'Handel',
  O: 'Opcje',
  I: 'Eksploracja',
  Z: 'Gazeta',
  P: 'Pocztówka',
  F1: 'Pomoc',
  F2: 'Widok',
  F4: 'Firma',
  F8: 'Oscyloskop',
  Esc: 'Wstecz',
  ESC: 'Wstecz',
};

/** Zdania o myszy i klawiszach zapisane słowami. */
const PHRASES: ReadonlyArray<readonly [RegExp, string]> = [
  [/Wciśnij \[SPACJĘ\] lub kliknij, gdy/g, 'Dotknij, gdy'],
  [/Kliknij dowolne miejsce na mapie, aby się tam przenieść \(prawy przycisk stawia znacznik trasy\)/g, 'Dotknij dowolnego miejsca na mapie, aby się tam przenieść'],
  [/Kliknij mosiężny znacznik na mapie albo pozycję na liście/g, 'Dotknij czerwonego punktu na mapie albo pozycji na liście'],
  [/Kliknij ponownie w punkt na mapie, aby go usunąć/g, 'Dotknij punktu na mapie jeszcze raz, aby go usunąć'],
  [/Wyjście na zewnątrz — klawisz E\./g, 'Wyjście: podejdź do drzwi.'],
  [/ \(klawisz E\)/g, ''],
  [/RADMOR \[N\]/g, 'Radmor'],
  [/aparat Zenit pod klawiszem \[X\]/g, 'aparat Zenit w menu'],
  [/Klik na mapie \[M\] przenosi/g, 'Dotknięcie mapy przenosi'],
  [/^Klik: /g, 'Dotyk: '],
  [/czekają wagoniki \[E\]/g, 'czekają wagoniki'],
  [/W\/S gaz, A\/D skręt, Spacja hamulec\. .*/g, 'Gałka skręca, pedały są po prawej. Klakson, długie światła i kurs włączysz przyciskami nad nimi.'],
  [/W\/S — wiosło i silnik, A\/D — ster, Shift — szybszy bieg\. .*/g, 'Gałka to silnik i ster, do oporu płyniesz szybciej. Podpłyń do brzegu, żeby wysiąść.'],
  [/W\/S — pompuj wzdłuż torowiska do Tunelu Kolejowego\. .*/g, 'Pompuj gałką wzdłuż torów do Tunelu Kolejowego.'],
  [/W\/S\/A\/D ruch · Spacja w górę · C w dół · Shift szybciej\./g, 'Gałka leci, strzałki po prawej: w górę i w dół.'],
  [/W\/S i A\/D — płyniesz\. Żeby oddać sprzęt, wróć na płyciznę i naciśnij E\./g, 'Płyniesz gałką. Żeby oddać sprzęt, wróć na płyciznę.'],
  [/W\/S pompuj i hamuj/g, 'pompujesz i hamujesz gałką'],
  [/ · W\/S (pompuj|gaz, A\/D skręt)/g, ''],
  [/\[W\/S\] gaz · \[A\/D\] zwrotnica · \[R\] zawróć 180° · \[L\] lampa · \[E\] wysiądź/g, 'Gałka: gaz'],
  [/Obrót: ← \/ → lub A \/ D \(Shift = ×10\) • Przeciągnij tarczę lub użyj przycisków/g, 'Obracaj tarczę palcem albo przyciskami'],
  [/\s*\[[^\]]*(Spacja|Enter|Esc|Backspace)[^\]]*\]$/g, ''],
];
const HAS_HINT = /\[|[Kk]lik|klawisz|W\/S|A \/ D/;

const KEY = /\[(Spacja|SPACJA|SPACJĘ|Esc|ESC|F[1248]|[A-Z])\]/g;

export function touchText(text: string): string {
  if (!HAS_HINT.test(text)) return text;
  for (const [from, to] of PHRASES) text = text.replace(from, to);
  return text
    .replace(/[·—-]?\s*skrót \[I\]/g, '')
    .replace(/\[V\](?=, aby przywołać wagonik)/g, '„Wagonik”')
    .replace(/(Wciśnij|Naciśnij) (?=\[)/g, 'Wybierz ')
    .replace(/(wciśnij|naciśnij) (?=\[)/g, 'wybierz ')
    .replace(/\[(Esc|F[1248]|[A-Z])\]\s*$/g, '')
    .replace(KEY, (all, key: string) => (NAMES[key] ? `„${NAMES[key]}”` : all));
}

function fix(node: Node): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const old = node.nodeValue ?? '';
    if (!HAS_HINT.test(old)) return;
    const next = touchText(old);
    if (next !== old) node.nodeValue = next;
    return;
  }
  if (!(node instanceof HTMLElement) || node.tagName === 'KBD' || node.tagName === 'TEXTAREA') return;
  if (!HAS_HINT.test(node.textContent ?? '')) return;
  for (const child of Array.from(node.childNodes)) fix(child);
}

/** Pilnuje wszystkich napisów, które pojawiają się na stronie. */
export function watchTouchText(): void {
  fix(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') fix(m.target);
      else m.addedNodes.forEach(fix);
    }
  }).observe(document.body, { childList: true, characterData: true, subtree: true });
}
