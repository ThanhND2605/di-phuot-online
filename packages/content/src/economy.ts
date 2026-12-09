import { economySchema, maintenanceVndSchema } from '@phuot/shared';
import type { FaultId, MaintenancePrices } from '@phuot/shared';

export { economySchema, maintenanceVndSchema };

export const maintenanceVnd: MaintenancePrices = maintenanceVndSchema.parse({
  tyre: 80_000,
  brake: 60_000,
  chain: 70_000,
  oil: 100_000,
} satisfies MaintenancePrices);

// Tại sao: khoảng ±20% quanh giá cũ, làm tròn hai đầu tới 5.000đ gần nhất,
// cho phép giá ăn/ngủ dao động mà vẫn giữ mức chi tiêu quen thuộc.
const values = {
  nhoQueBoatVnd: 150_000,
  // Giá xăng vùng cao nhỉnh hơn đồng bằng do vận chuyển tới các huyện xa.
  fuelPricePerL: 25_000,
  meals: [
    // Quán ăn bình dân trên tuyến thường bán cơm/phở khoảng 50 nghìn.
    {
      id: 'com-pho',
      specialty: false,
      priceRangeVnd: [40_000, 60_000],
      satiety: 35,
      hydration: 10,
      stamina: 5,
    },
    // Thắng cố là món đặc sản, thường có giá cao hơn bữa ăn phổ thông.
    {
      id: 'thang-co',
      specialty: true,
      priceRangeVnd: [65_000, 95_000],
      satiety: 40,
      hydration: 15,
      stamina: 10,
    },
    // Cháo ấu tẩu là đặc sản địa phương, phần ăn có giá khoảng 40 nghìn.
    {
      id: 'chao-au-tau',
      specialty: true,
      priceRangeVnd: [30_000, 50_000],
      satiety: 25,
      hydration: 20,
      stamina: 10,
    },
    // Trà và nước đóng chai ở điểm du lịch thường khoảng 15 nghìn.
    {
      id: 'tra',
      specialty: false,
      priceRangeVnd: [10_000, 20_000],
      satiety: 0,
      hydration: 35,
      stamina: 0,
    },
  ],
  // Homestay cơ bản tại Đồng Văn thường khoảng 250 nghìn một đêm.
  lodgingRangeVnd: [200_000, 300_000],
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
