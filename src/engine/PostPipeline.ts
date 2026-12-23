/**
 * Potok obrazu: scena → RT (SSR/SSGI/SSAO) → bloom → mapowanie tonów → FSR + klisza → canvas.
 *
 * Zastępuje EffectComposer, który trzyma jeden rodzaj bufora dla wszystkich etapów: skoro scena
 * potrzebuje MSAA 4× i głębi, każdy pełnoekranowy efekt też rysował do bufora 4× i czekał na jego
 * scalenie. Tutaj za wygładzanie płacimy raz, przy scenie. Poza tym:
 *   • scena jest w R11F_G11F_B10F (HDR bez nieużywanej alfy): połowa ruchu w pamięci względem RGBA16F,
 *   • bloom dodaje się w przebiegu mapowania tonów, a klisza w przebiegu FSR (dwa przebiegi mniej),
 *   • głębia jest scalana tylko wtedy, gdy czyta ją RT.
 */

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FsrUpscalePass } from './FsrUpscalePass';
import { extendOutputPassToHdr } from './HdrOutput';
import { ScreenSpaceRTPass } from './ScreenSpaceRTPass';

/** Kolor HDR bez alfy, 32 bity na piksel. */
const hdrTarget = (depthBuffer = false): THREE.WebGLRenderTarget =>
  new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    format: THREE.RGBFormat,
    internalFormat: 'R11F_G11F_B10F',
    depthBuffer,
  });

const quadMaterial = (name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, number> = {}): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    name,
    defines,
    uniforms,
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  });

const MIPS = 5;

/**
 * Bloom o wyglądzie UnrealBloomPass (te same progi, jądra i wagi poziomów), ale bez buforów głębi
 * i z filtrem sprzętowym: jedno pobranie między dwoma tekselami zastępuje dwa osobne.
 */
class Bloom {
  readonly strength = 0.32;
  private readonly radius = 0.45;
  private readonly threshold = 0.78;
  private readonly bright = hdrTarget();
  private readonly mips = Array.from({ length: MIPS }, () => ({ h: hdrTarget(), v: hdrTarget() }));
  private readonly quad = new FullScreenQuad();
  private readonly cut = quadMaterial(
    'SolBloomCut',
    /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uThreshold;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // jeden piksel NaN/Inf rozlałby się przez rozmycie na czarny kwadrat
      float e = dot(c, c);
      if (!(e >= 0.0 && e < 1e8)) c = vec3(0.0);
      // pojedynczy oślepiający odblask (słońce na szybie auta) nie może rozlać się w kwadrat
      c *= min(1.0, 7.0 / max(max(c.r, c.g), max(c.b, 1e-3)));
      gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.01, dot(c, vec3(0.2126, 0.7152, 0.0722))), 1.0);
    }`,
    { tDiffuse: { value: null }, uThreshold: { value: this.threshold } },
  );
  private readonly blurs = this.mips.map((_, i) => {
    const r = 3 + i * 2;
    const g = (k: number): number => Math.exp((-0.5 * k * k) / (r * r));
    // pary (1,2), (3,4)…: jedno pobranie w środku ciężkości obu teksli
    const taps: THREE.Vector2[] = [];
    let total = g(0);
    for (let k = 1; k < r; k += 2) {
      const w = g(k) + g(k + 1);
      taps.push(new THREE.Vector2(k + g(k + 1) / w, w));
      total += 2 * w;
    }
    for (const t of taps) t.y /= total;
    return quadMaterial(
      `SolBloomBlur${i}`,
      /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uStep;
      uniform vec2 uTaps[TAPS];
      uniform float uCenter;
      varying vec2 vUv;
      void main() {
        vec3 sum = texture2D(tDiffuse, vUv).rgb * uCenter;
        for (int i = 0; i < TAPS; i++) {
          vec2 o = uStep * uTaps[i].x;
          sum += (texture2D(tDiffuse, vUv + o).rgb + texture2D(tDiffuse, vUv - o).rgb) * uTaps[i].y;
        }
        gl_FragColor = vec4(sum, 1.0);
      }`,
      { tDiffuse: { value: null }, uStep: { value: new THREE.Vector2() }, uTaps: { value: taps }, uCenter: { value: g(0) / total } },
      { TAPS: taps.length },
    );
  });
  private readonly mix = quadMaterial(
    'SolBloomMix',
    /* glsl */ `
    uniform sampler2D t0;
    uniform sampler2D t1;
    uniform sampler2D t2;
    uniform sampler2D t3;
    uniform sampler2D t4;
    uniform float uW[5];
    varying vec2 vUv;
    void main() {
      gl_FragColor = vec4(texture2D(t0, vUv).rgb * uW[0] + texture2D(t1, vUv).rgb * uW[1] + texture2D(t2, vUv).rgb * uW[2]
        + texture2D(t3, vUv).rgb * uW[3] + texture2D(t4, vUv).rgb * uW[4], 1.0);
    }`,
    {
      ...Object.fromEntries(this.mips.map((m, i) => [`t${i}`, { value: m.v.texture }])),
      uW: { value: [1, 0.8, 0.6, 0.4, 0.2].map((f) => this.strength * THREE.MathUtils.lerp(f, 1.2 - f, this.radius)) },
    },
  );

  /** Gotowy bloom w połowie rozdzielczości. */
  get texture(): THREE.Texture {
    return this.mips[0].h.texture;
  }

  setSize(width: number, height: number): void {
    let w = Math.max(1, Math.round(width / 2));
    let h = Math.max(1, Math.round(height / 2));
    this.bright.setSize(w, h);
    for (const m of this.mips) {
      m.h.setSize(w, h);
      m.v.setSize(w, h);
      w = Math.max(1, Math.round(w / 2));
      h = Math.max(1, Math.round(h / 2));
    }
  }

  render(renderer: THREE.WebGLRenderer, input: THREE.Texture): void {
    this.cut.uniforms.tDiffuse.value = input;
    this.draw(renderer, this.cut, this.bright);
    let source = this.bright;
    this.mips.forEach((m, i) => {
      const { uniforms } = this.blurs[i];
      uniforms.tDiffuse.value = source.texture;
      uniforms.uStep.value.set(1 / m.h.width, 0);
      this.draw(renderer, this.blurs[i], m.h);
      uniforms.tDiffuse.value = m.h.texture;
      uniforms.uStep.value.set(0, 1 / m.h.height);
      this.draw(renderer, this.blurs[i], m.v);
      source = m.v;
    });
    this.draw(renderer, this.mix, this.mips[0].h);
  }

  private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget): void {
    renderer.setRenderTarget(target);
    this.quad.material = material;
    this.quad.render(renderer);
  }

  dispose(): void {
    this.bright.dispose();
    for (const m of this.mips) {
      m.h.dispose();
      m.v.dispose();
    }
    for (const m of [this.cut, this.mix, ...this.blurs]) m.dispose();
    this.quad.dispose();
  }
}

export interface PipelineSize {
  /** Rozdzielczość, w której powstaje scena. */
  innerW: number;
  innerH: number;
  /** Rozdzielczość ekranu. */
  outW: number;
  outH: number;
  /** Czy na końcu działa FSR (także 1:1 jako wygładzanie). */
  upscale: boolean;
  /** Próbki MSAA sceny. */
  samples: number;
}

export class PostPipeline {
  /** Efekty „1987” i bloom; bez nich zostaje scena, mapowanie tonów i MSAA. */
  effects = true;
  bloomEnabled = true;
  readonly rt = new ScreenSpaceRTPass();
  readonly fsr = new FsrUpscalePass();
  /** Zapas jasności ponad biel (1 = SDR). */
  readonly hdrHeadroom: THREE.IUniform<number>;
  private readonly bloom = new Bloom();
  private readonly tone = new OutputPass();
  private readonly toneBloom: THREE.IUniform<THREE.Texture | null> = { value: null };
  private readonly toneBloomOn: THREE.IUniform<number> = { value: 0 };
  private readonly scene = hdrTarget(true);
  private readonly lit = hdrTarget();
  private readonly display = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private upscale = false;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const depth = new THREE.DepthTexture(1, 1);
    depth.type = THREE.UnsignedIntType;
    this.scene.depthTexture = depth;
    this.scene.samples = 4;

    const { material } = this.tone;
    const uniforms = this.tone.uniforms as Record<string, THREE.IUniform>;
    this.hdrHeadroom = extendOutputPassToHdr(material, uniforms);
    uniforms.tBloom = this.toneBloom;
    uniforms.uBloomOn = this.toneBloomOn;
    material.depthTest = false;
    material.depthWrite = false;
    material.blending = THREE.NoBlending;
    const read = 'gl_FragColor = texture2D( tDiffuse, vUv );';
    if (!material.fragmentShader.includes(read)) throw new Error('nieznana wersja OutputShader');
    material.fragmentShader = material.fragmentShader
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\nuniform sampler2D tBloom;\nuniform float uBloomOn;')
      .replace(read, `${read}\n\t\t\tif ( uBloomOn > 0.5 ) gl_FragColor.rgb += texture2D( tBloom, vUv ).rgb;`);
  }

  setSize(size: PipelineSize): void {
    const { innerW, innerH, outW, outH } = size;
    this.upscale = size.upscale;
    if (this.scene.samples !== size.samples) {
      this.scene.samples = size.samples;
      this.scene.dispose();
    }
    this.scene.setSize(innerW, innerH);
    this.lit.setSize(innerW, innerH);
    this.display.setSize(innerW, innerH);
    this.rt.setSize(innerW, innerH);
    this.bloom.setSize(innerW, innerH);
    this.fsr.setSizes(size.upscale, innerW, innerH, outW, outH);
  }

  /** Kompiluje shadery sceny pod właściwy bufor (dla ekranu three.js robi inne warianty). */
  compile(scene: THREE.Scene, camera: THREE.PerspectiveCamera): Promise<unknown> {
    const before = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.scene);
    try {
      return this.renderer.compileAsync(scene, camera);
    } finally {
      this.renderer.setRenderTarget(before);
    }
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number): void {
    const { renderer } = this;
    const rt = this.effects && this.rt.enabled;
    const bloom = this.effects && this.bloomEnabled;
    this.scene.resolveDepthBuffer = rt;
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);

    let image = this.scene;
    if (rt) {
      this.rt.render(renderer, this.scene, this.lit, camera);
      image = this.lit;
    }
    if (bloom) this.bloom.render(renderer, image.texture);
    this.toneBloom.value = this.bloom.texture;
    this.toneBloomOn.value = bloom ? 1 : 0;

    const last = !this.effects && !this.upscale;
    this.tone.renderToScreen = last;
    this.tone.render(renderer, this.display, image, 0, false);
    if (!last) this.fsr.render(renderer, this.display.texture, time);
  }

  dispose(): void {
    this.scene.dispose();
    this.lit.dispose();
    this.display.dispose();
    this.rt.dispose();
    this.bloom.dispose();
    this.tone.dispose();
    this.fsr.dispose();
  }
}
