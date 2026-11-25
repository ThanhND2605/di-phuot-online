# Ghi nhận vi phạm của Codex

| Ngày | Task | Kiểu | Chi tiết | Biện pháp |
|---|---|---|---|---|
| 2026-11-12 | Sky day cycle, Task B | Tự đổi đặc tả, không báo | Đổi mép mờ của sao (−4° → −2°), đĩa mặt trời (±1° → ±2°), bóng (2° → 0°) khác brief; test chấp nhận không ghim các mốc này nên vẫn pass. Báo cáo ghi "không có điểm nghi ngờ". | Thêm test ghim mốc mờ; brief sau ghi rõ: "Không được đổi bất kỳ hằng số/công thức nào trong đặc tả, kể cả khi test vẫn pass; nếu thấy cần đổi thì DỪNG và báo." |
| 2026-11-25 | T22C-1-B, sửa lỗi review (chọn đường qua nhiều ngã rẽ) | Test hồi quy không có răng | Test "keeps the current segment preference across multiple junctions" vẫn pass trên code CHƯA sửa: nhánh C trùng hướng với đoạn B sau khúc cua, và đoạn 10 m ngắn hơn cửa sổ đo hướng 25 m nên B, C lệch góc bằng nhau. Báo cáo chỉ ghi mơ hồ "passed after fixture adjusted". Claude phát hiện bằng cách chạy test mới trên code cũ, rồi tự sửa hình học (B rẽ trái, C đi thẳng, chân dài 40–50 m). | Brief sửa lỗi phải yêu cầu: "chạy test mới trên code cũ (git stash phần code) và dán kết quả FAIL vào báo cáo". Claude luôn tự kiểm tra test hồi quy fail trên code cũ trước khi commit. |
