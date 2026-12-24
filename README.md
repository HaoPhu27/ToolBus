# BusPop Level Data Studio (`BusPop_ToolLevel`)

Web Level Editor, Validator, Bus Balancer, Live Playtester & Interactive Solution Guide cho **BusPopGame** (`DataLevel` **Version 3**).

## Khởi chạy nhanh
- **Windows (1-click):** Double-click `Start_Tool.bat`.
- **Terminal:**
  ```bash
  npm install
  npm run dev
  ```
- Mở trình duyệt tại `http://localhost:5174`. Lần đầu mở trên máy mới, tool sẽ mở hộp thoại **Cấu hình thư mục Level** để từng thành viên tự chọn **Read / Export Folder** theo ổ đĩa riêng (lưu tại `~/.buspop-tool.settings.json`, không xung đột SVN/Git).

## Bản web (GitHub Pages)
- Mở https://haophu27.github.io/ToolBus/ bằng **Chrome hoặc Edge**, bấm **Browse** và chọn thư mục `Levels` một lần.
- Trình duyệt nhớ thư mục cho lần sau. Nếu nó hỏi lại quyền, bấm **Mở lại thư mục**; chọn "Allow on every visit" để không bị hỏi nữa.
- File level được đọc/ghi thẳng trên máy, không tải lên đâu cả.
- Khác bản chạy local: không dán được đường dẫn, không mở Explorer, và không đọc được `LevelConfig` của game (nên không cảnh báo màn bị đảo thứ tự xe).
- Mỗi lần push lên `main`, GitHub Actions tự test, build (`npm run build:web`) và deploy.

## Scripts
| Lệnh | Mô tả |
|---|---|
| `npm run dev` | Chạy dev server (port 5174) kèm local-FS middleware đọc/ghi thẳng `Level_{id}.json` |
| `npm run build` | Kiểm tra TypeScript & build production vào `dist/` |
| `npm run build:web` | Build bản web tĩnh cho GitHub Pages |
| `npm run typecheck` | Chạy `tsc --noEmit` |
| `npm test` | Chạy toàn bộ unit test + round-trip byte-for-byte trên toàn bộ level thật (`Levels`, `LevelExtra`, `LevelTestMechanics`) |
| `npm run sync:colors` | Đồng bộ bảng 30 màu từ `../BusPopGame/Assets/_JellyJamBusEscape/Data/Colors` |

## Tính năng chính
1. **Tương thích 100% DataLevel Version 3:** `BigInt` packing/unpacking an toàn cho mọi khối tới 18 chữ số (`Ice`, `ChainLock`), `DataDirection` như HungryFrog (`0 Up, 1 Down, 2 Left, 3 Right`), lưu JSON byte-for-byte giống C# `DataLevelIO.ToJson` (LF, 4-space, `InlineWidth = 180`, ghi đủ mọi field).
2. **Biên tập trực quan (Canvas 2D):** Multi-wave switcher, 11 `BlockType` polyomino × 4 hướng, 30 màu chuẩn Unity, đủ **21 mechanics** (`Block`, `Ice`, `TwoLayer`, `KeyBlock`, `KeyTwoLayer`, `AxisBlock`, `Hidden`, `QueueKey`, `Bomb`, `ColorLock`, `Crate`, `Stone`, `ChainLock`, `StaticRock`, `Lock`, `BrickWall`, `SpawnPipe`, `GlassPipe`, `Pipe`, `MegaCrate`, `Curtain`) và **8 overlays** (`Connections` đúng 2 khối, `SpawnPipes`, `Pipes`, `Elevators` 2D theo `Order`, `MegaCrates`, `Curtains`, `OneWays`, `Gates`), 4 cạnh `+ / -` resize lưới, Undo/Redo 60 bước, Revert.
3. **Hàng xe buýt & Cân khách theo màu:** Kéo-sắp xếp `DataBusQueue` (đủ cỡ `2/3/4/5/6` khớp `Bus.prefab`), sửa `DataObjectBusMetas`, bảng cân khách từng màu live + nút **Auto-fill xe**.
4. **Playtest trực tiếp + Gợi ý (Hint):** Kéo thả khối ngay trong trình duyệt, xem khách lên 2 bến xe & hàng chờ 5 ô, bấm **Gợi ý** hoặc **Đi bước gợi ý**.
5. **Giải & Hướng dẫn giải Level (Solution Guide):** Multi-solution solver (`Ice`/`Hidden`/`Curtain` giảm theo từng cặp nổ như game + nước trượt mở đường), phát hiện **Choke-points**, ước lượng độ khó Monte Carlo, chẩn đoán kẹt (`DeadLevelReason`), **Step Map Overlay** và **Step-by-Step Replay**.
6. **Batch Validate & Solver:** Quét hàng loạt nhiều màn, lọc lỗi/lệch cân/unsolvable và xuất báo cáo CSV.

## Tài liệu
- [CHANGELOG.md](CHANGELOG.md) / [_Docs/Changelogs/v1.0.0_2026-12-23.md](_Docs/Changelogs/v1.0.0_2026-12-23.md)
- [HDSD_BusPop_ToolLevel.html](HDSD_BusPop_ToolLevel.html) (Hướng dẫn nhanh tiếng Việt)
- [_Docs/Documents/ARCHITECTURE.md](_Docs/Documents/ARCHITECTURE.md)
- [_Docs/Documents/DATA_SCHEMA.md](_Docs/Documents/DATA_SCHEMA.md)
- [_Docs/Documents/MECHANICS_GUIDE.md](_Docs/Documents/MECHANICS_GUIDE.md)
- [_Docs/Documents/VALIDATION_RULES.md](_Docs/Documents/VALIDATION_RULES.md)
- [_Docs/Documents/USER_GUIDE.md](_Docs/Documents/USER_GUIDE.md)
