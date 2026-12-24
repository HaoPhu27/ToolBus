# Hướng dẫn sử dụng `BusPop_ToolLevel`

## 1. Khởi chạy & Kết nối thư mục
- **1-click (Windows):** Double-click `Start_Tool.bat` (tự kiểm tra Node.js, chạy `npm install` lần đầu, mở `http://localhost:5174`).
- **Thư mục Read / Export:** Lần đầu mở trên máy mới, tool tự mở hộp thoại **Cấu hình thư mục Level** để từng thành viên chọn đường dẫn **Read** và **Export** riêng (lưu tại `~/.buspop-tool.settings.json`, không xung đột SVN/Git). Có thể đổi nhanh trực tiếp trên thanh **PathBar** (`Browse` / dán đường dẫn / checkbox `Same as read`) hoặc trong **⚙ Settings**.
- **Lưu file:** Bấm **Lưu** hoặc `Ctrl+S` → ghi trực tiếp `Level_{id}.json` chuẩn Version 3 (file Version khác sẽ báo lỗi và không mở) (có cảnh báo ghi đè nếu lưu đè lên ID khác file đang mở).

## 2. Quy trình biên tập trên Canvas 2D
- **Hệ toạ độ:** `row 0` ở **đáy bàn** (có thanh xanh `ROW 0 — HÀNG CHỜ & BẾN XE BUÝT` ngay phía dưới).
- **Chuột thông minh (Smart Mouse):**
  - `Left-Click`: Chọn khối / ô / MegaCrate / Elevator / Xe buýt.
  - `Left-Drag` (ở chế độ `Select V`): Di chuyển nguyên khối polyomino.
  - `Double-Click`: Xoay khối 90° theo chiều kim đồng hồ (CW).
  - `Right-Click`: Vẽ nhanh theo Brush đang chọn mà không cần chuyển mode.
  - `Shift + Right-Click`: Xoá nhanh.
  - `Alt + Left-Click`: Eyedropper (hút màu, hình, hướng, mechanic).
  - `Shift + Left-Click` (hoặc tool `Connect C`): Chọn 2 khối rồi bấm **Nối** để tạo thanh gỗ (`DataConnections`).
  - `Space + Drag` / `Middle-Drag` / `Wheel`: Pan & Zoom.
- **Resize lưới:** Dùng 4 cặp nút `+R / -R / +C / -C` xung quanh 4 cạnh bàn (tự động dịch toạ độ toàn bộ Overlays trên mọi Wave).
- **Multi-Wave:** Chuyển / Thêm / Nhân bản / Xoá Wave ngay trên góc phải PathBar.

## 3. Hàng xe buýt & Cân khách theo màu
- Thanh **Hàng xe** dưới bàn cho phép thêm nhanh xe cỡ `2 / 3 / 4 / 5 / 6` theo màu Brush, đổi thứ tự hoặc xoá xe.
- Bấm vào xe để chỉnh `Capacity`, màu chính, `IDColorSecondary`, `PreSeatedCount` trong Inspector.
- Tab **Cân màu** cập nhật tức thì từng màu (bấm vào dòng màu để highlight toàn bộ khối màu đó trên bàn).
- Nút **Auto-fill** tự động sinh hàng xe khớp 100% khách từng màu cho Wave hiện tại.

## 4. Playtest trực tiếp & Công cụ Hướng dẫn giải Level
- **Playtest (`Playtest`):** Kéo thả trực tiếp các khối trên bàn để chơi thử, xem trạng thái 2 bến xe + hàng chờ 5 ô, có **Undo**, **Gợi ý (Hint)** và **Đi bước gợi ý**.
- **Giải & Hướng dẫn (`Giải & Hướng dẫn`):**
  - Chỉnh `Queue Slots`, `Locked`, `Ways` (số cách giải), `Budget` (số trạng thái duyệt).
  - Xem độ khó Monte Carlo (`Easy / Normal / Hard / SuperHard / Unsolvable`), WinRate %, Peak Queue, **Choke-points** (các bước bắt buộc).
  - Bật **Hiện số bước trên khối** (Step Map) và dùng thanh Play/Pause hoặc bấm từng bước trong danh sách hướng dẫn để xem **Step-by-Step Replay**.

## 5. Batch & CLI
- **Batch Modal (`Batch`):** Nhập `all` hoặc dải ID (vd `1-27, 205-230`), chạy Validate + Solver hàng loạt, lọc `errors / imbalanced / unsolvable`, bấm vào dòng để mở nhanh level, xuất báo cáo `.csv`.
- **CLI:** `npx vite-node scripts/scan-levels.ts --from 1 --to 27 --budget 4000 --csv report.csv`.
- **Đồng bộ màu từ Unity:** `npm run sync:colors`.
