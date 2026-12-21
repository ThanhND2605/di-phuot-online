import { PoiBuildingCatalogSchema } from '@phuot/shared';

export const poiBuildingCatalog = PoiBuildingCatalogSchema.parse([
  { kind: 'fuel', model: 'fuel-station', halfWidthM: 5, halfDepthM: 4 },
  { kind: 'food', model: 'food-stall', halfWidthM: 4, halfDepthM: 3 },
  { kind: 'lodging', model: 'homestay', halfWidthM: 5, halfDepthM: 4.5 },
  { kind: 'repair', model: 'repair-shop', halfWidthM: 3.5, halfDepthM: 3 },
]);
