/** Ikony przycisków dotykowych: proste kreski w stylu instrukcji obsługi z epoki. */

const svg = (body: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  attack: svg('<path d="M5 19 16 8M14 4c3 0 6 3 6 6M13.500 5.500l5 5M4 20l2.500-1"/>'),
  lantern: svg('<path d="M9 7h6l1.500 3v6L15 19H9l-1.500-3v-6zM10 7V5a2 2 0 0 1 4 0v2M8 21h8M12 11v4M3 10l2 1M3 16l2-1M21 10l-2 1M21 16l-2-1"/>'),
  dodge: svg('<path d="M4 8h9a5 5 0 0 1 0 10H8M8 4 4 8l4 4"/>'),
  heal: svg('<path d="M12 21v-9M12 14c-5 0-7-3-7-8 5 0 7 3 7 8zM12 11c0-4 2-7 7-7 0 5-2 7-7 7z"/>'),
  weapon: svg('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'),
  use: svg('<path d="M9 12V5.500a1.500 1.500 0 0 1 3 0V11l5.500 1.200A2 2 0 0 1 19 14.200L18 20H10l-4.500-6a1.500 1.500 0 0 1 2.300-1.900L9 13.500"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  exit: svg('<path d="M13 4H6v16h7M10 12h10M17 8.500 20.500 12 17 15.500"/>'),
  handbrake: svg('<circle cx="12" cy="12" r="6"/><path d="M12 9v3.500M12 15v.1M3.500 7a10 10 0 0 0 0 10M20.500 7a10 10 0 0 1 0 10"/>'),
  horn: svg('<path d="M4 10v4h3l7 4V6l-7 4zM17 9.500a4 4 0 0 1 0 5M19.500 7a8 8 0 0 1 0 10"/>'),
  lights: svg('<path d="M13 6c5 0 7 3 7 6s-2 6-7 6zM10 7 3 5.500M10 11l-7-.5M10 14l-7 .5M10 17l-7 1.500"/>'),
  taxi: svg('<path d="M5 17v2M19 17v2M4 17h16v-4l-2-5H6l-2 5zM9 8V5h6v3M7.500 13.500h.1M16.500 13.500h.1"/>'),
  parcel: svg('<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>'),
  left: svg('<path d="M15 5l-7 7 7 7"/>'),
  right: svg('<path d="M9 5l7 7-7 7"/>'),
  up: svg('<path d="M5 15l7-7 7 7"/>'),
  down: svg('<path d="M5 9l7 7 7-7"/>'),
  reverse: svg('<path d="M7 20V9a5 5 0 0 1 10 0v11M4 17l3 3 3-3"/>'),
  turn: svg('<rect x="7.5" y="3" width="9" height="15" rx="1.500"/><path d="M3 16a9 6 0 0 0 13 4.500M16 18l.500 3-3 .800"/>'),
  view: svg('<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>'),
  brake: svg('<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>'),
  codex: svg('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6"/>'),
  map: svg('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'),
  person: svg('<circle cx="12" cy="8" r="3.500"/><path d="M5 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500"/>'),
  board: svg('<path d="M4 5h16v14H4zM8 9h.1M16 9h.1M12 15h.1M8 9l4 6 4-6z"/>'),
  radio: svg('<path d="M4 9h16v10H4zM7 9l9-5"/><circle cx="8.500" cy="14" r="2.500"/><path d="M14 13h3M14 16h3"/>'),
  walkie: svg('<path d="M8 8h8v13H8zM10 8V2M11 12h2M11 15h2"/>'),
  camera: svg('<path d="M4 8h4l1.500-3h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.500"/>'),
  shop: svg('<path d="M5 9h14l-1 11H6zM9 9V7a3 3 0 0 1 6 0v2"/>'),
  paper: svg('<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 12h7M7 15h4"/>'),
  farm: svg('<path d="M3 11l9-6 9 6M5 10v10h14V10M10 20v-6h4v6"/>'),
  weather: svg('<path d="M7 17a4 4 0 0 1 .5-8A5.500 5.500 0 0 1 18 10.500a3.300 3.300 0 0 1-.5 6.500zM9 20l-.5 1M13 20l-.5 1"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>'),
  settings: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.8.4-1 .9-1 1.700M12 16.500v.1"/>'),
  photo: svg('<path d="M3 6h18v12H3zM3 15l5-4 4 3 3-2 6 4"/>'),
  explore: svg('<circle cx="12" cy="12" r="9"/><path d="M15.500 8.500l-2 5-5 2 2-5z"/>'),
  sound: svg('<path d="M4 10v4h3l5 4V6l-5 4zM16 9a4 4 0 0 1 0 6"/>'),
  mute: svg('<path d="M4 10v4h3l5 4V6l-5 4zM16 9.500l5 5M21 9.500l-5 5"/>'),
  home: svg('<path d="M12 3v9M6.500 6.500a8 8 0 1 0 11 0"/>'),
} as const;

export type IconName = keyof typeof ICONS;
