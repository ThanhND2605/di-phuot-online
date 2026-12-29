import { cutEdgeM } from '@phuot/shared';
import type { ScenePerson, SceneThing, WideScene } from '@phuot/shared';

/**
 * Ba cảnh lớn: chợ phiên, ruộng gặt và bãi thả diều. Mọi vị trí tính từ giữa mép trước của khoảng
 * đất; rightM là bên phải của người đứng trong cảnh nhìn ra đường. Trang phục theo nghề và tuổi,
 * không suy ra dân tộc.
 */

type At = Pick<ScenePerson, 'rightM' | 'outM' | 'turnDeg' | 'walkTo' | 'runTo'>;
type Look = Pick<
  ScenePerson,
  'age' | 'female' | 'size' | 'trousers' | 'hair' | 'does' | 'holds'
> & {
  headwear?: NonNullable<ScenePerson['headwear']>['kind'];
};
/** Few figures in many colours: every figure costs a draw call, a colour costs nothing. */
const dress =
  ({ headwear, ...look }: Look) =>
  (at: At, coat: string, hat?: string, more: Partial<ScenePerson> = {}): ScenePerson => ({
    ...at,
    ...look,
    coat,
    ...(headwear && hat && { headwear: { kind: headwear, paint: hat } }),
    ...more,
  });
const at = (rightM: number, outM: number, turnDeg = 0): At => ({ rightM, outM, turnDeg });
const walk = (rightM: number, outM: number, toRightM: number, toOutM: number): At => ({
  rightM,
  outM,
  walkTo: { rightM: toRightM, outM: toOutM },
});

const woman = dress({
  age: 'adult',
  female: true,
  trousers: '#4a4f6b',
  hair: 'bun',
  headwear: 'headscarf',
  does: 'stand',
});
const man = dress({
  age: 'adult',
  female: false,
  trousers: '#3f4a72',
  hair: 'short',
  does: 'stand',
});
const grandfather = dress({
  age: 'elder',
  female: false,
  trousers: '#5a5148',
  hair: 'short',
  headwear: 'beret',
  does: 'stand',
});
const guestAtTable = dress({
  age: 'adult',
  female: true,
  trousers: '#4a4f6b',
  hair: 'bun',
  headwear: 'headscarf',
  does: 'sit',
  holds: 'bowl',
});
const buyer = dress({
  age: 'adult',
  female: true,
  trousers: '#4a4f6b',
  hair: 'bun',
  headwear: 'headscarf',
  does: 'stand',
  holds: 'peach-branch',
});
const girl = dress({
  age: 'child',
  female: true,
  size: 0.7,
  trousers: '#5b4a6e',
  hair: 'twin-buns',
  does: 'stand',
  holds: 'pinwheel',
});

const stall = (
  kind: SceneThing['kind'],
  rightM: number,
  outM: number,
  paint: string,
  trim: string,
  turnDeg = 0,
): SceneThing => ({ kind, rightM, outM, paint, trim, turnDeg });
/** Poles of one string of flags, each reaching to the next. */
const flags = (poles: readonly (readonly [number, number])[], heightM: number): SceneThing[] =>
  poles.map(([rightM, outM], i) => {
    const next = poles[i + 1];
    return {
      kind: 'flag-line',
      rightM,
      outM,
      heightM,
      paint: i % 2 ? '#ffc53d' : '#e4362a',
      trim: i % 2 ? '#2f9c8a' : '#ff7fae',
      ...(next && { driftRightM: next[0] - rightM, driftOutM: next[1] - outM }),
    };
  });

// Ba dãy sạp, hai lối đi và một sân giữa có cây nêu, nồi cháo và bàn thấp.
export const tetMarket: WideScene = {
  eventId: 'cho-tet',
  ground: 'market',
  people: [
    dress({
      age: 'adult',
      female: true,
      trousers: '#4a4f6b',
      hair: 'bun',
      headwear: 'headscarf',
      does: 'offer',
      holds: 'bowl',
    })(at(-2.4, 2.6), '#e4573d', '#f6d27a'),
    // Người bán đứng sau quầy.
    woman(at(-21.5, 6.1), '#c9365e', '#ffd257'),
    man(at(-16.9, 6.1), '#3e7fc1', undefined, { does: 'haggle' }),
    woman(at(-12.3, 6.1), '#7a5aa6', '#ff9ec2', { does: 'haggle' }),
    grandfather(at(11.8, 6.1), '#37528f', '#2e3d6b'),
    woman(at(16.4, 6.1), '#2f9c8a', '#ffc53d', { does: 'haggle' }),
    woman(at(21, 6.1), '#d8447a', '#fff1d0'),
    woman(at(-18.6, 13.2), '#b0503a', '#f28bb8'),
    man(at(-9.6, 13.2), '#5d7f3c'),
    woman(at(14.2, 13.2), '#4d6fc4', '#e4573d'),
    grandfather(at(-13.6, 20.2), '#6b4f7f', '#2e3d6b'),
    woman(at(9, 20.2), '#e08a2e', '#d8447a'),
    // Khách đi giữa các lối, dừng lại mặc cả.
    buyer(walk(-24, 8.6, -8.6, 8.4), '#f0708c', '#8a6bb0'),
    buyer(walk(22.5, 8.4, 9, 8.8), '#55a0c8', '#e23b5a'),
    man(walk(-19.5, 15.8, -4.5, 15.6), '#f0b232'),
    man(walk(23, 15.6, 6, 15.8), '#8c5b3f'),
    man(at(-16.6, 2.9, 170), '#c4473a'),
    woman(at(-20.4, 2.8, -165), '#a9549e', '#6fc3b4'),
    man(at(15.4, 2.9, 175), '#4a8f63'),
    grandfather(at(20.2, 2.8, -170), '#8f6a43', '#2e3d6b'),
    woman(at(5.2, 9.3, 40), '#e76f51', '#f4d58d', { does: 'haggle' }),
    man(at(6.9, 8.5, -140), '#3a6ea5'),
    // Quanh bàn cháo.
    guestAtTable(at(-5.6, 8.4, 90), '#d9534f', '#7fc8d8'),
    guestAtTable(at(-3.2, 8.4, -90), '#5b8c5a', '#ff9ec2'),
    guestAtTable(at(-6.9, 11.6, 80), '#7667b8', '#ffc53d'),
    guestAtTable(at(-4.5, 11.6, -95), '#cf7a30', '#e4362a'),
    // Trẻ con theo mẹ đi chợ.
    girl(at(1.6, 3.4, -20), '#e2455f'),
    girl(walk(2.2, 13.4, 6.4, 5.9), '#ff9f43'),
    girl(at(-14.9, 3.4, 150), '#6fc3b4'),
  ],
  things: [
    stall('peach-stall', -21.5, 5, '#e4452f', '#ffd257'),
    stall('orange-stall', -16.9, 5.1, '#2f9c8a', '#fff3d6'),
    stall('brocade-stall', -12.3, 5, '#7b4bb3', '#ffb3d1'),
    stall('sweet-stall', 11.8, 5, '#f2a03d', '#fff3d6'),
    stall('brocade-stall', 16.4, 5.1, '#2f7fc4', '#ffe08a'),
    stall('peach-stall', 21, 5, '#d8447a', '#fff1f5'),
    stall('pot-stall', -23.2, 12, '#3e7fc1', '#fff3d6'),
    stall('sweet-stall', -18.6, 12.1, '#e4452f', '#ffe08a'),
    stall('goods-stall', -14.1, 12, '#5fa845', '#fff3d6'),
    stall('orange-stall', -9.6, 12.1, '#e08a2e', '#ffd9b0'),
    stall('brocade-stall', 9.6, 12, '#d8447a', '#ffd257'),
    stall('pot-stall', 14.2, 12.1, '#2f9c8a', '#d5f0e6'),
    stall('peach-stall', 18.8, 12, '#e4452f', '#fff3d6'),
    stall('sweet-stall', 23.4, 12.1, '#7b4bb3', '#ffe08a'),
    stall('orange-stall', -18.2, 19, '#e4452f', '#ffd257'),
    stall('pot-stall', -13.6, 19.1, '#f2a03d', '#fff3d6'),
    stall('brocade-stall', -4.6, 19, '#2f9c8a', '#ffe08a'),
    stall('goods-stall', 0, 19.1, '#d8447a', '#fff1f5'),
    stall('peach-stall', 9, 19, '#3e7fc1', '#fff3d6'),
    stall('orange-stall', 13.6, 19.1, '#5fa845', '#ffe08a'),
    { kind: 'market-gate', rightM: 0, outM: 1.2, paint: '#e4362a', trim: '#ffc53d', heightM: 4.6 },
    { kind: 'new-year-pole', rightM: 1.2, outM: 10.6, paint: '#e4362a', heightM: 13 },
    { kind: 'cauldron', rightM: -4.4, outM: 5.6 },
    { kind: 'low-table', rightM: -4.4, outM: 8.4 },
    { kind: 'low-table', rightM: -5.7, outM: 11.6 },
    { kind: 'blossom-tree', rightM: 7.4, outM: 4.4 },
    { kind: 'blossom-tree', rightM: -8, outM: 4.2 },
    { kind: 'blossom-tree', rightM: 5, outM: 17 },
    { kind: 'blossom-tree', rightM: -9.2, outM: 19 },
    { kind: 'blossom-tree', rightM: 25.4, outM: 7.8 },
    { kind: 'blossom-tree', rightM: -26.2, outM: 8.2 },
    { kind: 'piglet-baskets', rightM: 6.1, outM: 7.1 },
    { kind: 'piglet-baskets', rightM: 6.4, outM: 11.2, turnDeg: 20 },
    { kind: 'parked-bike', rightM: 25.8, outM: 2.2, turnDeg: 14, paint: '#e4452f' },
    { kind: 'parked-bike', rightM: 24.5, outM: 2.2, turnDeg: 10, paint: '#3e7fc1' },
    { kind: 'parked-bike', rightM: -26.4, outM: 2.2, turnDeg: -12, paint: '#2f9c8a' },
    { kind: 'parked-bike', rightM: -25.1, outM: 2.2, turnDeg: -8, paint: '#ffc53d' },
    { kind: 'parked-bike', rightM: -23.8, outM: 2.2, turnDeg: -14, paint: '#d8447a' },
    ...flags(
      [
        [-26.8, 4.4],
        [-14.6, 8.9],
        [-3.2, 1.6],
        [9.4, 8.9],
        [26.8, 4.4],
      ],
      5.6,
    ),
    ...flags(
      [
        [-26, 15],
        [-11.2, 16.4],
        [3, 14.8],
        [17.2, 16.4],
        [26, 15],
      ],
      5.8,
    ),
  ],
  smoke: { rightM: -4.4, outM: 5.6, fromM: 1.1, paint: '#f3ecf2', size: 0.24, tallM: 6 },
};

const reaper = dress({
  age: 'adult',
  female: true,
  trousers: '#4a4f6b',
  hair: 'bun',
  headwear: 'straw-hat',
  does: 'harvest',
  holds: 'sickle',
});
const thresher = dress({
  age: 'adult',
  female: false,
  trousers: '#4a4f6b',
  hair: 'short',
  headwear: 'straw-hat',
  does: 'thresh',
  holds: 'sheaf',
});
const STRAW = '#f4d58d';
/** Đứng ngay mép lúa, mặt quay vào ruộng chưa gặt. */
const atEdge = (outM: number, turnDeg: number): At => at(cutEdgeM(outM) - 0.75, outM, turnDeg);

// Bên trái đã gặt còn gốc rạ, bên phải lúa vẫn đứng; thợ gặt dàn hàng theo mép lúa.
export const goldenHarvest: WideScene = {
  eventId: 'mua-gat',
  ground: 'field',
  people: [
    dress({
      age: 'adult',
      female: true,
      trousers: '#4f5a78',
      hair: 'bun',
      headwear: 'straw-hat',
      does: 'offer',
      holds: 'bowl',
    })(at(-0.6, 1.3), '#d8447a', STRAW),
    reaper(atEdge(4.4, 80), '#3e6fb0', STRAW),
    reaper(atEdge(8.2, 100), '#e4573d', STRAW),
    reaper(atEdge(12.4, 75), '#7a5aa6', STRAW),
    reaper(atEdge(16.8, 95), '#2f9c8a', STRAW),
    reaper(atEdge(21.4, 85), '#c9365e', STRAW),
    reaper(atEdge(26.4, 100), '#e0a02e', STRAW),
    thresher(at(-12.6, 5.6, 150), '#4a8f63', STRAW),
    thresher(at(-9.4, 5.6, -150), '#c4473a', STRAW),
    thresher(walk(-3.4, 11.2, -8.2, 8.4), '#5d7fc0', STRAW, { does: 'stand' }),
    dress({
      age: 'elder',
      female: false,
      trousers: '#5a5148',
      hair: 'short',
      headwear: 'beret',
      does: 'sit',
      holds: 'cup',
    })(at(-4.6, 2.2, 30), '#4d8f86', '#37476f'),
    dress({
      age: 'child',
      female: true,
      size: 0.7,
      trousers: '#5b4a6e',
      hair: 'twin-buns',
      does: 'stand',
      holds: 'flowers',
    })(at(-7.4, 2.4, -25), '#ffb347'),
  ],
  things: [
    { kind: 'water-mat', rightM: -2.8, outM: 1.6 },
    { kind: 'thresh-mat', rightM: -11, outM: 7.8 },
    { kind: 'buffalo-cart', rightM: -21, outM: 6.2, turnDeg: 62 },
    { kind: 'straw-stack', rightM: -28.6, outM: 12.4 },
    { kind: 'straw-stack', rightM: -33.2, outM: 15.2 },
    { kind: 'straw-stack', rightM: -16.4, outM: 27 },
    { kind: 'straw-stack', rightM: -37.6, outM: 5.4 },
    { kind: 'straw-fire', rightM: -31, outM: 28 },
    { kind: 'bird-banner', rightM: 9, outM: 9, paint: '#e4362a', heightM: 7.5 },
    { kind: 'bird-banner', rightM: 21, outM: 18, paint: '#ff5fa2', heightM: 8.5 },
    { kind: 'bird-banner', rightM: 34, outM: 8, paint: '#e4362a', heightM: 7.5 },
    { kind: 'bird-banner', rightM: 5, outM: 30, paint: '#ff5fa2', heightM: 8 },
    { kind: 'bird-banner', rightM: 36, outM: 29, paint: '#e4362a', heightM: 8.5 },
    { kind: 'bird-banner', rightM: -38, outM: 22, paint: '#ff5fa2', heightM: 7.5 },
  ],
  smoke: { rightM: -31, outM: 28, fromM: 0.35, paint: '#cfccd8', size: 0.36, tallM: 15 },
};

const kiteFlier = dress({
  age: 'child',
  female: false,
  size: 0.88,
  trousers: '#4a4f6b',
  hair: 'short',
  headwear: 'cap',
  does: 'kite',
});
const flowerGirl = dress({
  age: 'child',
  female: true,
  size: 0.82,
  trousers: '#5b4a6e',
  hair: 'long',
  does: 'stand',
  holds: 'flowers',
});
/** Tay trái giơ lên của đứa trẻ thả diều, so với chỗ đứng: sang phải và về phía mặt nhìn. */
const HAND = { rightM: -0.25, aheadM: 0.41 };
/** Dây diều bắt đầu từ bàn tay của đứa trẻ đứng đúng chỗ này. */
const kite = (
  shape: NonNullable<SceneThing['shape']>,
  { rightM, outM, turnDeg = 0 }: At,
  drift: readonly [rightM: number, outM: number, heightM: number],
  paint: string,
  trim: string,
): SceneThing => {
  const [sin, cos] = [Math.sin((turnDeg * Math.PI) / 180), Math.cos((turnDeg * Math.PI) / 180)];
  return {
    kind: 'high-kite',
    shape,
    rightM: rightM + HAND.rightM * cos + HAND.aheadM * sin,
    outM: outM + HAND.rightM * sin - HAND.aheadM * cos,
    driftRightM: drift[0],
    driftOutM: drift[1],
    heightM: drift[2],
    paint,
    trim,
  };
};
const [fluteBoy, birdBoy, fishBoy] = [at(-24, 8, -75), at(-5.5, 13, 60), at(18, 10, 80)] as const;

// Bọn trẻ dàn khắp bãi cỏ, nên dừng ở đâu cũng thấy vài đứa cùng những con diều lớn.
export const kiteMeadow: WideScene = {
  eventId: 'photo-kids',
  ground: 'meadow',
  people: [
    flowerGirl({ ...at(1.5, 9), runTo: { rightM: 2, outM: 2.2 } }, '#f6c343'),
    kiteFlier(fluteBoy, '#3e8fd0', '#e4452f'),
    kiteFlier(birdBoy, '#e4573d', '#ffc53d'),
    kiteFlier(fishBoy, '#4fae7a', '#ffffff'),
    flowerGirl(
      { ...walk(-16, 14, -11, 8.5), runTo: { rightM: -9.5, outM: 2.6 } },
      '#ee6f9a',
      undefined,
      { does: 'point' },
    ),
    dress({
      age: 'child',
      female: true,
      size: 0.72,
      trousers: '#5b4a6e',
      hair: 'twin-buns',
      does: 'sit',
      holds: 'pinwheel',
    })(at(6.4, 6.4, -10), '#ff9f43'),
  ],
  things: [
    kite('flute', fluteBoy, [-9, 20, 21], '#e4362a', '#ffd23f'),
    kite('bird', birdBoy, [4, 17, 16], '#2f7fc4', '#fff1d0'),
    kite('fish', fishBoy, [5, 20, 19], '#ff5fa2', '#4fd0e0'),
  ],
};
