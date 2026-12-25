import { version } from '../desktop/package.json';

/** Numer wersji. Jedyne źródło to `desktop/package.json`; przy wydaniu serwer wpisuje tam numer z taga. */
export const GAME_VERSION: string = version;
