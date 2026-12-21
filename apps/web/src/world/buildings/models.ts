import { Group, Mesh, MeshLambertMaterial } from 'three';
import {
  bakeBuilding,
  BuildingStyle,
  buildingPalette as palette,
  buildingProportions,
} from './style';

export const buildingModels = ['fuel-station', 'food-stall', 'homestay', 'repair-shop'] as const;
export type BuildingModel = (typeof buildingModels)[number];

export function createBuildingModel(model: BuildingModel) {
  const style = new BuildingStyle();
  const core = new Group(),
    detail = new Group();
  const box = style.box.bind(style);
  if (model === 'homestay') buildHomestay(style, core, detail);
  else if (model === 'repair-shop') buildRepairShop(style, core, detail);
  else {
    const fuel = model === 'fuel-station';
    const w = fuel ? 9.6 : 7.6,
      d = fuel ? 7.6 : 5.6;
    box(core, palette.cream, 0, 0.09, 0, w, buildingProportions.floorM, d);
    // Low walls and an oversized fascia give both silhouettes the same chibi proportions.
    for (const x of [-w / 2 + 0.3, w / 2 - 0.3])
      for (const z of [-d / 2 + 0.3, d / 2 - 0.3])
        box(core, palette.cream, x, 1.6, z, 0.26, 3, 0.26);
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
  }
  const result = {
    core: bakeBuilding(core),
    detail: detail.children.length ? bakeBuilding(detail) : undefined,
  };
  style.dispose();
  return result;
}

function buildHomestay(style: BuildingStyle, core: Group, detail: Group) {
  const box = style.box.bind(style);
  const part = style.resources.part.bind(style.resources);
  box(core, palette.cream, 0, 0.09, 0, 9.6, buildingProportions.floorM, 8.6);
  // Thick side walls and a recessed timber door keep the rammed-earth silhouette legible.
  box(core, palette.earth, 0, 1.28, -3.25, 8.2, buildingProportions.wallM, 0.5);
  for (const x of [-3.85, 3.85])
    box(core, palette.earth, x, 1.28, -0.75, 0.5, buildingProportions.wallM, 5.5);
  for (const x of [-2.5, 2.5])
    box(core, palette.earth, x, 1.28, 1.75, 3.2, buildingProportions.wallM, 0.5);
  box(core, palette.earth, 0, 2.23, 1.75, 1.8, 0.3, 0.5);
  box(core, palette.wood, 0, 1.13, 1.6, 1.8, 1.9, 0.18);
  for (const x of [-0.7, -0.35, 0, 0.35, 0.7])
    box(core, palette.earth, x, 1.13, 1.71, 0.035, 1.82, 0.035);
  for (const x of [-0.18, 0.18]) box(core, palette.cream, x, 1.1, 1.76, 0.06, 0.16, 0.06);
  for (const x of [-2.65, 2.65]) {
    box(core, palette.wood, x, 1.45, 2.02, 1.1, 0.92, 0.08);
    box(core, palette.blue, x, 1.45, 2.07, 0.86, 0.7, 0.04);
    box(core, palette.wood, x, 1.45, 2.1, 0.08, 0.75, 0.06);
  }
  // Stepped gable infill stays beneath the roof; the overlap hides the steps at this scale.
  for (const x of [-3.85, 3.85])
    for (let i = -7; i <= 7; i++) {
      const z = -0.2 + i * 0.38;
      const height = 1.02 - Math.abs(i * 0.38) * Math.tan(0.24);
      box(core, palette.earth, x, 2.38 + height / 2, z, 0.5, height, 0.4);
    }
  for (const z of [-3.25, 1.75]) box(core, palette.earth, 0, 2.54, z, 8.2, 0.34, 0.5);
  for (const x of [-3.7, 3.7]) box(core, palette.wood, x, 1.36, 3.15, 0.18, 2.36, 0.18);
  box(core, palette.wood, 0, 2.45, 3.15, 7.6, 0.18, 0.18);
  // Two broad slopes and regular ribs suggest âm dương tiles without per-tile geometry.
  const pitch = 0.24;
  for (const side of [-1, 1]) {
    const roof = box(
      core,
      palette.tile,
      0,
      3.12,
      side * 1.9 - 0.2,
      9.2,
      buildingProportions.roofM,
      4.05,
    );
    roof.rotation.x = side * pitch;
    for (let col = -10; col <= 10; col++) {
      const rib = box(
        core,
        col % 2 === 0 ? palette.dark : palette.tile,
        col * 0.43,
        3.35,
        side * 1.9 - 0.2,
        0.07,
        0.08,
        4.05,
      );
      rib.rotation.x = side * pitch;
    }
  }
  box(core, palette.dark, 0, 3.85, -0.2, 9.3, 0.22, 0.28);
  for (const x of [-2.8, 2.8]) {
    box(detail, palette.wood, x, 2.15, 3.15, 0.035, 0.45, 0.035);
    part(detail, style.resources.ball, palette.lantern, x, 1.84, 3.15, 0.25, 0.3, 0.25);
    for (const y of [1.57, 2.11]) box(detail, palette.cream, x, y, 3.15, 0.24, 0.06, 0.24);
    box(detail, palette.coral, x, 1.43, 3.15, 0.05, 0.24, 0.05);
  }
  for (const x of [-4.35, 4.35]) {
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 6; i++)
        box(
          detail,
          (i + row) % 2 ? palette.stone : palette.cream,
          x,
          0.33 + row * 0.28,
          -0.6 + i * 0.65,
          0.5,
          0.26,
          0.6,
        );
    part(detail, style.resources.disc, palette.coral, x, 0.42, 3.65, 0.3, 0.48, 0.3);
    part(detail, style.resources.ball, palette.mint, x, 0.8, 3.65, 0.34, 0.28, 0.34);
    for (const dx of [-0.15, 0.15])
      part(detail, style.resources.ball, palette.cream, x + dx, 1.02, 3.65, 0.1, 0.1, 0.1);
  }
}

function buildRepairShop(style: BuildingStyle, core: Group, detail: Group) {
  const box = style.box.bind(style);
  const part = style.resources.part.bind(style.resources);
  box(core, palette.cream, 0, 0.09, 0, 6.6, buildingProportions.floorM, 5.6);
  box(core, palette.mint, 0, 1.28, -2.45, 6, buildingProportions.wallM, 0.18);
  for (const x of [-3, 3]) {
    box(core, palette.mint, x, 1.28, -1.1, 0.18, buildingProportions.wallM, 2.8);
    box(core, palette.dark, x, 1.5, 2.35, 0.16, 2.64, 0.16);
  }
  box(core, palette.dark, 0, 2.65, -2.45, 6.15, 0.6, 0.18);
  for (const x of [-3, 3]) box(core, palette.dark, x, 2.6, -1.1, 0.18, 0.5, 2.8);
  const roof = box(core, palette.blue, 0, 2.93, 0, 6.6, buildingProportions.roofM, 5.6);
  roof.rotation.x = 0.065;
  box(core, palette.cream, 0, 2.64, 2.75, 6.6, 0.16, 0.1);
  for (let i = -7; i <= 7; i++) {
    const rib = box(detail, palette.dark, i * 0.43, 3.16, 0, 0.045, 0.05, 5.6);
    rib.rotation.x = 0.065;
  }
  // Keep tyres, tools and compressor in the core so the shop reads at low scenery detail.
  for (let i = 0; i < 4; i++) {
    const tyre = part(
      core,
      style.resources.wheel,
      palette.dark,
      -2.1,
      0.3 + i * 0.24,
      1.35,
      1.65,
      1.65,
      1.65,
    );
    tyre.rotation.x = Math.PI / 2;
  }
  box(core, palette.wood, 0, 0.89, -1.65, 2.2, 0.16, 0.85);
  for (const x of [-0.9, 0.9])
    for (const z of [-1.95, -1.35]) box(core, palette.dark, x, 0.5, z, 0.12, 0.64, 0.12);
  style.prop(core, 'toolbox', 0, 0.97, -1.65);
  const tank = part(core, style.resources.disc, palette.coral, 2.05, 0.72, 0.85, 0.38, 1.25, 0.38);
  tank.rotation.x = Math.PI / 2;
  for (const z of [0.4, 1.3]) box(core, palette.dark, 2.05, 0.34, z, 0.65, 0.32, 0.12);
  box(core, palette.dark, 2.05, 1.18, 0.65, 0.42, 0.2, 0.5);
  box(core, palette.cream, 2.05, 1.35, 0.92, 0.2, 0.2, 0.08);
  box(core, palette.dark, 2.05, 1.35, 0.97, 0.025, 0.12, 0.02).rotation.z = -0.5;
  part(detail, style.resources.wheel, palette.dark, 2.6, 0.8, 0.5, 1.1, 1.7, 1.1);
  // A geometric spanner needs no texture, lettering or additional translated content.
  box(core, palette.cream, 0, 2.23, 2.87, 0.16, 0.6, 0.08).rotation.z = -0.55;
  for (const x of [-0.25, 0.02])
    box(core, palette.cream, x, 2.54, 2.87, 0.1, 0.24, 0.08).rotation.z = -0.55;
  box(core, palette.cream, -0.13, 2.43, 2.87, 0.35, 0.12, 0.08).rotation.z = -0.55;
}
