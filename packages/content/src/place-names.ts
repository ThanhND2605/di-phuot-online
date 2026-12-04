import { parseStopNamesEn } from '@phuot/shared';

export { parseStopNamesEn };

// Keep curated translations separate so regenerating route/network data preserves them.
export const stopNamesEn = parseStopNamesEn({
  'tp-ha-giang': 'Ha Giang City',
  'doc-bac-sum': 'Bac Sum Slope',
  'cong-troi-quan-ba': 'Quan Ba Heaven Gate',
  'yen-minh': 'Yen Minh',
  'doc-tham-ma': 'Tham Ma Slope',
  'dinh-thu-ho-vuong': 'Vuong Family Palace',
  'pho-co-dong-van': 'Dong Van Old Quarter',
  'ma-pi-leng': 'Ma Pi Leng Pass',
  'meo-vac': 'Meo Vac',
  'cot-co-lung-cu': 'Lung Cu Flag Tower',
  'du-gia': 'Du Gia',
});
