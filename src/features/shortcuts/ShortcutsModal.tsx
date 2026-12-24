import React from 'react';
import { Modal } from '@/components/Modal';

const SHORTCUTS: Array<[string, string]> = [
  ['V', 'Chế độ Select (chọn / kéo di chuyển khối)'],
  ['B', 'Chế độ Paint (vẽ khối / vật cản theo Brush)'],
  ['E', 'Chế độ Erase (xoá nhanh)'],
  ['I / Alt+Click', 'Eyedropper (hút màu & loại khối)'],
  ['C / Shift+Click', 'Chọn nhiều khối để nối (DataConnections)'],
  ['R', 'Xoay hướng Brush hoặc khối đang chọn CW 90°'],
  ['Double-Click khối', 'Xoay nhanh khối CW 90°'],
  ['Right-Click', 'Xoay hướng khối đang cầm (hoặc khối / máy nhả / mũi tên trên bàn) CW 90°'],
  ['Shift + Right-Click', 'Xoá nhanh ô / khối'],
  ['Ctrl+C', 'Copy khối đang chọn ra tay (cầm sẵn để đặt nhiều chỗ)'],
  ['Arrow Keys', 'Dịch chuyển khối đang chọn từng ô (↑ ↓ ← →)'],
  ['Esc', 'Thả khối đang cầm, quay về chế độ Select'],
  ['Del / Backspace', 'Xoá khối / ô đang chọn'],
  ['Ctrl+Z / Ctrl+Y', 'Undo / Redo (tối đa 60 bước)'],
  ['Ctrl+S', 'Lưu Level_{id}.json ra Export Folder'],
  ['[ / ]', 'Chuyển Level trước / sau'],
  ['Space + Drag / Wheel', 'Pan & Zoom bàn'],
  ['F1 / ?', 'Mở bảng phím tắt'],
];

export const ShortcutsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Modal title="Phím tắt & Thao tác chuột" onClose={onClose} widthClass="max-w-lg">
    <div className="divide-y divide-white/5 text-xs">
      {SHORTCUTS.map(([keys, desc]) => (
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
