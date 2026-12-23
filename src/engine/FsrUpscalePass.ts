/**
 * FSR 1.0 (EASU + RCAS) i efekty kliszy dla „Soli Zapomnienia: Kronika Zalanych”, w jednym przebiegu.
 *
 *   1. EASU — Edge-Adaptive Spatial Upsampling: tensor struktury koloru wykrywa krawędź i jej styczną
 *      (dachówki, druty, szprosy okien), jądro Lanczos-2 rozciąga się wzdłuż krawędzi, a wynik jest
 *      ograniczony do zakresu 4 najbliższych teksli (zero ringingu/halo). Gładkie okolice wychodzą
 *      po 4 pobraniach zamiast 16.
 *   2. RCAS — adaptacyjne wyostrzanie 5-tapowym krzyżem w rozdzielczości wyjściowej.
 *   3. Klisza 1987 — barwienie, winieta i ziarno NA KOŃCU: ziarno dodane przed FSR byłoby wyostrzane
 *      jak detal i wykluczałoby skrót dla gładkich okolic.
 */

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** Domyślna siła wyostrzania RCAS (zakres 0..1). */
export const FSR_DEFAULT_SHARPNESS = 0.78;

const DEFAULT_INPUT_WIDTH = 1920;
const DEFAULT_INPUT_HEIGHT = 1080;
const DEFAULT_OUTPUT_WIDTH = 2880;
const DEFAULT_OUTPUT_HEIGHT = 1800;

export const FsrUpscaleShader = {
  name: 'FsrUpscaleShader',

  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    /** Rozmiar bufora wejściowego (low-res) w pikselach. */
    uInputSize: { value: new THREE.Vector2(DEFAULT_INPUT_WIDTH, DEFAULT_INPUT_HEIGHT) },
    /** 1 / uInputSize. */
    uInputTexel: {
      value: new THREE.Vector2(1 / DEFAULT_INPUT_WIDTH, 1 / DEFAULT_INPUT_HEIGHT),
    },
    /** 1 / rozmiar bufora wyjściowego (ustawiany w render()). */
    uOutputTexel: {
      value: new THREE.Vector2(1 / DEFAULT_OUTPUT_WIDTH, 1 / DEFAULT_OUTPUT_HEIGHT),
    },
    /** Siła RCAS: 0 = brak wyostrzania, 1 = maksimum. */
    uSharpness: { value: FSR_DEFAULT_SHARPNESS },
    /** 0 = obraz ma już rozdzielczość ekranu, sam przepis pikseli. */
    uUpscale: { value: 1 },
    /** Efekty kliszy: włącznik, zegar, siła ziarna i winiety. */
    uFilm: { value: 1 },
    uTime: { value: 0 },
    uGrain: { value: 0.045 },
    uVignette: { value: 0.3 },
  },

  vertexShader: /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uInputSize;
    uniform vec2 uInputTexel;
    uniform vec2 uOutputTexel;
    uniform float uSharpness;
    uniform float uUpscale;
    uniform float uFilm;
    uniform float uTime;
    uniform float uGrain;
    uniform float uVignette;
    varying vec2 vUv;

    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

    // Lanczos-2 (sinc(x)*sinc(x/2)) evaluated at 0.75 and 1.5:
    //   L(0.75) = +0.235347, L(1.5) = -0.063672.
    // Stałe jądra po obu osiach (styczna / normalna); suma = 1 + 4*W1 + 4*W2.
    const float EASU_W1 = 0.235347;
    const float EASU_W2 = -0.063672;
    const float EASU_INV_W = 1.0 / (1.0 + 4.0 * EASU_W1 + 4.0 * EASU_W2);

    // ---------------------------------------------------------------------
    // RCAS — adaptacyjne wyostrzanie 5-tapowym krzyżem.
    //   c  : środek (wynik EASU)
    //   n,s,e,w : sąsiedzi w rozdzielczości wyjściowej (bilinear z tDiffuse)
    // ---------------------------------------------------------------------
    vec3 fsrRcas(vec3 c, vec3 n, vec3 s, vec3 e, vec3 w, float sharpness) {
      // Wysokoprzepustowy krzyż (izo- i kierunkowy).
      vec3 hp = c - 0.25 * (n + s + e + w);
      vec3 dH = c - 0.5 * (e + w);
      vec3 dV = c - 0.5 * (n + s);

      float lc = dot(c, LUMA);
      float ln = dot(n, LUMA);
      float ls = dot(s, LUMA);
      float le = dot(e, LUMA);
      float lw = dot(w, LUMA);

      float nMin = min(min(ln, ls), min(le, lw));
      float nMax = max(max(ln, ls), max(le, lw));
      float range = nMax - nMin;

      // Kontrast względny: 0 = płaska tekstura, ~1 = ostra krawędź.
      float relRange = range / (max(nMax, lc) + 0.06);

      // Miękkie detale (tynk, bruk): softness → 1 (pełny boost).
      // Ostre granice (dachówki, krawędzie okien): softness → 0 (tłumienie).
      float softness = 1.0 - smoothstep(0.05, 0.40, relRange);

      // Pozycja środka w zakresie sąsiadów: 1 = w połowie (miękka faktura),
      // 0 = na skraju (schodek) → dodatkowo tłumi wyostrzanie na krawędziach.
      float midPos = 1.0 - min(
        abs(lc - 0.5 * (nMin + nMax)) / (range + 0.02) * 2.0,
        1.0
      );

      // Kierunkowość: mocniej wyostrzaj oś, na której jest więcej detalu.
      float hAmp = abs(le + lw - 2.0 * lc);
      float vAmp = abs(ln + ls - 2.0 * lc);
      vec3 dDir = (hAmp * dH + vAmp * dV) / (hAmp + vAmp + 1e-5);
      vec3 detail = mix(hp, dDir, 0.35);

      float adapt = mix(0.35, 1.0, softness) * mix(0.45, 1.0, midPos);
      vec3 sharpened = c + detail * (sharpness * adapt);

      // Twardy limit anty-ringing: wynik nie wychodzi poza lokalny zakres 5 próbek.
      vec3 mn = min(c, min(min(n, s), min(e, w)));
      vec3 mx = max(c, max(max(n, s), max(e, w)));
      return clamp(sharpened, mn, mx);
    }

    vec3 fsrUpscale(vec2 uv) {
      vec2 texel = uInputTexel;

      // Pozycja piksela wyjściowego w przestrzeni pikseli wejściowych.
      vec2 p = uv * uInputSize;
      vec2 i0 = floor(p - 0.5);
      ivec2 base = ivec2(i0);
      ivec2 last = ivec2(uInputSize) - 1;
      vec2 t = clamp(p - (i0 + 0.5), 0.0, 1.0);  // położenie w komórce [0,1)

      // ---- EASU: 4 najbliższe teksle (dokładne pobrania) -----------------
      vec3 c00 = texelFetch(tDiffuse, clamp(base, ivec2(0), last), 0).rgb;
      vec3 c10 = texelFetch(tDiffuse, clamp(base + ivec2(1, 0), ivec2(0), last), 0).rgb;
      vec3 c01 = texelFetch(tDiffuse, clamp(base + ivec2(0, 1), ivec2(0), last), 0).rgb;
      vec3 c11 = texelFetch(tDiffuse, clamp(base + ivec2(1, 1), ivec2(0), last), 0).rgb;

      // Rekonstrukcja bilinearna z tych samych 4 próbek (bez dodatkowego pobrania).
      vec3 bil = mix(mix(c00, c10, t.x), mix(c01, c11, t.x), t.y);

      // Zakres 4 najbliższych teksli: twardy limit anty-ringing (zero halo).
      vec3 mn = min(min(c00, c10), min(c01, c11));
      vec3 mx = max(max(c00, c10), max(c01, c11));

      // Gładka okolica (niebo, mgła, woda w oddali): wynik i tak nie wyjdzie poza zakres mniejszy
      // niż 1,5 poziomu ekranu, więc filtr kierunkowy i wyostrzanie nie mają tu czego zmienić.
      vec3 span = mx - mn;
      if (max(span.r, max(span.g, span.b)) < 0.006) return bil;

      // Gradient koloru (na piksel wejściowy), ważony bilinearnie.
      vec3 gx = mix(c10 - c00, c11 - c01, t.y);
      vec3 gy = mix(c01 - c00, c11 - c10, t.x);

      // Tensor struktury: kierunek dominującej krawędzi + spójność.
      float a = dot(gx, gx);
      float b = dot(gy, gy);
      float c = dot(gx, gy);
      float tr = a + b;
      float disc = sqrt(max(0.25 * (a - b) * (a - b) + c * c, 0.0));
      float lambda1 = 0.5 * tr + disc;
      float coherence = disc / (0.5 * tr + 1e-6);
      // anizo: 0 = płaska okolica (jądro izotropowe), 1 = wyraźna krawędź.
      float aniso = coherence * (lambda1 / (lambda1 + 0.02));

      // Kierunek gradientu = połowa kąta tensora; ze wzorów na pół kąta, bez atan/sin/cos.
      float cos2 = disc > 1e-6 ? 0.5 * (a - b) / disc : 1.0;
      vec2 dirN = vec2(sqrt(max(0.5 + 0.5 * cos2, 0.0)), (c < 0.0 ? -1.0 : 1.0) * sqrt(max(0.5 - 0.5 * cos2, 0.0)));
      vec2 dirT = vec2(-dirN.y, dirN.x);

      // Anizotropia jądra: dłuższe ramię wzdłuż krawędzi (rekonstrukcja linii),
      // krótsze w poprzek (brak rozmywania i przenikania krawędzi).
      float sT = 1.0 + 0.45 * aniso;
      float sN = 1.0 - 0.45 * aniso;

      vec2 oT1 = dirT * (0.75 * sT) * texel;
      vec2 oT2 = dirT * (1.50 * sT) * texel;
      vec2 oN1 = dirN * (0.75 * sN) * texel;
      vec2 oN2 = dirN * (1.50 * sN) * texel;

      // ---- EASU: 8 kierunkowych próbek Lanczos-2 -------------------------
      #define SRC(q) textureLod(tDiffuse, q, 0.0).rgb
      vec3 acc = bil;
      acc += EASU_W1 * (SRC(uv + oT1) + SRC(uv - oT1) + SRC(uv + oN1) + SRC(uv - oN1));
      acc += EASU_W2 * (SRC(uv + oT2) + SRC(uv - oT2) + SRC(uv + oN2) + SRC(uv - oN2));
      acc *= EASU_INV_W;
      vec3 easu = clamp(acc, mn, mx);

      // ---- RCAS: 5-tapowy krzyż w rozdzielczości wyjściowej --------------
      vec2 outStep = uOutputTexel;
      vec3 cN = SRC(uv - vec2(0.0, outStep.y));
      vec3 cS = SRC(uv + vec2(0.0, outStep.y));
      vec3 cE = SRC(uv + vec2(outStep.x, 0.0));
      vec3 cW = SRC(uv - vec2(outStep.x, 0.0));

      return fsrRcas(easu, cN, cS, cE, cW, clamp(uSharpness, 0.0, 1.0));
    }

    /** Klisza 1987: chłodne cienie, ciepłe światła, winieta i ziarno (już w rozdzielczości ekranu). */
    vec3 film(vec3 col) {
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, 0.95);
      col += mix(vec3(-0.008, 0.003, 0.016), vec3(0.018, 0.006, -0.016), smoothstep(0.12, 0.75, l));
      col *= 1.0 - uVignette * smoothstep(0.34, 0.82, distance(vUv, vec2(0.5)));
      if (uGrain > 0.0) {
        // ziarno ma stałą wielkość obrazu wejściowego, więc wygląda tak samo przy każdej skali
        vec2 p = floor(vUv * uInputSize) + floor(fract(uTime * 0.37) * 64.0) * vec2(13.1, 27.7);
        float g = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        col += g * uGrain * (1.0 - l * 0.6);
      }
      return col;
    }

    void main() {
      vec3 col = uUpscale > 0.5 ? fsrUpscale(vUv) : textureLod(tDiffuse, vUv, 0.0).rgb;
      if (uFilm > 0.5) col = film(col);
      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

/** Ostatni przebieg: skalowanie FSR do rozdzielczości ekranu i efekty kliszy, prosto na canvas. */
export class FsrUpscalePass {
  readonly material = new THREE.ShaderMaterial({
    name: FsrUpscaleShader.name,
    uniforms: THREE.UniformsUtils.clone(FsrUpscaleShader.uniforms),
    vertexShader: FsrUpscaleShader.vertexShader,
    fragmentShader: FsrUpscaleShader.fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  });
  private readonly quad = new FullScreenQuad(this.material);

  /** `enabled` = false: wejście ma już rozdzielczość wyjścia. */
  setSizes(enabled: boolean, inW: number, inH: number, outW: number, outH: number): void {
    const u = this.material.uniforms;
    u.uUpscale.value = enabled ? 1 : 0;
    u.uInputSize.value.set(inW, inH);
    u.uInputTexel.value.set(1 / inW, 1 / inH);
    u.uOutputTexel.value.set(1 / outW, 1 / outH);
  }

  /** Siła wyostrzania RCAS, zakres 0..1. */
  setSharpness(sharpness: number): void {
    this.material.uniforms.uSharpness.value = Number.isFinite(sharpness) ? THREE.MathUtils.clamp(sharpness, 0, 1) : FSR_DEFAULT_SHARPNESS;
  }

  setFilm(enabled: boolean, grain: number, vignette: number): void {
    const u = this.material.uniforms;
    u.uFilm.value = enabled ? 1 : 0;
    u.uGrain.value = grain;
    u.uVignette.value = vignette;
  }

  render(renderer: THREE.WebGLRenderer, input: THREE.Texture, time: number): void {
    this.material.uniforms.tDiffuse.value = input;
    this.material.uniforms.uTime.value = time;
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }

  dispose(): void {
    this.material.dispose();
    this.quad.dispose();
  }
}

export default FsrUpscalePass;
