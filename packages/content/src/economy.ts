import { z } from '../../shared/node_modules/zod';
import type { FaultId, MaintenancePrices, MealItem } from '@phuot/shared';

const priceVnd = z.number().int().positive();

export const maintenanceVndSchema = z
  .object({
    tyre: z.number().int().nonnegative(),
    brake: z.number().int().nonnegative(),
    chain: z.number().int().nonnegative(),
    oil: z.number().int().nonnegative(),
  })
  .strict();

export const maintenanceVnd: MaintenancePrices = maintenanceVndSchema.parse({
  tyre: 80_000,
  brake: 60_000,
  chain: 70_000,
  oil: 100_000,
} satisfies MaintenancePrices);

const mealSchema = z
  .object({
    id: z.string().min(1),
    specialty: z.boolean(),
    priceVnd,
    satiety: z.number().nonnegative(),
    hydration: z.number().nonnegative(),
    stamina: z.number().nonnegative(),
  })
  .strict();

export const economySchema = z
  .object({
    nhoQueBoatVnd: priceVnd,
    fuelPricePerL: priceVnd,
    meals: z.array(mealSchema),
    lodgingPerNightVnd: priceVnd,
    wakeMinuteOfDay: z.number().int().min(0).max(1439),
    repairPriceVnd: z.record(
      z.enum(['flatTyre', 'brakeFade', 'brokenChain', 'overheat']),
      priceVnd,
    ),
    rescueFuelVnd: priceVnd,
    scenicRestMinutes: z.number().int().positive(),
  })
  .strict();

const values = {
  nhoQueBoatVnd: 150_000,
  // Giá xăng vùng cao nhỉnh hơn đồng bằng do vận chuyển tới các huyện xa.
  fuelPricePerL: 25_000,
  meals: [
    // Quán ăn bình dân trên tuyến thường bán cơm/phở khoảng 50 nghìn.
    { id: 'com-pho', specialty: false, priceVnd: 50_000, satiety: 35, hydration: 10, stamina: 5 },
    // Thắng cố là món đặc sản, thường có giá cao hơn bữa ăn phổ thông.
    { id: 'thang-co', specialty: true, priceVnd: 80_000, satiety: 40, hydration: 15, stamina: 10 },
    // Cháo ấu tẩu là đặc sản địa phương, phần ăn có giá khoảng 40 nghìn.
    {
      id: 'chao-au-tau',
      specialty: true,
      priceVnd: 40_000,
      satiety: 25,
      hydration: 20,
      stamina: 10,
    },
    // Trà và nước đóng chai ở điểm du lịch thường khoảng 15 nghìn.
    { id: 'tra', specialty: false, priceVnd: 15_000, satiety: 0, hydration: 35, stamina: 0 },
  ] satisfies (MealItem & { id: string })[],
  // Homestay cơ bản tại Đồng Văn thường khoảng 250 nghìn một đêm.
  lodgingPerNightVnd: 250_000,
  wakeMinuteOfDay: 360,
  repairPriceVnd: {
    // Vá săm ở huyện miền núi có công và vật tư khoảng 50 nghìn.
    flatTyre: 50_000,
    // Sửa phanh cần công căn chỉnh, thường tốn hơn vá săm.
    brakeFade: 120_000,
    // Thay xích gồm phụ tùng và công thay trên đường.
    brokenChain: 150_000,
    // Thay nhớt tại điểm xa tính thêm chi phí vận chuyển vật tư.
    overheat: 100_000,
  } satisfies Record<FaultId, number>,
  // Cứu hộ chở thêm một lít xăng đường đèo cần công di chuyển.
  rescueFuelVnd: 200_000,
  scenicRestMinutes: 30,
};

const parsedEconomy = economySchema.parse(values);
Object.defineProperty(parsedEconomy, 'nhoQueBoatVnd', {
  value: parsedEconomy.nhoQueBoatVnd,
  enumerable: false,
});

export const economy = parsedEconomy;
