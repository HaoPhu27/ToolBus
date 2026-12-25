# Changelog — `BusPop_ToolLevel`

Tất cả thay đổi đáng chú ý của **BusPop Level Studio** được ghi nhận tại đây.

## [Unreleased] — 2026-12-24

### Sửa mechanic ngay trên bàn
- Bấm vào mechanic đã đặt, dù đang cầm công cụ nào, sẽ mở bảng sửa ngay cạnh nó: máu / số lượt, kích thước, màu, hướng, KeyId, gỡ mechanic, xoá.
- Cầm mechanic bấm lên khối thường: khối nhận mechanic đó, giữ nguyên màu và hình.
- Rèm chỉnh được rộng / cao, thang máy đổi 1×1 ↔ 2×2; công cụ Curtain / Elevator bấm vào vùng cũ để sửa kể cả khi bị khối che. Phím Delete xoá được mọi vật đang chọn.

### Bảng màu dùng chung bên phải
- Bảng phải chỉ còn một bảng màu: chọn khối (một hoặc nhiều), xe hay cổng thì bấm màu để đổi ngay; không chọn gì thì là màu cho khối mới. Khối hai lớp / khoá màu / thùng và xe hai màu có nút chọn phần cần đổi.
- Thông số của vật đang chọn hiện ngay dưới bảng màu. Rèm bấm vào ô trống bên trong để chọn và sửa số cặp nổ.
- Lỗi, cân màu, danh sách overlay và thống kê mở từ nút Valid / lỗi trên thanh công cụ.

### Bảng trái gọn lại
- Mọi mechanic gom thành một lưới icon ngay dưới thanh công cụ, thông số Brush nằm liền bên dưới (ẩn khi không có gì để chỉnh).

### Playtest và Giải: diễn hoạt từng khối một, sát luật game hơn
- **Giải & Hướng dẫn:** mỗi bước chỉ kéo một khối (khối dính đi cùng bạn của nó). Từng việc hiện lần lượt có chú thích: kéo khối theo đường đi, nổ cặp, nổ dây chuyền, khách chạy ra, xe rời / vào bến. Có phát, tạm dừng, tới / lùi từng bước, tốc độ 0.5× – 2×, phím cách và ← →.
- Lời giải bỏ các bước dời khối thừa, xếp cách ngắn nhất lên đầu. Màn khó tự tìm sâu thêm tối đa 40 giây; giải được 198/200 màn `Levels` ngay ở lượt test nhanh.
- **Playtest:** khối bám theo tay và bị chặn như trong game, viền sáng cặp sắp nổ, diễn hoạt khách và xe. Sau mỗi bước tự kiểm tra ở luồng nền: còn thắng được không, còn mấy bước.
- Báo ngay màn chắc chắn thua vì xe ở bến không bao giờ đủ khách, chặn xe phía sau.
- **Sửa luật:** xe mới vào bến đón cả khách đang tràn (`QueueController.PullQueue`); màn dư ghế không còn bị báo không giải được.

### Sửa số ghế ngay ở hàng xe
- Bảng hàng xe có dòng **số ghế** cho xe đang chọn: nhập số, bấm − / +, hoặc bấm xe rồi gõ `2`–`6`.

### Block Shape đủ 27 hình, đổi hình khối đang chọn
- Bảng hình hiện đủ mọi hướng xoay của 11 loại hình trong game, bấm là chọn đúng hướng.
- Đang ở Select và có khối được chọn (một hoặc nhiều): bấm hình để đổi ngay, giữ nguyên mechanic, màu, ID. Thiếu chỗ thì vật xung quanh dời sang ô trống gần nhất.

### Bóng mờ khi kéo, ngách màu sau ống
- Nhấc khối / vật: chỗ cũ mờ đi, một bản bóng mờ đi theo con trỏ, ô sẽ thả có viền xanh nét đứt (đỏ nếu không đặt được). Kéo ra ngoài bàn không bị rơi, `Esc` để huỷ.
- `GlassPipe` / `Pipe` có ngách hàng đợi ngay sau lưng ống, khối ra trước nằm sát ống. Kéo để đổi thứ tự hoặc chuyển sang ống khác, thả màu từ bảng màu vào khối (hoặc dấu +), bấm vào khối để đổi màu, số ô hoặc xoá.

### Kéo tự do, công cụ Wall, hàng xe bên trái
- **Select:** kéo khối, ống, đá, ổ khoá, thùng lớn tới bất kỳ đâu; trúng vật khác thì đổi chỗ (vật bị chiếm chỗ sang ô vừa trống, không vừa thì sang chỗ trống gần nhất). Kéo ô trống của thang máy / rèm để dời cả vùng.
- **Wall (`W`):** công cụ riêng. Bấm hoặc rê để đặt, bấm lại hoặc chuột phải để bỏ, kéo để đổi chỗ. Các công cụ khác không dời hay xoá wall.
- **Khu giữa chia đôi:** hàng xe bên trái, xếp từ phải sang trái rồi xuống dòng; bàn chơi bên phải. Màn hình hẹp thì xếp trên dưới.
- Nút thêm / xoá hàng cột gọn lại, nằm sát từng cạnh bàn.

### Mang từ tool frog sang
- Thanh cân màu: nút ⇄ (hoặc chuột phải) đổi toàn bộ một màu ở mọi nơi, hoặc chọn mọi khối cùng màu.
- Chọn nhiều khối (`Shift+Click`): kéo cùng lúc, đổi màu, đổi loại, nối, xoá hàng loạt.
- Phím `0–9` cầm nhanh mechanic, `H` bật / tắt Hidden, `F` vừa khung, phím mũi tên dời cả nhóm; bảng phím tắt có ô tìm.
- Cuộn chuột phóng to theo con trỏ.

### Hàng chờ và bến xe dưới bàn chơi
- Dưới bàn là 5 ô hàng chờ, vỉa hè, mặt đường và 2 xe đang ở bến như màn gameplay; Playtest và Solver hiện cả khách đang chờ / đã lên xe.
- Xe vẽ lại theo game: mui trần, viền vàng, quay đầu sang phải, mỗi khách một ghế. Bấm xe ở bến để sửa.

### Bỏ nền đen quanh bàn chơi
- Vùng quanh bàn (cả trong Playtest và Solver) là bãi cỏ như trong game; cỏ cao hơn nền cát, có mép và bóng.

### Hình mechanic giống game, hàng xe to và kéo thả được
- Vẽ lại toàn bộ mechanic theo prefab / material của game (`mechanicArt.ts`); bàn chơi, bảng chọn, Playtest và Solver dùng chung một bộ hình.
- Giá trị game giấu đi vẫn hiện nhỏ cho người xếp level: màu thật của khối ẩn / khối trong thùng, hàng đợi trong ống, số tầng thang máy, `KeyId`.
- Hàng xe: kéo thả (hoặc phím ← →) để đổi thứ tự, đánh dấu 2 xe đang ở bến, xem ghế, khách ngồi sẵn và xe nhiều màu.
- Bấm số khách một màu thì làm mờ các khối màu khác.

### Bản web trên GitHub Pages
- Thêm `npm run build:web`: chạy không cần dev server, đọc/ghi thư mục level qua Chrome/Edge và tự nhớ thư mục + level đang mở cho lần sau.
- Nút **Mở lại thư mục** khi trình duyệt cần xác nhận lại quyền.

### Chuyển sang DataLevel Version 3
- Đọc / ghi đúng `DataLevel.cs` Version 3: tên list và field mới, ghi đủ mọi field kể cả `0`, `false`, mảng rỗng. File Version khác bị báo lỗi và không mở, để không lưu đè làm mất data.
- `DataDirection` đổi số như HungryFrog: `Up 0, Down 1, Left 2, Right 3`.
- Đổi tên: `Rock` → `StaticRock`, `Pipe` (nhả khách) → `SpawnPipe`, `Dispenser` → `GlassPipe`, `DispenserHidden` → `Pipe`, `BigBox` → `MegaCrate`, `Arrow` → `OneWay`.
- Ống là object có `ID, X, Y, Capacity, ListObjects`: đặt, xoay, lật bàn, resize, đánh lại ID đều cập nhật cả ô lưới lẫn object.
- Bảng chọn mechanic: nút và icon to hơn, tên hiển thị lấy thẳng từ enum `MechanicObject` (hết viết tắt `S-Pipe`, `Q-Key`, `C-Lock`...).
- Validator khớp luật mới của `DataLevelIO.Validate` / `GetWarnings` (ống lệch ô lưới, miệng ống bị chặn, khối dính không kề nhau, `Order` không liền, ô một chiều / cổng trùng ô, thiếu chìa...).

## [Unreleased] — 2026-12-23

### Solver & Playtest khớp luật game hơn
- `Simulator`: máy nhả hết khối thì trả lại ô; máy nhả không đẩy khối ra cổng khác màu; tường gạch / thùng lớn / thang máy dưới rèm không hoạt động; nổ dây chuyền xét đủ mọi khối vừa mở (kể cả xích vừa mở, khối dính cùng); hai khối dính cùng màu chạm nhau ghép được; khách lên xe tới trước; khách tràn chỉ được vào lại khi hàng chờ có ô trống; xe tới bến đã đủ khách thì đi ngay; `mergeWaveBuses = false` thay xe theo từng wave.
- `Scanner`: beam search theo từng lần nổ, tìm thấy lời giải cho 26/27 màn `Levels` (trước 16/27, cùng 4 giây mỗi màn). Hết giới hạn tìm kiếm thì báo **chưa tìm thấy lời giải** (`SearchBudgetExceeded`), không còn báo nhầm là màn chết. Độ khó Monte Carlo dùng seed cố định.
- Số ô hàng chờ / ô khoá chỉnh ở Solver áp dụng luôn cho Playtest.
- **Cảnh báo đổi thứ tự xe:** đọc `LevelConfig*.asset` và `BusDifficultyConfig.asset` của project game (chỉ đọc) để báo màn nào độ khó động có thể đổi thứ tự xe; Batch có cột **Đổi xe**. Nút **Thử 10 thứ tự xe** giải lại màn với các thứ tự ngẫu nhiên.
- Solver và Batch chạy ở luồng nền (Web Worker), giao diện không bị đứng; nút Dừng của Batch có tác dụng ngay.

### Editor & Validator
- Lưu file luôn hỏi trước khi ghi đè file khác, hoặc khi file trên đĩa đã đổi từ lúc mở.
- Hút màu (`Alt+Click`) chép đủ thông số như `Ctrl+C`; xoá ô trống không tạo bước Undo; Undo về bản đã lưu thì hết dấu chưa lưu.
- Khối trong thang máy được kiểm tra đủ như khối trên bàn.
- Sửa tài liệu: `Ice` / `Hidden` / `Curtain` giảm theo **mỗi cặp nổ**, không phải theo xe rời bến như ghi ở bản 1.0.0.

## [1.1.0] — 2026-12-23

### Đồng bộ chuẩn 100% với `BusPopGame` & `HungryFrog_ToolLevel`
- **Cỡ xe buýt đủ 5 loại (`2, 3, 4, 5, 6` chỗ):** Đồng bộ `GAME_COMPAT.BUS_CAPACITIES` theo `Bus.prefab` trên `BusQueueStrip`, `InspectorPanel`, `LevelValidator` và `autoFillBuses`.
- **Thang máy (Elevator) hỗ trợ đầy đủ khối nhiều ô & Mechanic:** Nâng cấp lưới 2D theo Layer trong `InspectorPanel` dùng `convertDataBlockInfo` / `getDataBlockInfo` (`ID = 0`) để hiển thị và đặt mọi hình khối (`1×2`, `2×2`...) và mechanic (`Ice`, `Hidden`, `Bomb`, `TwoLayer`, `AxisBlock`, `KeyBlock`...) khớp `LevelTestMechanics`.
- **Chuẩn đa người dùng không hardcode đường dẫn:** Xoá `DEFAULT_BUSPOP_LEVELS_DIR`, mặc định trống để từng thành viên tự chọn thư mục `Read` / `Export` (lưu tại `~/.buspop-tool.settings.json`, tự mở `FolderSetupModal` lần đầu).
- **PathBar, SettingsModal & ToolsModal chuẩn HungryFrog:**
  - `PathBar`: nhập/dán/Browse trực tiếp cả `Read` & `Export`, checkbox `Same as read`, Copy, Mở Explorer, Ngắt kết nối, Rescan.
  - `SettingsModal` (`⚙`): đường dẫn file `~/.buspop-tool.settings.json`, Copy path / Open folder / Open file, Export defaults, Board display toggles tự lưu, Reset all settings.
  - `ToolsModal`: bổ sung **Resize Grid** (`Cols × Rows`, điền `Empty`/`Wall`, nút `-1/+1` 4 cạnh), phóng to modal `max-w-2xl` và toàn bộ ô màu / nút thao tác.
  - `TopToolbar`, `NewLevelModal`, `BatchModal`, `ErrorBoundary`: thêm nút **Import `.json`**, **Save Validation Guard**, **Starter template**, **Batch Export `.json`**, icon chính thức từ `BusPopGame/Assets/IconSplash/iOS/icon.jpg`, và `ErrorBoundary` chống crash màn hình trắng.
- **UI/UX Polish & Khối liền:** Vẽ polyomino liền khối không vát góc giữa các ô nối, preview đặt khối xanh/đỏ + xoay chuột phải CW 90°, căn chỉnh toàn bộ nút/ô nhập `h-8`/`h-9`, thêm thẻ Thông tin Level (`LevelId`, `IDMap`) trong Inspector.
- **Kiểm chứng:** `typecheck`, `vite build`, `vitest` (`10/10` tests) và quét Validate trên toàn bộ **120/120** file level thật (`Levels` 27 + `LevelExtra` 31 + `LevelTestMechanics` 62) đều **PASS**.

## [1.0.0] — 2026-12-23

### Khởi tạo & Core Data Layer (Version 2)
- Khởi tạo dự án Web Level Studio (`Vite 6`, `React 19`, `TypeScript 5.8`, `Tailwind CSS v4`, `Zustand 5`, `Vitest 3`, `pako`).
- Thiết lập Vite Local-FS middleware (`vite.config.ts`) với security guard (`localhost`-only, whitelist `Level_{id}.json`), native OS folder picker, per-user settings (`~/.buspop-tool.settings.json`) và `Start_Tool.bat` 1-click launcher.
- Viết `scripts/sync-colors.mjs` đồng bộ đủ 30 màu chuẩn từ `BusPopGame/Assets/_JellyJamBusEscape/Data/Colors/ColorMaterial 01..30.asset`.
- Port 1-1 `DataLevel` **Version 2** (`CurrentVersion = 2`, `IDMap`, `DataWaves[]`), `BlockTypeTable` (11 `BlockType` × 4 `DataDirection` CW `0 Up, 1 Right, 2 Down, 3 Left`), `DataLevelConvert` (dùng **`BigInt`** đảm bảo an toàn 100% cho khối 16–18 chữ số vượt `Number.MAX_SAFE_INTEGER`), và `DataLevelIO` (lossless `BigInt` JSON parser + formatter byte-for-byte khớp C# `DataLevelIO.ToJson` & GZip Base64).
- Port `LevelValidator` mirror 1-1 `DataLevelIO.Validate()` + bảng cân khách theo từng màu (`computePassengerBalance`).

### Studio UI, Canvas 2D & Biên tập đầy đủ
- Xây dựng giao diện 3 cột theo theme **iOS 18 Floating Dark**: `TopToolbar`, `PathBar` (Dual Read/Export folder + Multi-Wave CRUD), `ToolPalette`, `BoardCanvas` (HTML5 Canvas 2D vẽ `row 0` ở đáy, polyomino liền khối, 4-edge `+ / -` resize), `BusQueueStrip` (kéo-sắp xếp `DataBusQueue` + **Auto-fill xe**), `InspectorPanel` (5 tab: `Inspect`, `Cân màu`, `Overlays`, `Validate`, `Stats`), `ShortcutFooterBar`, `ToastHost`.
- Hỗ trợ đầy đủ sub-editors cho `Pipe`, `Dispenser` / `DispenserHidden` (thanh 1..4 ô), `Elevator` (lưới 2D theo từng Layer), `BigBox 2×2`, `Arrow`, `Gate`, `DataConnections`, `DataObjectBusMetas`.
- Thêm `ToolsModal` (Mirror ngang, Auto-Trim Wall, Global Color Swap, Reassign IDs), `JsonBase64Modal`, `NewLevelModal`, `FolderSetupModal`, `BatchModal` (xuất CSV), `ShortcutsModal` và `scripts/scan-levels.ts`.

### Playtest trực tiếp & Công cụ Giải / Hướng dẫn giải Level
- Xây dựng Headless BusPop Simulator (`src/core/solver/Simulator.ts`) & Multi-Solution Scanner (`src/core/solver/Scanner.ts`) hỗ trợ nhiều lời giải, phát hiện **Choke-points**, ước lượng độ khó Monte Carlo (`Easy / Normal / Hard / SuperHard / Unsolvable`), chẩn đoán kẹt (`DeadLevelReason`), và nước trượt mở đường (`findSlideMoves`).
- Xây dựng `PlaytestModal` (kéo thả khối trực tiếp trên web, 2 bến xe + hàng chờ 5 ô, Undo, **Gợi ý Hint**, **Đi bước gợi ý**) và `SolverModal` (**Step Map Overlay** đánh số bước trên khối + **Step-by-Step Replay**).

### Đồng bộ 1-1 mới nhất với `BusPopGame` (Audit 2026-12-23)
- Bổ sung 3 mechanic mới vừa cập nhật bên game: **`Stone` (19)**, **`ChainLock` (20)** và **`Curtain` (21 / `DataObjectCurtains`)** xuyên suốt từ Core Data, Validator (`CheckKeys`, non-overlap & no-partial-cover cho Curtain), Canvas Renderer, ToolPalette, Inspector đến Simulator.
- Siết luật `DataConnections` nối **đúng 2 khối** (`ListIDObjects.length === 2`), mỗi khối tối đa 1 connection.
- Nâng cấp `Elevator` hỗ trợ mọi `MechanicObject` họ khối (`ID = 0`).
- Đồng bộ chuẩn luật runtime `MatchController` & `MechanicController`: `Ice`, `Hidden` và `Curtain` giảm nhịp khi **xe đầy rời bến (`OnBusDeparted`)**; `KeyBlock`/`KeyTwoLayer` mở được cả `Lock` lẫn `ChainLock`.

### Kiểm thử & Tài liệu
- `npm test`: **3/3 files, 10/10 tests PASS** — gồm **100% byte-for-byte round-trip + Validate** trên toàn bộ 58/58 file `Level_*.json` thật của `BusPopGame`, full `LevelOperations` tests, và audit Solver không crash trên cả 58 màn.
- `tsc --noEmit` & `vite build`: 0 lỗi.
- Hoàn thiện bộ tài liệu `_Docs/` (`ARCHITECTURE.md`, `DATA_SCHEMA.md`, `MECHANICS_GUIDE.md`, `VALIDATION_RULES.md`, `USER_GUIDE.md`), `README.md`, `HDSD_BusPop_ToolLevel.html` và `CHANGELOG.md`.
