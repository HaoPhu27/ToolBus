import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { useEditorStore } from '@/store/useEditorStore';

export const ToastHost: React.FC = () => {
  const toasts = useEditorStore((s) => s.toasts);
  const dismiss = useEditorStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed right-4 bottom-10 z-50 flex flex-col gap-2">
      {toasts.map((t) => {
        const Icon =
          t.kind === 'success'
            ? CheckCircle2
            : t.kind === 'warning'
              ? AlertTriangle
              : t.kind === 'error'
                ? XCircle
                : Info;
        const accent =
          t.kind === 'success'
            ? 'border-[#30D158]/40 text-[#30D158]'
            : t.kind === 'warning'
              ? 'border-[#FFD60A]/40 text-[#FFD60A]'
              : t.kind === 'error'
                ? 'border-[#FF453A]/40 text-[#FF453A]'
                : 'border-[#0A84FF]/40 text-[#0A84FF]';
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 rounded-xl border bg-[#181A21]/95 px-3.5 py-2.5 text-xs shadow-xl ${accent}`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="text-[#F5F7FA]">{t.message}</span>
            <button
              onClick={() => dismiss(t.id)}
              className="ml-1 rounded p-0.5 text-[#A1A8B8] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
