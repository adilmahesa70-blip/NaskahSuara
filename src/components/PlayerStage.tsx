import React, { useEffect, useRef } from "react";
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Subtitles,
} from "lucide-react";
import type { ScriptSegment, SegmentAudioState } from "../types/script";
import { formatTimecode } from "../utils/wav";

interface PlayerStageProps {
  judul: string;
  segments: ScriptSegment[];
  audioMap: Record<string, SegmentAudioState>;
  activeIndex: number;
  isPlaying: boolean;
  isInPauseGap: boolean;
  pauseRemainingSec: number;
  segmentElapsedSec: number;
  segmentDurationSec: number;
  showSubtitles: boolean;
  onToggleSubtitles: () => void;
  onPlayToggle: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  analyserNode: AnalyserNode | null;
  cinemaMode?: boolean;
  hasFullStoryAudio?: boolean;
}

export const PlayerStage: React.FC<PlayerStageProps> = ({
  judul,
  segments,
  audioMap,
  activeIndex,
  isPlaying,
  isInPauseGap,
  pauseRemainingSec,
  segmentElapsedSec,
  segmentDurationSec,
  showSubtitles,
  onToggleSubtitles,
  onPlayToggle,
  onStop,
  onPrev,
  onNext,
  analyserNode,
  cinemaMode = false,
  hasFullStoryAudio = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentSegment = segments[activeIndex] ?? segments[0];
  const currentAudioState = currentSegment
    ? audioMap[currentSegment.id]
    : undefined;

  const readyCount = segments.filter(
    (s) => audioMap[s.id]?.status === "ready"
  ).length;

  const progressPct =
    segmentDurationSec > 0
      ? Math.min(100, Math.max(0, (segmentElapsedSec / segmentDurationSec) * 100))
      : 0;

  // Real-time audio waveform visualizer driven by Web Audio AnalyserNode
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const barCount = 48;
    const freqData = analyserNode
      ? new Uint8Array(analyserNode.frequencyBinCount)
      : null;

    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      if (analyserNode && freqData && isPlaying && !isInPauseGap) {
        analyserNode.getByteFrequencyData(freqData);
      }

      const gap = 3;
      const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);
      const centerY = height / 2;

      for (let i = 0; i < barCount; i++) {
        let amplitude = 0.06;
        if (analyserNode && freqData && isPlaying && !isInPauseGap) {
          const binIndex = Math.min(
            freqData.length - 1,
            Math.floor((i / barCount) * (freqData.length * 0.55))
          );
          amplitude = Math.max(0.08, freqData[binIndex] / 255);
        }

        const barHeight = Math.max(3, amplitude * (height - 8));
        const x = i * (barWidth + gap);
        const y = centerY - barHeight / 2;

        ctx.fillStyle =
          isPlaying && !isInPauseGap
            ? amplitude > 0.45
              ? "rgba(244, 63, 94, 0.9)"
              : "rgba(225, 29, 72, 0.55)"
            : "rgba(148, 163, 184, 0.22)";

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 1.5);
        ctx.fill();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [analyserNode, isPlaying, isInPauseGap]);

  return (
    <section
      aria-label="Pemutar Cerita dan Subtitle"
      className={`rounded-xl border border-white/10 bg-[#13161F] ${
        cinemaMode ? "p-8 sm:p-10" : "p-6"
      }`}
    >
      {/* Header row with unboxed metadata */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-4">
        <div className="flex items-center gap-2.5 text-xs text-slate-400">
          <span className="font-medium text-slate-200">{judul}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            Segmen {String(activeIndex + 1).padStart(2, "0")}/
            {String(segments.length).padStart(2, "0")}
          </span>
          {currentSegment && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Jeda {currentSegment.jeda.toFixed(1)} dtk
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleSubtitles}
          className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded px-2 py-1 ${
            showSubtitles
              ? "text-rose-400 hover:text-rose-300"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Subtitles className="h-3.5 w-3.5" />
          <span>{showSubtitles ? "Subtitle Aktif" : "Subtitle Disembunyikan"}</span>
        </button>
      </div>

      {/* Subtitle Display Area */}
      <div
        className={`flex flex-col justify-center ${
          cinemaMode ? "min-h-[200px] py-10" : "min-h-[136px] py-6"
        }`}
      >
        {showSubtitles && currentSegment ? (
          <div className="space-y-3">
            <p
              className={`font-sans leading-relaxed text-slate-100 text-balance ${
                cinemaMode ? "text-xl sm:text-2xl font-medium" : "text-lg sm:text-xl font-medium"
              }`}
            >
              “{currentSegment.teks}”
            </p>
            {isInPauseGap ? (
              <p className="text-xs font-mono tabular-nums text-amber-400">
                Jeda dramatis antar segmen · {pauseRemainingSec.toFixed(1)} dtk
              </p>
            ) : !hasFullStoryAudio && currentAudioState?.status === "idle" ? (
              <p className="text-xs text-slate-500">
                Tekan “Buat Audio Cerita” di kanan atas untuk membuat suara seluruh naskah dalam 1 proses.
              </p>
            ) : currentAudioState?.status === "error" ? (
              <p className="text-xs text-rose-400">
                {currentAudioState.error}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            Subtitle disembunyikan. Aktifkan “Subtitle Aktif” untuk membaca teks narasi secara langsung.
          </p>
        )}
      </div>

      {/* Real-time Audio Waveform Canvas */}
      <div className="mb-4">
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="h-12 w-full block"
        />
      </div>

      {/* Progress Bar & Timecodes */}
      <div className="mb-5 space-y-2">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
          <div
            className="h-full bg-rose-500 transition-[width] duration-100"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
          <span>{formatTimecode(segmentElapsedSec)}</span>
          <span>
            {hasFullStoryAudio
              ? "Audio cerita utuh siap"
              : `${readyCount}/${segments.length} segmen siap`}
          </span>
          <span>{formatTimecode(segmentDurationSec)}</span>
        </div>
      </div>

      {/* Transport Controls */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPrev}
            disabled={activeIndex <= 0}
            aria-label="Segmen sebelumnya"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] disabled:opacity-35 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onPlayToggle}
            disabled={readyCount === 0 && !hasFullStoryAudio}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-100 px-5 text-xs font-semibold text-slate-950 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5 fill-current" />
                <span>Jeda Putar</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Putar Cerita</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={activeIndex >= segments.length - 1}
            aria-label="Segmen berikutnya"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] disabled:opacity-35 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            <SkipForward className="h-4 w-4" />
          </button>

          {isPlaying && (
            <button
              type="button"
              onClick={onStop}
              aria-label="Hentikan pemutaran"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs font-medium text-slate-300 hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Berhenti</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
