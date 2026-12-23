/**
 * Wyjście HDR dla canvasu WebGL („Sól Zapomnienia”).
 *
 * Piksele są w rozszerzonym sRGB: 1.0 = biel SDR, wartości wyższe = jaśniej niż biel.
 *   • `native` — przeglądarka sama wystawia WebGL w HDR (`drawingBufferToneMapping`),
 *   • `webgpu` — klatka WebGL (RGBA16F) trafia bez kopii przez CPU (VideoFrame → texture_external)
 *     na nakładkę WebGPU z `toneMapping: extended`. Koszt CPU ok. 0,4 ms w 2880×1800
 *     (copyExternalImageToTexture robi to samo w ok. 18 ms, bo wraca przez pamięć procesora).
 *
 * Nakładka i canvas mają ten sam, powiększony rozmiar (szerokość do wielokrotności 64 px, 192 wiersze
 * zapasu): na Linuksie z Mesą bufory RGBA16F GL i Vulkana różnią się układem kafli. Przy równych
 * wymiarach i odczycie 1:1 obie różnice się znoszą, a końcówka bufora z kaflami bez pary leży poza ekranem.
 */

import * as THREE from 'three';

export type HdrMode = 'off' | 'auto' | 'on';
export type HdrBackend = 'none' | 'native' | 'webgpu';

const PAD_ROWS = 192;
const ALIGN = 64;
/** Biel SDR w nitach (domyślna wartość większości systemów w trybie HDR). */
const SDR_WHITE_NITS = 203;

const WGSL = /* wgsl */ `
@group(0) @binding(0) var frame: texture_external;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i % 2u) * 4.0 - 1.0, f32(i / 2u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return vec4f(textureLoad(frame, vec2i(p.xy)).rgb, 1.0);
}`;

// WebGPU i nowe pola WebGL nie mają typów w lib.dom tej wersji TypeScriptu
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Untyped = any;

const alignUp = (v: number): number => Math.ceil(v / ALIGN) * ALIGN;

export class HdrOutput {
  backend: HdrBackend = 'none';
  private mode: HdrMode = 'off';
  private starting = false;
  private failed = false;
  private disposed = false;
  private overlay: HTMLCanvasElement | null = null;
  /** Bufor WebGL był już przełączany na float, więc po powrocie do SDR trzeba go jawnie przywrócić. */
  private floatBuffer = false;
  private device: Untyped = null;
  private context: Untyped = null;
  private pipeline: Untyped = null;
  private readonly gl: Untyped;
  private readonly screenHdr = typeof matchMedia === 'function' ? matchMedia('(dynamic-range: high)') : null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    /** Wywoływane po zmianie wyjścia: silnik ma ponownie ustawić rozmiary i mapowanie tonów. */
    private readonly onChange: () => void,
  ) {
    this.gl = renderer.getContext();
    this.screenHdr?.addEventListener('change', this.refresh);
  }

  /** Czy przeglądarka zgłasza ekran HDR. */
  get displayIsHdr(): boolean {
    return this.screenHdr?.matches ?? false;
  }

  get supported(): boolean {
    const nav = navigator as Untyped;
    return !this.failed && typeof this.gl.drawingBufferStorage === 'function' && ('drawingBufferToneMapping' in this.gl || (!!nav.gpu && 'VideoFrame' in window));
  }

  setMode(mode: HdrMode): void {
    if (mode === 'on' && this.mode !== 'on') this.failed = false;
    this.mode = mode;
    this.refresh();
  }

  /** Ile razy jaśniej od bieli SDR świeci szczyt obrazu (1 = SDR). */
  headroom(peakNits: number): number {
    return this.backend === 'none' ? 1 : Math.max(1, peakNits / SDR_WHITE_NITS);
  }

  private readonly refresh = (): void => {
    if (this.disposed) return;
    const want = this.supported && (this.mode === 'on' || (this.mode === 'auto' && this.displayIsHdr));
    if (!want) {
      if (this.backend !== 'none') this.stop();
      return;
    }
    if (this.backend !== 'none' || this.starting) return;
    if ('drawingBufferToneMapping' in this.gl) {
      this.backend = 'native';
      this.onChange();
      return;
    }
    this.starting = true;
    void this.startWebGpu().finally(() => {
      this.starting = false;
    });
  };

  private async startWebGpu(): Promise<void> {
    try {
      const gpu = (navigator as Untyped).gpu;
      const adapter = await gpu.requestAdapter();
      if (!adapter) throw new Error('brak adaptera WebGPU');
      const device = await adapter.requestDevice();
      if (this.disposed || this.mode === 'off') {
        device.destroy();
        return;
      }
      device.lost.then((info: Untyped) => {
        if (this.device === device) this.fail(info?.message ?? 'utracone urządzenie WebGPU');
      });
      device.onuncapturederror = (e: Untyped) => this.fail(e.error?.message ?? 'błąd WebGPU');
      const overlay = document.createElement('canvas');
      overlay.setAttribute('aria-hidden', 'true');
      const context = overlay.getContext('webgpu') as Untyped;
      if (!context) throw new Error('brak kontekstu WebGPU');
      context.configure({ device, format: 'rgba16float', colorSpace: 'srgb', alphaMode: 'opaque', toneMapping: { mode: 'extended' } });
      const module = device.createShaderModule({ code: WGSL });
      this.pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      });
      this.device = device;
      this.context = context;
      this.overlay = overlay;
      this.renderer.domElement.after(overlay);
      this.backend = 'webgpu';
      this.onChange();
    } catch (err) {
      this.fail(err instanceof Error ? err.message : String(err));
    }
  }

  private fail(reason: string): void {
    console.warn('HDR: powrót do SDR —', reason);
    this.failed = true;
    this.stop();
  }

  private stop(): void {
    const device = this.device;
    const was = this.backend;
    this.backend = 'none';
    this.device = null;
    this.context = null;
    this.pipeline = null;
    this.overlay?.remove();
    this.overlay = null;
    device?.destroy();
    if (was !== 'none' && !this.disposed) this.onChange();
  }

  /** Ustawia rozmiar canvasu (i nakładki) dla obrazu `w`×`h` px CSS. Zastępuje `renderer.setSize`. */
  resize(w: number, h: number, dpr: number): void {
    const canvas = this.renderer.domElement;
    const pixelW = Math.floor(w * dpr);
    const pixelH = Math.floor(h * dpr);
    if (this.backend !== 'webgpu') {
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      const native = this.backend === 'native';
      if (native || this.floatBuffer) {
        this.gl.drawingBufferStorage(native ? this.gl.RGBA16F : this.gl.RGBA8, pixelW, pixelH);
        if ('drawingBufferToneMapping' in this.gl) this.gl.drawingBufferToneMapping({ mode: native ? 'extended' : 'standard' });
        this.floatBuffer = native;
      }
      return;
    }
    const bufW = alignUp(pixelW);
    const bufH = alignUp(pixelH + PAD_ROWS);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(bufW / dpr, bufH / dpr, false);
    // setSize liczy w px CSS i zaokrągla w dół, więc rozmiar bufora ustawiamy jeszcze raz wprost
    canvas.width = bufW;
    canvas.height = bufH;
    this.gl.drawingBufferStorage(this.gl.RGBA16F, bufW, bufH);
    this.floatBuffer = true;
    if (canvas.parentElement) canvas.parentElement.style.overflow = 'hidden';
    // obraz w lewym górnym rogu; GL liczy wiersze od dołu
    this.renderer.setViewport(0, (bufH - pixelH) / dpr, pixelW / dpr, pixelH / dpr);
    for (const c of [canvas, this.overlay!]) {
      c.style.width = `${bufW / dpr}px`;
      c.style.height = `${bufH / dpr}px`;
    }
    this.overlay!.width = bufW;
    this.overlay!.height = bufH;
    this.overlay!.style.cssText += ';position:absolute;left:0;top:0;pointer-events:none;display:block';
  }

  /** Przekazuje gotową klatkę WebGL na nakładkę. Wołać w tym samym zadaniu co render. */
  present(): void {
    if (this.backend !== 'webgpu' || !this.device) return;
    let frame: VideoFrame | null = null;
    try {
      frame = new VideoFrame(this.renderer.domElement, { timestamp: Math.round(performance.now() * 1000) });
      const device = this.device;
      const bind = device.createBindGroup({
        layout: this.pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: device.importExternalTexture({ source: frame }) }],
      });
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: this.context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
      });
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, bind);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    } catch (err) {
      this.fail(err instanceof Error ? err.message : String(err));
    } finally {
      frame?.close();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.screenHdr?.removeEventListener('change', this.refresh);
    this.stop();
  }
}

/** Dokłada do OutputPass (ACES + sRGB) podbicie świateł ponad biel; przy `uHdrHeadroom` = 1 obraz jest identyczny z SDR. */
export function extendOutputPassToHdr(material: THREE.ShaderMaterial, uniforms: Record<string, THREE.IUniform>): THREE.IUniform<number> {
  const headroom: THREE.IUniform<number> = { value: 1 };
  uniforms.uHdrHeadroom = headroom;
  material.uniforms = uniforms;
  const call = 'gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );';
  if (!material.fragmentShader.includes(call)) {
    console.warn('HDR: nieznana wersja OutputShader, światła zostają w SDR.');
    return headroom;
  }
  material.fragmentShader = material.fragmentShader
    .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\nuniform float uHdrHeadroom;')
    .replace(
      call,
      /* glsl */ `
      vec3 lit = max( gl_FragColor.rgb * toneMappingExposure, vec3( 0.0 ) );
      gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );
      if ( uHdrHeadroom > 1.0 ) {
        // półcienie zostają jak w SDR; tylko źródła światła i odblaski idą ponad biel
        float peak = max( lit.r, max( lit.g, lit.b ) );
        float k = smoothstep( 0.9, 7.0, peak );
        vec3 hue = lit / max( peak, 1e-4 );
        vec3 sdr = gl_FragColor.rgb;
        sdr = mix( sdr, hue * max( sdr.r, max( sdr.g, sdr.b ) ), 0.4 * k );
        gl_FragColor.rgb = sdr * ( 1.0 + ( uHdrHeadroom - 1.0 ) * k );
      }`,
    );
  material.needsUpdate = true;
  return headroom;
}
