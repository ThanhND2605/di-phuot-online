import { describe, expect, it } from 'vitest';
import { SEASON_IDS } from '@phuot/shared';
import type { SeasonId } from '@phuot/shared';
import { sceneMood, scenePalette } from './scene-palette';

// Giá trị tính độc lập bằng chính mã của bản vẽ đã duyệt (docs/ui-v2/Main.dc.html.txt).
const drawn: {
  hour: number;
  season: SeasonId;
  colors: Record<string, string>;
  numbers: Record<string, number>;
  sun: readonly number[];
  day: boolean;
}[] = [
  {
    hour: 6.2,
    season: 'tam-giac-mach',
    colors: {
      s0: '#4356a0',
      s1: '#ec9aa6',
      s2: '#ffdd9c',
      a: '#c3a2c4',
      b: '#8890c2',
      d: '#4d5f98',
      cloud: '#fff0e4',
      t0: '#e993a3',
      t1: '#cf7590',
      edge: '#995c7a',
      verge: '#a98b6c',
      tree: '#3f6142',
      wall: '#e29752',
      win: '#b68f4b',
      red: '#d83827',
      road: '#6d5e6c',
      stone: '#ffdac9',
      bike: '#e44c33',
      shirt: '#3f9e88',
      skin: '#ffbfa0',
      helmet: '#ff7c60',
      scarf: '#d83b66',
      sun: '#ffe08a',
      lamp: '#ffea9e',
    },
    numbers: {
      star: 0,
      cloudO: 1,
      am: 0.946,
      pm: 0.054,
      beam: 0.5,
      sunO: 1,
      fo: 1,
      bl: 0,
      riverO: 0.15,
    },
    sun: [625, 368],
    day: false,
  },
  {
    hour: 17.7,
    season: 'lua-chin',
    colors: {
      s0: '#54458e',
      s1: '#ee826b',
      s2: '#ffc75e',
      a: '#c88a9c',
      b: '#8e6592',
      d: '#55437e',
      cloud: '#ffd0b2',
      t0: '#f29c33',
      t1: '#dd8424',
      edge: '#a3672f',
      verge: '#b48253',
      tree: '#3f5735',
      wall: '#e28843',
      win: '#ae8444',
      red: '#d83220',
      road: '#6d5457',
      stone: '#ffc3a3',
      bike: '#e44429',
      shirt: '#3f8e6e',
      skin: '#ffac81',
      helmet: '#ff704e',
      scarf: '#d83553',
      sun: '#ffe08a',
      lamp: '#ffeba2',
    },
    numbers: {
      star: 0,
      cloudO: 0.55,
      am: 0.054,
      pm: 0.946,
      beam: 0.45,
      sunO: 1,
      fo: 0,
      bl: 0,
      riverO: 0.6,
    },
    sun: [835, 368],
    day: false,
  },
  {
    hour: 21,
    season: 'nuoc-do',
    colors: {
      s0: '#0c1234',
      s1: '#1b2859',
      s2: '#3c5490',
      a: '#34447b',
      b: '#253365',
      d: '#161f47',
      cloud: '#7d8ec4',
      t0: '#545e83',
      t1: '#292e4c',
      edge: '#252b4b',
      verge: '#374b56',
      tree: '#112f35',
      wall: '#564d47',
      win: '#ffd76a',
      red: '#521c22',
      road: '#29305c',
      stone: '#616eac',
      bike: '#57262c',
      shirt: '#185075',
      skin: '#616189',
      helmet: '#613f52',
      scarf: '#521e58',
      sun: '#ffe08a',
      lamp: '#ffe27a',
    },
    numbers: {
      star: 1,
      cloudO: 0.45,
      am: 0,
      pm: 1,
      beam: 0.9,
      sunO: 0,
      fo: 0,
      bl: 0,
      riverO: 0.7,
    },
    sun: [848, 424],
    day: false,
  },
  {
    hour: 12,
    season: 'hoa-dao',
    colors: {
      s0: '#2b89d3',
      s1: '#86cdf0',
      s2: '#e8f6ef',
      a: '#9bc4d8',
      b: '#6c9fb3',
      d: '#43797a',
      cloud: '#ffffff',
      t0: '#8dbb83',
      t1: '#6f9d69',
      edge: '#56785f',
      verge: '#c3b78d',
      tree: '#3f6f4e',
      wall: '#e2ae62',
      win: '#5d3f2c',
      red: '#d8402f',
      road: '#6d6c80',
      stone: '#fffaef',
      bike: '#e4573d',
      shirt: '#3fb6a2',
      skin: '#ffdcbe',
      helmet: '#ff8f72',
      scarf: '#d8447a',
      sun: '#fff6d6',
      lamp: '#fff3c9',
    },
    numbers: {
      star: 0,
      cloudO: 0.34,
      am: 0.496,
      pm: 0.504,
      beam: 0,
      sunO: 1,
      fo: 0,
      bl: 1,
      riverO: 0.81,
    },
    sun: [731, 94],
    day: true,
  },
  {
    hour: 5,
    season: 'hoa-cai',
    colors: {
      s0: '#27326d',
      s1: '#a9698f',
      s2: '#f2ae8c',
      a: '#8475a4',
      b: '#57588f',
      d: '#303a6b',
      cloud: '#e3bfcb',
      t0: '#7b7f71',
      t1: '#69735b',
      edge: '#525b55',
      verge: '#797079',
      tree: '#274340',
      wall: '#8c6850',
      win: '#ffd76a',
      red: '#862627',
      road: '#444169',
      stone: '#9e96c4',
      bike: '#8d3432',
      shirt: '#276d85',
      skin: '#9e849c',
      helmet: '#9e565d',
      scarf: '#862964',
      sun: '#ffe08a',
      lamp: '#ffe27a',
    },
    numbers: {
      star: 0.45,
      cloudO: 0.95,
      am: 1,
      pm: 0,
      beam: 0.9,
      sunO: 0,
      fo: 1,
      bl: 0,
      riverO: 0.2,
    },
    sun: [612, 424],
    day: false,
  },
  {
    hour: 9.3,
    season: 'he-lua-xanh',
    colors: {
      s0: '#3891d4',
      s1: '#9cd7f0',
      s2: '#faf1d6',
      a: '#a6c7da',
      b: '#78a6bb',
      d: '#497c86',
      cloud: '#ffffff',
      t0: '#5db05e',
      t1: '#3b8f49',
      edge: '#316f48',
      verge: '#78a659',
      tree: '#2e6b47',
      wall: '#e2ae5e',
      win: '#5d3f2a',
      red: '#d8402d',
      road: '#6d6c7b',
      stone: '#fffae6',
      bike: '#e4573b',
      shirt: '#3fb69c',
      skin: '#ffdcb7',
      helmet: '#ff8f6e',
      scarf: '#d84475',
      sun: '#fff6d6',
      lamp: '#fff3c9',
    },
    numbers: {
      star: 0,
      cloudO: 0.695,
      am: 0.705,
      pm: 0.295,
      beam: 0,
      sunO: 1,
      fo: 0,
      bl: 0,
      riverO: 0.46,
    },
    sun: [682, 160],
    day: true,
  },
];

describe('scenePalette', () => {
  it.each(drawn)('matches the approved drawing at $hour in $season', (expected) => {
    const palette = scenePalette(expected.hour, expected.season);
    for (const [name, color] of Object.entries(expected.colors))
      expect([name, palette.colors[name as keyof typeof palette.colors].toLowerCase()]).toEqual([
        name,
        color,
      ]);
    for (const [name, value] of Object.entries(expected.numbers))
      expect(palette.numbers[name as keyof typeof palette.numbers], name).toBeCloseTo(value, 2);
    expect(Math.round(palette.sun.x)).toBe(expected.sun[0]);
    expect(Math.round(palette.sun.y)).toBe(expected.sun[1]);
    expect(palette.day).toBe(expected.day);
  });

  it('gives a full set of usable values at any hour of a saved trip, in every season', () => {
    // Quét từng 6 phút, đúng bước của thanh giờ, thay cho một vài giờ chọn sẵn.
    for (const season of SEASON_IDS)
      for (let step = 0; step <= 240; step++) {
        const palette = scenePalette(step / 10, season);
        const colors = Object.values(palette.colors);
        expect(colors.length).toBeGreaterThanOrEqual(50);
        expect(colors.filter((color) => !/^#[0-9a-f]{6}$/i.test(color))).toEqual([]);
        expect(
          Object.values(palette.numbers).filter((value) => !(value >= 0 && value <= 1.15)),
        ).toEqual([]);
        for (const { x, y } of [palette.sun, palette.moon])
          expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      }
  });

  it('is night, not dawn, for a trip saved after midnight', () => {
    for (const hour of [0, 2, 3.9, 22, 24]) {
      const palette = scenePalette(hour, 'lua-chin');
      expect(palette.colors.s0.toLowerCase(), String(hour)).toBe('#0c1234');
      expect(palette.numbers.star).toBe(1);
      expect(palette.numbers.sunO).toBe(0);
      // Trăng phải nằm trong khung trời của bản vẽ, không rơi xuống dưới đường.
      expect(palette.moon.x).toBeGreaterThan(560);
      expect(palette.moon.x).toBeLessThan(1240);
      expect(palette.moon.y).toBeGreaterThan(80);
      expect(palette.moon.y).toBeLessThan(260);
    }
    // Trời chuyển dần sang bình minh thay vì nhảy màu lúc 5 giờ.
    const before = scenePalette(4.5, 'lua-chin').numbers.star;
    expect(before).toBeGreaterThan(0.45);
    expect(before).toBeLessThan(1);
  });

  it('paints a different valley for each season under the same light', () => {
    const valleys = SEASON_IDS.map((season) => {
      const { colors } = scenePalette(12, season);
      return `${colors.t0} ${colors.t1}`;
    });
    expect(new Set(valleys).size).toBe(SEASON_IDS.length);
    expect(scenePalette(12, 'hoa-dao').numbers.bl).toBe(1);
    for (const season of ['tam-giac-mach', 'hoa-cai'] as const)
      expect(scenePalette(12, season).numbers.fo).toBe(1);
    // Ruộng nước soi màu trời nên phải đổi theo giờ mạnh hơn các mùa khác.
    expect(scenePalette(6.2, 'nuoc-do').colors.t0).not.toBe(
      scenePalette(17.7, 'nuoc-do').colors.t0,
    );
  });
});

it.each([
  [5, 'cloudSea'],
  [7.5, 'cloudSea'],
  [7.6, 'morning'],
  [10.4, 'morning'],
  [10.5, 'river'],
  [14.9, 'river'],
  [15, 'afternoon'],
  [16.8, 'afternoon'],
  [16.9, 'sunset'],
  [18.4, 'sunset'],
  [18.5, 'evening'],
  [21, 'evening'],
  [2, 'evening'],
])('names the view at %s as %s', (hour, mood) => {
  expect(sceneMood(hour)).toBe(mood);
});
