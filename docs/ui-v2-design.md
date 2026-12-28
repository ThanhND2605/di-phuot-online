# Thiết kế giao diện mới (T39)

Tài liệu cho người viết code. Danh sách việc và thứ tự nằm ở mục 11 của [SPEC.md](../SPEC.md).

## 1. Bản vẽ gốc

Ảnh và mã nguồn trong [docs/ui-v2](ui-v2/). File `.dc.html.txt` là nguồn hình SVG, bảng màu theo mùa và chuyển động; cần khung chạy của trang vẽ nên không mở thẳng bằng trình duyệt được. Xem ảnh `.png` trước.

| Màn | Ảnh | Nguồn | Khung |
|---|---|---|---|
| Mở đầu | `mo-man-sang.png`, `mo-man-chieu.png` | `Main.dc.html.txt` | 1280×720 |
| Lái xe | `lai-xe.png`, `lai-xe-chup.png` | `LaiXe.dc.html.txt` | 844×390 |
| Nhật ký | `nhat-ky.png`, `nhat-ky-anh-doc.png` | `NhatKy.dc.html.txt` | 1280×720 |
| Lời mời | `loi-moi.png`, `loi-moi-len-xe.png` | `LoiMoi.dc.html.txt` | 390×844 |

- Màn lái xe chỉ là chuẩn cho **cách đặt nút**. Cảnh phía sau vẫn là 3D của game.
- Tên người, số km và câu nói trong bản vẽ là ví dụ, không đưa vào game.

## 2. Màu, chữ, hình khối

| Vai trò | Màu |
|---|---|
| Chàm: nền thẻ, chữ trên nền sáng | `#1F2B5B` |
| Hồng tam giác mạch: nhấn, nút Ga | `#D8447A`; dưới chữ trắng nhỏ dùng `#C93A6C` |
| Vàng nghệ: nút chính | `#FFC53D`, bóng nút `#B5760F` |
| Kem: giấy, thẻ đang chọn | `#FFF6E3`, `#FFF9EC` |
| Đỏ cột cây số | `#D8402F` |
| Xanh ngọc: phụ | `#3FB6A2`, đậm `#2F9C8A` |
| Chữ phụ | trên chàm `#C9D2F0`, trên kem `#56638A` |

- **Chữ:** Baloo 2 cho tiêu đề và nút, Nunito cho nội dung, Patrick Hand cho chữ viết tay trong nhật ký. Lấy từ Google Fonts như hiện nay; font chưa tải xong vẫn đọc được.
- **Nút:** bo góc 14–22 px, bóng đặc phía dưới, bấm thì lún xuống. Vùng chạm ≥ 44 px, có viền rõ khi dùng bàn phím.
- **Nét riêng:** dải thổ cẩm (mẫu `tho` 44×18 trong `Main.dc.html.txt`) và cột cây số QL4C. Dùng để nhấn, không rải khắp nơi.
- **Phản hồi:** thứ gì chạm được đều đổi hình khi chạm. Máy bật "giảm chuyển động" thì bỏ hoạt ảnh trang trí, chức năng giữ nguyên.
- **Hình vẽ:** SVG một nét trong `ui/icons.tsx`, có tên đọc cho người khiếm thị ở nút, không dùng emoji.

## 3. Chỗ đặt code

| Thư mục (trong `apps/web/src`) | Nội dung |
|---|---|
| `ui/` | Nút, thẻ, ô nhập, thanh trượt, dải thổ cẩm, cột cây số, hình vẽ. Không biết gì về luật game |
| `styles/` | Biến màu, font; CSS từng màn tách từ `hud.css` nằm trong `styles/hud/`. File sau ghi đè file trước nên không đổi thứ tự import |
| `title/` | Màn mở đầu và cảnh SVG |
| `journal/` | Nhật ký, ảnh dọc, kho chuyến đã xong |
| `invite/` | Màn lời mời |

Luật thuần (hiện gì trên màn hình, lựa chọn "đi ngay", ghi chuyến, vào phòng, tính độ lệch khi đố bạn...) nằm trong `packages/shared`.

## 4. File theo từng việc

File thực tế có thể chênh một chút; phải đọc lại code trước khi giao.

| Việc | File chính | Điều cần nhớ |
|---|---|---|
| 0.1 | `prep/PrepScreen.tsx`, `hud/hud.css` | Chân trang nằm trong `.prep-scroll`, chỉ dính đáy khi màn hình cao ≤ 520 px |
| 0.2 | `hud/Hud.tsx`, `world/FpsMeter.tsx` | `FpsMeter` luôn hiện. Dò cảm ứng bằng `pointer: coarse`, không dò theo cỡ màn hình |
| 0.3 | `hud/StopMenu.tsx`, `hud/Hud.tsx`, `hud/hud.css` | Có thể có hai thanh cùng lúc (điểm dừng và quán) |
| 1.1 | `hud/hud.css`, `styles/*` | Giữ đúng thứ tự luật CSS. So CSS sau khi build và ảnh trước/sau. Được phép chạm hơn 5 file vì chỉ chuyển chỗ |
| 1.2–1.4 | `ui/*`, `styles/tokens.css`, `index.css`, `index.html`, `App.tsx` | `?ui=1` làm giống `?characters=1` đang có |
| 2.2, 2.4 | `title/*`, `App.tsx`, `i18n/*` | `World` hiện tải ngay cùng `PrepScreen`; cần cho cảnh SVG hiện trước |
| 2.3 | `packages/shared/src/prep`, `packages/content` | Dùng lại `finalizePrep`; thử đủ độ khó × xe |
| 2.5 | `prep/PrepScreen.tsx`, `Pack.tsx`, `CharacterPicker.tsx`, `CharacterPreview.tsx` | Dọc và ngang điện thoại đều bấm được hết |
| 2.1 | `apps/web/e2e/*` | Chạm hơn 5 file vì chỉ đổi đường vào. Test cũ bị sửa nên `check:integrity` sẽ báo; Claude đọc từng chỗ rồi ghi `.integrity-allow`. Đường `?skipPrep=1` và các tham số chơi thử giữ nguyên |
| 3.1–3.2 | `ride/input.ts`, `ride/look-around.ts`, `World.tsx`, `ride/TouchControls.tsx` (mới) | `RideKeyboard` chỉ có bàn phím; `look-around` đã bắt `pointerdown` nên phải chia vùng |
| 3.4 | `hud/WaveButton.tsx`, `HornButton.tsx`, `SignalButton.tsx` | Tránh vùng tai thỏ và thanh vuốt của máy (`safe-area-inset`) |
| 4.1–4.4 | `hud/Hud.tsx`, `hud-status.ts`, `hud-prefs.ts`, `HudMenu.tsx`, `TandemHud.tsx` | Trên máy tính không hiện nút Ga và bệ lái, chỉ giữ vòng tốc độ |
| 6.1–6.2 | `packages/shared/src/save/{stats,schema}.ts`, `apps/web/src/journal/store.ts`, `hud/TripSummary.tsx` | `TripStats` chỉ có 4 trường; `TripSummary` gọi `clearSave()`. Kho chuyến có giới hạn và không làm hỏng album khi máy hết chỗ |
| 6.3–6.5 | `journal/*`, `photo/capture.ts` | Bản vẽ ảnh dọc 364×648, xuất 1080×1920. `navigator.share` không có thì tải file |
| 7.1 | `packages/shared/src/room/room.ts` | Người mới vào phòng đang chạy nhận `'started'`, đang có test giữ. Người dùng đã cho đổi luật này |
| 7.2–7.5 | `net/room-store.ts`, `net/tandem-runtime.ts`, `invite/*`, `App.tsx`, `prep/GroupLobby.tsx` | `get_room` trả cả phòng đang chạy nên không cần migration. Bảng phòng **không có tên chủ phòng**: chỉ biết tên sau khi nối kênh phòng, trước đó ghi "Bạn của bạn" |
| 7.6 | `index.html`, `apps/web/public/` | Trang tĩnh nên mọi link chung một ảnh, không ghi tên người |
| 8.1–8.4 | `packages/content/src/quests.ts`, `cutscene/actor-models.ts`, `world/GreetingBubble.ts`, `hud/StopQuests.tsx`, `hud/StopMenu.tsx` | Yên Minh có 3 người, phố cổ Đồng Văn có 2: chia chỗ đứng, chỉ người có việc mới bước ra |
| 9.1 | `audio/world-audio.ts`, `ride/horn-input.ts`, `packages/content/src/sound-zones.ts` | Dùng Web Audio, không cần file mới |
| 9.2 | `ride/ChaseCamera.ts`, `packages/shared/src/ride/autopilot.ts` | Độ khó "Thật" không có tự lái |
| 9.3–9.4 | `world/sky-clock.ts`, `SkyWeather.tsx`, `packages/shared/src/poi/logic.ts` | Tua giờ phải đi qua luật tiêu hao đang có, không nhảy đồng hồ |
| 10 | `packages/shared/src/events/scheduler.ts`, `packages/content/src/events.ts`, `ride/sim-session.ts`, `world/LifeLayer.ts` | `showPending()` đang đặt tốc độ về 0. Trâu và dê qua đường đã có ở T36, không làm hai lần |
| 11 | `packages/shared/src/quest/log.ts`, `lib/keepsake-storage.ts`, `world/FlowerLayer.ts`, `world/landmarks/stop-models.ts` | Album giới hạn 60 ảnh nên ảnh tặng cần bản sao nhỏ |
| 12 | `ride/sim-session.ts`, `lib/save-storage.ts`, `passport/PassportScreen.tsx`, `hud/BigMap.tsx`, `ride/PhotoCamera.ts` | Kiểm tra mọi tham số trong link bằng Zod |
| 13 | `packages/shared/src/group/group-photo.ts`, `net/group-photo.ts`, `ride/RiderModel.ts`, `hud/GroupPhotoHud.tsx` | ≤ 5 tin/giây; đổi thông điệp phải hiểu được máy còn chạy bản cũ |

## 5. Màn nào đổi ở việc nào

Mọi file giao diện hiện có đều phải nằm trong bảng này.

| Việc | File |
|---|---|
| 2.5 | `PrepScreen`, `Pack`, `CharacterPicker`, `CharacterPreview` |
| 3.4 | `HornButton`, `WaveButton`, `SignalButton` |
| 4.2–4.4 | `Hud`, `HudMenu`, `TandemHud`, `FpsMeter` |
| 5.1 | `StopMenu`, `StopQuests`, `EventCard`, `RentalPanel`, `BusChoice` |
| 5.2 | `BackpackPanel`, `QuestLogPanel`, `QuestNotice`, `KeepsakeCabinet` |
| 5.3 | `PassportScreen`, `AccountForm` |
| 5.4 | `BigMap`, `MiniMap`, `PhotoPanel`, `GroupPhotoHud`, `world/PoiMarkers.ts`, `hud/quest-map-marks.ts` |
| 5.5 | `MusicPanel`, `MusicYouTube`, `ChatPanel` |
| 5.6 | `GroupLobby`, `GroupRejoinCard`, `DuoLobby`, `CutsceneOverlay` |
| 5.7 | `MiniGameDialog`, `MiniScene`, `RhythmBoard`, `CornMiniGame` |
| 5.8 | `PatchMiniGame`, `PackingMiniGame`, `KhenMiniGame`, `PoundCakeMiniGame` |
| 5.9 | `BoatMiniGame`, `HerdMiniGame`, `ThrowConMiniGame`, `WeaveMiniGame`, `ShuttlecockMiniGame` |
| 6.3–6.5 | `TripSummary` (thay hẳn bằng nhật ký) |

`PassportProvider`, `SkyWeather`, `World`, `App`, `main` không có giao diện riêng để vẽ lại.

## 6. Kiểm tra mỗi giai đoạn

1. `pnpm check:integrity && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm format:check`.
2. E2e chụp ba cỡ màn hình, đặt cạnh bản vẽ để so.
3. Đo fps trước và sau ở cùng một chỗ trên đường.
4. Mở bản lưu và hộ chiếu tạo từ bản trước.
5. Review đối kháng, rồi checklist chơi thử cho người dùng.
