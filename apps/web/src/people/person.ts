import { characterColorHex, DEFAULT_CHARACTER_LOOK } from '@phuot/shared';
import type { CharacterLook } from '@phuot/shared';
import { Color, Group, Matrix4, Mesh, SkinnedMesh, Sphere } from 'three';
import type { BufferGeometry, Material } from 'three';
import { CLOTH_SHADE } from '../look/paint';
import { place, relativeTo, Sculpt, vec, withFineness } from '../look/shapes';
import { sharedGeometry } from '../look/shared-geometry';
import type { SharedGeometry } from '../look/shared-geometry';
import { patchShader, ToonMaterial } from '../look/toon';
import type { ShaderPatch } from '../look/toon';
import {
  addBackpack,
  addBasket,
  addButtons,
  addCloth,
  addScarf,
  addShirt,
  addShoes,
  addSkin,
  addStraps,
  addTrousers,
  addZip,
  CANE_DARK,
  SAFFRON_BAG,
} from './body';
import type { BagPaint, Cloth } from './body';
import { addBrows, addBun, addEars, addFace, addGlasses, addHair, addHeadwear } from './head';
import type { Headwear } from './head';
import { createHeadgear } from './headgear';
import type { Headgear } from './headgear';
import { HEAD_CENTER, HEIGHT, SIDES, Skeleton } from './skeleton';

/** What somebody met on the way wears; the player and friends dress by their chosen look. */
export interface Outfit {
  female: boolean;
  coat: Cloth;
  trousers: string;
  headwear?: { kind: Headwear; paint?: string } | undefined;
  older?: boolean | undefined;
  glasses?: boolean | undefined;
  /** Hair of a bare head. */
  hairId?: CharacterLook['hairId'] | undefined;
  basket?: 'corn' | 'flowers' | undefined;
}

export interface PersonOptions {
  /** 1 up close; friends use less. */
  fineness?: number;
  bag?: string;
}

// Loose ends stream back while riding and hang down at rest. The slope of every wave also turns
// the normals, otherwise the two-tone shade would lie still on moving cloth.
const WIND_NORMAL = `#include <beginnormal_vertex>
vec3 clothShift = vec3( 0.0 );
if ( cloth.x > 0.5 ) {
	float u = max( cloth.y, 0.0 );
	float t = uTime;
	vec2 slope;
	if ( cloth.x < 1.5 ) {
		vec2 wave = vec2( u * 5.2 - t * 7.0, u * 3.6 - t * 5.0 + 1.0 );
		clothShift.xy = uWind * u * vec2( 0.075, 0.06 ) * sin( wave );
		slope = uWind * ( vec2( 0.075, 0.06 ) * sin( wave ) + u * vec2( 0.39, 0.216 ) * cos( wave ) ) / 0.8;
		float rest = 1.0 - uWind;
		clothShift -= rest * vec3( 0.24 * smoothstep( 0.0, 0.34, u ) + 0.13 * u, 0.55 * u * u, 0.52 * u );
	} else {
		vec2 wave = vec2( u * 5.0 - t * 6.4, u * 4.0 - t * 6.4 + 1.0 );
		clothShift.xy = u * vec2( -0.077, 0.022 ) * sin( wave );
		slope = ( vec2( -0.077, 0.022 ) * sin( wave ) + u * vec2( -0.385, 0.088 ) * cos( wave ) ) / 0.62;
		clothShift.y -= ( 1.0 - uWind ) * 0.05 * u;
	}
	objectNormal.z -= dot( objectNormal.xy, slope );
	objectNormal = normalize( objectNormal );
}`;

class ClothWind implements ShaderPatch {
  readonly key = 'cloth';
  readonly strength = { value: 0.2 };

  apply(shader: Parameters<ShaderPatch['apply']>[0]): void {
    shader.uniforms.uWind = this.strength;
    shader.vertexShader = patchShader(
      patchShader(
        patchShader(
          shader.vertexShader,
          '#include <common>',
          'attribute vec2 cloth;\nuniform float uWind;\nuniform float uTime;\n#include <common>',
        ),
        '#include <beginnormal_vertex>',
        WIND_NORMAL,
      ),
      '#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed += clothShift;',
    );
  }
}

const REACH = new Sphere(vec(0, 1.3, 0.1), 2.1);
const darker = (hex: string, share: number) =>
  `#${new Color(hex).multiplyScalar(share).getHexString()}`;
const bagPaint = (main?: string): BagPaint =>
  main === undefined
    ? SAFFRON_BAG
    : {
        main,
        lid: `#${new Color(main).lerp(new Color('#ffffff'), 0.22).getHexString()}`,
        dark: darker(main, 0.62),
      };

function buildBody(
  female: boolean,
  coat: Cloth,
  trousers: string,
  extras: (figure: Sculpt) => void,
): BufferGeometry[] {
  const [top, legs, figure] = [new Sculpt(), new Sculpt(), new Sculpt()];
  addShirt(top, coat, female);
  addTrousers(legs, trousers);
  addFace(figure, female, (geometry) => place(geometry, { at: HEAD_CENTER }));
  addSkin(figure);
  addShoes(figure);
  extras(figure);
  return [
    relativeTo(top.build(true), coat[0]),
    relativeTo(legs.build(true), trousers),
    figure.build(true),
  ];
}

function buildHead({ headwear, hairId, female, older = false, glasses }: Outfit) {
  if (!headwear && !hairId) return undefined;
  const sculpt = new Sculpt();
  if (headwear?.kind !== 'headscarf') addEars(sculpt);
  if (headwear) addHeadwear(sculpt, headwear.kind, headwear.paint, { older, female });
  if (hairId) {
    // Under a hat the hair lies as flat as under an open helmet.
    const pressed = headwear !== undefined && headwear.kind !== 'beret';
    const look = { ...DEFAULT_CHARACTER_LOOK, hairId, helmetId: 'half' } as const;
    addHair(sculpt, look, pressed);
    if (hairId === 'twin-buns') for (const side of SIDES) addBun(sculpt, side, pressed, false);
    addBrows(sculpt, female);
  }
  if (glasses) addGlasses(sculpt);
  return sculpt.build();
}

/** Somebody seen up close: one skeleton with a coat, trousers, everything else, and the head. */
export class Person {
  readonly group = new Group();
  readonly skeleton = new Skeleton();
  /** Middle of the skull. */
  readonly head = new Group();
  /** Follows the chest; its origin is the ground below a standing person. */
  readonly chest = new Group();
  readonly wrist = new Group();
  headgear?: Headgear;
  private readonly wind = new ClothWind();
  private readonly fineness: number;
  private readonly bag: BagPaint;
  private meshes: Mesh<BufferGeometry, Material>[] = [];
  private shapes?: SharedGeometry | undefined;

  constructor({ fineness = 1, bag }: PersonOptions = {}) {
    this.fineness = fineness;
    this.bag = bagPaint(bag);
    this.group.add(this.skeleton.root);
    this.head.position.set(0, HEAD_CENTER.y - HEIGHT.neck, HEAD_CENTER.z);
    this.skeleton.bone('head').add(this.head);
    this.chest.position.set(0, -HEIGHT.chest, 0);
    this.skeleton.bone('chest').add(this.chest);
    this.skeleton.bone('handR').add(this.wrist);
    this.skeleton.stand();
  }

  /** Throws for hair that does not belong to the chosen body, before anything is replaced. */
  wear(look: CharacterLook): void {
    const headgear = withFineness(this.fineness, () => createHeadgear(look));
    const female = look.gender === 'female';
    const coat: Cloth = [characterColorHex(look.shirtColor), CLOTH_SHADE[look.shirtColor]];
    const trousers = characterColorHex(look.pantsColor);
    const { bag } = this;
    this.putOn(['traveller', female, coat, trousers, bag], coat, trousers, () =>
      buildBody(female, coat, trousers, (figure) => {
        addZip(figure);
        addScarf(figure);
        addCloth(figure, 'scarf');
        addStraps(figure, bag.dark, false);
        addBackpack(figure, bag);
        addCloth(figure, 'flag');
      }),
    );
    this.headgear = headgear;
    this.head.add(headgear.group);
  }

  dress(outfit: Outfit): void {
    const { female, coat, trousers, basket } = outfit;
    this.putOn(['villager', outfit], coat, trousers, () => {
      const body = buildBody(female, coat, trousers, (figure) => {
        addButtons(figure, coat[1]);
        if (!basket) return;
        addStraps(figure, CANE_DARK, true);
        addBasket(figure, basket);
      });
      const head = buildHead(outfit);
      return head ? [...body, head] : body;
    });
    const head = this.shapes?.parts[3];
    if (!head) return;
    const mesh = new Mesh(head, new ToonMaterial({ vertexColors: true }));
    mesh.castShadow = mesh.receiveShadow = true;
    this.meshes.push(mesh);
    this.head.add(mesh);
  }

  /** Coat, trousers and the rest come first in the built parts. */
  private putOn(
    description: readonly unknown[],
    coat: Cloth,
    trousers: string,
    build: () => BufferGeometry[],
  ): void {
    // Taken before the old ones are let go, so that putting on the same clothes builds nothing.
    const shapes = sharedGeometry(['person', this.fineness, ...description], () =>
      withFineness(this.fineness, build),
    );
    this.undress();
    this.shapes = shapes;
    const [top, legs, figure] = shapes.parts;
    this.skin(top!, new ToonMaterial({ color: coat[0], vertexColors: true }));
    this.skin(legs!, new ToonMaterial({ color: trousers, vertexColors: true }));
    this.skin(figure!, new ToonMaterial({ vertexColors: true }, { patch: this.wind }));
  }

  private skin(geometry: BufferGeometry, material: ToonMaterial): void {
    const mesh = new SkinnedMesh(geometry, material);
    // Bones live beside the meshes, so both share the group's space.
    mesh.bind(this.skeleton.rig, new Matrix4());
    mesh.boundingSphere = REACH;
    mesh.castShadow = mesh.receiveShadow = true;
    this.meshes.push(mesh);
    this.group.add(mesh);
  }

  /** The helmet is for riding, open hair for walking about. */
  setMounted(mounted: boolean): void {
    this.headgear?.setMounted(mounted);
  }
  smile(happy: boolean): void {
    this.skeleton.show('smile', happy);
    this.skeleton.show('eyes', !happy);
    this.skeleton.show('calm', !happy);
  }
  /** Blinking and the wind; `windy` 0 calm, 1 at riding speed. */
  animate(timeS: number, windy: number): void {
    this.wind.strength.value = 0.2 + 0.8 * windy;
    const eyes = this.skeleton.bone('eyes');
    if (eyes.scale.x > 0.5) eyes.scale.y = timeS % 3.7 < 0.14 ? 0.12 : 1;
  }
  /** Bounds of a pose are only worked out when somebody asks for them. */
  forgetBounds(): void {
    this.group.updateWorldMatrix(true, false);
    this.group.updateMatrixWorld(true);
    // three.js clears the box with null as well, although its types leave that out.
    for (const mesh of this.meshes)
      if (mesh instanceof SkinnedMesh) Object.assign(mesh, { boundingBox: null });
  }

  private undress(): void {
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.material.dispose();
    }
    this.meshes = [];
    this.shapes?.release();
    this.shapes = undefined;
    this.headgear?.dispose();
    this.headgear?.group.removeFromParent();
    this.headgear = undefined;
  }
  dispose(): void {
    this.undress();
    this.skeleton.dispose();
    this.group.removeFromParent();
  }
}
