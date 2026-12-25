import React, { useState } from 'react';
import { Modal } from '@/components/Modal';

const SHORTCUTS: Array<[string, string]> = [
  ['V', 'Chế độ Select: kéo khối / vật tới bất kỳ đâu, trúng vật khác thì đổi chỗ'],
  ['W', 'Chế độ Wall: bấm để đặt / bỏ, kéo wall để đổi chỗ'],
  ['B', 'Chế độ Paint (vẽ khối / vật cản theo Brush)'],
  ['E', 'Chế độ Erase (xoá nhanh)'],
  ['I / Alt+Click', 'Eyedropper (hút màu & loại khối)'],
  ['C / Shift+Click', 'Chọn nhiều khối để kéo cùng lúc, hoặc nối 2 khối'],
  ['R', 'Xoay hướng Brush hoặc khối đang chọn CW 90°'],
  ['Double-Click khối', 'Xoay nhanh khối CW 90°'],
  ['Right-Click', 'Xoay hướng khối đang cầm (hoặc khối / máy nhả / mũi tên trên bàn) CW 90°'],
  ['Shift + Right-Click', 'Xoá nhanh ô / khối'],
  ['Ctrl+C', 'Copy khối đang chọn ra tay (cầm sẵn để đặt nhiều chỗ)'],
  ['Arrow Keys', 'Dịch các khối / vật đang chọn từng ô, trúng vật khác thì đổi chỗ'],
  ['0 – 9', 'Cầm nhanh: 0 Empty, 1 Block, 2 Ice, 3 TwoLayer, 4 Axis, 5 Hidden, 6 Bomb, 7 GlassPipe, 8 Pipe, 9 Rock'],
  ['H', 'Bật / tắt Hidden cho các khối đang chọn'],
  ['F', 'Đưa bàn về vừa khung'],
  ['Right-Click ô màu', 'Trên thanh cân màu: đổi toàn bộ màu đó, hoặc chọn mọi khối cùng màu'],
  ['Esc', 'Thả khối đang cầm, quay về chế độ Select'],
  ['Del / Backspace', 'Xoá khối / ô đang chọn'],
  ['Ctrl+Z / Ctrl+Y', 'Undo / Redo (tối đa 60 bước)'],
  ['Ctrl+S', 'Lưu Level_{id}.json ra Export Folder'],
  ['[ / ]', 'Chuyển Level trước / sau'],
  ['Space + Drag / Wheel', 'Pan & Zoom bàn (zoom theo con trỏ)'],
  ['F1 / ?', 'Mở bảng phím tắt'],
];

export const ShortcutsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = SHORTCUTS.filter((row) => row.join(' ').toLowerCase().includes(q));
  return (
  <Modal title="Phím tắt & Thao tác chuột" onClose={onClose} widthClass="max-w-lg">
    <input
      autoFocus
      type="search"
      value={query}
      onChange={(e) => setQuery(e.target.value)}
      placeholder="Tìm phím tắt…"
      aria-label="Tìm phím tắt"
      className="inset-track mb-2 h-9 w-full rounded-[9px] px-3 text-[13px] text-white outline-none"
    />
    {shown.length === 0 && <p className="py-3 text-[13px] text-[#9AA3B8]">Không có phím tắt nào khớp.</p>}
    <div className="divide-y divide-white/5 text-xs">
      {shown.map(([keys, desc]) => (
        <div key={keys} className="flex items-center justify-between py-2">
          <span className="text-[#D0D6E4]">{desc}</span>
          <kbd className="rounded-md border border-white/15 bg-[#14161D] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
            {keys}
          </kbd>
        </div>
      ))}
    </div>
  </Modal>
  );
};
