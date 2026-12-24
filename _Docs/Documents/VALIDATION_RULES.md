# Quy tắc Validate (`LevelValidator`)

> Mirror 1-1 với `DataLevelIO.Validate()` (Version 3) của `BusPopGame`, cộng thêm bảng cân khách theo từng màu và cảnh báo tĩnh dưới 1ms.

## 1. Lỗi cứng (Hard Errors — chặn Publish / game không nạp được)
1. **Meta & Kích thước:**
   - `Version === 3`, `LevelId > 0`, `DataWaves.length >= 1`.
   - Mọi wave phải có cùng `Columns × Rows` (> 0) và mọi hàng có đủ `Columns` ô.
2. **ID & Trùng lặp (riêng theo từng namespace trong mỗi wave):**
   - Block ID, SpawnPipe ID, Pipe ID, Elevator ID, MegaCrate ID, Curtain ID, Bus ID: `1..999`, duy nhất trong từng loại.
3. **Thuộc tính khối (`CheckBlock`):**
   - `Stone` (hoặc `Ice`/`ChainLock` bọc `Stone`): `IDColor` bắt buộc `= 0`. Mọi khối khác phải có `IDColor` hợp lệ (`1..30`).
   - Màu phụ (`InnerColor`, `LockColor`, `CrateColor`) nếu khác `0` phải hợp lệ (`1..30`).
   - `TwoLayer`/`KeyTwoLayer` phải có `InnerColor > 0`; `KeyBlock`/`KeyTwoLayer` cần `KeyId 1..99`; `AxisBlock` cần `Axis = 1|2`; `Hidden`/`Bomb` cần `≥ 1`; `Ice` cần `Ice ≥ 1`; `ChainLock` cần `ChainKeyId ≥ 1` & `ChainKeyCount ≥ 1`; khối bọc bên trong `Ice`/`ChainLock` phải là khối không tham số hoặc 1 tham số.
   - Không có hình/hướng ngoài `BlockType (0..10)` & `DataDirection (0..3)`.
   - Khối nhiều ô nằm gọn trong bàn, mọi ô thân khác ô gốc phải là `0`, không chồng lên vật khác.
4. **MegaCrate, Curtain, OneWay & Gate:**
   - `MegaCrate`: `Arena` bắt buộc `2×2`, `Count ≥ 1`, nằm trong bàn, 4 ô bên dưới `= 0` và không chồng vật khác.
   - `Curtain`: `RequireScore ≥ 1`, `Arena ≥ 1×1`, nằm trong bàn, không chồng rèm khác, **không che nửa chừng một khối nhiều ô**.
   - `OneWay`, `Gate`: nằm trong bàn, không trùng ô với vật cùng loại, không nằm trên `Wall` / `StaticRock` / `SpawnPipe`.
5. **Tham chiếu hai chiều & Đủ chìa (`CheckKeys`):**
   - `DataConnections`: mỗi phần tử nối **đúng 2 khối kề nhau** có mặt trên lưới, không khối nào nằm trong > 1 connection.
   - `DataObjectSpawnPipes` ↔ ô `SpawnPipe`; `DataObjectPipes` ↔ ô `GlassPipe` / `Pipe`: khớp `ID`, `X`, `Y`, `Direction`, `Type`; `Capacity` = số vật; `Position` liền từ `0`; vật là `Block` có `ID = 0` (thanh dài tối đa `4` theo hướng nhả).
   - Miệng ống nhả khối không hướng ra ngoài bàn hay vào `Wall` / `StaticRock` / `SpawnPipe`.
   - `DataObjectElevators`: nằm trong bàn, không rỗng, vật có `ID = 0`, không trùng `(X, Y, Order)`, `Order` liền từ `0`.
   - `CheckKeys`: Nếu wave có `ChainLock` dùng `KeyId`, tổng số chìa (trên lưới + trong thang máy) phải `≥` tổng số `Lock` + tổng `ChainKeyCount` của `KeyId` đó.
   - `DataObjectBusMetas`: `BusID` tồn tại trong `DataBusQueue`, không toàn giá trị mặc định, `ListIDColors` (nếu có) đủ `Capacity` phần tử, `0 ≤ PreSeatedCount ≤ Capacity`.
6. **Tổng khách = Tổng ghế trống:**
   - Tổng khách toàn level (ô khối thường + lớp trong `TwoLayer`/`KeyTwoLayer` + `SpawnPipe` + `Pipe` + `Elevator`, bỏ qua `Stone`) phải bằng tổng `Capacity - PreSeatedCount` của toàn bộ `DataBusQueue`.

## 2. Cảnh báo (Warnings — giúp Designer phát hiện sớm)
- **Lệch cân theo từng màu:** Khi tổng khách khớp tổng ghế nhưng một màu cụ thể bị dư/thiếu ghế (hiện đỏ trong tab **Cân màu**).
- **Cỡ xe ngoài chuẩn prefab:** `Capacity` khác `2 / 3 / 4 / 5 / 6`.
- **Thiếu chìa:** Số `Lock` nhiều hơn số chìa cùng `KeyId` (một chìa chỉ mở một ổ). `KeyId` có `ChainLock` mà thiếu chìa thì là lỗi.
- **Chìa thừa:** Có khối mang chìa mà không có `Lock` / `ChainLock` cùng `KeyId`.
- **Sàn thang máy** khác `1×1` / `2×2` (prefab không có).
