import React, { useEffect, useState } from "react";
import { Check, Copy, Upload } from "lucide-react";
import type { TtsScript } from "../types/script";

interface JsonEditorViewProps {
  script: TtsScript;
  onApplyScript: (next: TtsScript) => void;
  onUploadJsonFile: (file: File) => void;
}

export const JsonEditorView: React.FC<JsonEditorViewProps> = ({
  script,
  onApplyScript,
  onUploadJsonFile,
}) => {
  const [rawText, setRawText] = useState(() => JSON.stringify(script, null, 2));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setRawText(JSON.stringify(script, null, 2));
  }, [script]);

  const handleApply = () => {
    try {
      const parsed = JSON.parse(rawText) as Partial<TtsScript>;
      if (!parsed || typeof parsed !== "object") {
        throw new Error("Format JSON harus berupa objek naskah.");
      }
      if (!Array.isArray(parsed.segmen) || parsed.segmen.length === 0) {
        throw new Error("Properti 'segmen' harus berupa array minimal 1 segmen.");
      }

      const normalized: TtsScript = {
        judul: typeof parsed.judul === "string" && parsed.judul.trim() ? parsed.judul.trim() : "Naskah Tanpa Judul",
        suara: typeof parsed.suara === "string" && parsed.suara.trim() ? parsed.suara.trim() : "id-ID-ArdiNeural",
        rate: typeof parsed.rate === "string" ? parsed.rate : "-6%",
        pitch: typeof parsed.pitch === "string" ? parsed.pitch : "-4Hz",
        subtitle: typeof parsed.subtitle === "boolean" ? parsed.subtitle : true,
        segmen: parsed.segmen.map((item, idx) => ({
          id: typeof item?.id === "string" && item.id.trim() ? item.id.trim() : `s${idx + 1}`,
          teks: typeof item?.teks === "string" ? item.teks : "",
          jeda: typeof item?.jeda === "number" && !Number.isNaN(item.jeda) ? Math.max(0, item.jeda) : 0.6,
        })),
      };

      setErrorMsg(null);
      onApplyScript(normalized);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "JSON tidak valid. Periksa sintaks Anda."
      );
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section className="rounded-xl border border-white/10 bg-[#13161F] p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-100">
            Editor Naskah JSON
          </h2>
          <p className="text-xs text-slate-400">
            Sunting struktur JSON secara langsung atau unggah berkas naskah baru.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08] transition-colors">
            <Upload className="h-3.5 w-3.5" />
            <span>Unggah File</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadJsonFile(file);
                e.target.value = "";
              }}
            />
          </label>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08] transition-colors"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? "Tersalin" : "Salin JSON"}</span>
          </button>

          <button
            type="button"
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors"
          >
            {savedToast ? <Check className="h-3.5 w-3.5" /> : null}
            <span>{savedToast ? "Diterapkan" : "Terapkan Perubahan"}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      <textarea
        value={rawText}
        onChange={(e) => setRawText(e.target.value)}
        spellCheck={false}
        rows={24}
        className="w-full rounded-lg border border-white/10 bg-[#0B0D12] p-4 font-mono text-xs leading-relaxed text-slate-200 focus:border-rose-500 focus:outline-none"
      />
    </section>
  );
};
