import { Color, LinearSRGBColorSpace, Vector3 } from 'three';
import type { SkyLook } from '@phuot/shared';

const color = () => ({ value: new Color() });
const vector = () => ({ value: new Vector3(0, 1, 0) });
const number = () => ({ value: 0 });

/**
 * Uniforms of everything painted far away. Colours are display values: these shaders mix them as
 * written, like the gradients of the drawing, and write the result without further encoding.
 */
export function createSkyPaint() {
  return {
    uTop: color(),
    uMid: color(),
    uHorizon: color(),
    /** Colour of distance, and the same colour lifted by lit cloud: where the ground ends. */
    uHaze: color(),
    uMist: color(),
    uCloudLight: color(),
    uCloudShade: color(),
    /** Light on the peaks, in linear light. */
    uLit: color(),
    uShade: color(),
    uLightDir: vector(),
    uSunDir: vector(),
    uMoonDir: vector(),
    uNight: number(),
    /** 0 in clear weather, 1 when rain clouds cover the sky. */
    uCover: number(),
    uTime: number(),
  };
}

export type SkyPaint = ReturnType<typeof createSkyPaint>;

const WARM_WHITE = new Color(1, 0.985, 0.95);
const scratch = new Color();

/** Puts the numbers of a hex colour into a uniform without decoding them. */
export function setDisplay(target: Color, hex: string): Color {
  return target.setStyle(hex, LinearSRGBColorSpace);
}

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function paintSky(paint: SkyPaint, look: SkyLook, cover: number): void {
  const haze = setDisplay(paint.uHaze.value, look.hazeColor);
  setDisplay(paint.uTop.value, look.topColor);
  setDisplay(paint.uMid.value, look.midColor);
  const horizon = setDisplay(paint.uHorizon.value, look.horizonColor);
  // Clouds are nearly white by day and sink into the haze at night.
  const dark = smoothstep(0.5, 1, look.night);
  const light = paint.uCloudLight.value
    .copy(horizon)
    .lerp(WARM_WHITE, (0.62 - 0.5 * dark) * (1 - 0.6 * cover))
    .lerp(haze, 0.35 * Math.max(dark, cover));
  paint.uCloudShade.value.copy(light).lerp(haze, 0.62);
  paint.uMist.value.copy(haze).lerp(light, 0.35);
  scratch.set(look.ambientColor).multiplyScalar(look.ambientIntensity / Math.PI);
  paint.uShade.value.copy(scratch).multiplyScalar(0.92);
  paint.uLit.value
    .set(look.sunColor)
    .multiplyScalar(look.sunIntensity / Math.PI)
    .add(scratch);
  paint.uNight.value = look.night;
  paint.uCover.value = cover;
}

/** Shared GLSL: linear light to display colour. */
export const TO_DISPLAY = /* glsl */ `
vec3 toDisplay( vec3 c ) {
	return mix( c * 12.92, 1.055 * pow( max( c, vec3( 0.0 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
}
`;
