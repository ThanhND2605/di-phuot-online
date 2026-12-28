import { tileCoordAt, tileKey, type River } from '@phuot/shared';
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshLambertMaterial } from 'three';
import type { TerrainStreamer } from './streamers';
import { waterPieces, WATER_PIECE_SEGMENTS } from './water-pieces';
import { ToonMaterial } from '../look/toon';

type Piece = { mesh: Mesh<BufferGeometry, MeshLambertMaterial>; tile: string };

export class WaterLayer {
  readonly group = new Group();
  private readonly material = new ToonMaterial({ color: '#19a38c' });
  private readonly pieces: Piece[] = [];
  private visibleCount = 0;

  constructor(rivers: readonly River[]) {
    for (const river of rivers) {
      const pieces = waterPieces(river.points, river.widthM);
      for (let i = 0; i < pieces.length; i++) {
        const data = pieces[i]!;
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
        geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
        geometry.setAttribute('uv', new BufferAttribute(data.uvs, 2));
        geometry.setIndex(new BufferAttribute(data.indices, 1));
        geometry.computeBoundingSphere();
        const mesh = new Mesh(geometry, this.material);
        mesh.position.set(data.anchor.x, data.anchor.y, data.anchor.z);
        mesh.visible = false;
        const start = i * WATER_PIECE_SEGMENTS;
        const segments = data.indices.length / 6;
        const middle = start + segments / 2;
        const a = river.points[Math.floor(middle)]!;
        const b = river.points[Math.ceil(middle)]!;
        const tile = tileKey(tileCoordAt({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
        this.pieces.push({ mesh, tile });
        this.group.add(mesh);
      }
    }
  }

  update(terrain: Pick<TerrainStreamer, 'meshes'>): void {
    this.visibleCount = 0;
    for (let i = 0; i < this.pieces.length; i++) {
      const piece = this.pieces[i]!;
      piece.mesh.visible = terrain.meshes.has(piece.tile);
      if (piece.mesh.visible) this.visibleCount++;
    }
  }

  get visible(): number {
    return this.visibleCount;
  }

  dispose(): void {
    for (const { mesh } of this.pieces) mesh.geometry.dispose();
    this.material.dispose();
    this.pieces.length = 0;
    this.visibleCount = 0;
    this.group.clear();
  }
}
