import { Color, MeshLambertMaterial, ShaderChunk } from 'three';
import type { MeshLambertMaterialParameters, WebGLProgramParametersWithUniforms } from 'three';

/** Shared by every toon material: one write per frame reaches the whole world. */
export const toonUniforms = {
  /** 0 by day, 1 at night: lamps and lit windows follow it. */
  uNight: { value: 0 },
  /** Colour far things fade into, as display values because it is mixed after the colour encoding. */
  uHaze: { value: new Color() },
  uHazeStrength: { value: 0 },
  /** Seconds of play, for everything that sways in the wind. */
  uTime: { value: 0 },
};

/** A three.js update that renames an anchor must fail loudly instead of silently losing the look. */
export function patchShader(source: string, anchor: string, next: string): string {
  if (!source.includes(anchor)) throw new Error(`Shader anchor missing: ${anchor}`);
  return source.replace(anchor, () => next);
}

// Two flat tones with one crisp border, like the drawing. Hills and roads take the soft ramp:
// a hard border would trace every triangle of a coarse surface.
// A soft surface may still ask for the crisp border in places, through `toonEdge`.
const RAMP = `
float toonRamp( float facing ) {
	float x = facing * 0.5 + 0.5;
	float crisp = 0.86 * smoothstep( 0.515, 0.56, x ) + 0.14 * smoothstep( 0.72, 0.8, x );
	#ifdef TOON_SOFT
		return mix( 0.7 * smoothstep( 0.45, 0.66, x ) + 0.3 * smoothstep( 0.6, 0.95, x ), crisp, toonEdge );
	#else
		return crisp;
	#endif
}
`;
const LAMBERT_LIGHT = patchShader(
  ShaderChunk.lights_lambert_pars_fragment,
  'saturate( dot( geometryNormal, directLight.direction ) )',
  'toonRamp( dot( geometryNormal, directLight.direction ) )',
);

// The stock soft filter reads the shadow map sixteen times for every lit pixel. Four reads give
// the edge of one texel, seven centimetres on the ground, which suits a drawing better.
const SOFT_FILTER = ShaderChunk.shadowmap_pars_fragment;
const softFrom = SOFT_FILTER.indexOf('shadow = (', SOFT_FILTER.indexOf('SHADOWMAP_TYPE_PCF_SOFT'));
const softTo = SOFT_FILTER.indexOf('* ( 1.0 / 9.0 );', softFrom);
if (softFrom < 0 || softTo < 0) throw new Error('Shader anchor missing: soft shadow filter');
const SHADOW = `${SOFT_FILTER.slice(0, softFrom)}shadow = mix(
				mix( texture2DCompare( shadowMap, uv, shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( dx, 0.0 ), shadowCoord.z ), f.x ),
				mix( texture2DCompare( shadowMap, uv + vec2( 0.0, dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ), f.x ),
				f.y );${SOFT_FILTER.slice(softTo + '* ( 1.0 / 9.0 );'.length)}`;

// Shade keeps its colour instead of turning grey, like the light and dark pairs of the drawing.
// glow > 0: lamps that brighten at night. glow < 0: skin, which stays warm on its shaded side.
// A patch that paints details in the shader adds to it through `toonGlow`.
const SHADE = `{
	float peak = max( max( diffuseColor.r, diffuseColor.g ), max( diffuseColor.b, 0.001 ) );
	outgoingLight -= reflectedLight.indirectDiffuse * ( 1.0 - pow( diffuseColor.rgb / peak, vec3( 0.16 ) ) );
	float glowing = vGlow + toonGlow;
	if ( glowing < 0.0 ) outgoingLight = max( outgoingLight, reflectedLight.indirectDiffuse * ( 1.0 - 0.42 * glowing ) );
	else outgoingLight += diffuseColor.rgb * glowing * mix( 0.12, 0.95, uNight );
}
#include <opaque_fragment>`;

const HAZE = `#ifdef USE_FOG
	gl_FragColor.rgb = mix( gl_FragColor.rgb, uHaze, uHazeStrength * ( 1.0 - exp( - max( vFogDepth - 45.0, 0.0 ) / 520.0 ) ) );
#endif
#include <fog_fragment>`;

export interface ShaderPatch {
  /** Names the patch: two layers with the same key would share one compiled program. */
  readonly key: string;
  apply(shader: WebGLProgramParametersWithUniforms): void;
}

export interface ToonOptions {
  soft?: boolean;
  patch?: ShaderPatch;
}

/** The one lit material of the game. */
export class ToonMaterial extends MeshLambertMaterial {
  /** Read by the renderer for every material, although the type only lists it on some. */
  defines: Record<string, string> | undefined;
  private options: ToonOptions;

  constructor(parameters: MeshLambertMaterialParameters = {}, options: ToonOptions = {}) {
    super(parameters);
    this.options = options;
    if (options.soft) this.defines = { TOON_SOFT: '' };
  }

  override onBeforeCompile(shader: WebGLProgramParametersWithUniforms): void {
    Object.assign(shader.uniforms, toonUniforms);
    shader.vertexShader = patchShader(
      patchShader(
        shader.vertexShader,
        '#include <common>',
        '#include <common>\nattribute float glow;\nvarying float vGlow;',
      ),
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvGlow = glow;',
    );
    let fragment = patchShader(
      shader.fragmentShader,
      '#include <common>',
      '#include <common>\nuniform float uNight;\nuniform vec3 uHaze;\nuniform float uHazeStrength;\nvarying float vGlow;\nfloat toonGlow = 0.0;\n#ifdef TOON_SOFT\nfloat toonEdge = 0.0;\n#endif',
    );
    fragment = patchShader(
      fragment,
      '#include <lights_lambert_pars_fragment>',
      RAMP + LAMBERT_LIGHT,
    );
    fragment = patchShader(fragment, '#include <shadowmap_pars_fragment>', SHADOW);
    fragment = patchShader(fragment, '#include <opaque_fragment>', SHADE);
    shader.fragmentShader = patchShader(fragment, '#include <fog_fragment>', HAZE);
    this.options.patch?.apply(shader);
  }

  override customProgramCacheKey(): string {
    return `toon:${this.options.patch?.key ?? ''}`;
  }

  override copy(source: this): this {
    super.copy(source);
    this.options = source.options;
    this.defines = source.defines && { ...source.defines };
    return this;
  }
}
