import { parsePrepChoice } from '@phuot/shared';
import type { PrepChoice } from '@phuot/shared';

// Túi đồ cho người chơi lần đầu bấm "Lên đường": đủ ăn uống, che mưa, vá xe và chụp ảnh,
// mà vẫn còn tiền ăn ngủ dọc đường ở mọi độ khó và mọi xe.
const preset = parsePrepChoice({
  difficultyId: 'relaxed',
  bikeId: 'wave',
  inventory: {
    camera: 1,
    water: 2,
    'dry-food': 2,
    raincoat: 1,
    'patch-kit': 1,
    'first-aid': 1,
  },
  maintain: [],
} satisfies PrepChoice);
if (!preset) throw new Error('Invalid quick start preset');

export const quickStartPreset: PrepChoice = preset;
