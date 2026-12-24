/**
 * filmReel.ts — repertuar kina objazdowego rysowany na płótnie: rozbiegówka, kreskówka o Kropku
 * i Solniczce, plansza końcowa i obraz kontrolny. Czysta funkcja czasu, wspólna dla ekranu
 * w świecie i dla seansu na cały ekran.
 */

const TAU = Math.PI * 2;
export const REEL_SECONDS = 62;

type Ctx = CanvasRenderingContext2D;

function drop(g: Ctx, x: number, y: number, s: number, t: number, face = 1): void {
  const bob = Math.abs(Math.sin(t * 7)) * 6 * s;
  g.save();
  g.translate(x, y - bob);
  g.scale(s * face, s);
  g.strokeStyle = '#1c1a18';
  g.lineWidth = 3;
  g.lineCap = 'round';
  for (const e of [-1, 1]) {
    g.beginPath();
    g.moveTo(e * 8, -6);
    g.lineTo(e * 8 + Math.sin(t * 7 + e) * 7, 10 + bob / s);
    g.stroke();
  }
  g.fillStyle = '#e9e4d6';
  g.beginPath();
  g.moveTo(0, -66);
  g.bezierCurveTo(8, -44, 25, -34, 25, -17);
  g.arc(0, -17, 25, 0, Math.PI);
  g.bezierCurveTo(-25, -34, -8, -44, 0, -66);
  g.fill();
  g.stroke();
  g.fillStyle = '#1c1a18';
  g.beginPath();
  g.arc(5, -22, 3, 0, TAU);
  g.arc(15, -22, 3, 0, TAU);
  g.fill();
  g.beginPath();
  g.arc(10, -14, 7, 0.2, 2.6);
  g.stroke();
  g.restore();
}

function shaker(g: Ctx, x: number, y: number, s: number, t: number, sad = false): void {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.rotate(Math.sin(t * 3) * 0.05);
  g.strokeStyle = '#1c1a18';
  g.lineWidth = 3;
  g.fillStyle = '#c9c2b0';
  g.beginPath();
  g.moveTo(-20, 0);
  g.lineTo(-14, -48);
  g.lineTo(14, -48);
  g.lineTo(20, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#7c776b';
  g.beginPath();
  g.arc(0, -48, 15, Math.PI, 0);
  g.fill();
  g.stroke();
  g.fillStyle = '#1c1a18';
  for (const e of [-6, 0, 6]) g.fillRect(e - 1.5, -58, 3, 3);
  g.beginPath();
  g.arc(-7, -30, 3, 0, TAU);
  g.arc(5, -30, 3, 0, TAU);
  g.fill();
  g.beginPath();
  if (sad) g.arc(-1, -14, 7, Math.PI + 0.4, -0.4);
  else g.arc(-1, -22, 8, 0.4, Math.PI - 0.4);
  g.stroke();
  g.restore();
}

function card(g: Ctx, w: number, h: number, lines: string[]): void {
  g.fillStyle = '#15130f';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d8d0ba';
  g.lineWidth = 3;
  g.strokeRect(14, 14, w - 28, h - 28);
  g.strokeRect(20, 20, w - 40, h - 40);
  g.fillStyle = '#e6dfca';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((line, i) => {
    const size = i === 0 ? h * 0.13 : h * 0.075;
    g.font = `${i === 0 ? 'bold ' : 'italic '}${size}px Georgia, serif`;
    g.fillText(line, w / 2, h * 0.42 + i * h * 0.15, w - 60);
  });
}

function leader(g: Ctx, w: number, h: number, t: number): void {
  const n = 3 - Math.floor(t), f = t % 1, r = h * 0.4;
  g.fillStyle = '#b9b2a0';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#8d8778';
  g.beginPath();
  g.moveTo(w / 2, h / 2);
  g.arc(w / 2, h / 2, w, -Math.PI / 2, -Math.PI / 2 + f * TAU);
  g.fill();
  g.strokeStyle = '#1c1a18';
  g.lineWidth = 3;
  for (const k of [1, 0.86]) {
    g.beginPath();
    g.arc(w / 2, h / 2, r * k, 0, TAU);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(0, h / 2);
  g.lineTo(w, h / 2);
  g.moveTo(w / 2, 0);
  g.lineTo(w / 2, h);
  g.stroke();
  g.fillStyle = '#1c1a18';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${h * 0.5}px Arial, sans-serif`;
  g.fillText(String(Math.max(1, n)), w / 2, h / 2 + h * 0.03);
}

function hillsBack(g: Ctx, w: number, h: number, scroll: number, sky: string): void {
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  for (const [k, base, amp, hex] of [[0.25, 0.56, 0.1, '#a39c8b'], [0.55, 0.68, 0.07, '#7f7969'], [1, 0.82, 0.025, '#5d584b']] as const) {
    g.fillStyle = hex;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, h * (base + amp * Math.sin((x + scroll * k) * 0.013 / k + k * 9)));
    g.lineTo(w, h);
    g.fill();
  }
}

function subtitle(g: Ctx, w: number, h: number, text: string): void {
  g.font = `bold ${h * 0.07}px Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineWidth = 5;
  g.strokeStyle = '#15130f';
  g.strokeText(text, w / 2, h * 0.94, w - 30);
  g.fillStyle = '#f0ead8';
  g.fillText(text, w / 2, h * 0.94, w - 30);
}

function story(g: Ctx, w: number, h: number, t: number): void {
  const ground = h * 0.84, s = h / 216;
  if (t < 9) {
    // Kropek idzie przez wzgórza
    hillsBack(g, w, h, t * 60 * s, '#d3ccb9');
    drop(g, w * 0.42, ground, s, t);
    subtitle(g, w, h, t < 4.5 ? 'Kropek szedł do morza.' : 'Miał iść cały dzień. Szedł już trzeci.');
  } else if (t < 18) {
    // spotkanie na rozstaju
    const u = t - 9;
    hillsBack(g, w, h, 540 * s, '#d3ccb9');
    g.fillStyle = '#3a362d';
    g.fillRect(w * 0.66, ground - 92 * s, 6 * s, 92 * s);
    for (const [dy, dir] of [[-88, 1], [-66, -1]] as const) {
      g.fillStyle = '#e6dfca';
      g.fillRect(w * 0.66 + (dir > 0 ? 0 : -62 * s), ground + dy * s, 68 * s, 17 * s);
      g.fillStyle = '#1c1a18';
      g.font = `bold ${12 * s}px Arial, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('MORZE', w * 0.66 + (dir > 0 ? 34 * s : -28 * s), ground + (dy + 9) * s);
    }
    drop(g, Math.min(w * 0.34, w * 0.1 + u * 40 * s), ground, s, u < 2.4 ? t : 0);
    shaker(g, w * 0.53, ground, s, t, u > 4.5);
    subtitle(g, w, h, u < 4.5 ? '— Którędy do morza?' : '— Zapomniałam. Ale oba są ładne.');
  } else if (t < 29) {
    // deszcz i parasol
    const u = t - 18;
    hillsBack(g, w, h, 540 * s + u * 40 * s, '#8f897a');
    g.strokeStyle = '#d9d3c2';
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i < 70; i++) {
      const x = (i * 97 + t * 90) % (w + 30), y = (i * 53 + t * 420) % h;
      g.moveTo(x, y);
      g.lineTo(x - 4, y + 14);
    }
    g.stroke();
    shaker(g, w * 0.44, ground, s, t, true);
    drop(g, w * 0.57, ground, s, t);
    g.strokeStyle = '#1c1a18';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(w * 0.5, ground - 24 * s);
    g.lineTo(w * 0.5, ground - 108 * s);
    g.stroke();
    g.fillStyle = '#2f2b24';
    g.beginPath();
    g.arc(w * 0.5, ground - 92 * s, 70 * s, Math.PI, 0);
    for (let i = 3; i >= 0; i--) g.arc(w * 0.5 + (-52.5 + i * 35) * s, ground - 92 * s, 17.5 * s, 0, Math.PI, true);
    g.fill();
    subtitle(g, w, h, u < 5.5 ? 'Solniczka bała się deszczu.' : 'A deszcz to była tylko rodzina Kropka.');
  } else if (t < 41) {
    // morze
    const u = t - 29;
    g.fillStyle = '#dfd8c5';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f3eee0';
    g.beginPath();
    g.arc(w * 0.72, h * (0.3 + u * 0.018), 26 * s, 0, TAU);
    g.fill();
    for (let k = 0; k < 4; k++) {
      g.fillStyle = ['#a8a291', '#8b8575', '#6d6859', '#524e42'][k];
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 6) g.lineTo(x, h * (0.56 + k * 0.08) + Math.sin(x * 0.04 + t * (1.4 + k * 0.4) + k * 2) * (3 + k) * s);
      g.lineTo(w, h);
      g.fill();
    }
    g.fillStyle = '#c6bfab';
    g.beginPath();
    g.ellipse(w * 0.2, h * 0.96, w * 0.42, h * 0.17, 0, 0, TAU);
    g.fill();
    drop(g, w * 0.17, ground - 4 * s, s, u < 6 ? 0 : t);
    shaker(g, w * 0.31, ground - 2 * s, s, t);
    subtitle(g, w, h, u < 6 ? '— Znasz tu kogoś?' : '— Wszystkich. Tylko nie pamiętam imion.');
  } else card(g, w, h, ['KONIEC', 'Dobranoc. Idźcie umyć zęby.']);
}

function testCard(g: Ctx, w: number, h: number, t: number): void {
  g.fillStyle = '#777';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#ddd';
  g.lineWidth = 1.5;
  const c = h / 9;
  g.beginPath();
  for (let x = (w / 2) % c; x < w; x += c) { g.moveTo(x, 0); g.lineTo(x, h); }
  for (let y = 0; y <= h; y += c) { g.moveTo(0, y); g.lineTo(w, y); }
  g.stroke();
  g.save();
  g.beginPath();
  g.arc(w / 2, h / 2, h * 0.46, 0, TAU);
  g.clip();
  const left = w / 2 - h * 0.46, wide = h * 0.92;
  ['#e8e8e8', '#d8d23a', '#3ac6cc', '#3bb84a', '#c43bbd', '#c93a33', '#3548c0', '#111'].forEach((hex, i) => {
    g.fillStyle = hex;
    g.fillRect(left + (i * wide) / 8, h * 0.04, wide / 8 + 1, h * 0.36);
  });
  for (let i = 0; i < 6; i++) {
    const v = Math.round((i / 5) * 255);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(left + (i * wide) / 6, h * 0.4, wide / 6 + 1, h * 0.14);
  }
  g.fillStyle = '#111';
  g.fillRect(left, h * 0.54, wide, h * 0.16);
  g.fillStyle = '#e8e8e8';
  g.fillRect(left, h * 0.7, wide, h * 0.3);
  g.fillStyle = '#111';
  for (let i = 0; i < 40; i++) g.fillRect(left + (i * wide) / 40, h * 0.72, (wide / 80) * (1 - i / 50), h * 0.1);
  g.restore();
  g.fillStyle = '#f0ead8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${h * 0.1}px Arial, sans-serif`;
  g.fillText('KINO OBJAZDOWE', w / 2, h * 0.625, wide * 0.9);
  g.fillStyle = '#111';
  g.font = `bold ${h * 0.08}px 'Courier New', monospace`;
  g.fillText(`PRZERWA ${String(Math.max(0, Math.ceil(REEL_SECONDS - t))).padStart(2, '0')} s`, w / 2, h * 0.88);
}

/** Rysuje klatkę w sekundzie `time`; program zapętla się co `REEL_SECONDS`. */
export function drawReel(g: Ctx, w: number, h: number, time: number): void {
  const t = ((time % REEL_SECONDS) + REEL_SECONDS) % REEL_SECONDS;
  if (t >= 53) return testCard(g, w, h, t);
  g.save();
  // film drży w bramce projektora
  const j = Math.floor(t * 12);
  g.translate(Math.sin(j * 12.9) * 0.9, Math.sin(j * 7.7) * 1.1);
  if (t < 3) leader(g, w, h, t);
  else if (t < 7) card(g, w, h, ['KROPEK I SOLNICZKA', 'odcinek siódmy', '„Którędy do morza”']);
  else story(g, w, h, t - 7);
  g.restore();
  // rysy, kurz i winieta
  g.strokeStyle = 'rgba(240,234,216,.35)';
  g.lineWidth = 1;
  for (let i = 0; i < 2; i++) {
    const x = (Math.abs(Math.sin(j * 3.1 + i * 5)) * 9173) % w;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 2, h);
    g.stroke();
  }
  g.fillStyle = 'rgba(20,18,14,.6)';
  for (let i = 0; i < 5; i++) g.fillRect((Math.abs(Math.sin(j * 1.7 + i * 9)) * 7919) % w, (Math.abs(Math.sin(j * 2.3 + i * 4)) * 6131) % h, 2, 3);
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.62);
  v.addColorStop(0, 'rgba(12,10,6,0)');
  v.addColorStop(1, 'rgba(12,10,6,.55)');
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
}
