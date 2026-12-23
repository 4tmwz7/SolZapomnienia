/**
 * Poprawki chunków three.js (r174), które nie zmieniają obrazu, a skracają pracę GPU:
 *   1. światło, które do piksela nie dochodzi (poza zasięgiem, za powierzchnią, w pełnym cieniu),
 *      nie liczy pełnego BRDF; w scenie jest kilka lamp, a zwykle sięga jedna,
 *   2. cień słońca nie jest próbkowany na powierzchniach odwróconych od słońca,
 *   3. miękki cień (PCF Soft) najpierw sprawdza 6 z 16 teksli; pełny filtr działa tylko na krawędziach cienia.
 *
 * Trzeba wywołać przed pierwszym renderem, bo chunki są wklejane przy kompilacji materiału.
 */

import * as THREE from 'three';

let patched = false;

function swap(chunk: string, from: string, to: string): string {
  if (!chunk.includes(from)) {
    console.warn('ShaderPatches: nieznana wersja chunku three.js, pomijam optymalizację:', from.slice(0, 48));
    return chunk;
  }
  return chunk.split(from).join(to);
}

const PCF_SOFT = /* glsl */ `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )

			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			vec2 uv = shadowCoord.xy;
			vec2 f = fract( uv * shadowMapSize + 0.5 );
			uv -= f * texelSize;
			#define SOL_TAP( i, j ) texture2DCompare( shadowMap, uv + vec2( float( i ), float( j ) ) * texelSize, shadowCoord.z )

			float s00 = SOL_TAP( 0, 0 );
			float s11 = SOL_TAP( 1, 1 );
			float sA = SOL_TAP( -1, -1 );
			float sB = SOL_TAP( 2, -1 );
			float sC = SOL_TAP( -1, 2 );
			float sD = SOL_TAP( 2, 2 );
			float probe = s00 + s11 + sA + sB + sC + sD;
			if ( probe < 0.5 ) shadow = 0.0;
			else if ( probe < 5.5 ) {
				shadow = (
					s00 + s11 + SOL_TAP( 1, 0 ) + SOL_TAP( 0, 1 ) +
					mix( SOL_TAP( -1, 0 ), SOL_TAP( 2, 0 ), f.x ) +
					mix( SOL_TAP( -1, 1 ), SOL_TAP( 2, 1 ), f.x ) +
					mix( SOL_TAP( 0, -1 ), SOL_TAP( 0, 2 ), f.y ) +
					mix( SOL_TAP( 1, -1 ), SOL_TAP( 1, 2 ), f.y ) +
					mix( mix( sA, sB, f.x ), mix( sC, sD, f.x ), f.y )
				) * ( 1.0 / 9.0 );
			}

		`;

export function patchThreeShaders(): void {
  if (patched) return;
  patched = true;
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;

  // lakier (clearcoat) ma własną normalną, więc tam zostaje sam test zasięgu
  let lights = swap(
    chunks.lights_fragment_begin,
    'RE_Direct( directLight, geometryPosition',
    'if ( SOL_REACHES( directLight ) ) RE_Direct( directLight, geometryPosition',
  );
  lights = swap(
    lights,
    '( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap',
    '( receiveShadow && SOL_REACHES( directLight ) ) ? getShadow( directionalShadowMap',
  );
  chunks.lights_fragment_begin =
    /* glsl */ `
#ifndef SOL_REACHES
	#ifdef USE_CLEARCOAT
		#define SOL_REACHES( l ) ( l.visible )
	#else
		#define SOL_REACHES( l ) ( l.visible && dot( geometryNormal, l.direction ) > 0.0 && l.color.r + l.color.g + l.color.b > 0.0 )
	#endif
#endif
` + lights;

  const pars = chunks.shadowmap_pars_fragment;
  const from = pars.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )');
  const to = pars.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )');
  if (from > 0 && to > from) chunks.shadowmap_pars_fragment = pars.slice(0, from) + PCF_SOFT + pars.slice(to);
  else console.warn('ShaderPatches: nieznana wersja filtra cieni, pomijam optymalizację.');
}

/** Element listy renderowania (`WebGLRenderList`), którego typy three nie eksportują. */
interface RenderItem {
  id: number;
  groupOrder: number;
  renderOrder: number;
  material: THREE.Material;
  z: number;
}

const depthBand = (z: number): number => (z < 22 ? 0 : z < 75 ? 1 : 2);

/**
 * Kolejność brył nieprzezroczystych. three sortuje je po materiale, przez co droga ściana w tle bywa
 * cieniowana, a chwilę później zakryta. Tu najpierw idą trzy pasy odległości, a materiał dopiero w pasie.
 */
export function sortOpaque(a: unknown, b: unknown): number {
  const p = a as RenderItem;
  const q = b as RenderItem;
  return (
    p.groupOrder - q.groupOrder ||
    p.renderOrder - q.renderOrder ||
    depthBand(p.z) - depthBand(q.z) ||
    p.material.id - q.material.id ||
    p.z - q.z ||
    p.id - q.id
  );
}
