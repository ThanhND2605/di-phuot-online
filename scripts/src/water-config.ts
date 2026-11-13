import type { WaterConfig } from './build-water.ts';

export const HA_GIANG_WATER_CONFIG: WaterConfig = {
  // Display widths are estimates, not surveyed bank boundaries.
  widths: {
    // OSM name checked 2026-11-12: https://www.openstreetmap.org/way/202867512
    'Sông Nho Quế': 90,
    // OSM name checked 2026-11-12: https://www.openstreetmap.org/way/202674827
    'Sông Lô': 80,
    // OSM name checked 2026-11-12: https://www.openstreetmap.org/way/48117558
    'Sông Miện': 35,
  },
  defaultWidthM: 25,
};
