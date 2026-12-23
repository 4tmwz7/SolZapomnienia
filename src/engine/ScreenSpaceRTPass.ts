/**
 * Screen-space ray tracing dla „Soli Zapomnienia: Kronika Zalanych”.
 *
 * Wejście: kolor sceny (liniowy HDR) + `DepthTexture`. Bufora G nie ma: pozycje i normalne
 * odtwarzamy z głębi. Trzy przebiegi:
 *   1. ŚWIATŁO ODBITE + CIENIE KONTAKTOWE w połowie rozdzielczości (¼ pikseli): spirala złotego kąta,
 *      obracana w kafelku 4×4 px. Wynik: rgb = dodane światło, a = przyciemnienie.
 *   2. ROZMYCIE 4×4 px z wagą głębi. Kafelek obrotów i filtr mają ten sam rozmiar, więc ziarno
 *      próbkowania znika w całości, a krawędzie brył zostają ostre.
 *   3. ZŁOŻENIE w pełnej rozdzielczości: światło z (1–2) skalowane w górę z wagą głębi oraz SSR,
 *      czyli odbicia latarni, okien i budynków w mokrym bruku i soli.
 *
 * Oszczędności bez wpływu na obraz: niebo i mgła wychodzą od razu, a promień odbicia leci tylko
 * z pikseli, w których jego wynik byłoby widać (ściany, trawa i suche płaszczyzny go nie potrzebują).
 *
 * Jakość: 1 = średnia (8 kroków SSR, 6 próbek GI), 2 = wysoka (14 kroków SSR, 10 próbek GI).
 */

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const COMMON = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec4 uProj;        // P[0][0], P[1][1], P[2][2], P[3][2]
  uniform vec2 uResolution;  // pełna rozdzielczość bufora sceny
  uniform float uFarCut;     // dalej wszystko jest mgłą
  uniform int uQuality;
  varying vec2 vUv;

  float toLinear(float d) {
    return uProj.w / (d * 2.0 - 1.0 + uProj.z);
  }
  /** Dodatnia odległość od kamery wzdłuż -Z. */
  float depthAt(vec2 uv) {
    return toLinear(textureLod(tDepth, uv, 0.0).x);
  }
  float depthTexel(ivec2 p) {
    return toLinear(texelFetch(tDepth, clamp(p, ivec2(0), ivec2(uResolution) - 1), 0).x);
  }
  vec3 viewPosAt(vec2 uv, float dist) {
    return vec3((uv * 2.0 - 1.0) / uProj.xy * dist, -dist);
  }
`;

const GI_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  ${COMMON}

  void main() {
    ivec2 px = ivec2(gl_FragCoord.xy);
    vec2 texel = 1.0 / uResolution;
    vec2 uv = (vec2(px * 2) + 0.5) * texel;
    float dist = depthTexel(px * 2);
    if (dist > uFarCut) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    vec3 pos = viewPosAt(uv, dist);

    // normalna z bliższego sąsiada po każdej osi: na krawędzi bryły nie miesza dwóch powierzchni
    ivec2 c = px * 2;
    float dR = depthTexel(c + ivec2(1, 0));
    float dL = depthTexel(c - ivec2(1, 0));
    float dU = depthTexel(c + ivec2(0, 1));
    float dD = depthTexel(c - ivec2(0, 1));
    vec3 ex = abs(dR - dist) < abs(dL - dist)
      ? viewPosAt(uv + vec2(texel.x, 0.0), dR) - pos
      : pos - viewPosAt(uv - vec2(texel.x, 0.0), dL);
    vec3 ey = abs(dU - dist) < abs(dD - dist)
      ? viewPosAt(uv + vec2(0.0, texel.y), dU) - pos
      : pos - viewPosAt(uv - vec2(0.0, texel.y), dD);
    vec3 V = normalize(-pos);
    vec3 nrm = cross(ex, ey);
    float nl = length(nrm);
    nrm = nl > 1e-9 ? nrm / nl : V;
    if (dot(nrm, V) < 0.0) nrm = -nrm;

    // 16 różnych obrotów w kafelku 4×4 (przeplot, żeby sąsiedzi się różnili)
    ivec2 lo = px & 1;
    ivec2 hi = (px >> 1) & 1;
    int cell = ((lo.x ^ lo.y) << 3) | (lo.y << 2) | ((hi.x ^ hi.y) << 1) | hi.y;
    float angle = float(cell) * 0.39269908;
    float ring = fract(float(cell) * 0.61803399);

    int count = uQuality >= 2 ? 10 : 6;
    float giRadius = max(0.55, dist * 0.055);
    float reach = giRadius * 1.7;
    float radiusPx = clamp(giRadius * uProj.y * uResolution.y * 0.5 / dist, 2.0, 44.0);
    float occ = 0.0;
    vec3 bounce = vec3(0.0);
    float bounceW = 0.0;

    for (int i = 0; i < 10; i++) {
      if (i >= count) break;
      float theta = float(i) * 2.39996323 + angle; // złoty kąt
      float rr = sqrt((float(i) + 0.15 + 0.7 * ring) / float(count));
      vec2 suv = uv + vec2(cos(theta), sin(theta)) * rr * radiusPx * texel;
      if (suv.x <= 0.0 || suv.x >= 1.0 || suv.y <= 0.0 || suv.y >= 1.0) continue;
      float sd = depthAt(suv);
      if (abs(sd - dist) > reach) continue;
      vec3 delta = viewPosAt(suv, sd) - pos;
      float len = length(delta);
      if (len < 0.02 || len > reach) continue;
      float nd = dot(nrm, delta) / len;
      float falloff = 1.0 - len / reach;
      falloff *= falloff;
      if (nd > 0.05) {
        // przeszkoda nad powierzchnią → cień kontaktowy
        occ += min(nd * 1.4, 1.0) * falloff;
      } else {
        // widoczna powierzchnia → ciepłe odbicie światła (latarnie / okna / sól)
        float w = falloff * (0.35 + 0.65 * clamp(-nd, 0.0, 1.0));
        bounce += min(textureLod(tDiffuse, suv, 0.0).rgb, vec3(6.0)) * w;
        bounceW += w;
      }
    }

    float ao = clamp(1.0 - (occ / float(count)) * 2.1, 0.0, 1.0);
    ao = mix(1.0, ao, 0.85);
    vec3 warm = (bounceW > 1e-4 ? bounce / bounceW : vec3(0.0)) * vec3(1.08, 0.92, 0.72);
    float strength = uQuality >= 2 ? 0.24 : 0.16;
    float contact = mix(0.90, 1.0, ao);
    gl_FragColor = vec4(warm * strength * (1.0 - ao * 0.45) * contact, ao * contact);
  }
`;

const BLUR_FRAGMENT = /* glsl */ `
  uniform sampler2D tGi;
  ${COMMON}

  void main() {
    ivec2 px = ivec2(gl_FragCoord.xy);
    float dist = depthTexel(px * 2);
    if (dist > uFarCut) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    ivec2 last = textureSize(tGi, 0) - 1;
    float soft = 1.0 / (dist * 0.07 + 0.08);
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
      ivec2 q = clamp(px + ivec2(x, y), ivec2(0), last);
      float w = max(0.0, 1.0 - abs(depthTexel(q * 2) - dist) * soft) + 1e-4;
      sum += texelFetch(tGi, q, 0) * w;
      total += w;
    }
    gl_FragColor = sum / total;
  }
`;

const COMPOSE_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tGi;
  ${COMMON}

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  /** Światło z połówkowego bufora: dwuliniowo, ale tylko z próbek leżących na tej samej powierzchni. */
  vec4 upsampleGi(ivec2 px, float dist) {
    ivec2 last = textureSize(tGi, 0) - 1;
    ivec2 base = px / 2;
    vec2 f = vec2(px - base * 2) * 0.5;
    float soft = 1.0 / (dist * 0.05 + 0.06);
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
      float bw = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
      if (bw <= 0.0) continue;
      ivec2 q = min(base + ivec2(i, j), last);
      float w = bw * (max(0.0, 1.0 - abs(depthTexel(q * 2) - dist) * soft) + 1e-3);
      sum += texelFetch(tGi, q, 0) * w;
      total += w;
    }
    return sum / total;
  }

  void main() {
    vec2 uv = vUv;
    ivec2 px = ivec2(gl_FragCoord.xy);
    vec3 sceneColor = texelFetch(tDiffuse, px, 0).rgb;
    float dist = depthTexel(px);
    vec3 pos = viewPosAt(uv, dist);
    // pochodne przed rozgałęzieniem
    vec3 rawNormal = cross(dFdx(pos), dFdy(pos));
    if (dist > uFarCut) {
      gl_FragColor = vec4(sceneColor, 1.0);
      return;
    }

    vec3 V = normalize(-pos);
    float normalLen = length(rawNormal);
    vec3 nrm = normalLen > 1e-9 ? rawNormal / normalLen : V;
    if (dot(nrm, V) < 0.0) nrm = -nrm;

    vec3 color = sceneColor;

    // ── heurystyka materiału (bez bufora G): płaskie i poziome = mokre/gładkie
    float upFacing = smoothstep(0.30, 0.88, nrm.y);
    float fresnel = 0.04 + 0.96 * pow(1.0 - clamp(dot(nrm, V), 0.0, 1.0), 5.0);
    float luma = dot(sceneColor, vec3(0.299, 0.587, 0.114));
    float grassness = smoothstep(0.008, 0.065, sceneColor.g - max(sceneColor.r, sceneColor.b) * 0.92);
    float coolWet = smoothstep(-0.01, 0.055, sceneColor.b - sceneColor.r * 0.78)
                  + smoothstep(0.42, 0.10, luma) * 0.50;
    float strength = fresnel * upFacing * clamp(coolWet, 0.08, 1.0) * (1.0 - grassness * 0.94) * 0.72;

    if (strength > 0.003) {
      float curvature = (abs(depthTexel(px + ivec2(2, 0)) - dist) + abs(depthTexel(px - ivec2(2, 0)) - dist)
        + abs(depthTexel(px + ivec2(0, 2)) - dist) + abs(depthTexel(px - ivec2(0, 2)) - dist)) / max(1.0, dist * 4.0);
      strength = min(strength * (1.0 - smoothstep(0.015, 0.22, curvature)), 0.55);
    }

    // ── SSR: promień tylko tam, gdzie odbicie będzie widoczne ───────────────
    if (strength > 0.003) {
      vec3 R = reflect(-V, nrm);
      int ssrSteps = uQuality >= 2 ? 14 : 8;
      const float maxDist = 60.0;
      float baseStep = max(0.3, dist * 0.045);
      float jitterStep = mix(0.55, 1.35, hash12(gl_FragCoord.xy));
      float thick = baseStep * 2.4 + dist * 0.02;
      vec3 rayOrigin = pos + nrm * (0.05 + dist * 0.0015);
      float prevT = 0.0;
      for (int i = 0; i < 14; i++) {
        if (i >= ssrSteps) break;
        float fi = float(i);
        float t = baseStep * jitterStep * (fi + 1.0) * (1.0 + fi * 0.10);
        if (t > maxDist) break;
        vec3 rayPos = rayOrigin + R * t;
        if (rayPos.z > -0.15) break; // promień wyszedł za kamerę
        vec2 ruv = rayPos.xy * uProj.xy / -rayPos.z * 0.5 + 0.5;
        if (ruv.x <= 0.0 || ruv.x >= 1.0 || ruv.y <= 0.0 || ruv.y >= 1.0) break;
        float diff = -rayPos.z - depthAt(ruv); // > 0 → promień schował się za geometrią
        if (diff > 0.0 && diff < thick) {
          // 2 kroki bisekcji między ostatnim punktem przed geometrią a trafieniem
          float lo = prevT;
          float hi = t;
          for (int j = 0; j < 2; j++) {
            float mid = 0.5 * (lo + hi);
            vec3 midPos = rayOrigin + R * mid;
            vec2 midUv = midPos.xy * uProj.xy / -midPos.z * 0.5 + 0.5;
            float midDiff = -midPos.z - depthAt(midUv);
            if (midDiff > 0.0 && midDiff < thick) {
              hi = mid;
              ruv = midUv;
            } else {
              lo = mid;
            }
          }
          // zanikanie na krawędziach ekranu i na końcu zasięgu (miękkie, bez smug)
          vec2 edge = smoothstep(vec2(0.0), vec2(0.14), ruv) * (1.0 - smoothstep(vec2(0.86), vec2(1.0), ruv));
          float fade = edge.x * edge.y * (1.0 - smoothstep(maxDist * 0.55, maxDist, t));
          color = mix(color, textureLod(tDiffuse, ruv, 0.0).rgb, fade * strength);
          break;
        }
        prevT = t;
      }
    }

    vec4 gi = upsampleGi(px, dist);
    gl_FragColor = vec4(max(color * gi.a + gi.rgb, vec3(0.0)), 1.0);
  }
`;

const halfTarget = (): THREE.WebGLRenderTarget =>
  new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: false,
  });

/** SSR + SSGI + SSAO. `render()` czyta scenę razem z głębią i zapisuje gotowy kolor do `target`. */
export class ScreenSpaceRTPass {
  enabled = false;
  private readonly gi = halfTarget();
  private readonly giSoft = halfTarget();
  private readonly shared = {
    tDepth: { value: null as THREE.Texture | null },
    uProj: { value: new THREE.Vector4(1, 1, -1, -1) },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uFarCut: { value: 680 },
    uQuality: { value: 2 },
  };
  private readonly giMaterial = this.material('SolGi', GI_FRAGMENT, { tDiffuse: { value: null } });
  private readonly blurMaterial = this.material('SolGiBlur', BLUR_FRAGMENT, { tGi: { value: this.gi.texture } });
  private readonly composeMaterial = this.material('SolRtCompose', COMPOSE_FRAGMENT, {
    tDiffuse: { value: null },
    tGi: { value: this.giSoft.texture },
  });
  private readonly quad = new FullScreenQuad();

  private material(name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      name,
      uniforms: { ...uniforms, ...this.shared },
      vertexShader: VERTEX,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: false,
    });
  }

  /** 'off' wyłącza wszystkie trzy przebiegi (zero kosztu GPU). */
  setRayTracingMode(mode: 'off' | 'medium' | 'high'): void {
    this.enabled = mode !== 'off';
    this.shared.uQuality.value = mode === 'high' ? 2 : 1;
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.ceil(width / 2));
    const h = Math.max(1, Math.ceil(height / 2));
    this.gi.setSize(w, h);
    this.giSoft.setSize(w, h);
    this.shared.uResolution.value.set(Math.max(1, width), Math.max(1, height));
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.WebGLRenderTarget, target: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera): void {
    const p = camera.projectionMatrix.elements;
    this.shared.uProj.value.set(p[0], p[5], p[10], p[14]);
    // tło (głębia 1) leży dokładnie na `far`, więc też wpada pod to odcięcie
    this.shared.uFarCut.value = Math.min(camera.far * 0.72, 680);
    this.shared.tDepth.value = scene.depthTexture;
    this.giMaterial.uniforms.tDiffuse.value = scene.texture;
    this.composeMaterial.uniforms.tDiffuse.value = scene.texture;
    this.draw(renderer, this.giMaterial, this.gi);
    this.draw(renderer, this.blurMaterial, this.giSoft);
    this.draw(renderer, this.composeMaterial, target);
  }

  private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget): void {
    renderer.setRenderTarget(target);
    this.quad.material = material;
    this.quad.render(renderer);
  }

  dispose(): void {
    this.gi.dispose();
    this.giSoft.dispose();
    this.giMaterial.dispose();
    this.blurMaterial.dispose();
    this.composeMaterial.dispose();
    this.quad.dispose();
  }
}

export default ScreenSpaceRTPass;
