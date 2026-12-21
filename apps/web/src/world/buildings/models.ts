import { Group, Mesh, MeshLambertMaterial } from 'three';
import {
  bakeBuilding,
  BuildingStyle,
  buildingPalette as palette,
  buildingProportions,
} from './style';

export const buildingModels = ['fuel-station', 'food-stall'] as const;
export type BuildingModel = (typeof buildingModels)[number];

export function createBuildingModel(model: BuildingModel) {
  const style = new BuildingStyle();
  const core = new Group(),
    detail = new Group();
  const box = style.box.bind(style);
  const fuel = model === 'fuel-station';
  const w = fuel ? 9.6 : 7.6,
    d = fuel ? 7.6 : 5.6;
  box(core, palette.cream, 0, 0.09, 0, w, buildingProportions.floorM, d);
  // Low walls and an oversized fascia give both silhouettes the same chibi proportions.
  for (const x of [-w / 2 + 0.3, w / 2 - 0.3])
    for (const z of [-d / 2 + 0.3, d / 2 - 0.3]) box(core, palette.cream, x, 1.6, z, 0.26, 3, 0.26);
  box(core, fuel ? palette.blue : palette.coral, 0, 3.15, 0, w, buildingProportions.roofM, d);
  box(core, palette.cream, 0, 2.95, d / 2 - 0.08, w, 0.12, 0.16);
  if (fuel) {
    box(core, palette.mint, 2.7, 1.2, -2.4, 2.5, 2.2, 2.2);
    box(core, palette.dark, 2.7, 1.5, -1.28, 1.7, 0.9, 0.06);
    box(core, palette.cream, 2.7, 0.9, -1.15, 2, 0.12, 0.5);
    for (const x of [-2.5, 0]) style.prop(core, 'fuel-pump', x, 0.18, 0.3, Math.PI);
  } else {
    box(core, palette.mint, 0, 1.2, -2.5, 6.8, 2, 0.18);
    box(core, palette.cream, 1.9, 0.65, -1.5, 2.4, 0.95, 1);
    style.prop(core, 'thang-co-pot', 1.9, 1.15, -1.5);
    for (const x of [-2, 1.6]) {
      const furniture = x < 0 ? core : detail;
      const table = style.prop(furniture, 'cafe-table', x, 0.18, 0.7);
      // Preserve T30 geometry; plastic furniture uses the shared pastel swatches.
      table.traverse((child) => {
        if (child instanceof Mesh && child.material instanceof MeshLambertMaterial)
          child.material.color.set(palette.blue);
      });
      for (const z of [-0.2, 1.6]) style.prop(furniture, 'stool', x, 0.18, z);
      style.prop(detail, 'tea-set', x, 0.9, 0.7);
    }
    for (let x = -3.25; x < 3.5; x += 0.5)
      box(core, x % 1 < 0 ? palette.cream : palette.coral, x, 2.86, 2.7, 0.48, 0.24, 0.12);
    for (let x = -3.5; x < 3.6; x += 0.5) box(detail, palette.cream, x, 3.38, 0, 0.045, 0.04, d);
  }
  // A tiny roof cap bevel is suggested by an inset top tier without extra materials.
  box(core, fuel ? palette.blue : palette.coral, 0, 3.39, 0, w - 0.25, 0.08, d - 0.25);
  const result = {
    core: bakeBuilding(core),
    detail: detail.children.length ? bakeBuilding(detail) : undefined,
  };
  style.dispose();
  return result;
}
