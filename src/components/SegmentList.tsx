import React, { useState } from "react";
import {
  Check,
  Download,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { ScriptSegment, SegmentAudioState } from "../types/script";

interface SegmentListProps {
  segments: ScriptSegment[];
  audioMap: Record<string, SegmentAudioState>;
  activeIndex: number;
  playingSegmentId: string | null;
  onSelectSegment: (index: number) => void;
  onPlaySegment: (index: number) => void;
  onGenerateSegment: (segment: ScriptSegment) => void;
  onUpdateSegment: (id: string, patch: Partial<ScriptSegment>) => void;
  onDeleteSegment: (id: string) => void;
  onAddSegment: () => void;
  onDownloadSegment: (segment: ScriptSegment) => void;
  onGenerateAllSegments: () => void;
  isBatchGenerating: boolean;
}

export const SegmentList: React.FC<SegmentListProps> = ({
  segments,
  audioMap,
  activeIndex,
  playingSegmentId,
  onSelectSegment,
  onPlaySegment,
  onGenerateSegment,
  onUpdateSegment,
  onDeleteSegment,
  onAddSegment,
  onDownloadSegment,
  onGenerateAllSegments,
  isBatchGenerating,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <section
      aria-label="Daftar Segmen Naskah"
      className="rounded-xl border border-white/10 bg-[#13161F]"
    >
      <div className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Segmen Narasi
          </h2>
          <p className="text-xs text-slate-400">
            Klik teks untuk menyunting kalimat atau atur jeda antar segmen secara langsung.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onGenerateAllSegments}
            disabled={isBatchGenerating || segments.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Buat Per Segmen</span>
          </button>

          <button
            type="button"
            onClick={onAddSegment}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Segmen</span>
          </button>
        </div>
      </div>

      <div className="divide-y divide-white/8">
        {segments.map((seg, idx) => {
          const state = audioMap[seg.id] ?? { status: "idle" };
          const isCurrent = idx === activeIndex;
          const isThisPlaying = playingSegmentId === seg.id;
          const isEditing = editingId === seg.id;

          return (
            <div
              key={seg.id}
              onClick={() => onSelectSegment(idx)}
              className={`group px-6 py-4 transition-colors ${
                isCurrent ? "bg-white/[0.03]" : "hover:bg-white/[0.015]"
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                {/* Left: Index + Text */}
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        isCurrent ? "text-rose-400" : "text-slate-300"
                      }`}
                    >
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{seg.id}</span>
                    <span aria-hidden="true">·</span>
                    <label
                      className="inline-flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span>Jeda</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="10"
                        value={seg.jeda}
                        onChange={(e) =>
                          onUpdateSegment(seg.id, {
                            jeda: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        aria-label={`Jeda detik untuk segmen ${seg.id}`}
                        className="w-14 rounded border border-white/10 bg-[#0B0D12] px-1.5 py-0.5 text-right font-mono tabular-nums text-xs text-slate-200 focus:border-rose-500 focus:outline-none"
                      />
                      <span>dtk</span>
                    </label>

                    {state.status === "ready" && state.durationSec !== undefined && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-emerald-400">
                          Siap ({state.durationSec.toFixed(1)} dtk)
                        </span>
                      </>
                    )}
                    {state.status === "generating" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-400">Membuat suara…</span>
                      </>
                    )}
                    {state.status === "error" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-rose-400">Gagal</span>
                      </>
                    )}
                  </div>

                  {isEditing ? (
                    <div
                      className="space-y-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <textarea
                        rows={2}
                        value={seg.teks}
                        onChange={(e) =>
                          onUpdateSegment(seg.id, { teks: e.target.value })
                        }
                        className="w-full rounded-lg border border-rose-500/60 bg-[#0B0D12] px-3 py-2 text-sm text-slate-100 leading-relaxed focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-white/15"
                      >
                        <Check className="h-3 w-3" />
                        <span>Selesai Sunting</span>
                      </button>
                    </div>
                  ) : (
                    <p
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectSegment(idx);
                        setEditingId(seg.id);
                      }}
                      title="Klik untuk menyunting teks"
                      className="cursor-text text-sm leading-relaxed text-slate-200 hover:text-white"
                    >
                      {seg.teks}
                    </p>
                  )}

                  {state.status === "error" && state.error && (
                    <p className="text-xs text-rose-400">{state.error}</p>
                  )}
                </div>

                {/* Right: Segment Audio Actions */}
                <div
                  className="flex items-center gap-1.5 shrink-0 pt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {state.status === "ready" && (
                    <button
                      type="button"
                      onClick={() => onPlaySegment(idx)}
                      aria-label={
                        isThisPlaying
                          ? `Jeda segmen ${seg.id}`
                          : `Putar segmen ${seg.id}`
                      }
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isThisPlaying
                          ? "bg-rose-600 text-white"
                          : "border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1]"
                      }`}
                    >
                      {isThisPlaying ? (
                        <>
                          <Pause className="h-3 w-3 fill-current" />
                          <span>Jeda</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3 w-3 fill-current" />
                          <span>Putar</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onGenerateSegment(seg)}
                    disabled={state.status === "generating"}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                  >
                    {state.status === "generating" ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>Proses</span>
                      </>
                    ) : state.status === "ready" ? (
                      <>
                        <RefreshCw className="h-3 w-3" />
                        <span>Ulang</span>
                      </>
                    ) : (
                      <span>Buat Audio</span>
                    )}
                  </button>

                  {state.status === "ready" && (
                    <button
                      type="button"
                      onClick={() => onDownloadSegment(seg)}
                      aria-label={`Unduh WAV segmen ${seg.id}`}
                      title="Unduh WAV segmen"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {segments.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteSegment(seg.id)}
                      aria-label={`Hapus segmen ${seg.id}`}
                      title="Hapus segmen"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-rose-950/50 hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
