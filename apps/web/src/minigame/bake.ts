import {
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshLambertMaterial,
  type BufferGeometry,
  type Group,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ToonMaterial } from '../look/toon';

/**
 * Gộp các khối con trực tiếp của mỗi nhóm thành một mesh mang màu theo đỉnh.
 * Một con dê ghép từ hơn hai chục khối: để rời thì cả đàn tốn hàng trăm lượt vẽ mỗi khung hình.
 */
export class Baker {
  private readonly material = new ToonMaterial({ vertexColors: true });
  private readonly geometries: BufferGeometry[] = [];

  bake(group: Group): void {
    const parts = group.children.filter(
      (child): child is Mesh<BufferGeometry, MeshLambertMaterial> =>
        child instanceof Mesh && child.material instanceof MeshLambertMaterial,
    );
    const pieces = parts.map((part) => {
      part.updateMatrix();
      const piece = part.geometry.toNonIndexed().applyMatrix4(part.matrix);
      piece.deleteAttribute('uv');
      const { r, g, b } = new Color(part.material.color);
      const count = piece.getAttribute('position').count;
      const colors = Array.from({ length: count }, () => [r, g, b]).flat();
      piece.setAttribute('color', new Float32BufferAttribute(colors, 3));
      return piece;
    });
    if (!pieces.length) return;
    const merged = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    this.geometries.push(merged);
    group.remove(...parts);
    group.add(new Mesh(merged, this.material));
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    this.material.dispose();
  }
}
