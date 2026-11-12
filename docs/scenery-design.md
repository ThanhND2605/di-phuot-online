# Thiết kế cảnh vật, địa danh, bầu trời (T11)

Mục tiêu: người từng đi Hà Giang nhìn là nhận ra. Model **dựng bằng code** (hình khối low-poly, phong cách chibi nhưng tỉ lệ và màu theo ảnh thật), không tải GLB: không tăng dung lượng, không vướng bản quyền, chỉnh được cho đúng kiểu nhà trình tường, núi đá tai mèo, Dinh thự họ Vương. Không thêm dependency (được dùng `three`, `@react-three/drei` đã có).

## 1. Đặt cảnh vật (logic thuần, `packages/shared/src/scenery/placement.ts`)

```ts
type SceneryKind = 'karst' | 'terrace' | 'tree' | 'corn' | 'house';
interface ScenerySpawn { kind: SceneryKind; x: number; z: number; y: number; rotY: number; scale: number }
interface PlacementInput {
  tile: TerrainTile;                 // toạ độ thế giới như terrain hiện có
  road: readonly Vec2[];             // polyline tuyến đường gần tile (toạ độ thế giới)
  seed: number;
  exclusions?: readonly { x: number; z: number; radiusM: number }[];  // quanh địa danh
}
placeScenery(input: PlacementInput): ScenerySpawn[]
```

Quy tắc (hằng số export để test và hiển thị dùng chung):
- Ứng viên trên lưới `SCENERY_CELL_M = 16` m trong tile (32×32; ban đầu là 32 m nhưng chơi thử thấy quá thưa), mỗi ô lệch ngẫu nhiên trong ô. RNG mỗi ô: `nextRandom` từ `hash(seed, tile.coord.ix, tile.coord.iy, cellIndex)` để **cùng tile + seed → cùng kết quả**, không phụ thuộc thứ tự tải tile (nhóm bạn thấy giống nhau).
- `d` = khoảng cách ngang tới polyline đường; `slope` = độ dốc địa hình tại điểm (từ lưới độ cao tile, |∇h|).
- `d < ROAD_CLEAR_M (14)` → không đặt gì. Trong `exclusions` → không đặt gì.
- Chọn loại theo thứ tự (lần lượt rút số, trúng thì dừng):
  - `house`: `15 ≤ d ≤ 70`, `slope < 0.3`, p = 0.08 (nhà trình tường tụ dọc đường).
  - `corn`: `d ≤ 250`, `slope < 0.35`, p = 0.1.
  - `terrace`: `30 ≤ d ≤ 500`, `0.15 ≤ slope ≤ 0.7`, p = 0.09 (ruộng bậc thang trên sườn vừa).
  - `karst`: `d ≥ 25`, (`slope > 0.45` hoặc `d > 200`), p = 0.12 (đá tai mèo xám trên sườn dốc, xa đường).
  - `tree`: `slope < 0.9`, p = 0.05 ngoài bãi trống → 0.6 trong mảng rừng. Mảng rừng lấy từ `forestDensity(seed, x, z)` ∈ [0,1]: nhiễu trơn theo toạ độ thế giới, ô lưới `FOREST_PATCH_M = 128` m, liên tục qua mép tile; p = 0.05 + 0.55·smoothstep(0.4, 0.6, forest). Nhờ vậy sườn núi có mảng rừng dày xen bãi trống thay vì cây rải đều.
- `y` = độ cao địa hình tại (x, z) (`sampleTileHeightM`). `rotY ∈ [0, 2π)`, `scale ∈ [0.7, 1.3]`. Nhà xoay mặt về phía đường (rotY hướng tới điểm gần nhất trên đường, ±0.2 rad).
- Tối đa `MAX_SPAWNS_PER_TILE = 640` (trần an toàn; dữ liệu thật trung bình ~410 mỗi tile, cao nhất ~600).

## 2. Bầu trời ngày/đêm (logic thuần, `packages/shared/src/scenery/sky.ts`)

`skyAt(clockMin) → { dayFactor, sunElevationRad, sunAzimuthRad, skyColor, horizonColor, fogColor, sunIntensity, ambientIntensity, starsOpacity }`
- Phút trong ngày `m = clockMin mod 1440`. Mặt trời mọc 06:00 (360), lặn 18:00 (1080); `sunElevationRad = sin(π·(m−360)/720)·(70° in rad)` (âm ban đêm).
- `sunAzimuthRad`: mọc hướng đông, lặn hướng tây (π/2 lúc 06:00 → 3π/2 lúc 18:00 tuyến tính theo phút, đi qua phía nam lúc trưa); quy ước hướng tự chọn nhưng ghi rõ.
- `dayFactor = smoothstep(−0.1, 0.15, sunElevationRad)` ∈ [0,1]; 12:00 → 1; 00:00 → 0.
- Màu (hex `#rrggbb`) nội suy tuyến tính theo kênh giữa đêm `#0b1530`, bình minh/hoàng hôn (khi |elevation| < 0.15: horizon `#f2a65a`), ngày `#8ec9ec`. `starsOpacity = 1 − dayFactor`.
- `sunIntensity = 1.5·dayFactor`, `ambientIntensity = 0.35 + 1.65·dayFactor` (đêm không đen kịt).

`weatherVisual(weather, dayFactor) → { rainDrops, fogNear, fogFar }`: trời quang `0, 700, 1500` (như hiện tại); mưa `RAIN_DROPS = 2500, 300, 900`; sương `0, 40, 260` (sương thắng mưa về tầm nhìn: lấy near/far nhỏ hơn, giữ rainDrops nếu mưa).

## 3. Hiển thị (`apps/web/src/world/`)

- Cảnh vật sinh theo **block terrain** đã có (cùng streamer, cùng vòng đời tải/huỷ), mỗi loại một `InstancedMesh` mỗi block. Không chặn `areaReady`: cảnh vật hiện sau địa hình cũng được.
- Grounding chỉ lấy mẫu mesh của tile sở hữu để không phụ thuộc thứ tự tải hàng xóm: bỏ piece có tâm ngoài tile; kẹp mẫu phụ của karst/terrace vào biên tile trước khi lấy cao độ.
- Hình dạng (hình khối đơn giản, flat shading, màu theo ảnh thật):
  - **karst**: cụm 2–4 chóp đá vôi xám `#8a8c88` nhọn, lởm chởm (cone méo), chân có bụi xanh.
  - **terrace**: 4–6 bậc phẳng xếp tầng theo sườn, mép bậc nâu đất, mặt lúa xanh `#7fb24a`.
  - **corn**: ô ngô xanh vàng thấp giữa hốc đá.
  - **house**: nhà trình tường H'Mông: tường đất vàng nâu `#c8a272`, mái ngói âm dương xám `#5b5f63` hai mái dốc, cửa gỗ tối.
  - **tree**: thông/pơ mu tán nón xanh đậm, thỉnh thoảng cây tròn.
- Ngân sách: ≤ 12 draw call cảnh vật cho mỗi block; giữ 60 fps laptop (đo bằng FpsMeter hiện có).
- Tự giảm chi tiết (`scenery-detail.ts`): nếu hơn 80% khung hình trong một cửa sổ 3 giây chậm hơn 40 ms (dưới ~25 fps), chỉ vẽ 1/2 rồi 1/4 số cây, bụi, đá; nhà, nương ngô, ruộng bậc thang luôn giữ. Chỉ giảm, không tăng lại trong phiên (tránh dao động). `data-scenery-detail` cho biết mức hiện tại. Lý do: cảnh dày gấp ~3 làm trình duyệt không có GPU (CI) và máy yếu tụt khung hình.
- Bầu trời: drei `<Sky>` theo hướng mặt trời từ `skyAt`, `<Stars>` theo `starsOpacity`, đèn hemisphere/directional theo intensity, màu `fog` theo `fogColor`, near/far theo `weatherVisual`. Ban đêm bật đèn pha xe (SpotLight gắn xe).
- Mưa: một `InstancedMesh` vạch mưa mảnh quanh camera (hộp ~60 m), rơi theo thời gian thực, số hạt = `rainDrops`; tắt hẳn khi 0.

## 4. Địa danh (`packages/content/src/landmarks.ts` + `apps/web/src/world/landmarks/`)

```ts
interface LandmarkDef { id: string; stopId?: string; lat: number; lon: number; headingDeg: number; exclusionM: number; source: string }
```
| id | Vị trí | Model (theo ảnh thật) |
|---|---|---|
| cong-troi-quan-ba | stop `cong-troi-quan-ba` | Chòi ngắm cảnh 2 tầng mái cong trên đỉnh đèo, bia đá "Cổng trời Quản Bạ", lan can nhìn xuống thung lũng Tam Sơn |
| nui-doi-co-tien | toạ độ thật từ OSM (natural=peak/hill "Núi Đôi", Tam Sơn), ghi nguồn | Hai đồi tròn cân đối cao ~80–100 m giữa ruộng, phủ cỏ xanh, chân là ruộng |
| dinh-thu-ho-vuong | stop `dinh-thu-ho-vuong` | Tường đá bao quanh, cổng chính, 3 dãy nhà 2 tầng nối tiếp theo trục, mái ngói âm dương xám, hàng cây pơ mu cao phía trước |
| ma-pi-leng | stop `ma-pi-leng` | Đài/chòi ngắm cảnh bên vực, bia "Con đường Hạnh Phúc", lan can đá; vực sông Nho Quế là địa hình thật |

Đặt theo toạ độ thật (chiếu qua hệ toạ độ thế giới hiện có), cao độ = địa hình tại chỗ; không đặt đè lên lòng đường (đẩy ra ≥ 12 m nếu cần). Mỗi địa danh ≤ 3000 tam giác.

## 5. Ngắm cảnh (`apps/web/src/ride/look-around.ts`)

- Kéo chuột hoặc chạm-kéo trên khung 3D để xoay camera quanh xe (ngang 0,006 rad/px, không giới hạn; dọc 0,003 rad/px, kẹp trong [−0,2; 0,45] rad, kéo xuống = nâng camera để nhìn xuống vực ~30°). Phím `Z`/`C` xoay trái/phải 1,6 rad/s.
- Đang đỗ: góc nhìn giữ nguyên. Đang chạy (> 1 m/s): thả tay 1,5 giây thì camera tự trở về sau xe (để không lái mù).
- Logic thuần `stepLook` có unit test; `ChaseCamera` chỉ áp góc vào cần camera đã làm mượt. Gắn `data-look-yaw` (độ) cho e2e.

## 6. Tham số chơi thử

`?hour=<0–23>` (giờ bắt đầu) và `?weather=clear|rain|fog` (ép thời tiết hiển thị và sự kiện) để test/chụp ảnh. Gắn `data-sky-day`, `data-rain-drops`, `data-scenery-instances`, `data-landmarks-visible` lên phần tử thế giới cho e2e.

## 7. Sông

- Nguồn OSM `waterway=river`, dựng dữ liệu bằng `pnpm data:water`.
- Mức nước lấp tới bờ thấp, chặn mức nâng ở 20 m; trong khoảng 32 m + nửa bề rộng sông tới đường, trần nước nằm dưới mặt đường 1,5 m.
- Dựng một ribbon cho cả run rồi chia thành mảnh ≤ 32 đoạn, giữ chung cặp đỉnh biên để không hở ở khúc cong. Màu ngọc `#19a38c`, vật liệu Lambert đặc, chịu sương hiện có.
- Mảnh chỉ hiện khi tile địa hình tại điểm giữa đã tải; Three tự frustum-cull từng mảnh. `data-water-pieces` đếm mảnh được bật theo tile (trước frustum culling).

## Ngày đêm và bóng

Phần hiển thị dùng trực tiếp `skyAt(shownClock)`: sáu keyframe theo độ cao mặt trời,
đỉnh 50°, màu đèn theo `sunColor`, hemisphere pha `skyColor`. Mục 2 phía trên là
đặc tả lịch sử; công thức hiện hành nằm trong `packages/shared/src/scenery/sky.ts`.
Đĩa billboard 2,8° và quầng gradient khoảng 12° theo camera, vẫn bị địa hình che;
ẩn dưới chân trời và khi mưa/sương. Đĩa cũ của shader Sky bị loại để tránh hai mặt trời.
`stepSkyClock` khởi tạo ngay theo giờ sim, chỉ tua nhanh khi đồng hồ nhảy về phía trước.
Ảnh giờ lẻ trong e2e đặt đồng hồ session và chờ tua nhanh kết thúc; `?hour=` vẫn chỉ nhận giờ nguyên.

Bóng PCF mềm dùng vùng trực giao ±70 m quanh xe (chế độ bay: phía trước camera 40 m),
snap theo texel trong hệ ánh sáng; map 2048, màn hình nhỏ hoặc detail < 1 dùng 1024.
Near/far 1/600 m, bias −0,00008, normalBias 0,08 m để hạn chế acne mà giữ bóng sát bánh.
Chỉ bật pass bóng khi `shadowStrength > 0`, trời quang và detail = 1; máy chậm tắt
ngay từ lần giảm detail đầu để tránh khuếch đại tải render. Mesh giữ cờ cố định.
Telemetry `data-sky-clock` là phút với một số thập phân; `data-shadows` là `on`/`off`.
