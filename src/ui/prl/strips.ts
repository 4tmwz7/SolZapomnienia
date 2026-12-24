/** Obrazki historyjek z gumy balonowej: proste sceny SVG z Kropkiem i Solniczką. */
import type { GumStrip, StripHero, StripProp } from '../../data/prlFun';

const INK = '#2a2320';
const s = `stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;

const kropek = (x: number, happy = true): string => `<g transform="translate(${x} 92)">
  <path d="M-6 -4v8M6 -4v8" ${s}/><path d="M0 -46C5 -31 17 -25 17 -13A17 15 0 0 1 -17 -13C-17 -25 -5 -31 0 -46Z" fill="#7cc4e0" ${s}/>
  <circle cx="-5" cy="-16" r="2" fill="${INK}"/><circle cx="6" cy="-16" r="2" fill="${INK}"/><path d="${happy ? 'M-5 -9q5.500 5 11 0' : 'M-5 -6q5.500 -4 11 0'}" fill="none" ${s}/></g>`;
const solniczka = (x: number, happy = true): string => `<g transform="translate(${x} 96)">
  <path d="M-14 0L-10 -32H10L14 0Z" fill="#f6f1e2" ${s}/><path d="M-11 -32A11 10 0 0 1 11 -32Z" fill="#c9503e" ${s}/>
  <circle cx="-4" cy="-37" r="1.300" fill="#fff"/><circle cx="4" cy="-37" r="1.300" fill="#fff"/>
  <circle cx="-4" cy="-20" r="2" fill="${INK}"/><circle cx="5" cy="-20" r="2" fill="${INK}"/><path d="${happy ? 'M-5 -13q5.500 5 11 0' : 'M-5 -10q5.500 -4 11 0'}" fill="none" ${s}/></g>`;

const car = (hex: string): string => `<g transform="translate(112 94)"><path d="M-34 0V-13L-24 -16L-15 -29H12L22 -15L33 -12V0Z" fill="${hex}" ${s}/><path d="M-19 -16L-12 -25H-2V-16ZM2 -16V-25H10L17 -16Z" fill="#dff0f4" ${s}/><circle cx="-20" cy="0" r="7" fill="#333" ${s}/><circle cx="20" cy="0" r="7" fill="#333" ${s}/></g>`;

const PROPS: Record<StripProp, string> = {
  maluch: `${car('#e0702e')}<path d="M92 63h34v-9H98v-7h20" fill="none" ${s}/>`,
  syrenka: `${car('#8fb8a4')}<path d="M96 34h36v16H96z" fill="#fff" ${s}/><text x="114" y="46" font-size="10" text-anchor="middle" font-weight="700">TALON</text>`,
  parasol: `<path d="M112 96V40" ${s}/><path d="M82 46A30 26 0 0 1 142 46Q134 40 127 46Q120 40 112 46Q104 40 97 46Q90 40 82 46Z" fill="#d8483e" ${s}/><path d="M80 14l-4 9M100 8l-4 9M124 10l-4 9M144 18l-4 9M66 30l-4 9" stroke="#5a9ac0" stroke-width="2"/>`,
  kran: `<path d="M150 40H120q-10 0-10 12v8" fill="none" stroke="#8a9296" stroke-width="8"/><path d="M128 28h14M135 28v10" ${s}/><path d="M110 66q-5 9 0 11q5 -2 0 -11M110 82q-5 9 0 11q5 -2 0 -11" fill="#7cc4e0" ${s}/>`,
  kolejka: `<rect x="112" y="34" width="42" height="62" fill="#e8d9a8" ${s}/><rect x="118" y="52" width="30" height="18" fill="#9ac0c8" ${s}/><text x="133" y="46" font-size="9" text-anchor="middle" font-weight="700">SKLEP</text>${[72, 86, 100].map((x, i) => `<path d="M${x - 6} 96v-16q0-6 6-6t6 6v16z" fill="${['#7a8a4a', '#a85a4a', '#5a6a8a'][i]}" ${s}/><circle cx="${x}" cy="68" r="5" fill="#f0cfa8" ${s}/>`).join('')}`,
  telewizor: `<rect x="84" y="48" width="58" height="42" rx="6" fill="#8a5a34" ${s}/><rect x="90" y="54" width="36" height="29" rx="5" fill="#ddd" ${s}/>${['#e8e8e8', '#d8d23a', '#3ac6cc', '#3bb84a', '#c43bbd', '#c93a33'].map((c, i) => `<rect x="${92 + i * 5.4}" y="56" width="5.400" height="25" fill="${c}"/>`).join('')}<circle cx="134" cy="60" r="2.500" fill="${INK}"/><circle cx="134" cy="69" r="2.500" fill="${INK}"/><path d="M108 48L96 32M112 48l12-16" ${s}/>`,
  ryba: `<path d="M78 70h70l-6 26H84z" fill="#fff" ${s}/><path d="M84 70q30-9 58 0" fill="#7cc4e0" ${s}/><path d="M96 58q16-16 34 0q-18 14-34 0l-10-8v16z" fill="#8a9a6a" ${s}/><circle cx="122" cy="56" r="2" fill="${INK}"/>`,
  ksiezyc: `<rect width="160" height="100" fill="#22283c"/><path d="M0 100V84Q80 66 160 84V100Z" fill="#d8d2bd" ${s}/><ellipse cx="116" cy="88" rx="12" ry="3" fill="#a8a28e"/><circle cx="132" cy="24" r="11" fill="#5a9ac0" ${s}/><g fill="#fff"><circle cx="20" cy="16" r="1.500"/><circle cx="58" cy="28" r="1.500"/><circle cx="92" cy="12" r="1.500"/><circle cx="108" cy="42" r="1.500"/></g>`,
  klucz: `<path d="M104 30v18" ${s}/><circle cx="104" cy="56" r="8" fill="#d9a83b" ${s}/><path d="M104 64v24M104 80h9M104 88h7" stroke="${INK}" stroke-width="4"/><circle cx="104" cy="56" r="3" fill="#fff"/>`,
  duch: `<path d="M0 0H160V100H0Z" fill="#3a3630"/><path d="M96 96V58q0-18 17-18t17 18v38l-6-6-6 6-5-6-6 6-5-6z" fill="#eef4f0" ${s}/><circle cx="108" cy="58" r="3"/><circle cx="119" cy="58" r="3"/><path d="M102 41q11-12 22 0z" fill="#e0b02c" ${s}/>`,
  tort: `<path d="M86 74h52v22H86z" fill="#f6e3c0" ${s}/><path d="M86 74q6 9 13 0t13 0t13 0t13 0" fill="#e88ab0" ${s}/><path d="M104 74V60M112 74V58M120 74V60" stroke="#5a9ac0" stroke-width="3"/><circle cx="104" cy="56" r="2.500" fill="#f0a030"/><circle cx="112" cy="54" r="2.500" fill="#f0a030"/><circle cx="120" cy="56" r="2.500" fill="#f0a030"/>`,
  lustro: `<ellipse cx="114" cy="58" rx="22" ry="32" fill="#cfe4ea" ${s}/><g opacity=".6" transform="translate(114 82) scale(.7) translate(-0 -92)">${kropek(0)}</g><path d="M100 40l10-10M104 48l16-16" stroke="#fff" stroke-width="3"/>`,
  namiot: `<path d="M74 96L108 44L146 96Z" fill="#c98a3a" ${s}/><path d="M98 96L108 62L120 96Z" fill="#4a3a28" ${s}/><path d="M108 44V34M74 96l-6 2" ${s}/>`,
  papier: `<path d="M64 60q42 46 86 -4" fill="none" ${s}/>${[72, 88, 106, 124, 140].map((x, i) => `<g transform="translate(${x} ${[70, 80, 83, 78, 66][i]})"><circle r="8.500" fill="#cfc6b4" ${s}/><circle r="3" fill="#8a7a62" ${s}/></g>`).join('')}`,
  guzik: `<rect x="96" y="46" width="30" height="40" rx="3" fill="#f6f1e2" ${s}/><circle cx="111" cy="66" r="9" fill="#5a3a26" ${s}/><g fill="#f6f1e2"><circle cx="108" cy="63" r="1.500"/><circle cx="114" cy="63" r="1.500"/><circle cx="108" cy="69" r="1.500"/><circle cx="114" cy="69" r="1.500"/></g><path d="M111 38V28M130 42l8-7M92 42l-8-7" stroke="#e0a020" stroke-width="3"/>`,
  brak: `<circle cx="126" cy="30" r="13" fill="#f0c23a" ${s}/><path d="M0 100V92Q80 82 160 92V100Z" fill="#8aa85a" ${s}/>`,
};

const SKY = ['#f7e4a8', '#cfe6e0', '#f4cdb8', '#dcd8f0'];

function frame(who: StripHero, prop: StripProp, text: string, i: number, seed: number): string {
  const back = prop === 'ksiezyc' || prop === 'duch';
  const heroes = who === 'kropek' ? kropek(38, i !== 1) : who === 'solniczka' ? solniczka(38, i !== 1) : kropek(24) + solniczka(56);
  return `<figure><svg viewBox="0 0 160 100" role="img" aria-hidden="true"><rect width="160" height="100" fill="${SKY[(seed + i) % SKY.length]}"/>${back ? '' : '<path d="M0 100V94H160V100Z" fill="#a8966a"/>'}${PROPS[prop]}${heroes}</svg><figcaption>${text}</figcaption></figure>`;
}

export const stripHtml = (strip: GumStrip, seed: number): string => strip.frames.map((f, i) => frame(f.who, f.prop, f.text, i, seed)).join('');
