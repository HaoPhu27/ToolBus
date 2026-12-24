# Hướng dẫn 21 Mechanics & 8 Overlays (`BusPopGame`)

## 1. Bảng 21 `MechanicObject`

| ID | Enum | Nhóm | Mô tả & Quy tắc runtime |
|---:|---|---|---|
| `-1` | `Wall` | Ô | Ô ngoài bàn (vách cỏ); khối không đi vào được, khách nhảy qua. |
| `0` | `Empty` | Ô | Ô bàn trống (cũng dùng cho ô thân khối nhiều ô & ô dưới `MegaCrate`). |
| `1` | `Block` | Khối | Khối màu thường. Hai khối cùng màu chạm cạnh nhau thì nổ, mỗi ô sinh 1 khách. |
| `2` | `Ice` | Khối | Băng bọc khối (`Ice ≥ 1`, bọc được khối không/một tham số). **Giảm 1 lớp mỗi khi 1 cặp bất kỳ nổ (`Block.AdvanceCovers`).** |
| `3` | `StaticRock` | Vật cản | Đá cố định không phá được. |
| `4` | `Lock` | Vật cản | Ổ khoá chặn ô (`KeyId 1..99`). Mở khi khối mang chìa cùng `KeyId` nổ (1 chìa mở 1 ổ gần nhất). |
| `5` | `BrickWall` | Vật cản | Tường gạch có `Hp ≥ 1`. Mất 1 HP khi có cặp nổ kề cạnh. |
| `6` | `SpawnPipe` | Ống | Ống nhả khách (`ID` khớp `DataObjectSpawnPipes`). Nhả khách đầu hàng đợi khi có cặp cùng màu nổ. |
| `7` | `GlassPipe` | Ống | Ống kính nhả khối, lộ màu (`ID` khớp `DataObjectPipes`, `Type = 1`, theo `Direction`). Đẩy khối ra khi miệng trống. |
| `8` | `MegaCrate` | Overlay | Khóa mechanic cho `DataObjectMegaCrates` (không ghi trong `DataMapTanks`). |
| `9` | `TwoLayer` | Khối | Khối 2 lớp (`Param = InnerColor`). Lớp ngoài nổ xong lộ khối thường màu `InnerColor`. |
| `10` | `KeyBlock` | Khối | Khối mang chìa (`KeyId 1..99`), mở `Lock` hoặc `ChainLock` cùng `KeyId`. |
| `11` | `KeyTwoLayer` | Khối | Khối 2 lớp mang chìa (`KeyId` + `InnerColor`). |
| `12` | `AxisBlock` | Khối | Chỉ trượt theo 1 trục (`1 = Vertical ↕`, `2 = Horizontal ↔`). |
| `13` | `Hidden` | Khối | Khối bí ẩn ẩn màu (`Turns ≥ 1`). **Giảm 1 lượt mỗi khi 1 cặp bất kỳ nổ (`Block.AdvanceCovers`).** |
| `14` | `QueueKey` | Khối | Nổ xong mở khoá 1 ô hàng chờ bị khoá (`LockedQueueSlots`). |
| `15` | `Bomb` | Khối | Bom đếm ngược (`Turns ≥ 1`). Giảm 1 mỗi lượt di chuyển; về 0 = Thua (`Bomb`). |
| `16` | `ColorLock` | Khối | Khoá màu (`LockColor`). Mở khi có cặp màu `LockColor` nổ. |
| `17` | `Crate` | Khối | Thùng phủ (`CrateColor`). Vỡ khi nổ cặp màu `CrateColor` **hoặc** bất kỳ cặp nổ nào kề cạnh. |
| `18` | `Pipe` | Ống | Ống kín nhả khối, ẩn màu khối sắp ra (`DataObjectPipes`, `Type = 0`). |
| `19` | `Stone` | Khối | Khối đá (`IDColor = 0`). Kéo trượt mở đường được, không ghép được, không sinh khách, không cần phá để thắng. |
| `20` | `ChainLock` | Khối | Khối bị xích (`ChainKeyId`, `ChainKeyCount ≥ 1`, bọc được khối khác). Cần đúng `ChainKeyCount` chìa cùng `KeyId` để mở. |
| `21` | `Curtain` | Overlay | Khóa mechanic cho `DataObjectCurtains` (không ghi trong `DataMapTanks`). |

## 2. 8 Danh sách Overlay & Wave Data
1. **`DataConnections`:** Thanh gỗ nối **đúng 2 khối** di chuyển cùng nhau (mỗi khối chỉ thuộc tối đa 1 cặp nối).
2. **`DataObjectSpawnPipes`:** Ống nhả khách (`ID`, `X`, `Y`, `Capacity`, `ListObjects`), khách ra theo `Position`.
3. **`DataObjectPipes`:** Ống nhả khối (thêm `Direction`, `Type`), thanh dài `1..4` theo hướng nhả, ra theo `Position`.
4. **`DataObjectElevators`:** Sàn `Position + Arena`, `HidePreview`, `ListObjects` theo `(X, Y, Order)`. Hỗ trợ mọi loại khối (`ID = 0`). Khi cả sàn trống, `Order` nhỏ nhất (phải liền từ `0`) trồi lên.
5. **`DataObjectMegaCrates`:** Thùng lớn cố định `2×2` (`Position`, `Arena: 2×2`, `Count ≥ 1`), ô dưới trong `DataMapTanks` = `0`. Giảm 1 `Count` khi cặp nổ kề cạnh.
6. **`DataObjectCurtains`:** Rèm phủ vùng `Position + Arena`, `RequireScore ≥ 1`. **Giảm 1 mỗi khi 1 cặp bất kỳ nổ (`MechanicController.AdvanceCurtains`)**; khối dưới rèm bất động và không giảm Ice/Hidden/Bomb cho đến khi rèm mở.
7. **`DataObjectOneWays`:** Ô một chiều (`Position`, `Direction`).
8. **`DataObjectGates`:** Ô cổng màu (`Position`, `IDColor` — chỉ khối cùng màu đi qua được).
