# Thiết kế màn chuẩn bị (T09)

Luồng: mở `/` → màn chuẩn bị phủ lên cảnh 3D (thấy TP Hà Giang phía sau) → 4 bước: **Độ khó → Thuê xe & bảo dưỡng → Xếp balo → Xác nhận ngân sách** → "Lên đường" thì mới lái được.
Tham số chơi thử (`?km=`, `?fuel=`, `?difficulty=`, `?seed=`, `?fly=1`, `?skipPrep=1`) bỏ qua màn chuẩn bị với cấu hình mặc định (Wave, không mua gì, xe bảo dưỡng đủ 100%) để test và chơi thử nhanh.

## Kiểu dữ liệu (`packages/shared/src/prep/types.ts`)

```ts
type ItemId = 'raincoat' | 'patch-kit' | 'tool-kit' | 'fuel-can' | 'water' | 'dry-food'
            | 'warm-jacket' | 'first-aid' | 'power-bank' | 'camera';
interface ItemDef { id: ItemId; priceVnd: number; volumeL: number; weightKg: number; maxCount: number; consumable: boolean }
type Inventory = Partial<Record<ItemId, number>>;      // số lượng > 0, không có key = 0
interface PackLimits { volumeL: number; weightKg: number }   // 40 L, 15 kg
interface BikeOption {
  id: 'wave' | 'exciter' | 'xr150';
  rentalVnd: number;                    // thuê trọn chuyến
  params: MotorbikeParams;              // tốc độ, tăng tốc…
  fuelMul: number; wearMul: number;     // nhân vào hệ số độ khó
}
type MaintenancePrices = Record<PartId, number>;
```

## Logic thuần (`packages/shared/src/prep/logic.ts`)

- `packTotals(inv, catalog) → { volumeL, weightKg, priceVnd, count }`.
- `addItem(inv, id, catalog, limits) → { ok: true, inventory } | { ok: false, reason: 'unknownItem' | 'maxCount' | 'overVolume' | 'overWeight' }` (thêm 1 cái). `removeItem(inv, id)` bớt 1, về 0 thì xoá key; không có thì trả nguyên.
- `rentalCondition(seed) → BikeCondition`: `s = (seed ^ 0x9e3779b9) >>> 0`; rút 4 số bằng `nextRandom` theo thứ tự tyre, brake, chain, oil; mỗi bộ phận = `70 + floor(value × 31)` (số nguyên 70–100).
- `maintenanceCost(parts: PartId[], prices)`: tổng giá, bỏ trùng.
- `effectiveDifficulty(difficulty, bike)`: bản sao với `fuelMul × bike.fuelMul`, `wearMul × bike.wearMul`.
- `finalizePrep({ difficulty, seed, startWeekday, bike, maintain, inventory, catalog, limits, maintenancePrices })`:
  - Kiểm tra balo không vượt giới hạn (→ `overVolume` / `overWeight`), mọi item có trong catalog (→ `unknownItem`).
  - Tổng chi = `bike.rentalVnd + maintenanceCost + packTotals.priceVnd`; vượt `difficulty.startMoneyVnd` → `insufficientFunds`.
  - Thành công: `state = createInitialState(difficulty, seed, startWeekday)` với `bike` = `rentalCondition(seed)` rồi các bộ phận trong `maintain` lên 100, `moneyVnd = startMoneyVnd − tổng chi`. Trả `{ ok: true, state, inventory, loadKg: packTotals.weightKg, difficulty: effectiveDifficulty(...), params: bike.params }`.
- `useItem(state, inv, id) → { ok: true, state, inventory } | { ok: false, reason: 'notInBag' | 'notUsable' | 'notFaulted' | 'tankFull' }` (đồ tiêu hao bớt 1 khi thành công):
  - water: nước +40 · dry-food: no +25, thể lực +5 · first-aid: thể lực +15 (dùng `eat`, specialty false)
  - fuel-can: +1 L (kẹp bình); bình đầy → `tankFull`
  - patch-kit: `repairWithKit(flatTyre)`; không thủng → `notFaulted`
  - tool-kit: sửa `brokenChain` nếu có, không thì `brakeFade`; không có → `notFaulted`
  - raincoat, warm-jacket, power-bank, camera: `notUsable` (đồ dùng thụ động)
- `hasItem(inv, id)`: `(inv[id] ?? 0) > 0`. Áo mưa → `hasRaincoat` khi tạo SimInput.

## Dữ liệu (`packages/content`)

**Balo** (`items.ts`), giới hạn 40 L / 15 kg:

| id | Tên | Giá | Thể tích | Nặng | Tối đa | Tiêu hao |
|---|---|---:|---:|---:|---:|---|
| raincoat | Áo mưa bộ | 60 000 | 2 L | 0.5 kg | 1 | không |
| patch-kit | Bộ vá săm | 80 000 | 1 L | 0.6 kg | 3 | có |
| tool-kit | Bộ dụng cụ | 150 000 | 2 L | 1.5 kg | 2 | có |
| fuel-can | Can xăng 1 L | 45 000 | 1.5 L | 1.2 kg | 3 | có |
| water | Nước 1,5 L | 15 000 | 1.5 L | 1.6 kg | 4 | có |
| dry-food | Lương khô | 30 000 | 1 L | 0.4 kg | 5 | có |
| warm-jacket | Áo ấm | 250 000 | 6 L | 1.2 kg | 1 | không |
| first-aid | Túi cứu thương | 70 000 | 1 L | 0.3 kg | 2 | có |
| power-bank | Sạc dự phòng | 200 000 | 0.5 L | 0.4 kg | 1 | không |
| camera | Máy ảnh | 0 | 1 L | 0.8 kg | 1 | không |

**Xe thuê** (`bikes.ts`), dựa trên `defaultMotorbike`:

| id | Xe | Thuê | Tốc độ tối đa | Tăng tốc | gradeSpeedFactor | fuelMul | wearMul |
|---|---|---:|---:|---:|---:|---:|---:|
| wave | Wave 110 (xe số) | 300 000 | 16.7 m/s | 1.5 | 3 | 1.0 | 1.0 |
| exciter | Exciter 150 (côn tay) | 500 000 | 22.2 m/s | 2.2 | 3 | 1.25 | 1.0 |
| xr150 | XR150 (địa hình) | 900 000 | 19.4 m/s | 1.9 | 2 | 1.35 | 0.7 |

**Bảo dưỡng** (`economy.maintenanceVnd`): lốp 80 000, phanh 60 000, xích 70 000, nhớt 100 000.

## Trong game

- Phím `Tab` (và nút trên HUD): bảng balo — danh sách đồ, nút "Dùng" cho đồ dùng được, tổng thể tích/cân nặng. Mở balo dừng xe, chặn lái và dừng thời gian thực như menu điểm dừng.
- `loadKg` từ balo đưa vào SimInput (tốn xăng hơn khi nặng); áo mưa → `hasRaincoat`.
