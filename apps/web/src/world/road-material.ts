import { CENTRE_DASH_PERIOD_M } from '@phuot/shared';
import { Color } from 'three';
import { patchShader, ToonMaterial } from '../look/toon';

/**
 * Asphalt, a yellow centre line, white edge lines, a concrete edge and an earth bank, all painted
 * from the metres that every road vertex carries. No texture means no blur right under the wheels.
 */
export function createRoadMaterial(): ToonMaterial {
  return new ToonMaterial(
    { color: '#6d6c80' },
    {
      soft: true,
      patch: {
        key: 'road',
        apply(shader) {
          Object.assign(shader.uniforms, {
            uAsphaltLight: { value: new Color('#7b7a8f') },
            uAsphaltDark: { value: new Color('#5f5e72') },
            uConcrete: { value: new Color('#c3c0cc') },
            uEarth: { value: new Color('#a8895f') },
            uLineWhite: { value: new Color('#fff6e3') },
            uLineYellow: { value: new Color('#ffc53d') },
          });
          shader.vertexShader = patchShader(
            patchShader(
              shader.vertexShader,
              '#include <common>',
              '#include <common>\nattribute vec4 marks;\nvarying vec4 vMarks;',
            ),
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvMarks = marks;',
          );
          shader.fragmentShader = patchShader(
            patchShader(
              shader.fragmentShader,
              '#include <common>',
              /* glsl */ `#include <common>
varying vec4 vMarks;
uniform vec3 uAsphaltLight, uAsphaltDark, uConcrete, uEarth, uLineWhite, uLineYellow;
// How much of this pixel a stripe covers: thin far lines fade instead of flickering.
float stripe( float fromMiddle, float halfWidth, float pixel ) {
	return clamp( ( halfWidth - fromMiddle ) / pixel + 0.5, 0.0, 1.0 ) * min( 1.0, 2.0 * halfWidth / pixel );
}`,
            ),
            '#include <color_fragment>',
            /* glsl */ `#include <color_fragment>
	float across = abs( vMarks.y );
	float pixelX = max( fwidth( vMarks.y ), 0.0001 );
	float pixelZ = max( fwidth( vMarks.x ), 0.0001 );
	float worn = ( across - 1.75 ) / 0.55;
	diffuseColor.rgb = mix( diffuseColor.rgb, uAsphaltLight, 0.75 * exp( - worn * worn ) * vMarks.w );
	float repair = fract( sin( floor( vMarks.x / 9.0 ) * 91.7 ) * 4375.85 );
	diffuseColor.rgb = mix( diffuseColor.rgb, uAsphaltDark, 0.5 * step( 0.8, repair ) * vMarks.w );
	float edgeLine = stripe( abs( across - 3.2 ), 0.07, pixelX );
	float inDash = abs( mod( vMarks.x, ${CENTRE_DASH_PERIOD_M.toFixed(1)} ) - ${(CENTRE_DASH_PERIOD_M / 2).toFixed(1)} );
	float dash = mix( stripe( inDash, 1.0, pixelZ ), 0.33, smoothstep( 1.5, 4.0, pixelZ ) );
	float centreLine = stripe( across, 0.085, pixelX ) * max( dash, step( 0.5, vMarks.z ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, uLineWhite, edgeLine * vMarks.w * 0.94 );
	diffuseColor.rgb = mix( diffuseColor.rgb, uLineYellow, centreLine * vMarks.w * 0.96 );
	toonGlow = 0.12 * max( edgeLine, centreLine ) * vMarks.w;
	float seam = 1.0 - 0.16 * stripe( abs( across - 3.53 ), 0.03, pixelX );
	diffuseColor.rgb = mix( diffuseColor.rgb, uConcrete * seam, clamp( ( across - 3.5 ) / pixelX + 0.5, 0.0, 1.0 ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, uEarth, clamp( ( across - 3.86 ) / pixelX + 0.5, 0.0, 1.0 ) );`,
          );
        },
      },
    },
  );
}
