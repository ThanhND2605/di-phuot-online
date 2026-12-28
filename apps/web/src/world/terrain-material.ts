import { Color } from 'three';
import { ROAD_PROXIMITY_REACH_M } from '@phuot/shared';
import type { SeasonParams } from '@phuot/shared';
import { patchShader, ToonMaterial } from '../look/toon';

const GRASS = '#a9b46e';
const DEEP_GRASS = new Color('#5f9450');
const DARK_GRASS = new Color('#3c6e50');

/**
 * Hills in the colours of the title drawing: grass in broad patches of three greens, and bare
 * limestone where the slope is too steep, cut into flat facets that turn indigo with distance.
 * Everything comes from the surface itself, so there is no texture to download.
 */
export function createTerrainMaterial() {
  const uniforms = {
    uGrassDeep: { value: new Color() },
    uGrassDark: { value: new Color() },
    uEarth: { value: new Color('#b5a377') },
    uEarthDark: { value: new Color('#a08f63') },
    uRockNear: { value: new Color('#a49fb0') },
    uRockFar: { value: new Color('#5a66ab') },
  };
  const material = new ToonMaterial(
    { color: GRASS },
    {
      soft: true,
      patch: {
        key: 'terrain',
        apply(shader) {
          Object.assign(shader.uniforms, uniforms);
          let vertex = patchShader(
            shader.vertexShader,
            '#include <common>',
            '#include <common>\nattribute float nearRoad;\nvarying float vUpness, vNearRoad, vDark;\nvarying vec3 vGround;',
          );
          vertex = patchShader(
            vertex,
            '#include <beginnormal_vertex>',
            '#include <beginnormal_vertex>\nvUpness = objectNormal.y;',
          );
          shader.vertexShader = patchShader(
            vertex,
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvNearRoad = nearRoad;\nvGround = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\nvDark = clamp( 0.1 + 0.55 * sin( vGround.x * 0.021 + 0.4 ) * cos( vGround.z * 0.017 + 1.1 ), 0.0, 0.55 );',
          );
          let fragment = patchShader(
            shader.fragmentShader,
            '#include <common>',
            '#include <common>\nvarying float vUpness, vNearRoad, vDark;\nvarying vec3 vGround;\nuniform vec3 uEarth, uEarthDark, uGrassDeep, uGrassDark, uRockNear, uRockFar;\nfloat rocky = 0.0;\nfloat far = 0.0;',
          );
          fragment = patchShader(
            fragment,
            '#include <color_fragment>',
            /* glsl */ `#include <color_fragment>
	// This runs for most of the screen, so each detail is only worked out where it can show.
	float patchy = sin( vGround.x * 0.13 + 1.3 ) * cos( vGround.z * 0.11 - 0.7 ) + 0.5 * sin( vGround.x * 0.29 - vGround.z * 0.23 );
	float viewM = length( vViewPosition );
	diffuseColor.rgb = mix( diffuseColor.rgb, uGrassDeep, clamp( 0.42 + 0.4 * patchy, 0.0, 1.0 ) * 0.8 );
	diffuseColor.rgb = mix( diffuseColor.rgb, uGrassDark, vDark );
	// Trodden earth beside the road, ragged where the grass takes over.
	float roadM = ( 1.0 - vNearRoad ) * ${ROAD_PROXIMITY_REACH_M.toFixed(1)};
	float trodden = 0.0;
	if ( roadM < 6.5 ) {
		float ragged = 0.35 * patchy + 0.22 * sin( vGround.x * 1.9 + vGround.z * 0.7 ) * sin( vGround.z * 2.3 - vGround.x * 0.6 );
		trodden = 1.0 - smoothstep( 5.35, 5.6, roadM + ragged );
		diffuseColor.rgb = mix( diffuseColor.rgb, mix( uEarth, uEarthDark, 0.5 + 0.5 * sin( vGround.x * 0.53 ) * sin( vGround.z * 0.61 ) ), trodden );
	}
	// A painted edge between grass and stone, ragged and only as soft as one pixel needs.
	float steep = 0.70 - vUpness;
	float seam = fwidth( steep );
	if ( steep > - 0.15 - seam ) {
		far = smoothstep( 350.0, 1000.0, viewM );
		seam = max( seam, mix( 0.012, 0.06, far ) );
		steep += 0.035 * patchy + 0.02 * sin( vGround.x * 0.9 ) * sin( vGround.z * 0.8 );
		rocky = smoothstep( -seam, seam, steep ) * ( 1.0 - trodden );
		vec3 rock = mix( uRockNear, uRockFar, smoothstep( 60.0, 620.0, viewM ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, rock * ( 1.0 + 0.05 * patchy ), rocky );
	}
	toonEdge = rocky;`,
          );
          shader.fragmentShader = patchShader(
            fragment,
            '#include <normal_fragment_begin>',
            /* glsl */ `#include <normal_fragment_begin>
	if ( rocky > 0.0 ) {
		// The survey only has a point every 16 m, too smooth for limestone: fold the face into
		// upright ribs, each with a lit and a shaded side, like the peaks of the drawing.
		// A sliver of a pixel at the edge of a tile has no size to take a direction from.
		vec3 facet = cross( dFdx( vViewPosition ), dFdy( vViewPosition ) );
		facet = dot( facet, facet ) > 0.0 ? normalize( facet ) : normal;
		vec3 outward = inverseTransformDirection( facet, viewMatrix );
		bool alongZ = abs( outward.x ) > abs( outward.z );
		float run = alongZ ? vGround.z : vGround.x;
		run += 5.0 * sin( vGround.y * 0.055 + run * 0.03 ) + 3.0 * sin( run * 0.11 );
		bool lit = fract( run / 23.0 ) < 0.56;
		float rib = lit ? 0.55 : -0.7;
		// Facing the sun both sides are bright; the stone itself then keeps them apart.
		if ( ! lit ) diffuseColor.rgb *= 1.0 - 0.09 * rocky;
		outward += ( alongZ ? vec3( 0.0, 0.0, rib ) : vec3( rib, 0.0, 0.0 ) ) * ( 1.0 - 0.75 * far );
		normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( outward, 0.0 ) ).xyz ), rocky ) );
	}`,
          );
        },
      },
    },
  );
  const setGround = (color: string) => {
    material.color.set(color);
    uniforms.uGrassDeep.value.copy(material.color).lerp(DEEP_GRASS, 0.6);
    uniforms.uGrassDark.value.copy(material.color).lerp(DARK_GRASS, 0.72);
  };
  setGround(GRASS);
  return { material, setSeason: ({ palette }: SeasonParams) => setGround(palette.ground) };
}
