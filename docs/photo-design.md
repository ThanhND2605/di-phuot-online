# Thiết kế chế độ chụp ảnh (T12)

Phạm vi: chơi một người (SPEC mục 6). Chụp nhóm để T16.

Luồng: bấm `P` (hoặc nút trên HUD) → game dừng (sim, xe, sự kiện) → nhân vật xuống xe tạo dáng → camera bay tự do quanh xe → chọn dáng, khung, filter, nhãn → bấm chụp → tải PNG về **và** lưu vào album (IndexedDB) → `P`/`Esc` để quay lại lái xe. Không vào được khi đang mở màn chuẩn bị, balo, menu điểm dừng hay thẻ sự kiện.

## 1. Logic thuần (`packages/shared/src/photo/`)

Không import React/Three. Mọi hằng số dưới đây được export để test và client dùng chung.

### 1.1 Camera bay (`camera.ts`)

```ts
interface Vec3 { x: number; y: number; z: number }
interface PhotoCameraState { x: number; y: number; z: number; yawRad: number; pitchRad: number }
interface PhotoCameraInput {
  forward: number;  // −1..1, tiến/lùi theo hướng nhìn, chỉ trên mặt phẳng ngang
  right: number;    // −1..1, sang phải/trái
  up: number;       // −1..1, lên/xuống thẳng đứng
  yawDeltaRad: number;
  pitchDeltaRad: number;
}
type GroundAt = (x: number, z: number) => number;   // độ cao địa hình tại (x, z)

PHOTO_RADIUS_M = 25          // bán kính ngang tối đa quanh xe
PHOTO_MAX_HEIGHT_M = 15      // cao tối đa so với anchor.y
PHOTO_MIN_CLEARANCE_M = 0.8  // cách mặt đất tối thiểu
PHOTO_MOVE_MPS = 6
PHOTO_PITCH_MIN_RAD = -1.2
PHOTO_PITCH_MAX_RAD = 1.2

clampPhotoCamera(state, anchor: Vec3, groundAt: GroundAt): PhotoCameraState
stepPhotoCamera(state, input, anchor: Vec3, groundAt: GroundAt, dtS: number): PhotoCameraState
```

Quy ước hướng giống camera three.js (Euler `YXZ`): ở `yawRad = 0` camera nhìn về −Z. Vector tiến ngang = `(−sin yaw, 0, −cos yaw)`, vector phải = `(cos yaw, 0, −sin yaw)`. `pitchRad > 0` là ngẩng lên.

`stepPhotoCamera` theo thứ tự:
1. `yaw += yawDeltaRad`, quấn về `(−π, π]`; `pitch += pitchDeltaRad`, kẹp về `[PITCH_MIN, PITCH_MAX]`.
2. Mỗi trục input được kẹp về `[−1, 1]`. Dịch chuyển = `(forward·tiến + right·phải + up·(0,1,0)) · PHOTO_MOVE_MPS · dtS`, dùng **yaw mới**.
3. Gọi `clampPhotoCamera`.

`clampPhotoCamera`:
1. Khoảng cách ngang `h = |(x − anchor.x, z − anchor.z)|`. Nếu `h > PHOTO_RADIUS_M` thì kéo (x, z) về đúng vòng tròn bán kính `PHOTO_RADIUS_M` theo hướng từ anchor (giữ hướng, không giữ vị trí cũ).
2. `floor = groundAt(x, z) + PHOTO_MIN_CLEARANCE_M` (tính **sau** bước 1), `ceil = anchor.y + PHOTO_MAX_HEIGHT_M`. `y = min(y, ceil)`, rồi `y = max(y, floor)`: khi `floor > ceil` thì mặt đất thắng (không bao giờ chui xuống đất).
3. yaw quấn về `(−π, π]`, pitch kẹp như trên. Giữ nguyên yaw/pitch nếu đã hợp lệ.

Lỗi: `dtS` âm hoặc không hữu hạn, hay bất kỳ toạ độ/góc nào không hữu hạn (kể cả kết quả `groundAt`) → `RangeError`. `dtS = 0` → chỉ xoay + kẹp.

### 1.2 Nhãn địa danh (`label.ts`)

```ts
PHOTO_LABEL_RADIUS_M = 3000
interface PhotoLabel {
  stopId: string | null;   // điểm dừng chính gần nhất theo |Δ distM| trong bán kính; hoà thì điểm đứng trước trong mảng
  stopName: string | null;
  km: number;              // distM / 1000, làm tròn 1 chữ số thập phân
  day: number;             // ngày thứ mấy của chuyến đi, bắt đầu từ 1 (= timeOfDay(clockMin).day + 1)
  hour: number; minute: number;  // từ timeOfDay(clockMin)
  weekday: number;         // 0..6, từ weekday({ clockMin, startWeekday })
}
photoLabel(input: { stops: readonly { id: string; name: string; distM: number }[]; distM: number; clockMin: number; startWeekday: number }): PhotoLabel
```

Hàm chỉ trả dữ liệu; chuỗi hiển thị ghép ở client qua i18n. Dùng lại `timeOfDay`, `weekday` của `sim/resources.ts` (lỗi của chúng giữ nguyên). `distM` âm hoặc không hữu hạn → `RangeError`.

### 1.3 Tuỳ chọn ảnh (`schema.ts`)

```ts
PhotoPoseSchema   = { id: slug, stance: 'mounted' | 'standing' }
PhotoFilterSchema = { id: slug, css: string }   // chuỗi CSS filter, dùng cho cả xem trước và ctx.filter khi xuất
PhotoFrameSchema  = { id: slug, style: 'none' | 'polaroid' | 'postcard' | 'stamp', paper: '#rrggbb', ink: '#rrggbb' }
PhotoOptionsSchema = { poses: Pose[] (≥1), filters: Filter[] (≥1), frames: Frame[] (≥1) }
parsePhotoOptions(raw: unknown): PhotoOptions   // ném ZodError khi sai
```

Ràng buộc:
- `slug` dùng cùng regex với schema hiện có (`route/schema.ts`). `id` không trùng trong từng mảng.
- Đúng **một** pose có `stance: 'mounted'` (dáng "ngồi trên xe").
- `filters` có đúng một mục `css: 'none'`. Các `css` còn lại là một hoặc nhiều hàm cách nhau bởi một dấu cách, mỗi hàm thuộc `brightness|contrast|saturate|sepia|grayscale(<số không âm>)` hoặc `hue-rotate(<số nguyên có dấu>deg)`. Không cho phép hàm khác (`url(...)`, `blur`, `drop-shadow`…).
- Màu `paper`, `ink`: `#` + đúng 6 chữ số hex.

### 1.4 Album (`album.ts`)

```ts
ALBUM_MAX_PHOTOS = 60
PhotoMetaSchema = {
  id: string (1..64 ký tự), tripId: string (1..64),
  createdAt: số nguyên ≥ 0 (epoch ms),
  clockMin: số ≥ 0, distM: số ≥ 0,
  stopId: string | null,
  poseId: slug, filterId: slug, frameId: slug,
  width: số nguyên 1..8192, height: số nguyên 1..8192,
}
addPhoto(album: readonly PhotoMeta[], photo: PhotoMeta):
  | { ok: true; album: PhotoMeta[] }
  | { ok: false; reason: 'full' | 'duplicate' }
removePhoto(album: readonly PhotoMeta[], id: string): PhotoMeta[]
```

- `addPhoto` validate `photo` bằng `PhotoMetaSchema` (sai → ném ZodError). Thứ tự kiểm tra: id đã có → `'duplicate'`; album đã đủ `ALBUM_MAX_PHOTOS` → `'full'` (không tự xoá ảnh cũ). Thành công thì trả mảng **mới**, sắp theo `createdAt` tăng dần, cùng `createdAt` thì giữ thứ tự chèn. Không sửa mảng đầu vào.
- `removePhoto`: trả mảng mới bỏ ảnh có `id`. Không có thì trả bản sao giữ nguyên.

## 2. Nội dung (`packages/content/src/photo.ts`)

Theo `PhotoOptionsSchema`:
- Dáng: `ngoi-xe` (mounted), `vay-tay`, `chu-v`, `dang-tay` (standing).
- Filter: `goc` (`none`), `nang-am`, `phim-cu`, `suong-som`, `den-trang`.
- Khung: `khong-khung` (none), `polaroid`, `buu-thiep` (postcard), `tem` (stamp).

Tên hiển thị nằm trong i18n theo id, không nằm trong dữ liệu.

## 3. Client (`apps/web`)

- **Dừng game:** `SimSession` có cờ `photo`, được tính vào `paused`. Vào chế độ chụp thì nhả phím lái, `LookInput` ngừng nhận, frameloop vẫn chạy để camera bay mượt.
- **Camera:** `PhotoCamera` bắt đầu từ vị trí camera đuổi hiện tại (đã kẹp), dùng `stepPhotoCamera`. Phím: `W/S/A/D` di chuyển, `Q/E` xuống/lên, kéo chuột để xoay. `groundAt` lấy từ terrain đang tải (raycast xuống `terrain.group` như `ChaseCamera`).
- **Dáng:** `RiderModel` tách tay, chân và thân thành group riêng. Dáng `standing` thì nhân vật đứng cạnh xe (lệch ngang khoảng 0,9 m, chân chạm đất), thoát chế độ chụp thì trả về tư thế lái.
- **Xuất ảnh:** render một khung rồi `drawImage` canvas WebGL sang canvas 2D ngay trong cùng tick (không bật `preserveDrawingBuffer` cho cả game). Áp `ctx.filter`, vẽ khung và nhãn (tên điểm dừng, km, "Ngày N HH:MM", "© OpenStreetMap contributors"), xuất PNG qua `toBlob`. HUD không có trong ảnh.
- **Album:** `apps/web/src/lib/album-db.ts` lưu blob PNG và `PhotoMeta` trong IndexedDB. Mọi thao tác bọc try/catch; lỗi hoặc không có IndexedDB thì giữ trong bộ nhớ và báo nhẹ trên UI. Thứ tự và giới hạn dùng `addPhoto`/`removePhoto`.
