import {
  nextRandom,
  placeScenery,
  ROAD_CLEAR_M,
  sampleTileHeightM,
  TERRAIN_TILE_SIZE_M,
  tileOrigin,
} from '@phuot/shared';
import type { PlacementInput, SeasonParams } from '@phuot/shared';

export interface FlowerPatch {
  x: number;
  z: number;
  y: number;
  color: string;
  radius: number;
}

/** Seed riêng và ngưỡng coverage cố định: tăng coverage chỉ thêm mảng, không dời mảng cũ. */
export function placeFlowers(
  input: PlacementInput,
  field?: SeasonParams['flowerField'],
): FlowerPatch[] {
  if (!field || field.coverage <= 0 || !field.colors.length) return [];
  const occupied = placeScenery(input);
  const origin = tileOrigin(input.tile.coord);
  const patches: FlowerPatch[] = [];
  let seed =
    (input.seed ^
      0x6f10ab39 ^
      Math.imul(input.tile.coord.ix, 73856093) ^
      Math.imul(input.tile.coord.iy, 19349663)) >>>
    0;
  const random = () => {
    const draw = nextRandom(seed);
    seed = draw.seed;
    return draw.value;
  };
  const roads = [input.road, ...(input.roads ?? [])];
  for (let z = 12; z < TERRAIN_TILE_SIZE_M; z += 24)
    for (let x = 12; x < TERRAIN_TILE_SIZE_M; x += 24) {
      const local = { x: x + (random() - 0.5) * 12, y: z + (random() - 0.5) * 12 };
      const chance = random();
      const color = field.colors[Math.floor(random() * field.colors.length)]!;
      const px = origin.x + local.x,
        pz = origin.y + local.y;
      const radius = 8;
      if (chance >= field.coverage) continue;
      // Chừa cả bán kính mảng và cụm cây/đá đã mở rộng, không chỉ tránh tâm.
      if (
        occupied.some(
          (s) =>
            Math.hypot(px - s.x, pz - s.z) <
            radius + (s.kind === 'terrace' ? 25 : s.kind === 'karst' ? 24 : 12),
        )
      )
        continue;
      if (input.exclusions?.some((a) => Math.hypot(px - a.x, pz - a.z) < a.radiusM + radius))
        continue;
      if (
        roads.some((road) =>
          road.some((b, i) => {
            const a = road[i - 1] ?? b;
            const dx = b.x - a.x,
              dz = b.y - a.y;
            const t = Math.max(
              0,
              Math.min(1, ((px - a.x) * dx + (pz - a.y) * dz) / (dx * dx + dz * dz || 1)),
            );
            return Math.hypot(px - a.x - t * dx, pz - a.y - t * dz) < ROAD_CLEAR_M + radius;
          }),
        )
      )
        continue;
      patches.push({ x: px, z: pz, y: sampleTileHeightM(input.tile, local), radius, color });
    }
  return patches;
}
