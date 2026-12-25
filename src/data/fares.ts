/**
 * Cele kursów taksówki i paczek kuriera poza doliną: [nazwa, x, z]. Punkt leży na pasie jezdni
 * najbliższym miejsca z nazwy (auto musi dojechać na 16 m), więc nie wpisywać tu środków budynków.
 */
export const PROVINCE_STOPS: ReadonlyArray<readonly [name: string, x: number, z: number]> = [
  ['Dom Soli', 7026, -3008], ['Bliźnięta Solne', 5741, -1952], ['Wieża „Kryształ”', 7523, -2783], ['Hala „Talerz”', 9071, -3135],
  ['Superjednostka', 3215, -3528], ['Chłodnie „Halit”', 4494, -4619], ['Kościół Kryształ', 6830, -5845], ['Dworzec Solnogród Handlowy', 4148, -1186],
  ['Iglica telewizyjna', 8771, -988], ['Wieża ciśnień „Grzybek”', 2694, -1169], ['Wielki Falowiec', 4644, 633], ['Hotel Solny', 7240, -2058],
  ['Budowa „Tysiąclatka”', 7393, -5224], ['Pewex w Śródmieściu', 6147, -2155], ['Redakcja „Kuriera”', 6722, -2377], ['Terminal Solanki', 1878, -2338],
  ['CPN na Obwodnicy Południowej', 7550, 2298], ['CPN na Obwodnicy Północnej', 3537, -7300], ['„Społem” na Przedmieściach', 9153, 923],
  ['Kamionka', -5210, -2016], ['Lipowiec', 2596, -10499], ['Borki', -8513, 5236], ['Zarzecze', 12803, -9005], ['Brzozówka', -6000, 5500],
  ['Jodłów', 7800, 14100], ['Solny Dół', -9900, -7216], ['Podgórze', 13202, -601], ['GS „Pod Wydmą”', -3601, 2440],
];

/** Dalej niż tyle w linii prostej nikt nie zamawia taksówki, chyba że bliżej nic nie ma. */
export const FARE_FAR = 3600;

/** Z listy celów zostawia te w rozsądnej odległości, a na odludziu trzy najbliższe. */
export function reachable<T extends { dist: number }>(pool: T[]): T[] {
  const near = pool.filter((c) => c.dist < FARE_FAR);
  return near.length ? near : [...pool].sort((a, b) => a.dist - b.dist).slice(0, 3);
}
