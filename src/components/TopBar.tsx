import React from "react";
import { Loader2, Square, Volume2 } from "lucide-react";

export type WorkspaceTab = "studio" | "pemutar" | "json";

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  isBatchGenerating: boolean;
  batchProgress: { done: number; total: number };
  onGenerateAll: () => void;
  onCancelBatch: () => void;
  hasSegments: boolean;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  isBatchGenerating,
  batchProgress,
  onGenerateAll,
  onCancelBatch,
  hasSegments,
}) => {
  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: "studio", label: "Studio Naskah" },
    { id: "pemutar", label: "Pemutar Subtitle" },
    { id: "json", label: "Editor JSON" },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B0D12]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-8 px-6 py-3.5">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab("studio")}
          className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
        >
          NaskahSuara
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Navigasi ruang kerja"
          className="hidden sm:flex items-center gap-7"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded ${
                  isActive
                    ? "text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-rose-500"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          {isBatchGenerating ? (
            <button
              type="button"
              onClick={onCancelBatch}
              className="inline-flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/60 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/70 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="font-mono tabular-nums">
                {batchProgress.total > 1
                  ? `Hentikan (${batchProgress.done}/${batchProgress.total})`
                  : "Membuat Audio…"}
              </span>
              {batchProgress.total > 1 && <Square className="h-3 w-3 fill-current" />}
            </button>
          ) : (
            <button
              type="button"
              onClick={onGenerateAll}
              disabled={!hasSegments}
              className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Buat Audio Cerita</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile navigation strip */}
      <div className="flex sm:hidden items-center gap-4 border-t border-white/8 px-6 py-2 overflow-x-auto">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 ${
                isActive ? "text-rose-400" : "text-slate-400"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
