import React, { useMemo, useState } from 'react';
import { Copy, Upload } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { fromBase64, fromJson, toBase64, toJson } from '@/core/level/DataLevelIO';
import { useEditorStore } from '@/store/useEditorStore';

export const JsonBase64Modal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const level = useEditorStore((s) => s.level);
  const commitLevel = useEditorStore((s) => s.commitLevel);
  const pushToast = useEditorStore((s) => s.pushToast);

  const [tab, setTab] = useState<'json' | 'base64'>('json');
  const initialJson = useMemo(() => toJson(level, true), [level]);
  const initialB64 = useMemo(() => toBase64(level, true), [level]);
  const [text, setText] = useState(initialJson);

  const switchTab = (next: 'json' | 'base64') => {
    setTab(next);
    setText(next === 'json' ? initialJson : initialB64);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    pushToast('success', `Đã copy ${tab.toUpperCase()}`);
  };

  const handleImport = () => {
    try {
      const parsed = tab === 'json' ? fromJson(text) : fromBase64(text);
      commitLevel(parsed);
      pushToast('success', `Đã import Level_${parsed.LevelId} từ ${tab.toUpperCase()}`);
      onClose();
    } catch (err) {
      pushToast('error', `Parse lỗi: ${(err as Error).message}`);
    }
  };

  return (
    <Modal
      title="JSON & Base64 GZip (DataLevel V3)"
      subtitle="Byte-identical với C# DataLevelIO.ToJson / ToBase64"
      onClose={onClose}
      widthClass="max-w-3xl"
      footer={
        <>
          <button
            onClick={() => void handleCopy()}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#20232D] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#0A84FF]"
          >
            <Copy className="h-3.5 w-3.5" /> Copy
          </button>
          <button
            onClick={handleImport}
            className="flex items-center gap-1.5 rounded-lg bg-[#0A84FF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3199FF]"
          >
            <Upload className="h-3.5 w-3.5" /> Apply / Import
          </button>
        </>
      }
    >
      <div className="mb-3 flex gap-2">
        <button
          onClick={() => switchTab('json')}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
            tab === 'json' ? 'bg-[#0A84FF] text-white' : 'bg-[#14161D] text-[#A1A8B8]'
          }`}
        >
          JSON (Version 3)
        </button>
        <button
          onClick={() => switchTab('base64')}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
            tab === 'base64' ? 'bg-[#0A84FF] text-white' : 'bg-[#14161D] text-[#A1A8B8]'
          }`}
        >
          Base64 GZip (Remote Config)
        </button>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        className="h-[420px] w-full rounded-xl border border-white/15 bg-[#0B0D12] p-3 font-mono text-xs text-[#D6E4FF] outline-none focus:border-[#0A84FF]"
      />
    </Modal>
  );
};
