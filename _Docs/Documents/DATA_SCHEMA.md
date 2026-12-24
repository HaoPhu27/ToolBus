# Data Schema — `DataLevel` Version 3

> Khớp 1-1 với `BusPopGame/Assets/_JellyJamBusEscape/Scripts/LevelData/DataLevel.cs`, `DataLevelConvert.cs`, `DataLevelIO.cs`.

## 1. Cấu trúc tổng thể `Level_{id}.json`
```json
{
    "Version": 3,
    "LevelId": 21,
    "IDMap": 0,
    "DataWaves": [
        {
            "DataBusQueue": [1020301, 2020301],
            "DataObjectBusMetas": [],
            "DataMapTanks": [
                {"Values": [3010191001, 0, 0, 3010200301, 0]}
            ],
            "DataConnections": [],
            "DataObjectPipes": [],
            "DataObjectSpawnPipes": [],
            "DataObjectOneWays": [],
            "DataObjectGates": [],
            "DataObjectElevators": [],
            "DataObjectMegaCrates": [],
            "DataObjectCurtains": []
        }
    ]
}
```
> Mọi field đều được ghi, kể cả `0`, `false` và mảng rỗng. File có `Version` khác 3 bị từ chối khi mở.

### Các list object
| List | Field (đúng thứ tự ghi) |
|---|---|
| `DataObjectBusMetas` | `BusID, IDColorSecondary, ListIDColors, PreSeatedCount` |
| `DataObjectPipes` (ống nhả khối) | `ID, X, Y, Direction, Capacity, ListObjects[{Position, Id}], Type` (`0` = ô `Pipe`, `1` = ô `GlassPipe`) |
| `DataObjectSpawnPipes` (ống nhả khách) | `ID, X, Y, Capacity, ListObjects[{Position, Id}]` |
| `DataObjectOneWays` | `Position, Direction` |
| `DataObjectGates` | `Position, IDColor` |
| `DataObjectElevators` | `ID, Position, Arena, HidePreview, ListObjects[{X, Y, Order, Id}]` |
| `DataObjectMegaCrates` | `ID, Position, Arena, Count` |
| `DataObjectCurtains` | `ID, Position, Arena, RequireScore` |

Ống ghi ở hai chỗ: ô trên lưới và object cùng `ID`. Tool lấy ô trên lưới làm gốc và tự cập nhật object (`syncPipesFromGrid` trong `LevelOperations.ts`).

## 2. Hệ toạ độ & Hướng
- **`DataMapTanks[row].Values[col]`:**
  - `X = col` (trái → phải, `0 .. Columns - 1`).
  - `Y = row` (**dưới → trên**, `row = 0` là hàng **đáy bàn**, sát hàng chờ & 2 bến xe buýt).
- **Ô gốc của khối nhiều ô:** Ô thuộc khối có **`Y` nhỏ nhất (dưới cùng), sau đó `X` nhỏ nhất (trái nhất)**. Chỉ ô gốc mang giá trị packed; mọi ô thân còn lại trong `DataMapTanks` phải là `0`.
- **`DataDirection` (như HungryFrog):**
  - `0 = Up`, `1 = Down` (về phía hàng chờ), `2 = Left`, `3 = Right`.
  - Số **không** theo vòng xoay: khi xoay hay tính góc phải dùng `CLOCKWISE_DIRECTIONS` / `quarterTurns()` trong `blockShapes.ts`.

## 3. 11 Hình khối (`BlockType`)
| Int | Enum | Số ô | Hình ở hướng `Up` (trên → dưới) |
|---:|---|---:|---|
| 0 | `Block1x1` | 1 | `#` |
| 1 | `Block1x2` | 2 | `#` / `#` |
| 2 | `Block1x3` | 3 | `#` / `#` / `#` |
| 3 | `Block1x4` | 4 | `#` / `#` / `#` / `#` |
| 4 | `Block2x2` | 4 | `##` / `##` |
| 5 | `Block2x3` | 6 | `##` / `##` / `##` |
| 6 | `Block7` | 4 | `##` / `.#` / `.#` |
| 7 | `BlockArrow` | 3 | `#.` / `##` |
| 8 | `BlockCross` | 5 | `.#.` / `###` / `.#.` |
| 9 | `BlockDelta` | 4 | `.#.` / `###` |
| 10 | `BlockJ` | 4 | `.#` / `.#` / `##` |

## 4. Công thức Decimal Packing (`BigInt`, đọc từ phải sang trái)

### Phần chung của mọi khối (10 chữ số bên phải)
`{Direction:D1}{BlockType:D2}{ID:D3}{IDColor:D2}{Type:D2}`
- Ví dụ 1×1 Up ID 7 màu 10: `71001` (`0|00|007|10|01`).
- Ví dụ thanh ngang 1×2 (`Dir=3, BlockType=01`) ID 7 màu 10: `3010071001`.

### Tham số Mechanic ghép vào bên TRÁI phần chung
| Loại khối | Phần bên trái | Dài tối đa |
|---|---|---:|
| `Block (01)`, `QueueKey (14)`, `Stone (19, IDColor=0)` | *(không thêm)* | 10 |
| `TwoLayer (09)`, `KeyBlock (10)`, `AxisBlock (12)`, `Hidden (13)`, `Bomb (15)`, `ColorLock (16)`, `Crate (17)` | `{Param:D2}` | 12 |
| `KeyTwoLayer (11)` | `{KeyId:D2}{InnerColor:D2}` | 14 |
| `Ice (02)` | `[{InnerParam:D2}{InnerType:D2}]{Ice:D2}` | 16 |
| `ChainLock (20)` | `[{InnerParam:D2}{InnerType:D2}]{KeyCount:D2}{KeyId:D2}` | 18 |

### Ô không phải khối & Hàng đợi & Xe
- `Wall`: `-1` | `Empty`: `0` | `StaticRock`: `3`
- `Lock (04)`: `{KeyId:D2}04`
- `BrickWall (05)`: `{Hp:D2}05`
- `SpawnPipe (06)`: `{ID:D3}06`
- `GlassPipe (07)` / `Pipe (18)`: `{ID:D3}{Direction:D2}{Type:D2}`
- **Vật trong `DataObjectPipes` / `DataObjectSpawnPipes` (`ObjectQueue.Id`):** Giá trị `Block (01)` với `ID = 0`; `Position` chạy `0, 1, 2…`, `Capacity` = số vật.
- **Vật trong `DataObjectElevators` (`ObjectInElevator.Id`):** Mọi `MechanicObject` họ khối với `ID = 0`.
- **Xe (`DataBusQueue`):** `{ID:D3}{Capacity:D2}{IDColor:D2}{BusType:D2}` (`BusType.Normal = 1`, cỡ chuẩn `2 / 3 / 4 / 5 / 6`).

## 5. Bảng 30 màu chuẩn (`BlockColor` 1..30)
Đồng bộ trực tiếp từ `BusPopGame/Assets/_JellyJamBusEscape/Data/Colors/ColorMaterial 01..30.asset` qua lệnh `npm run sync:colors` → [colors.json](../src/core/color/colors.json).
