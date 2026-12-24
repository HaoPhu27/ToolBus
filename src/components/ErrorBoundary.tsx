import React from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';
import { deleteUserSettings } from '@/core/settings/UserSettings';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[BusPop][ErrorBoundary]', error, info.componentStack);
  }

  private handleResetAndReload = async () => {
    await deleteUserSettings();
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#090A0E] p-6 text-[#F5F7FA]">
        <div className="w-full max-w-lg space-y-4 rounded-2xl border border-white/15 bg-[#14161D] p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF453A]/15 text-[#FF453A]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">BusPop Studio gặp lỗi không mong muốn</h1>
              <p className="text-xs text-[#A1A8B8]">Dữ liệu đã lưu trên máy không bị ảnh hưởng.</p>
            </div>
          </div>

          <pre className="max-h-40 overflow-auto rounded-lg border border-white/10 bg-[#0D0F14] p-3 font-mono text-[11px] text-[#FF867E]">
            {this.state.error?.message || 'Unknown error'}
          </pre>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => void this.handleResetAndReload()}
              className="flex h-9 items-center gap-1.5 rounded-[10px] border border-[#FF453A]/40 bg-[#FF453A]/15 px-3 text-xs font-semibold text-[#FF6961] hover:bg-[#FF453A]/25"
            >
              <Trash2 className="h-3.5 w-3.5" /> Reset settings & Reload
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex h-9 items-center gap-1.5 rounded-[10px] bg-[#0A84FF] px-4 text-xs font-semibold text-white hover:bg-[#3199FF]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Tải lại tool
            </button>
          </div>
        </div>
      </div>
    );
  }
}
