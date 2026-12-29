import { BufferAttribute, BufferGeometry, DoubleSide, Sphere, Vector3, Vector4 } from 'three';
import type { SceneSmoke } from '@phuot/shared';
import { seeded } from '../look/seeded';
import { patchShader, ToonMaterial } from '../look/toon';

/**
 * Everything that moves without anybody's hands: banners, kites and smoke. The vertex shader reads
 * the clock of the wind, so it costs no work per frame and stands still while the ride is paused.
 */
export function createSceneMaterial(soft = false): ToonMaterial {
  return new ToonMaterial(
    { vertexColors: true },
    {
      // Wide ground takes the light of the hills around it.
      soft,
      patch: {
        key: 'scene-sway',
        apply(shader) {
          shader.vertexShader = patchShader(
            patchShader(
              shader.vertexShader,
              '#include <common>',
              '#include <common>\nattribute vec2 cloth;\nuniform float uTime;',
            ),
            '#include <begin_vertex>',
            `#include <begin_vertex>
if ( cloth.x > 1.5 ) {
	// A kite pulls its string along; the tail follows a little later and in waves of its own.
	float own = cloth.x - 2.0;
	float t = uTime * 0.55 - cloth.y * 0.7 + own * 1.9;
	float mirror = mod( own, 2.0 ) > 0.5 ? - 1.0 : 1.0;
	transformed += min( cloth.y, 1.3 ) * vec3( mirror * 1.6 * sin( t ), 0.8 * sin( t * 1.7 ), 1.1 * cos( t * 0.8 ) );
	float tail = max( 0.0, cloth.y - 1.0 );
	float wave = uTime * 3.4 - tail * 8.0 + own;
	transformed += tail * vec3( 0.8 * sin( wave ), 0.0, 0.6 * cos( wave * 0.8 ) );
} else if ( cloth.x > 0.5 ) {
	float w = uTime * 2.4 + position.y * 1.7 + ( position.x + position.z ) * 0.9;
	transformed += cloth.y * vec3( sin( w ), 0.25 * sin( w * 1.3 ), 0.8 * cos( w * 0.9 ) );
}`,
          );
        },
      },
    },
  );
}

/**
 * Flowers, ears of rice and stubble, drawn by the hundred. `accent` 1 takes the colour of the
 * instance, everything else keeps its own; what stands higher bends further in the wind.
 */
export function createScenePlantMaterial(): ToonMaterial {
  return new ToonMaterial(
    { vertexColors: true, side: DoubleSide },
    {
      patch: {
        key: 'scene-plant',
        apply(shader) {
          let vertex = patchShader(
            shader.vertexShader,
            '#include <common>',
            '#include <common>\nattribute float accent;\nattribute vec3 iTint;\nuniform float uTime;',
          );
          vertex = patchShader(
            vertex,
            '#include <color_vertex>',
            '#include <color_vertex>\nif ( accent > 0.5 ) vColor = iTint;',
          );
          shader.vertexShader = patchShader(
            vertex,
            '#include <begin_vertex>',
            `#include <begin_vertex>
{
	vec3 root = instanceMatrix[ 3 ].xyz;
	float bend = transformed.y * transformed.y * 0.16;
	transformed.x += bend * sin( uTime * 1.7 + root.x * 0.31 + root.z * 0.23 );
	transformed.z += bend * 0.6 * sin( uTime * 1.3 + root.x * 0.19 );
}`,
          );
          // Leaves are lit like the ground they grow on, seen from either side.
          shader.fragmentShader = patchShader(
            shader.fragmentShader,
            '#include <normal_fragment_begin>',
            '#include <normal_fragment_begin>\nnormal = normalize( vNormal );',
          );
        },
      },
    },
  );
}

const PUFFS = 110;
/** One puff takes this long from the fire to the top: smoke over a valley is never in a hurry. */
const RISE_S = 44;
/** Tall enough to stand out against the sky above the trees and the next bend. */
export const SMOKE_HEIGHT_M = 58;
/** Reach of the outermost puff around the middle of the column, for culling. */
const SMOKE_REACH_M = 46;

/** Round puffs like the clouds of the drawing: two triangles each, always turned to the camera. */
export function createSmokeGeometry(): BufferGeometry {
  const random = seeded(11);
  const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
  const position = new Float32Array(PUFFS * 4 * 3);
  const normal = new Float32Array(PUFFS * 4 * 3);
  const puff = new Float32Array(PUFFS * 4 * 3);
  const index: number[] = [];
  for (let i = 0; i < PUFFS; i++) {
    const [turn, size] = [random() * Math.PI * 2, 0.82 + 0.4 * random()];
    for (let k = 0; k < 4; k++) {
      const at = (i * 4 + k) * 3;
      position.set([corners[k * 2]!, corners[k * 2 + 1]!, 0], at);
      normal.set([0, 0, 1], at);
      puff.set([i / PUFFS, turn, size], at);
    }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('puff', new BufferAttribute(puff, 3));
  geometry.setAttribute('glow', new BufferAttribute(new Float32Array(PUFFS * 4), 1));
  geometry.setIndex(index);
  // The shader spreads the puffs out, which three.js cannot know.
  geometry.boundingSphere = new Sphere(new Vector3(0, SMOKE_HEIGHT_M / 2, 0), SMOKE_REACH_M);
  return geometry;
}

const SMOKE_VERTEX = `#include <begin_vertex>
{
	float t = fract( puff.x + uTime / ${RISE_S.toFixed(1)} );
	float rise = pow( t, 1.5 );
	// Thin beside the fire and thick in the distance, where a thread of smoke would be lost.
	float away = smoothstep( 40.0, 330.0, distance( cameraPosition.xz, modelMatrix[ 3 ].xz ) );
	float radius = uSmoke.y * puff.z * ( 0.09 + ( 2.0 + 3.0 * away ) * pow( t, 1.1 ) );
	radius *= smoothstep( 0.0, 0.03, t ) * ( 1.0 - smoothstep( 0.78, 1.0, t ) );
	vec3 centre = vec3( 0.0, uSmoke.x * rise, 0.0 );
	centre.xz += uSmoke.zw * pow( rise, 1.3 );
	// The whole thread sways slowly, and every puff finds its own way within it.
	centre.x += rise * 2.2 * sin( uTime * 0.16 + rise * 7.0 );
	centre.xz += vec2( cos( puff.y ), sin( puff.y ) ) * radius * 0.55;
	vec3 right = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
	vec3 up = vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] );
	transformed = centre + ( right * position.x + up * position.y ) * radius;
	vPuff = vec3( position.xy, puff.y + uTime * 0.1 );
	// Lit by the fire below, and a little by the moon.
	vGlow = 0.16 + 0.5 * ( 1.0 - smoothstep( 0.0, 0.16, t ) );
}`;
const SMOKE_NORMAL = `#include <normal_fragment_begin>
{
	float turn = atan( vPuff.y, vPuff.x ) + vPuff.z;
	float edge = 0.94 + 0.035 * sin( turn * 3.0 ) + 0.025 * sin( turn * 4.0 + 1.0 );
	float r = length( vPuff.xy ) / edge;
	if ( r > 1.0 ) discard;
	// Flatter than a ball: the puffs melt into one plume with a shaded rim.
	normal = normalize( vec3( vPuff.xy * 0.75, sqrt( 1.0 - r * r ) + 0.35 ) );
}`;

/** leanX and leanZ are the way the column drifts, away from the road. */
export function createSmokeMaterial(
  { paint, size, tallM }: Pick<SceneSmoke, 'paint' | 'size' | 'tallM'>,
  leanX: number,
  leanZ: number,
): ToonMaterial {
  const heightM = tallM ?? SMOKE_HEIGHT_M * Math.sqrt(size);
  const uSmoke = { value: new Vector4(heightM, size, leanX, leanZ) };
  return new ToonMaterial(
    { color: paint },
    {
      patch: {
        key: 'scene-smoke',
        apply(shader) {
          shader.uniforms.uSmoke = uSmoke;
          let vertex = patchShader(
            shader.vertexShader,
            '#include <common>',
            `#include <common>
attribute vec3 puff;
uniform vec4 uSmoke;
uniform float uTime;
varying vec3 vPuff;`,
          );
          vertex = patchShader(vertex, '#include <begin_vertex>', SMOKE_VERTEX);
          // Smoke is bright against the hills behind it; full haze would paint it like them.
          shader.vertexShader = patchShader(
            vertex,
            '#include <fog_vertex>',
            '#include <fog_vertex>\n#ifdef USE_FOG\n\tvFogDepth *= 0.35;\n#endif',
          );
          shader.fragmentShader = patchShader(
            patchShader(
              shader.fragmentShader,
              '#include <common>',
              '#include <common>\nvarying vec3 vPuff;',
            ),
            '#include <normal_fragment_begin>',
            SMOKE_NORMAL,
          );
        },
      },
    },
  );
}
