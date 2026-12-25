import {
  BoxGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ActorResources, createProp } from '../../cutscene/actor-models';
import { ToonMaterial } from '../../look/toon';

export const buildingPalette = {
  cream: '#fff0cf',
  mint: '#90c6b0',
  coral: '#df927b',
  blue: '#99c8db',
  stone: '#a59f91',
  dark: '#526366',
  earth: '#cfac73',
  wood: '#906b55',
  tile: '#777b7c',
  lantern: '#d95c50',
};
export const buildingProportions = { wallM: 2.2, roofM: 0.42, floorM: 0.18 };

/** Bake colour into vertices so all opaque parts share a Lambert draw call. */
export function bakeBuilding(group: Group): BufferGeometry {
  group.updateMatrixWorld(true);
  const pieces: BufferGeometry[] = [];
  group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const material = Array.isArray(object.material) ? object.material[0] : object.material;
    const color =
      material && 'color' in material && material.color instanceof Color
        ? material.color
        : new Color('white');
    const add = (matrix: Matrix4) => {
      const geometry = object.geometry.clone().applyMatrix4(matrix).toNonIndexed();
      geometry.deleteAttribute('uv');
      const colors = new Float32Array(geometry.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      pieces.push(geometry);
    };
    if (object instanceof InstancedMesh) {
      for (let i = 0; i < object.count; i++) {
        const matrix = new Matrix4();
        object.getMatrixAt(i, matrix);
        add(matrix.premultiply(object.matrixWorld));
      }
    } else add(object.matrixWorld);
  });
  const merged = mergeGeometries(pieces)!;
  pieces.forEach((piece) => piece.dispose());
  return merged;
}

export class BuildingStyle {
  readonly resources = new ActorResources();
  readonly props: ReturnType<typeof createProp>[] = [];
  box(
    group: Group,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    return this.resources.part(group, this.resources.box, color, x, y, z, w, h, d);
  }
  prop(group: Group, look: string, x: number, y: number, z: number, rotation = 0) {
    const prop = createProp(this.resources, look);
    prop.pose('idle', 2);
    prop.group.position.set(x, y, z);
    prop.group.rotation.y = rotation;
    group.add(prop.group);
    this.props.push(prop);
    return prop.group;
  }
  dispose() {
    this.props.forEach((prop) => prop.dispose?.());
    this.resources.dispose();
  }
}
export const buildingMaterial = () => new ToonMaterial({ vertexColors: true });
export const foundationGeometry = () => new BoxGeometry(1, 1, 1);
