# Thiết kế hệ thống mô phỏng (T06)

Hợp đồng cho `packages/shared/src/sim/`. Mọi hàm là hàm thuần: không đọc giờ hệ thống, không `Math.random`, không import React/Three. Số ngẫu nhiên đi qua `rngSeed` trong state.

## Đơn vị và quy ước

- Khoảng cách: mét thật trên tuyến (hình học 1:1). Tốc độ: km/h thật hiển thị trên đồng hồ.
- Thời gian trong game: `TIME_SCALE = 3` (bằng `SPEED_SCALE`). 1 giây chơi = 3 giây trong game. Giờ game của một bước: `gameH = realDtS * TIME_SCALE / 3600`.
- Phần trăm (thể lực, no, nước, tình trạng xe): số thực trong [0, 100].
- Tiền: số nguyên VND, không bao giờ âm.
- Hệ số độ khó đặt trong `packages/content/src/difficulty.ts`. Hằng số vật lý cơ bản (bình xăng, mức tiêu hao gốc…) export từ `sim` dưới dạng `SIM_CONSTANTS`.

## Kiểu dữ liệu (`sim/types.ts`)

```ts
export type Activity = 'riding' | 'idle' | 'resting' | 'sleeping';
export type PartId = 'tyre' | 'brake' | 'chain' | 'oil';
export type FaultId = 'flatTyre' | 'brakeFade' | 'brokenChain' | 'overheat';
export type DifficultyId = 'relaxed' | 'phuot' | 'real';

export interface BikeCondition { tyre: number; brake: number; chain: number; oil: number }

export interface SimState {
  clockMin: number;     // phút game kể từ 00:00 ngày 0
  startWeekday: number; // 0 = Chủ nhật … 6 = Thứ bảy, của ngày 0
  fuelL: number;
  stamina: number;
  satiety: number;      // no (100 = no căng)
  hydration: number;    // nước (100 = đủ nước)
  bike: BikeCondition;
  faults: FaultId[];    // hỏng đang có, không trùng, theo thứ tự xảy ra
  moneyVnd: number;
  rngSeed: number;      // uint32
  odometerM: number;
}

export interface SimInput {
  realDtS: number;       // ≥ 0
  distanceM: number;     // ≥ 0, quãng đường đi được trong bước
  speedKmh: number;      // ≥ 0, tốc độ trung bình trong bước
  grade: number;         // độ dốc (0.1 = lên 10%, -0.1 = xuống 10%), hữu hạn
  brake: number;         // [0, 1]
  roadRoughness: number; // [0, 1], 0 = đường tốt
  raining: boolean;
  hasRaincoat: boolean;
  activity: Activity;
  loadKg: number;        // ≥ 0, khối lượng balo
}

export interface DifficultyParams {
  id: DifficultyId;
  fuelMul: number; staminaMul: number; hungerMul: number; wearMul: number; failureMul: number;
  fuelCanRunOut: boolean; failuresEnabled: boolean; fastTravel: boolean;
  startMoneyVnd: number;
}

export type SimEvent =
  | { type: 'outOfFuel' }
  | { type: 'exhausted' }
  | { type: 'breakdown'; fault: FaultId };

export interface RideLimits { maxSpeedKmh: number; brakeMul: number; steerShake: number; visionBlur: number }
export type SimResult = { ok: true; state: SimState } | { ok: false; reason: 'insufficientFunds' | 'notFaulted' | 'tankFull' };
```

`DifficultyParamsSchema` (Zod) kiểm tra: các hệ số ≥ 0 và hữu hạn, `startMoneyVnd` là số nguyên ≥ 0.

## Hằng số (`SIM_CONSTANTS`)

| Tên | Giá trị | Ý nghĩa |
|---|---|---|
| `tankL` | 4 | Bình xăng |
| `baseFuelLPer100Km` | 2.7 | 4 L ≈ 148 km ở 40 km/h, đường bằng, không tải |
| `relaxedFuelFloorL` | 0.4 | Thư giãn: xăng không xuống dưới mức này |
| `pushSpeedKmh` | 4 | Tốc độ dắt xe |
| `startClockMin` | 420 | Xuất phát 07:00 ngày 0 |
| `nightStartMin` / `nightEndMin` | 1110 / 330 | Đêm từ 18:30 đến trước 05:30 |
| `rescueFuelL` | 1 | Lượng xăng khi gọi người giúp |

## Đồng hồ

- `advanceClock(clockMin, realDtS)` = `clockMin + realDtS * TIME_SCALE / 60`.
- `timeOfDay(clockMin)` → `{ day, hour, minute }` (day = floor(clockMin / 1440); hour, minute là số nguyên, phút làm tròn xuống).
- `isNight(clockMin)`: phút trong ngày `< 330` hoặc `≥ 1110`.
- `weekday(state)` = `(startWeekday + day) mod 7`. Chợ phiên Đồng Văn: Chủ nhật (0).
- `minutesUntil(clockMin, targetMinuteOfDay)`: số phút đến lần kế tiếp (lớn hơn 0, tối đa 1440) giờ đó xuất hiện. Dùng để ngủ đến sáng.

## Xăng

`fuelUsedL(input, difficulty)` = `distanceKm × 2.7 / 100 × speedFactor × gradeFactor × loadFactor × fuelMul`, với:
- `speedFactor = 1 + 0.5 × ((v − 40) / 40)²` (tiết kiệm nhất ở 40 km/h; 60 km/h → 1.125; 0 km/h → 1.5).
- `gradeFactor = clamp(1 + 8 × grade, 0.4, 2.5)` (lên 10% → 1.8; xuống 10% → 0.4).
- `loadFactor = 1 + 0.005 × loadKg` (20 kg → 1.1).
- `distanceM = 0` → 0 L (không tính tiêu hao khi đứng yên).

Áp dụng: `fuelL = max(floor, fuelL − used)`, với `floor = 0` nếu `fuelCanRunOut`, ngược lại `min(fuelL, 0.4)` (không bao giờ làm tăng xăng). Khi xăng chuyển từ > 0 về đúng 0 trong bước: phát event `outOfFuel` (một lần).

## Cơ thể (thể lực, no, nước)

Theo giờ game `gameH` của bước:
- Thể lực: `riding` −6/h, `idle` −1/h, `resting` +15/h, `sleeping` +12.5/h (ngủ 8 h hồi từ 0 lên 100).
- Hệ số chỉ nhân vào **mức giảm** (riding, idle), không nhân vào mức hồi: `staminaMul × (mưa và không có áo mưa ? 1.5 : 1) × (đêm ? 1.25 : 1) × (satiety < 30 ? 1.5 : 1) × (hydration < 30 ? 1.5 : 1) × (1 + roadRoughness)`. Đêm, no, nước xét theo state **đầu bước**.
- No: −8/h; nước: −12/h. Khi `sleeping` nhân 0.5. Nhân `hungerMul`.
- Tất cả kẹp trong [0, 100]. Thể lực chuyển từ > 0 về 0: event `exhausted` (một lần).
- `eat(state, food)` với `food = { satiety, hydration, stamina, specialty }` (các số ≥ 0): cộng vào, `specialty` (đặc sản) nhân 1.5 mọi mức cộng, kẹp 100.

## Xe

Hao mòn mỗi km (nhân `wearMul`), trừ vào tình trạng, kẹp ≥ 0:
- tyre 0.1, chain 0.08, oil 0.15
- brake `0.05 + 1.0 × brake × (1 + 10 × max(0, −grade))`

Hỏng ngẫu nhiên (bỏ qua hoàn toàn nếu `failuresEnabled = false`; khi đó `rngSeed` không đổi):
- Xác suất mỗi km của một bộ phận: `pKm = 0.0015 × failureMul × (1 + 3 × (1 − cond / 100))`; riêng phanh nhân thêm `(1 + 10 × brake × max(0, −grade))`. `cond` là tình trạng **sau** hao mòn của bước.
- Xác suất trong bước: `p = 1 − (1 − pKm)^distanceKm`, kẹp [0, 1].
- Với mỗi bộ phận theo thứ tự `tyre, brake, chain, oil`, nếu chưa hỏng và `distanceM > 0`: rút một số ngẫu nhiên `r` từ RNG; nếu `r < p` thì thêm lỗi tương ứng (`tyre→flatTyre`, `brake→brakeFade`, `chain→brokenChain`, `oil→overheat`) và phát event `breakdown`.
- RNG: mulberry32, `nextRandom(seed) → { value ∈ [0, 1), seed }`. Cùng state và input thì cùng kết quả.

Sửa:
- `repairWithKit(state, fault)`: bỏ lỗi, bộ phận lên `max(cond, 50)`. Không có lỗi đó → `{ ok: false, reason: 'notFaulted' }`. (Trừ đồ trong balo là việc của T09.)
- `repairAtShop(state, fault, priceVnd)`: trả tiền, bỏ lỗi, bộ phận lên 100. Thiếu tiền → `insufficientFunds`, state không đổi.

## Giới hạn khi lái (`rideLimits(state)`)

- `maxSpeedKmh`: `Infinity`, lấy nhỏ nhất của: hết xăng (`fuelL = 0`) → 4; `brokenChain` → 4; `flatTyre` → 10; `overheat` → 25.
- `brakeMul`: 1, `brakeFade` → 0.5.
- `steerShake = stamina < 30 ? (30 − stamina) / 30 : 0`; `visionBlur = stamina < 20 ? (20 − stamina) / 20 : 0`.

## Tiền

- `spend(state, amount)`: `amount` nguyên ≥ 0; thiếu tiền → `insufficientFunds`.
- `refuel(state, liters, pricePerL)`: mua `min(liters, tankL − fuelL, moneyVnd / pricePerL)` lít, trả `min(moneyVnd, ceil(lít × giá))` (làm tròn lên để chia nhỏ giao dịch không bao giờ được xăng miễn phí). Bình đầy → `tankFull`. Không đủ tiền mua chút nào → `insufficientFunds`.
- `callRescue(state, priceVnd)`: đủ tiền thì +1 L (kẹp bình), trừ tiền; không thì `insufficientFunds`.

## Bước mô phỏng

`stepSim(state, input, difficulty) → { state, events }`, thứ tự: đồng hồ, xăng, cơ thể, xe (hao mòn rồi hỏng), `odometerM += distanceM`. Không sửa state cũ (trả object mới).

Ném `RangeError` khi: số không hữu hạn, `realDtS < 0`, `distanceM < 0`, `speedKmh < 0`, `loadKg < 0`, `brake` hoặc `roadRoughness` ngoài [0, 1], hoặc `distanceM > 0` mà `activity ≠ 'riding'`.

Nghỉ hoặc ngủ ở homestay: gọi `stepSim` với `distanceM = 0`, `activity = 'sleeping'` và `realDtS = phút × 60 / TIME_SCALE`.

`createInitialState(difficulty, seed, startWeekday)`: bình đầy, thể lực 100, no 80, nước 80, xe 100 hết, không lỗi, tiền `startMoneyVnd`, đồng hồ 07:00 ngày 0, odometer 0.

## Độ khó (`packages/content/src/difficulty.ts`)

| | relaxed | phuot | real |
|---|---|---|---|
| fuelMul | 0.8 | 1 | 1.25 |
| staminaMul | 0.5 | 1 | 1.3 |
| hungerMul | 0.6 | 1 | 1.2 |
| wearMul | 0.5 | 1 | 1.5 |
| failureMul | 0 | 1 | 2 |
| fuelCanRunOut | false | true | true |
| failuresEnabled | false | true | true |
| fastTravel | true | true | false |
| startMoneyVnd | 3 000 000 | 2 000 000 | 1 500 000 |

Đổi độ khó khi đang chơi: `stepSim` nhận `difficulty` mỗi bước, state không lưu độ khó.

## Tính chất phải luôn đúng (property test bằng fast-check)

- Xăng, tiền không bao giờ âm; xăng không vượt bình; tiêu hao xăng không làm tăng xăng.
- Lên dốc tốn xăng hơn xuống dốc; balo nặng tốn hơn balo nhẹ (cùng điều kiện, distance > 0).
- Thể lực, no, nước, tình trạng xe luôn trong [0, 100].
- `riding` giảm thể lực nhiều hơn `idle`; `real` giảm nhiều hơn `phuot`, `phuot` hơn `relaxed`.
- `relaxed` không bao giờ hết xăng và không bao giờ hỏng xe.
- Đồng hồ và odometer không giảm.
- Tất định: cùng state, input, difficulty thì cùng kết quả.
