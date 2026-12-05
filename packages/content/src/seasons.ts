import { parseSeasons, type SeasonId, type SeasonParams } from '@phuot/shared';

export const seasons: readonly SeasonParams[] = parseSeasons([
  // Tháng 1–3: hoa đào nở vào cuối đông và đầu xuân ở Hà Giang.
  {
    id: 'hoa-dao',
    months: [1, 2, 3],
    rainChance: 0.15,
    fogMul: 1.3,
    coldStaminaMul: 1.15,
    lodgingPriceMul: 1.3,
    mealPriceMul: 1.1,
    palette: {
      ground: '#c3b78d',
      terraceLow: '#8dbb83',
      terraceHigh: '#6f9d69',
      treeCanopy: '#4f8152',
      blossom: '#ef9aa8',
    },
    terraceWater: false,
  },
  // Tháng 4–6: nước đổ đầu hè khiến ruộng bậc thang ánh bạc xanh.
  {
    id: 'nuoc-do',
    months: [4, 5, 6],
    rainChance: 0.35,
    fogMul: 1,
    coldStaminaMul: 1,
    lodgingPriceMul: 1,
    mealPriceMul: 1,
    palette: {
      ground: '#90aa78',
      terraceLow: '#83abc0',
      terraceHigh: '#a6c7d2',
      treeCanopy: '#47784f',
    },
    terraceWater: true,
  },
  // Tháng 7–8: mưa hè nuôi lúa xanh trên các sườn núi.
  {
    id: 'he-lua-xanh',
    months: [7, 8],
    rainChance: 0.5,
    fogMul: 1,
    coldStaminaMul: 1,
    lodgingPriceMul: 1,
    mealPriceMul: 1,
    palette: {
      ground: '#78a65d',
      terraceLow: '#39834c',
      terraceHigh: '#236b3d',
      treeCanopy: '#356b42',
    },
    terraceWater: false,
  },
  // Tháng 9: nhiều thửa ruộng vùng cao vào vụ gặt vàng.
  {
    id: 'lua-chin',
    months: [9],
    rainChance: 0.25,
    fogMul: 1,
    coldStaminaMul: 1,
    lodgingPriceMul: 1,
    mealPriceMul: 1,
    palette: {
      ground: '#b4a77a',
      terraceLow: '#d8ae3e',
      terraceHigh: '#efcb59',
      treeCanopy: '#587347',
    },
    terraceWater: false,
  },
  // Tháng 10–11: tam giác mạch nở trên nền đá và đất nâu mùa thu.
  {
    id: 'tam-giac-mach',
    months: [10, 11],
    rainChance: 0.15,
    fogMul: 1,
    coldStaminaMul: 1,
    lodgingPriceMul: 1.4,
    mealPriceMul: 1.2,
    palette: {
      ground: '#a9a080',
      terraceLow: '#9a805d',
      terraceHigh: '#b39a70',
      treeCanopy: '#64704b',
    },
    terraceWater: false,
    flowerField: { colors: ['#d98cae', '#a967a3', '#f1e4e7'], coverage: 0.65 },
  },
  // Tháng 12: cải vàng vẫn nở giữa mùa đông vùng cao.
  {
    id: 'hoa-cai',
    months: [12],
    rainChance: 0.1,
    fogMul: 1.3,
    coldStaminaMul: 1.2,
    lodgingPriceMul: 1.2,
    mealPriceMul: 1,
    palette: {
      ground: '#c3ba94',
      terraceLow: '#b5c99a',
      terraceHigh: '#d4dfb3',
      treeCanopy: '#59714d',
    },
    terraceWater: false,
    flowerField: { colors: ['#f0d447'], coverage: 0.65 },
  },
]);

export function seasonById(id: SeasonId): SeasonParams {
  const season = seasons.find((candidate) => candidate.id === id);
  if (season === undefined) throw new RangeError(`Unknown season: ${id}`);
  return season;
}
