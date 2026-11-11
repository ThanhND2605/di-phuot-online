# Thiết kế sự kiện ngẫu nhiên và thời tiết (T10)

## Thời tiết

`Weather = { raining: boolean; fog: boolean }`, đổi theo **khung 2 giờ game** (`slot = floor(clockMin / 120)`).

**Kịch bản theo seed** (`seededWeather(seed, clockMin, distM, fogZoneCenterM)`, mặc định):
- Mưa: `r = nextRandom((seed ^ Math.imul(slot + 1, 0x85ebca6b)) >>> 0).value`; `raining = r < 0.25`.
- Sương: `r2 = nextRandom((seed ^ Math.imul(slot + 1, 0xc2b2ae35)) >>> 0).value`; gần Mã Pí Lèng nghĩa là `|distM − fogZoneCenterM| ≤ 8000`; buổi sáng là phút trong ngày ∈ [300, 540) (05:00–09:00).
  `pFog` = gần & sáng 0.7 · gần & không sáng 0.15 · xa & sáng 0.1 · xa & không sáng 0. `fog = r2 < pFog`.

**Thời tiết thật (tuỳ chọn ở màn chuẩn bị, Open-Meteo, không cần key):**
- `GET https://api.open-meteo.com/v1/forecast?latitude=23.05&longitude=105.25&hourly=precipitation,weather_code&timezone=Asia%2FBangkok&forecast_days=3`
- `parseForecast(json)` (Zod): `hourly.time[]`, `hourly.precipitation[]`, `hourly.weather_code[]` cùng độ dài.
- `forecastWeather(forecast, clockMin)`: ngày 0 của game = ngày đầu dự báo; chỉ số giờ `= floor(clockMin / 60)`; `raining = precipitation ≥ 0.3`; `fog = weather_code ∈ {45, 48}`. Ngoài phạm vi dự báo → `undefined` (dùng kịch bản seed cho giờ đó).
- Lỗi mạng/timeout 5 s/dữ liệu sai → dùng kịch bản seed, hiện ghi chú nhỏ "Không lấy được thời tiết thật". Chỉ gửi tọa độ cố định, không gửi gì của người chơi.

Ảnh hưởng: `raining` → `SimInput.raining` (đã có: mất thể lực nếu không có áo mưa). Sương mù chỉ kích hoạt sự kiện (hình ảnh ở T11). HUD hiện biểu tượng ☀️/🌧/🌫.

## Sự kiện (dữ liệu trong `packages/content/src/events.ts`, schema ở `packages/shared/src/events/schema.ts`)

```ts
type Trigger =
  | { kind: 'random' }                          // tung theo quãng đường
  | { kind: 'fault'; fault: FaultId }           // ngay khi sim phát breakdown tương ứng
  | { kind: 'rainStart' }                       // mưa chuyển từ không → có
  | { kind: 'fogZone' };                        // đang sương mù trong vùng Mã Pí Lèng (1 lần/chuyến)
type Effect =
  | { type: 'money'; delta: number }            // âm = trả tiền; thiếu tiền thì lựa chọn bị khoá
  | { type: 'stamina' | 'satiety' | 'hydration'; delta: number }   // kẹp [0,100]
  | { type: 'fuel'; delta: number }             // kẹp [0, tankL]
  | { type: 'wait'; minutes: number; activity: 'resting' | 'idle' }  // stepSim tại chỗ
  | { type: 'consumeItem'; item: ItemId }
  | { type: 'gainItem'; item: ItemId }          // bỏ qua nếu balo không chứa nổi
  | { type: 'repair'; fault: FaultId };         // bỏ lỗi, bộ phận lên max(cond, 50)
interface Choice { id: string; requires?: ItemId[]; effects: Effect[] }
interface EventDef { id: string; trigger: Trigger; weight: number; maxPerTrip: number; choices: Choice[] }
```
Tên/mô tả sự kiện và lựa chọn nằm trong i18n theo id (`event.<id>.title`, `event.<id>.<choiceId>`).

Bất biến schema: id không trùng, mỗi sự kiện 2–4 lựa chọn, có ít nhất 1 lựa chọn không cần đồ và không tốn tiền (luôn có lối thoát).

## Logic thuần (`packages/shared/src/events/`)

- `availableChoices(def, state, inventory)` → mỗi choice kèm `locked?: { reason: 'missingItem'; item } | { reason: 'insufficientFunds' }`.
- `applyChoice(state, inventory, choice, difficulty, catalog, limits)` → `{ ok: true, state, inventory } | { ok: false, reason }`; áp hiệu ứng theo thứ tự khai báo; không mutate.
- `EventState = { rngSeed: number; lastEventM: number; counts: Record<string, number>; fogSeen: boolean }`; `initEventState(seed)` dùng `rngSeed = (seed ^ 0x27d4eb2f) >>> 0` (tách khỏi RNG hỏng xe của sim).
- `nextEvent(es, ctx, defs, ratePerKm)` với `ctx = { prevDistM, nextDistM, weather, prevWeather, simEvents, fogZone: boolean }` → `{ eventState, event?: EventDef }`. Thứ tự ưu tiên trong một bước:
  1. `fault` khớp breakdown trong `simEvents` (không cần RNG, không tính cooldown).
  2. `rainStart` khi `!prevWeather.raining && weather.raining`.
  3. `fogZone` khi `weather.fog && fogZone && !fogSeen` (đặt `fogSeen`).
  4. `random`: chỉ khi `nextDistM − lastEventM ≥ 5000`; `p = 1 − (1 − ratePerKm)^(Δkm)`; rút 1 số; trúng thì chọn theo `weight` trong các sự kiện random còn lượt (`counts < maxPerTrip`), rút thêm 1 số.
  Có sự kiện thì cập nhật `lastEventM = nextDistM` và `counts`.
- Tần suất `ratePerKm` theo độ khó (content): relaxed 1/30, phuot 1/18, real 1/12.

## Danh sách sự kiện ban đầu

| id | Trigger | Lựa chọn (hiệu ứng chính) |
|---|---|---|
| flat-tyre | fault flatTyre | Tự vá (cần patch-kit: tiêu 1, chờ 20′, sửa) · Gọi thợ vá tới (−150 000, chờ 45′, sửa) · Dắt xe tìm tiệm (không gì) |
| broken-chain | fault brokenChain | Tự nối xích (cần tool-kit: tiêu 1, chờ 30′, sửa) · Gọi xe cứu hộ (−300 000, chờ 90′, sửa) · Dắt xe |
| brake-fade | fault brakeFade | Dừng cho phanh nguội (chờ 30′ nghỉ, sửa) · Chỉnh phanh (cần tool-kit: tiêu 1, chờ 10′, sửa) |
| overheat | fault overheat | Nghỉ cho máy nguội (chờ 40′ nghỉ, sửa) · Đi tiếp chậm (không gì) |
| rain-start | rainStart | Mặc áo mưa (cần raincoat, không tiêu) · Trú mưa ở quán (−20 000, chờ 60′ nghỉ, nước +10) · Đội mưa đi tiếp (thể lực −10) |
| fog-ma-pi-leng | fogZone | Bật đèn đi chậm (chờ 20′ idle) · Mặc áo ấm chờ tan sương (cần warm-jacket, chờ 45′ nghỉ, thể lực +5) · Đi tiếp (thể lực −10) |
| corn-seller | random, weight 3, max 2 | Mua ngô nướng (−20 000, no +20) · Cảm ơn rồi đi |
| tea-invite | random, weight 2, max 2 | Ngồi uống trà (chờ 20′ nghỉ, nước +20, thể lực +5) · Cảm ơn, xin phép đi tiếp |
| photo-kids | random, weight 2, max 1 | Chụp ảnh cùng (cần camera, thể lực +5) · Vẫy tay chào |
| lost-way | random, weight 1, max 1 | Mở bản đồ điện thoại (cần power-bank, không gì) · Hỏi đường bà con (chờ 15′ idle) |

## Đi thuyền sông Nho Quế

Hoạt động trong menu điểm dừng Mã Pí Lèng (không phải sự kiện ngẫu nhiên): `−150 000`, chờ 180′ `resting` (đi thuyền là nghỉ ngơi), nước −10. Thiếu tiền → khoá với lý do. Giá trong `economy.nhoQueBoatVnd`.

## Giao diện

- Có sự kiện: xe dừng, mô phỏng thời gian thực dừng, hiện thẻ sự kiện kiểu chibi (emoji minh hoạ, tiêu đề, mô tả, 2–4 nút). Lựa chọn bị khoá hiện mờ + lý do ("Cần bộ vá săm", "Không đủ tiền"). Chọn xong → toast kết quả → lái tiếp. Bàn phím: Tab giữa các lựa chọn, Enter chọn (không có nút đóng: phải chọn).
- Màn chuẩn bị bước 4 (hoặc 1): công tắc "Dùng thời tiết thật hôm nay ở Hà Giang".
