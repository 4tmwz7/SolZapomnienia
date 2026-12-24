/**
 * Wygląd postaci fabularnych: jedna tabela dla świata zewnętrznego i wnętrz,
 * żeby każdy miał płeć, wiek i strój zgodne z dialogami, a nie wylosowane z nazwy.
 */
import type { PersonSpec } from './People';

type StoryLook = Partial<Omit<PersonSpec, 'coat' | 'accent'>>;

const GREY = 0x8d867a;
const WHITE_HAIR = 0xb9b3a6;
const BROWN = 0x4a3222;
const DARK = 0x2a2019;

const STORY_LOOKS: Record<string, StoryLook> = {
  // Historia I
  jozef: { hat: 'cap', hatColor: 0x4a3b2c, cape: true, long: true, mustache: true, prop: 'oar', hair: GREY, age: 'older' },
  tomasz: { hat: 'none', prop: 'none', stubble: true, hair: BROWN, age: 'middle', legs: 0x35322c },
  marek: { hat: 'none', long: true, legs: 0x1c1a18, hair: GREY, glasses: true, age: 'older', prop: 'book' },
  irena: { hat: 'none', female: true, long: true, hair: 0x7a3f24, age: 'middle', build: 'slim' },
  kowalczyk: { hat: 'mo', hatColor: 0x35402e, uniform: true, mustache: true, hair: BROWN, age: 'middle', build: 'broad', legs: 0x2c3427 },
  stanislawa: { hat: 'beret', hatColor: 0x6d7a5a, female: true, long: true, glasses: true, apron: 0xd8d1be, prop: 'basket', hair: 0x8a8378, age: 'older', build: 'slim' },
  halina: { hat: 'beret', hatColor: 0x8a4a34, female: true, long: true, prop: 'book', hair: 0x5a3a22, age: 'middle', build: 'slim' },
  boleslaw: { hat: 'mo', hatColor: 0x24262c, uniform: true, mustache: true, glasses: true, hair: GREY, age: 'older', legs: 0x23252b },
  wladyslaw: { hat: 'army', hatColor: 0x37422f, uniform: true, hair: GREY, age: 'older', legs: 0x2b3226 },
  leon: { hat: 'cap', hatColor: 0x2c3440, long: true, mustache: true, prop: 'lamp', hair: 0xa39c8e, age: 'older' },
  zofia: { hat: 'kerchief', hatColor: 0xd8ccb0, female: true, long: true, cape: true, hair: 0xb0a998, age: 'older', build: 'slim' },
  henryk: { hat: 'helmet', hatColor: 0xc08f2c, long: true, glasses: true, mustache: true, prop: 'wrench', hair: 0x9a9488, age: 'older' },
  ryszard: { hat: 'army', hatColor: 0x434b3c, uniform: true, prop: 'case', hair: GREY, age: 'older', legs: 0x363d30 },
  archiwista: { hat: 'none', female: true, long: true, glasses: true, hair: 0x5b4636, age: 'middle', build: 'slim', prop: 'notes' },
  przeor: { hat: 'none', long: true, cape: true, beard: true, hair: WHITE_HAIR, age: 'older', build: 'slim', legs: 0x231f1a },
  // Historia II
  jadwiga: { hat: 'kerchief', hatColor: 0x1d1e22, female: true, long: true, hair: 0x5a4030, age: 'middle', build: 'slim', legs: 0x24252a },
  zieba: { hat: 'helmet', hatColor: 0xc9b27a, mustache: true, stubble: true, hair: GREY, age: 'middle', build: 'broad', prop: 'lamp' },
  kret: { hat: 'helmet', hatColor: 0xa8452e, stubble: true, hair: DARK, age: 'middle', build: 'average' },
  wanda: { hat: 'none', female: true, long: true, apron: 0xe4e0d4, hair: 0x3a2618, age: 'young', build: 'slim' },
  kazimierz: { hat: 'none', beard: true, hair: WHITE_HAIR, age: 'older', build: 'elder', legs: 0x4a463c },
  borowski: { hat: 'fedora', hatColor: 0x17191c, long: true, glasses: true, hair: 0x4c4842, age: 'older', build: 'broad', legs: 0x1a1c1f },
  // Historia III
  kowal: { hat: 'none', long: true, glasses: true, hair: 0x9b958a, age: 'older', build: 'average', legs: 0x2c2a27 },
  maja: { hat: 'none', female: true, long: true, satchel: true, prop: 'notes', hair: 0x6b3320, age: 'young', build: 'slim', legs: 0x2a2524 },
  helena: { hat: 'none', female: true, long: true, glasses: true, hair: 0x8f8a80, age: 'older', build: 'slim', legs: 0x23293a },
  sowa: { hat: 'none', stubble: true, glasses: true, satchel: true, hair: 0x3a2a1c, age: 'young', build: 'slim', legs: 0x2b2e28 },
  radecki: { hat: 'mo', hatColor: 0x4b4e3d, uniform: true, long: true, hair: 0x6f6a60, age: 'older', build: 'broad', legs: 0x3c3f31 },
  bogdan: { hat: 'cap', hatColor: 0x2b3d52, apron: 0x2d3f55, mustache: true, prop: 'klucz', hair: 0x5a4a3a, age: 'middle', build: 'broad' },
};

/** Pełna specyfikacja postaci fabularnej; nieznane id dostaje neutralny strój. */
export function storyPersonSpec(id: string, coat: number, accent: number, seed: number): PersonSpec {
  const look = STORY_LOOKS[id] ?? {};
  return {
    coat,
    accent,
    legs: look.female ? 0x352a25 : 0x2a2724,
    hat: 'none',
    hatColor: coat,
    prop: 'none',
    build: look.female ? 'slim' : 'average',
    seed,
    ...look,
  };
}
