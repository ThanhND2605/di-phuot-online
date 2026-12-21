# Thiết kế POI và điểm dừng (T08)

## Dữ liệu POI

`PoiSchema` (Zod, `packages/shared/src/poi/schema.ts`):

```ts
type PoiKind = 'fuel' | 'food' | 'lodging' | 'repair';
interface Poi {
  id: string;        // slug, ví dụ "fuel-node-123456"
  osmId: string;     // "node/123456" | "way/..." ; điểm bổ sung tay: "manual/<slug>"
  kind: PoiKind;
  name: string;      // tên OSM (name:vi > name); thiếu tên thì "" (UI tự đặt tên theo loại + km)
  lat: number; lon: number;
  distM: number;     // vị trí chiếu lên tuyến
  offsetM: number;   // khoảng cách vuông góc tới tuyến
}
interface PoiFile { schemaVersion: 1; routeId: string; generatedAt: string; attribution: string[]; pois: Poi[] }
```

Bất biến: `pois` sắp xếp theo `distM` tăng dần, `id` không trùng, `offsetM ≤ 300`.

## Lệnh `pnpm data:poi`

1. Đọc `packages/content/routes/ha-giang.json`.
2. Overpass trong bbox của tuyến (nới 0.01°), lấy node/way (way dùng `center`):
   - fuel: `amenity=fuel`
   - food: `amenity=restaurant|cafe|fast_food`
   - lodging: `tourism=guest_house|hostel|hotel|motel`
   - repair: `shop=motorcycle_repair`, `shop=motorcycle`, `craft=motorcycle_repair`, `service:vehicle:motorcycle=yes`
3. Chiếu từng điểm lên polyline tuyến (dùng hệ tọa độ cục bộ đã có), giữ điểm có `offsetM ≤ 300`.
4. Gộp trùng: cùng `kind` và `|Δ distM| < 100` thì giữ điểm có tên, rồi điểm gần tuyến hơn.
5. Bổ sung tay (`scripts/src/poi-config.ts`, có ghi nguồn/lý do): chỉ khi một loại có khoảng trống quá lớn — fuel > 40 km, food > 30 km, repair > 50 km — hoặc điểm dừng `overnight` (Đồng Văn) không có lodging trong 1 km. Script in báo cáo khoảng trống trước và sau bổ sung.
6. Ghi `packages/content/pois/ha-giang.json` (tất định: cùng đầu vào → cùng file, trừ `generatedAt`), dùng lại cache Overpass như `data:route`.

## Logic thuần (`packages/shared/src/poi/`)

- `nearestPoi(pois, distM, maxAlongM = 80)`: POI có `|poi.distM − distM| ≤ maxAlongM` gần nhất theo `|Δ distM|`, hoà thì `offsetM` nhỏ hơn. Không có → `undefined`.
- `stopAt(stops, distM, radiusM = 200)`: điểm dừng chính gần nhất trong bán kính dọc tuyến.
- `nextStop(stops, distM)`: điểm dừng đầu tiên có `distM > distM + radiusM(200)`.
- **Mở khóa và đi nhanh:** đang đứng ở điểm dừng S (trong 200 m) thì được đi nhanh tới điểm dừng kế tiếp sau S. Không đi lùi.
- `fastTravel(state, fromM, toM, points, difficulty, { speedKmh = 40, stepM = 250 })`:
  - `difficulty.fastTravel = false` → `{ ok: false, reason: 'notAllowed' }`; `toM ≤ fromM` → `'backward'`.
  - Sau `notAllowed` / `backward`, kiểm tra trước khi mô phỏng và trước `insufficientFuel`: `state.faults` không rỗng → `{ ok: false, reason: 'bikeFaulted' }`; `stamina ≤ 0` → `{ ok: false, reason: 'exhausted' }`. State không đổi; nếu vừa hỏng xe vừa kiệt sức thì ưu tiên `bikeFaulted`.
  - Mô phỏng như đã chạy: chia quãng thành bước `stepM` (bước cuối ngắn hơn), mỗi bước gọi `stepSim` với `activity 'riding'`, `speedKmh`, `distanceM` = bước, `realDtS = bước / (speedKmh / 3.6) / TIME_SCALE`, `grade` = độ dốc trung bình của bước theo `elevM` của tuyến, `brake 0`, `roadRoughness 0`, không mưa, `loadKg` truyền vào (mặc định 0).
  - Kiểm tra trước: nếu `fuelCanRunOut` và tổng xăng ước tính (`fuelUsedL` từng bước) > `fuelL` → `'insufficientFuel'`, state không đổi.
  - Dừng sớm ngay sau bước sinh event `breakdown`, `outOfFuel` hoặc `exhausted`: trả `{ ok: true, state, arrivedM, events, interrupted: true }`. Bình thường `arrivedM = toM`, `interrupted: false`. Gọi lại sau `breakdown` / `exhausted` bị chặn bởi `bikeFaulted` / `exhausted` tương ứng cho tới khi sửa hết lỗi / hồi thể lực.
- Hành động tại POI (dùng lại `spend`, `eat`, `refuel`, `repairAtShop`, `stepSim`):
  - `buyMeal(state, item)`: trả tiền rồi ăn; thiếu tiền → `insufficientFunds`, state không đổi.
  - `stayOvernight(state, priceVnd, difficulty, wakeMinuteOfDay = 360)`: trả tiền rồi `stepSim` ngủ (`activity 'sleeping'`, distance 0) đúng `minutesUntil(clockMin, wake)` phút game.
  - `restBreak(state, minutes, difficulty)`: `stepSim` `activity 'resting'` trong `minutes` phút game (miễn phí, dùng ở điểm cảnh quan).

## Giá và thực đơn (`packages/content/src/economy.ts`, kiểm bằng Zod)

| Mục | Giá (VND) | Ghi chú |
|---|---|---|
| Xăng | 25 000 / L | |
| Cơm/phở | 50 000 | no +35, nước +10, thể lực +5 |
| Thắng cố (đặc sản) | 80 000 | no +40, nước +15, thể lực +10, specialty |
| Cháo ấu tẩu (đặc sản) | 40 000 | no +25, nước +20, thể lực +10, specialty |
| Nước/trà | 15 000 | nước +35 |
| Homestay | 250 000 / đêm | ngủ đến 06:00 |
| Vá săm (flatTyre) | 50 000 | |
| Sửa phanh (brakeFade) | 120 000 | |
| Thay xích (brokenChain) | 150 000 | |
| Thay nhớt (overheat) | 100 000 | |
| Gọi người tiếp xăng | 200 000 | +1 L |

## Giao diện (web)

- Đến gần POI (`nearestPoi`) hoặc điểm dừng (`stopAt`) và tốc độ < 15 km/h: hiện gợi ý "Nhấn E để ghé <tên>".
- Nhấn E: dừng xe, mở menu theo loại (đổ xăng / thực đơn / ngủ homestay / sửa xe; điểm dừng chính: nghỉ chân 30 phút, đi nhanh tới điểm kế tiếp). Esc hoặc nút Đóng để tiếp tục.
- Nút đi nhanh bị khóa và hiện lý do theo thứ tự ưu tiên: độ khó Thật, xe đang hỏng (sửa trước), kiệt sức (nghỉ trước); mọi lý do qua i18n Việt / Anh.
- Hết xăng giữa đường: nút "Gọi người tiếp xăng" (`callRescue`).
- Mini-map: chấm nhỏ cho POI theo loại.
- Phong cách theo HUD T07; mọi chữ qua i18n.

## Mẫu phong cách công trình

Công trình procedural dùng bảng pastel cream/mint/coral/blue trong `world/buildings/style.ts`:
 tường thấp 2,2 m, mái lớn với diềm dày 0,42 m và đỉnh thu nhỏ tạo cảm giác vát.
Footprint là nửa chiều rộng/sâu của catalog; mọi chi tiết phải nằm trong giới hạn đó.
Mặt tiền là +Z cục bộ; từ heading route-local đổi sang Three bằng `Math.PI - headingRad`.
Nền đá neo dưới điểm đất thấp nhất của chín mẫu footprint; bệ kéo lên mặt sàn cao hơn mép đất
cao nhất để che dốc và tránh đất xuyên bàn ghế. Chờ đủ terrain mới hiện.
Biển tròn nhỏ 65% ở `placement.sign`; biển thị trấn và POI chưa có model giữ nguyên.

Cột bơm, nồi, trà và hình học bàn ghế dùng trực tiếp `createProp` của T30; bàn ghế đổi
sang màu nhựa pastel riêng trong tài nguyên model. Bake màu vào vertex rồi gộp phần chính
và chi tiết thành InstancedMesh dùng Lambert, không tạo vật liệu cho từng POI.
Bộ bàn ghế phụ, trà và gân mái ẩn khi SceneryDetail ≤ 0,5; luôn giữ một bộ bàn ghế, silhouette và vật cản.
Để thêm model: bổ sung factory và khóa vào `buildingModels`, dùng kích thước catalog,
kiểm tra footprint và hướng mặt tiền; cùng danh sách hỗ trợ điều khiển biển, vật cản và exclusion.
Không dùng random để các thành viên nhìn cùng bố cục.

Homestay dùng tường đất vàng nâu, mái ngói xám có gờ và hiên gỗ; tiệm sửa xe dùng mái tôn pastel, lốp và hộp đồ nghề T30. Đèn lồng, chậu hoa, rào đá và gân mái tôn thuộc phần chi tiết (ẩn khi SceneryDetail ≤ 0,5).
