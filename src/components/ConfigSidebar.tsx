import React, { useRef } from "react";
import {
  FileAudio,
  FileCode2,
  RotateCcw,
  Subtitles,
  Upload,
} from "lucide-react";
import {
  MODEL_OPTIONS,
  VOICE_OPTIONS,
  type GeminiTtsModel,
  type GeminiVoiceName,
  type TtsScript,
} from "../types/script";

interface ConfigSidebarProps {
  script: TtsScript;
  voiceName: GeminiVoiceName;
  model: GeminiTtsModel;
  stylePrompt: string;
  readyCount: number;
  totalCount: number;
  totalAudioDurationSec: number;
  totalJedaSec: number;
  onChangeVoice: (voice: GeminiVoiceName) => void;
  onChangeModel: (model: GeminiTtsModel) => void;
  onChangeStylePrompt: (style: string) => void;
  onResetStylePrompt: () => void;
  onToggleSubtitleSetting: () => void;
  onUploadJsonFile: (file: File) => void;
  onResetDefaultScript: () => void;
  onDownloadCombinedWav: () => void;
  onDownloadSrt: () => void;
  onDownloadJson: () => void;
  hasFullStoryAudio?: boolean;
}

export const ConfigSidebar: React.FC<ConfigSidebarProps> = ({
  script,
  voiceName,
  model,
  stylePrompt,
  readyCount,
  totalCount,
  totalAudioDurationSec,
  totalJedaSec,
  onChangeVoice,
  onChangeModel,
  onChangeStylePrompt,
  onResetStylePrompt,
  onToggleSubtitleSetting,
  onUploadJsonFile,
  onResetDefaultScript,
  onDownloadCombinedWav,
  onDownloadSrt,
  onDownloadJson,
  hasFullStoryAudio = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadJsonFile(file);
    }
    e.target.value = "";
  };

  return (
    <aside className="rounded-xl border border-white/10 bg-[#13161F] p-6 space-y-6 h-fit">
      {/* File & Script Source */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Berkas Naskah
          </h2>
          <span className="font-mono text-xs text-slate-400">
            {script.suara}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Muat JSON</span>
          </button>

          <button
            type="button"
            onClick={onResetDefaultScript}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Awal</span>
          </button>
        </div>
      </div>

      {/* Gemini TTS Model & Voice */}
      <div className="space-y-4 border-t border-white/8 pt-5">
        <h2 className="font-display text-sm font-semibold text-slate-100">
          Pengaturan Suara Gemini TTS
        </h2>

        <div className="space-y-1.5">
          <label
            htmlFor="tts-model-select"
            className="block text-xs font-medium text-slate-400"
          >
            Model Sintesis
          </label>
          <select
            id="tts-model-select"
            value={model}
            onChange={(e) => onChangeModel(e.target.value as GeminiTtsModel)}
            className="w-full rounded-lg border border-white/12 bg-[#0B0D12] px-3 py-2 text-xs text-slate-100 focus:border-rose-500 focus:outline-none"
          >
            {MODEL_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500">
            {MODEL_OPTIONS.find((m) => m.id === model)?.summary}
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="tts-voice-select"
            className="block text-xs font-medium text-slate-400"
          >
            Karakter Suara
          </label>
          <select
            id="tts-voice-select"
            value={voiceName}
            onChange={(e) => onChangeVoice(e.target.value as GeminiVoiceName)}
            className="w-full rounded-lg border border-white/12 bg-[#0B0D12] px-3 py-2 text-xs text-slate-100 focus:border-rose-500 focus:outline-none"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label} ({v.gender})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-500">
            {VOICE_OPTIONS.find((v) => v.id === voiceName)?.character}
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="tts-style-input"
              className="block text-xs font-medium text-slate-400"
            >
              Arahan Gaya Narasi
            </label>
            <button
              type="button"
              onClick={onResetStylePrompt}
              className="text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
            >
              Sesuaikan Naskah
            </button>
          </div>
          <textarea
            id="tts-style-input"
            rows={3}
            value={stylePrompt}
            onChange={(e) => onChangeStylePrompt(e.target.value)}
            placeholder="Jelaskan intonasi, tempo, dan suasana narasi..."
            className="w-full rounded-lg border border-white/12 bg-[#0B0D12] px-3 py-2 text-xs leading-relaxed text-slate-200 focus:border-rose-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-slate-300">Tampilkan Subtitle</span>
          <button
            type="button"
            role="switch"
            aria-checked={script.subtitle}
            onClick={onToggleSubtitleSetting}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors ${
              script.subtitle
                ? "border-rose-500 bg-rose-600"
                : "border-white/15 bg-white/10"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                script.subtitle ? "translate-x-4" : "translate-x-0.5"
              } mt-[1px]`}
            />
          </button>
        </div>
      </div>

      {/* Export & Combined Audio */}
      <div className="space-y-3 border-t border-white/8 pt-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Ekspor Hasil
          </h2>
          <span className="font-mono tabular-nums text-xs text-slate-400">
            {readyCount}/{totalCount} siap
          </span>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
          <span>Durasi Audio + Jeda</span>
          <span className="text-slate-200">
            {(totalAudioDurationSec + totalJedaSec).toFixed(1)} dtk
          </span>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={onDownloadCombinedWav}
            disabled={readyCount === 0 && !hasFullStoryAudio}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/[0.08] px-4 py-2.5 text-xs font-semibold text-slate-100 hover:bg-white/[0.14] disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <FileAudio className="h-4 w-4 text-rose-400" />
            <span>
              {readyCount === totalCount || hasFullStoryAudio
                ? "Unduh Audio Cerita (.wav)"
                : `Unduh WAV Gabungan (${readyCount}/${totalCount})`}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onDownloadSrt}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.02] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.07] transition-colors"
            >
              <Subtitles className="h-3.5 w-3.5" />
              <span>Unduh .SRT</span>
            </button>

            <button
              type="button"
              onClick={onDownloadJson}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.02] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.07] transition-colors"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              <span>Unduh .JSON</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
