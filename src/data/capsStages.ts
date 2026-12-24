/** Etapy podwórkowego Wyścigu Pokoju: trasa kredą na płótnie 720 × 480. Bez importów. */
export interface CapsStage {
  id: string;
  title: string;
  note: string;
  width: number;
  path: ReadonlyArray<readonly [number, number]>;
}

export const CAPS_STAGES: readonly CapsStage[] = [
  { id: 'prolog', title: 'Prolog: Przypław – Szosa', note: 'Łagodne łuki. Dobre na rozgrzewkę kciuka.', width: 74,
    path: [[70, 400], [250, 410], [330, 330], [300, 220], [380, 130], [520, 110], [630, 180], [640, 330], [560, 410]] },
  { id: 'gorski', title: 'Etap górski: Przełęcz Kreta', note: 'Ciasno. Kto wypadnie za kredę, wraca.', width: 62,
    path: [[60, 80], [200, 70], [270, 160], [190, 250], [80, 300], [110, 410], [260, 420], [360, 330], [410, 210], [510, 120], [640, 130], [650, 260], [560, 330], [500, 420], [650, 425]] },
  { id: 'finisz', title: 'Etap ostatni: finisz na Placu', note: 'Najdłuższy. Cała ulica patrzy z okien.', width: 56,
    path: [[60, 420], [60, 250], [130, 150], [60, 60], [220, 50], [280, 140], [220, 240], [160, 330], [240, 420], [350, 400], [370, 290], [390, 170], [470, 70], [620, 60], [660, 160], [560, 210], [490, 290], [560, 370], [480, 435], [650, 435]] },
];
