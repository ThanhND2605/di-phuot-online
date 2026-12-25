import { MeshLambertMaterial, ShaderLib } from 'three';
import type { WebGLProgramParametersWithUniforms } from 'three';
import { describe, expect, it } from 'vitest';
import { patchShader, ToonMaterial, toonUniforms } from './toon';

/** The renderer hands the untouched library shader to the material; only these fields matter here. */
function compile(material: ToonMaterial) {
  const shader = {
    uniforms: {},
    vertexShader: ShaderLib.lambert.vertexShader,
    fragmentShader: ShaderLib.lambert.fragmentShader,
  } as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader);
  return shader;
}

describe('ToonMaterial', () => {
  it('is still a Lambert material for the code that inspects models', () => {
    const material = new ToonMaterial({ color: '#d8447a', vertexColors: true });
    expect(material).toBeInstanceOf(MeshLambertMaterial);
    expect(material.type).toBe('MeshLambertMaterial');
    expect(material.color.getHexString()).toBe('d8447a');
    expect(material.vertexColors).toBe(true);
  });

  it('replaces the smooth light by two tones and shares one set of uniforms', () => {
    const shader = compile(new ToonMaterial());
    expect(shader.fragmentShader).toContain(
      'toonRamp( dot( geometryNormal, directLight.direction ) )',
    );
    expect(shader.fragmentShader).not.toContain('#include <lights_lambert_pars_fragment>');
    expect(shader.fragmentShader).toContain('#include <opaque_fragment>');
    expect(shader.fragmentShader).toContain('#include <fog_fragment>');
    expect(shader.uniforms.uNight).toBe(toonUniforms.uNight);
    expect(shader.uniforms.uHaze).toBe(toonUniforms.uHaze);
  });

  it('gives every patch its own program', () => {
    const patch = (key: string) => ({ key, apply: () => undefined });
    const keys = [
      new ToonMaterial(),
      new ToonMaterial({}, { patch: patch('a') }),
      new ToonMaterial({}, { patch: patch('b') }),
    ].map((material) => material.customProgramCacheKey());
    expect(new Set(keys).size).toBe(3);
    expect(new ToonMaterial({ color: 'red' }).customProgramCacheKey()).toBe(keys[0]);
  });

  it('runs its patch after its own changes', () => {
    const shader = compile(
      new ToonMaterial(
        {},
        {
          patch: {
            key: 'mark',
            apply(target) {
              expect(target.fragmentShader).toContain('toonRamp');
              target.vertexShader = patchShader(
                target.vertexShader,
                '#include <begin_vertex>',
                '// mark',
              );
            },
          },
        },
      ),
    );
    expect(shader.vertexShader).toContain('// mark');
  });

  it('keeps softness and patch when it is cloned', () => {
    const source = new ToonMaterial(
      { color: '#3fb6a2' },
      { soft: true, patch: { key: 'copy', apply: () => undefined } },
    );
    const clone = source.clone();
    expect(clone).toBeInstanceOf(ToonMaterial);
    expect(clone.customProgramCacheKey()).toBe(source.customProgramCacheKey());
    expect(clone.defines).toEqual(source.defines);
    expect(clone.defines).not.toBe(source.defines);
    expect(clone.color.equals(source.color)).toBe(true);
    expect(new ToonMaterial().defines).toBeUndefined();
  });

  it('refuses to lose the look when a shader anchor disappears', () => {
    expect(() => patchShader('void main() {}', '#include <common>', '')).toThrow(
      '#include <common>',
    );
    // Shader text may contain $ signs, which a plain string replacement would expand.
    expect(patchShader('a X b', 'X', '$& $1')).toBe('a $& $1 b');
  });
});
