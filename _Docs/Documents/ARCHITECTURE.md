# Kiến trúc `BusPop_ToolLevel`

## 1. Tổng quan công nghệ
- **Frontend:** Vite 6 + React 19 + TypeScript 5.8 (`strict: true`) + Tailwind CSS v4 + Zustand 5 + HTML5 Canvas 2D.
- **Serialization & Compression:** Lossless `BigInt` JSON parser/formatter ([DataLevelIO.ts](../src/core/level/DataLevelIO.ts)) + `pako` (GZip Base64).
- **Local-FS Integration:** Vite middleware (`localFsPlugin` trong [vite.config.ts](../vite.config.ts)) đọc/ghi trực tiếp `Level_{id}.json` trên ổ đĩa và lưu cấu hình per-user tại `~/.buspop-tool.settings.json` (ngoài SVN).
- **Testing:** Vitest 3 (`npm test`), kiểm tra unit + round-trip byte-for-byte trên toàn bộ 58 file thật của `BusPopGame`.

## 2. Phân tầng 4 lớp (Strict Layer Boundaries)

```text
src/
├── core/                  # Pure TypeScript — KHÔNG phụ thuộc React / DOM
│   ├── color/             # 30 màu đồng bộ từ Unity ColorMaterial*.asset
│   ├── constants/         # BlockType (11), DataDirection (Up 0, Down 1, Left 2, Right 3), 21 MechanicObject metadata
│   ├── level/             # Port 1-1: DataLevel.ts, DataLevelConvert.ts (BigInt), DataLevelIO.ts
│   ├── operations/        # Biến đổi bất biến (place/move/rotate/erase, resize, mirror, swap, auto-fill)
│   ├── validator/         # Port 1-1 DataLevelIO.Validate + CheckKeys + cân khách theo từng màu
│   ├── solver/            # Headless Simulator + Multi-Solution Scanner + Choke-point + Monte Carlo
│   └── settings/          # Client gọi /api/fs/* và /api/settings
├── store/                 # Zustand stores (useEditorStore, useWorkspaceStore)
├── features/              # UI theo từng tính năng (toolbar, palette, canvas, busbar, inspector, batch, solver, playtest, shortcuts)
└── components/            # Modal, ToastHost, ColorPickerGrid
```

## 3. Hợp đồng tương thích với `BusPopGame`
1. **Nguồn sự thật duy nhất:** Mọi enum, công thức pack/unpack, luật validate và quy tắc simulation đều bám sát 1-1 với `BusPopGame\Assets\_JellyJamBusEscape\Scripts\LevelData\` và `CoreGame\`.
2. **An toàn tuyệt đối cho số nguyên 16–18 chữ số:** Vì `Ice` (16 chữ số) và `ChainLock` (18 chữ số) vượt `Number.MAX_SAFE_INTEGER` (`9,007,199,254,740,991`), toàn bộ giá trị ô/xe/vật hàng đợi được parse và xử lý bằng **`BigInt`** xuyên suốt `DataLevel`, `DataLevelConvert` và `DataLevelIO`.
3. **Byte-for-byte JSON Round-Trip:** `DataLevelIO.toJson` khớp 100% với Newtonsoft `DataLevelIO.ToJson` của C# (indent 4 spaces, LF `\n`, `InlineWidth = 180` + `Spaced`, bỏ toàn bộ giá trị mặc định `0`/`false`/list rỗng, không newline cuối file) để không sinh diff rác SVN.
4. **Bảo mật Local-FS:** Mọi route `/api/fs/*` và `/api/settings` chỉ chấp nhận `Host`/`Origin` là `localhost`/`127.0.0.1`/`[::1]`, yêu cầu `application/json` với `POST`, và khóa chặt tên file đọc/ghi theo regex `/^Level_(\d+)\.json$/i`.
